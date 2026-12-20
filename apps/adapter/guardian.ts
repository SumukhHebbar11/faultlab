import { fork, spawn, type ChildProcess } from 'node:child_process'
import { access, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { browserCache } from '../local/src/runner/installation.ts'
import { type Reason } from '../local/src/runner/verdict.ts'
import { localResponseSchema, type PreviewProject } from './preview.ts'
import { eventSchema, type Command, type Start } from './protocol.ts'
import { chromiumVersion, type PortableResult, type Progress } from '../../packages/contracts/src/portable-result.ts'

const source = import.meta.url.endsWith('.ts')
const guardianPath = fileURLToPath(new URL(source ? '../../dist/Job.exe' : '../../Job.exe', import.meta.url))
let occupied = false

function closed(child: ChildProcess) {
  return new Promise<number | null>(resolve => {
    child.on('error', () => child.kill())
    child.once('close', resolve)
  })
}

export async function runGuarded(start: Start, handlers: ReadonlyArray<PreviewProject['endpoint']['read']>, signal?: AbortSignal) {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Adapter requires Windows x64.')
  if (occupied) throw new Error('Adapter busy or prior cleanup unverified.')
  occupied = true
  const tempRoot = resolve(tmpdir())
  let temp: string
  try {
    await access(guardianPath).catch(() => { throw new Error('Compile the Windows guardian before running the adapter.') })
    temp = await mkdtemp(join(tempRoot, 'faultlab-adapter-'))
  } catch (error) {
    occupied = false
    throw error
  }
  const { SystemRoot, LOCALAPPDATA, USERPROFILE } = process.env
  const worker = fork(new URL(source ? './worker.ts' : './worker.js', import.meta.url), [], {
    execArgv: [], windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'], serialization: 'advanced',
    env: { SystemRoot, LOCALAPPDATA, USERPROFILE, TEMP: temp, TMP: temp, PLAYWRIGHT_BROWSERS_PATH: browserCache },
  })
  const workerExit = closed(worker)
  const guard = spawn(guardianPath, [String(worker.pid)], { windowsHide: true })
  const guardExit = closed(guard)
  const lifetime = new AbortController()
  const reads = new Set<number>()
  let progress: Progress = { matched: 0, faults: [], steps: [] }
  let browser: PortableResult['browser'] = 'unavailable'
  let checking: typeof chromiumVersion | undefined
  let active: number | undefined
  let done = false
  let ready = false
  let failure: Reason | undefined
  let reap: NodeJS.Timeout | undefined
  let hardStop: NodeJS.Timeout | undefined

  function send(message: Command) {
    if (worker.connected) worker.send(message, error => { if (error && !lifetime.signal.aborted) stop('RUNNER_CRASH') })
  }

  function shutdown() {
    if (lifetime.signal.aborted) return
    lifetime.abort()
    reap = setTimeout(() => {
      guard.stdin.end('stop\n')
      worker.kill()
    }, 2000)
    hardStop = setTimeout(() => {
      guard.kill()
      worker.kill()
    }, 4900)
  }

  function stop(reason: Reason) {
    failure ??= reason
    shutdown()
    send({ kind: 'stop' })
  }
  const limit = setTimeout(() => stop('DEADLINE'), 60000)
  const cancelled = () => stop('CANCELLED')
  signal?.addEventListener('abort', cancelled, { once: true })
  if (signal?.aborted) cancelled()
  guard.stdin.on('error', () => { if (!lifetime.signal.aborted) stop('CLEANUP_FAILED') })
  void workerExit.then(shutdown)
  void guardExit.then(code => { if (code !== 0) stop('CLEANUP_FAILED') })

  createInterface({ input: guard.stdout }).on('line', line => {
    if (line === 'ready' && !ready) {
      ready = true
      // Start even when cancellation preceded readiness; the worker already has
      // (or receives next) the stop command and will skip Chromium launch.
      send(start)
    } else if (checking && /^integrity 8192 \d+$/.test(line) && Number(line.split(' ')[2]) <= 4096) {
      browser = checking
      checking = undefined
      send({ kind: 'proceed' })
    } else {
      const exit = /^exit (\d+) (\d+) (\d+)$/.exec(line)
      if (exit) active = Number(exit[2])
      else stop('CLEANUP_FAILED')
    }
  })

  worker.on('message', input => {
    const parsed = eventSchema.safeParse(input)
    if (!parsed.success || !ready || done) return stop('CRITICAL_EVIDENCE_FAILED')
    const message = parsed.data
    switch (message.kind) {
      case 'inspect':
        if (checking) return stop('CRITICAL_EVIDENCE_FAILED')
        if (lifetime.signal.aborted) return
        checking = message.version
        guard.stdin.write('inspect ' + message.browser + ' ' + message.renderer + '\n')
        break
      case 'read': {
        const read = handlers[message.handler]
        if (!read || reads.has(message.id)) return stop('CRITICAL_EVIDENCE_FAILED')
        if (lifetime.signal.aborted) return
        reads.add(message.id)
        const reply = (response: unknown) => {
          if (lifetime.signal.aborted) return
          const parsed = localResponseSchema.safeParse(response)
          send({ kind: 'response', id: message.id, response: parsed.success ? parsed.data : null })
        }
        void Promise.resolve().then(() => {
          lifetime.signal.throwIfAborted()
          return read(lifetime.signal)
        }).then(reply, () => reply(null))
        break
      }
      case 'progress': progress = message.data; break
      case 'done':
        progress = message.data
        done = true
        break
    }
  })

  const [workerCode, guardCode] = await Promise.all([workerExit, guardExit])
  signal?.removeEventListener('abort', cancelled)
  clearTimeout(limit)
  clearTimeout(reap)
  clearTimeout(hardStop)
  let clean = guardCode === 0 && active === 0 && failure !== 'CLEANUP_FAILED' && dirname(resolve(temp)) === tempRoot
  if (clean) {
    // temp is the exact directory allocated above by mkdtemp under tmpdir().
    try { await rm(temp, { recursive: true, maxRetries: 3 }) }
    catch { clean = false }
  }
  occupied = !clean
  if (!failure && signal?.aborted) failure = 'CANCELLED'
  if (!failure && (workerCode !== 0 || !done)) failure = 'RUNNER_CRASH'
  return { progress, browser, cleanup: clean ? 'verified' : 'unverified', failure } as const
}
