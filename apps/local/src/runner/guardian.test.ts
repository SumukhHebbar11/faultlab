import assert from 'node:assert/strict'
import { fork, spawn } from 'node:child_process'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'

test('guardian reaps a live descendant after workerCrash', async () => {
  const worker = fork(resolve('tests/guardian-worker.ts'), [], { execArgv: [], windowsHide: true })
  const guard = spawn(resolve('dist/Job.exe'), [String(worker.pid)], { windowsHide: true })
  const lines = createInterface({ input: guard.stdout })
  const signal = AbortSignal.timeout(10_000)
  const workerExit = once(worker, 'close')
  const guardExit = once(guard, 'close')
  function stop() {
    if (worker.exitCode === null) worker.kill()
    if (guard.exitCode === null) guard.kill()
  }
  signal.addEventListener('abort', stop, { once: true })
  try {
    // Only create the descendant after confirmed assignment to the job.
    const [ready] = await once(lines, 'line', { signal })
    assert.equal(ready, 'ready')
    const started = once(worker, 'message', { signal })
    worker.send('start')
    assert.equal((await started)[0], 'alive')

    const accounting = once(lines, 'line', { signal })
    const start = performance.now()
    assert.ok(worker.kill())
    // Exactly worker + descendant, zero survivors, one live at termination.
    assert.deepEqual(await accounting, ['exit 2 0 1'])
    const [[code], [guardianCode]] = await Promise.all([workerExit, guardExit])
    assert.notEqual(code, 0)
    assert.equal(guardianCode, 0)
    assert.ok(performance.now() - start <= 5000)
  } finally {
    lines.close()
    signal.removeEventListener('abort', stop)
    stop()
    await Promise.all([workerExit, guardExit])
  }
})
