// Run explicitly, outside the product and its test discovery. No URL input.
import assert from 'node:assert/strict'
import { fork, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import test from 'node:test'
import { z } from 'zod'

const pidPair = z.strictObject({ browser: z.int().positive(), renderer: z.int().positive() })

test('owned React preview: healthy, failure, replay, missing fault and policy controls', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'faultlab-v02-'))
  const { SystemRoot, LOCALAPPDATA, USERPROFILE } = process.env
  const worker = fork(new URL('./probe-worker.ts', import.meta.url), [], {
    execArgv: [], windowsHide: true, stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    env: { SystemRoot, LOCALAPPDATA, USERPROFILE, TEMP: temp, TMP: temp }
  })
  const exit = once(worker, 'close')
  const guard = spawn(resolve('dist/Job.exe'), [String(worker.pid)], { windowsHide: true })
  const guarded = once(guard, 'close')
  let samples = 0, cleaned = false, complete = false
  const deadline = setTimeout(() => { worker.kill(); guard.stdin.end('stop\n') }, 60000)
  const last = setTimeout(() => guard.kill(), 65000)
  guard.once('error', () => worker.kill())
  guard.stdin.on('error', () => worker.kill())
  guard.once('exit', () => { if (worker.exitCode === null) worker.kill() })
  worker.on('message', data => {
    if (data === 'checked') { complete = true; return }
    const info = pidPair.safeParse(data)
    if (!info.success) return worker.kill()
    return guard.stdin.write('inspect ' + info.data.browser + ' ' + info.data.renderer + '\n')
  })
  createInterface({ input: guard.stdout }).on('line', line => {
    console.log(line)
    if (line === 'ready') worker.send('start')
    else if (line === 'integrity 8192 0') { samples++; worker.send('verified') }
    else if (/^exit \d+ 0 \d+$/.test(line)) cleaned = true
    else worker.kill()
  })
  try {
    const [[code], [guardian]] = await Promise.all([exit, guarded])
    assert.equal(guardian, 0)
    assert.ok(cleaned, 'missing zero-member job accounting')
    assert.equal(code, 0)
    assert.ok(complete, 'preview controls not completed')
    assert.ok(samples >= 10, 'missing browser/renderer checks')
  } finally {
    clearTimeout(deadline)
    clearTimeout(last)
    if (cleaned) await rm(temp, { recursive: true, maxRetries: 3 })
  }
})
