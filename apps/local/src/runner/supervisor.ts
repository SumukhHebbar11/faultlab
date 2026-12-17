import { fork, spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { command, event, type Outcome, type Probe } from './protocol.ts'

let occupied = false

function closed(child: ChildProcess) {
  return new Promise<number | null>(resolve => {
    child.once('error', () => child.kill())
    child.once('close', resolve)
  })
}

export async function run(probe: Probe) {
  const start = command.parse({ kind: 'start', target: 'demo', probe })
  if (occupied) throw new Error('busy or cleanup not verified')
  occupied = true
  const temp = await mkdtemp(join(tmpdir(), 'faultlab-m1-'))
  const { SystemRoot, LOCALAPPDATA, USERPROFILE } = process.env
  const script = import.meta.url.endsWith('.ts') ? './worker.ts' : './worker.js'
  const worker = fork(new URL(script, import.meta.url), [], {
    execArgv: [], windowsHide: true, stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    env: { SystemRoot, LOCALAPPDATA, USERPROFILE, TEMP: temp, TMP: temp }
  })
  const workerExit = closed(worker)
  const guard = spawn(resolve('dist/Job.exe'), [String(worker.pid)], { windowsHide: true })
  const guardExit = closed(guard)
  let integrity = -1, renderer = -1, total = -1, active = -1, reaped = -1
  let holding = false, launchMs = 0, version = '', failure = ''
  let interrupted: 'cancel' | 'timeout' | undefined
  let outcome: Outcome | undefined
  let partial: { hits: number, hit: number, ready: number } | undefined
  let released = false
  let cleanupStart = 0
  let escalation: NodeJS.Timeout | undefined
  let limit: NodeJS.Timeout | undefined
  let hardStop: NodeJS.Timeout | undefined

  function cleanup() {
    if (cleanupStart) return
    cleanupStart = performance.now()
    clearTimeout(limit)
    escalation = setTimeout(() => {
      guard.stdin.end('stop\n')
      worker.kill()
    }, 2000)
    hardStop = setTimeout(() => {
      guard.kill() // KILL_ON_JOB_CLOSE; without final accounting leave slot locked
      worker.kill()
    }, 4900)
  }

  function fail(detail: string) {
    failure ||= detail
    cleanup()
    worker.kill()
  }

  function send(kind: 'cancel' | 'timeout' | 'proceed') {
    if (worker.connected) worker.send({ kind }, error => { if (error) fail('IPC') })
  }

  function interrupt(kind: 'cancel' | 'timeout') {
    interrupted = kind
    cleanup()
    send(kind)
  }
  limit = setTimeout(() => interrupt('timeout'), 60000)
  guard.stdin.on('error', () => fail('guardian pipe'))
  guardExit.then(code => { if (code !== 0) fail('guardian exit') })
  workerExit.then(cleanup)

  createInterface({ input: guard.stdout }).on('line', line => {
    if (line === 'ready') {
      worker.send(start, error => { if (error) fail('start') })
    } else if (/^integrity \d+ \d+$/.test(line)) {
      ;[, integrity, renderer] = line.split(' ').map(Number) as [number, number, number]
      if (integrity !== 8192 || renderer > 4096) fail('unexpected browser integrity')
      else send('proceed')
    } else if (/^exit \d+ \d+ \d+$/.test(line)) {
      ;[, total, active, reaped] = line.split(' ').map(Number) as [number, number, number, number]
    } else fail(/^error -?\d+$/.test(line) ? line : 'guardian protocol')
  })
  worker.on('message', data => {
    const parsed = event.safeParse(data)
    if (!parsed.success) return fail('invalid observation')
    const msg = parsed.data
    switch (msg.kind) {
      case 'boot':
        version = msg.version
        launchMs = msg.launchMs
        guard.stdin.write('inspect ' + msg.browser + ' ' + msg.renderer + '\n')
        break
      case 'holding':
        holding = true
        partial = { hits: msg.hits, hit: msg.hit, ready: msg.ready }
        if (probe === 'timeout') {
          clearTimeout(limit)
          limit = setTimeout(() => interrupt('timeout'), 250)
        } else if (probe === 'cancel') interrupt('cancel')
        else if (probe === 'workerCrash') {
          cleanup()
          worker.kill()
        } else if (probe === 'browserCrash') {
          cleanup()
          guard.stdin.write('crash\n')
        }
        break
      case 'released': released = true; break
      case 'finishing': cleanup(); break
      case 'done': outcome = msg.outcome; break
    }
  })

  const [workerCode, guardCode] = await Promise.all([workerExit, guardExit])
  clearTimeout(limit)
  clearTimeout(escalation)
  clearTimeout(hardStop)
  if (guardCode !== 0 || active !== 0) throw new Error(failure || 'unverified cleanup')
  await rm(temp, { recursive: true, force: true, maxRetries: 3 })
  const cleanupMs = performance.now() - cleanupStart
  if (cleanupMs > 5000) throw new Error('cleanup deadline')
  occupied = false
  if (failure) throw new Error(failure)
  if (interrupted && (workerCode !== 0 || outcome?.reason !== interrupted)) {
    throw new Error(interrupted + ': worker did not acknowledge shutdown')
  }
  if (workerCode !== 0 || !outcome) outcome = { reason: 'workerCrash' }
  return { ...outcome, version, launchMs, holding, partial, released, integrity, renderer, total, active, reaped, cleanupMs }
}
