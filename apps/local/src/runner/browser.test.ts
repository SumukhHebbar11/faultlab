import assert from 'node:assert/strict'
import { test } from 'node:test'
import { command } from './protocol.ts'
import { run } from './supervisor.ts'

test('demo-only admission: no URL, custom command, or path override', () => {
  const valid = { kind: 'start', target: 'demo', probe: 'hold' }
  assert.ok(command.safeParse(valid).success)
  for (const patch of [{ target: 'http://127.0.0.1:3000' }, { url: 'http://192.0.2.1' },
    { executablePath: 'x' }, { probe: 'script' }, { target: 'local' }]) {
    assert.equal(command.safeParse({ ...valid, ...patch }).success, false)
  }
})

async function checked(probe: Parameters<typeof run>[0]) {
  const result = await run(probe)
  assert.ok(result)
  console.log(JSON.stringify({ probe, ...result }))
  assert.equal(result.active, 0)
  assert.ok(result.total >= 3)
  assert.ok(result.cleanupMs <= 5000)
  assert.equal(result.integrity, 8192)
  assert.ok(result.renderer >= 0 && result.renderer <= 4096)
  assert.equal(result.version, '160.0.8195.19')
  return result
}

for (const iteration of [1, 2, 3]) {
  test('sandbox + prompt dispatch + real response hold #' + iteration, async () => {
    const result = await checked('hold')
    assert.equal(result.reason, 'observed')
    const proof = result.proof
    assert.ok(proof)
    assert.ok(result.holding && result.released)
    assert.equal(proof.hits, 1)
    assert.equal(proof.forwarded, 2)
    assert.equal(proof.status, 200)
    assert.ok(proof.hit >= proof.match && proof.hit - proof.match < 375)
    assert.ok(proof.ready >= proof.hit)
    assert.ok(proof.released - proof.ready >= 750)
    assert.ok(proof.response >= proof.released && proof.finished >= proof.response)
    assert.ok(proof.finished - proof.ready < 3000)
    assert.ok(proof.browserWait !== null && proof.browserWait >= 749)
    assert.equal(proof.bodyOK, true)
    assert.equal(proof.failed, false)
  })
}

test('a real fetch without the intended match cannot produce fault proof', async () => {
  const observation = checked('missing')
  await assert.rejects(run('503'), /busy/)
  const result = await observation
  assert.equal(result.reason, 'missing')
  assert.equal(result.proof, undefined)
  assert.equal(result.holding, false)
  assert.deepEqual(result.counts, [1])
})

test('503 is a completed response with exact synthetic bytes and no API hit', async () => {
  const result = await checked('503')
  assert.equal(result.reason, 'observed')
  const proof = result.proof
  assert.ok(proof)
  assert.equal(proof.hits, 0)
  assert.equal(proof.forwarded, 1)
  assert.equal(proof.status, 503)
  assert.ok(proof.response > proof.match && proof.finished >= proof.response)
  assert.equal(proof.bodyOK, true)
  assert.equal(proof.failed, false)
})

test('two clean contexts at one unchanged origin see continuing backend state', async () => {
  const result = await checked('isolation')
  assert.equal(result.reason, 'isolated')
  assert.deepEqual(result.counts, [1, 2])
})

test('deliberate policy denials are errors, not successful faults', async () => {
  const result = await checked('policy')
  assert.equal(result.reason, 'policyDenied')
  assert.equal(result.deniedConnections, 0)
  assert.deepEqual(result.blocks?.sort(), ['beacon','download','fetch','frame','image','popup',
    'redirect','serviceWorker','stream','websocket'])
})

test('gateway loss is a transport failure, not a fallback or an HTTP error', async () => {
  const result = await checked('loss')
  assert.equal(result.reason, 'transport')
  assert.equal(result.proof?.hits, 0)
  assert.equal(result.proof?.failed, true)
  assert.equal(result.proof?.status, null)
})

for (const probe of ['cancel', 'timeout', 'workerCrash', 'browserCrash'] as const) {
  test('cleanup during a live response hold: ' + probe, async () => {
    const result = await checked(probe)
    assert.equal(result.reason, probe)
    assert.equal(result.holding, true)
    assert.equal(result.proof, undefined)
    assert.ok(result.partial && result.partial.hits === 1 && result.partial.ready >= result.partial.hit)
    assert.equal(result.released, false)
    // Chromium can exit on pipe loss before the guardian samples the job.
    // checked() requires verified membership and zero survivors either way.
    // guardian.test.ts independently forces the live-descendant case.
    if (probe === 'workerCrash') assert.ok(result.reaped >= 0 && result.reaped < result.total)
  })
}
