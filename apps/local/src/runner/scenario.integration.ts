import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { revisionDigest, parseVerifiedRevision, type Fault } from '../../../../packages/contracts/src/scenario.ts'
import { evidenceSchema, runManifestSchema } from '../../../../packages/contracts/src/run.ts'
import { runScenario, interruptScenario } from './supervisor.ts'
import { demoTemplates } from '../../../../packages/contracts/src/demo-templates.ts'

const testId = (value: string) => ({ kind: 'testId', value })
const click = (name = 'Load', id = 'load') => ({ id, kind: 'click', locator: { kind: 'role', role: 'button', name } })
const text = (id: string, expected: string, value = 'result') =>
  ({ id, kind: 'textEquals', locator: testId(value), expected })
const visible = { id: 'visible', kind: 'visible', locator: testId('load') }
const http = { kind: 'httpError', status: 503 } as const
const hold = { kind: 'responseDelay', ms: 5000 } as const
const unavailable = '503:{"error":"unavailable"}'
const healthy = '200:{"count":1}'

test('keeps real fixture evidence with the terminal assertion and joins HTTP proof to its request', async () => {
  const input = await scenario(http, [click('Emit diagnostics', 'diagnostics'), click('Query'),
    { ...text('recovery', 'Try again', 'recovery'), timeoutMs: 350 }])
  const result = await runScenario({ ...input, variant: 'broken' })
  assert.equal(result.manifest.verdict.kind, 'FAILED')
  assert.equal(result.evidence.screenshot?.stepId, 'recovery')
  assert.ok(result.artifact?.bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')))
  assert.ok(result.evidence.console.some(message => message.level === 'pageError' && message.message === 'Fixture diagnostic error.'))
  assert.ok(result.evidence.console.some(message => message.level === 'warning' && message.message === '[redacted]'))
  const row = result.evidence.network.find(row => row.outcome === 'http' && row.status === 503)
  assert.equal(row?.correlation?.match, 1)
  assert.equal(row?.correlation?.responseAt, result.evidence.faults[0]?.kind === 'httpError' ? result.evidence.faults[0].responseAt : -1)
  assert.doesNotMatch(JSON.stringify(result.evidence), /query-secret|Bearer|fixture=synthetic|private fixture details/)
  assert.equal(result.diagnostics.active, 0)
})

async function scenario(fault: Fault, steps: unknown[], expectedMatches = 1, pathname = '/data') {
  const contract = { title: 'Owned control', target: { kind: 'demo' }, entryPath: '/',
    rule: { method: 'GET', pathname, expectedMatches }, fault, steps }
  const revision = await parseVerifiedRevision({ schemaVersion: 1, scenarioId: randomUUID(),
    revisionId: randomUUID(), parentRevisionId: null, createdAt: new Date().toISOString(),
    digest: await revisionDigest(contract), contract })
  return { revision, variant: 'fixed', buildLabel: 'fixture' }
}

type Result = Awaited<ReturnType<typeof runScenario>>
function check(result: Result, kind: string, hits: number, matched: number, confirmed: number, reason?: string) {
  const { manifest, evidence, diagnostics } = result
  console.log(JSON.stringify({ verdict: manifest.verdict, counts: manifest.faultCounts, ...diagnostics, proofs: evidence.faults }))
  runManifestSchema.parse(manifest)
  evidenceSchema.parse(evidence)
  assert.equal(evidence.runId, manifest.runId)
  assert.deepEqual(manifest.verdict, reason ? { kind, reason } : { kind })
  assert.equal(manifest.faultCounts.matched, matched)
  assert.equal(manifest.faultCounts.confirmed, confirmed)
  assert.equal(evidence.faults.length, confirmed)
  assert.equal(diagnostics.hits, hits)
  assert.equal(diagnostics.active, 0)
  assert.equal(diagnostics.deniedConnections, 0)
  assert.ok(diagnostics.cleanupMs <= 5000)
  assert.equal(manifest.versions.browser, '160.0.8195.19')
}

for (const kind of ['visible', 'notVisible']) {
  test('audit: catalogue precondition only on Broken: ' + kind, async () => {
    const base = demoTemplates['catalogue-503']
    const load = base.steps[0]!
    const contract = { ...base, steps: [
      { id: 'pre', kind, locator: kind === 'visible' ? load.locator : testId('nonexistent-spinner') }, load,
    ] }
    const revision = await parseVerifiedRevision({ schemaVersion: 1, scenarioId: randomUUID(), revisionId: randomUUID(),
      parentRevisionId: null, createdAt: new Date().toISOString(), digest: await revisionDigest(contract), contract })
    const result = await runScenario({ revision, variant: 'broken', buildLabel: 'audit' })
    assert.equal(result.evidence.steps[0]?.outcome, 'passed')
    assert.ok(result.evidence.steps[0]!.at < result.evidence.faults[0]!.at)
    check(result, 'INCONCLUSIVE', 0, 1, 1, 'NO_POST_FAULT_ASSERTION')
  })
}

test('invalid ID, digest, entry, shape, credentials and non-GET are rejected before admission', async () => {
  const input = await scenario(http, [click(), visible])
  const { revision } = input
  for (const patch of [{ revisionId: 'bad' }, { digest: '0'.repeat(64) }, { schemaVersion: 2 },
    ...[{ entryPath: '/redirect' }, { target: { kind: 'local' } }, { rule: { method: 'POST', pathname: '/data' } },
      { steps: [{ ...click(), kind: 'evaluate' }, visible] }].map(fields => ({ contract: { ...revision.contract, ...fields } }))]) {
    await assert.rejects(runScenario({ ...input, revision: { ...revision, ...patch } }))
  }
  await assert.rejects(runScenario({ ...input, url: 'http://127.0.0.1:3000' }))
  await assert.rejects(runScenario({ ...input, credentials: {} }))
})

test('same frozen revision: exact synthetic HTTP bytes, optional miss, failure and skipped suffix', async () => {
  const input = await scenario(http, [click(), text('raw', unavailable),
    { ...visible, id: 'optional', kind: 'notVisible', required: false, timeoutMs: 150 },
    { ...text('recovery', '  Try   again ', 'recovery'), timeoutMs: 500 }, visible])
  const original = JSON.stringify(input)
  const pending = runScenario(input)
  await assert.rejects(runScenario(input), /busy/)
  const good = await pending
  check(good, 'PASSED', 0, 1, 1)
  assert.equal(good.diagnostics.forwarded, 1)
  assert.equal(good.evidence.faults[0]?.kind, 'httpError')
  assert.deepEqual(good.evidence.steps.map(s => s.outcome), ['actionCompleted', 'passed', 'failed', 'passed', 'passed'])
  const bad = await runScenario({ ...input, variant: 'broken', buildLabel: 'before' })
  check(bad, 'FAILED', 0, 1, 1, 'ASSERTION_FAILED')
  assert.equal(good.manifest.revisionId, bad.manifest.revisionId)
  assert.equal(good.manifest.revisionDigest, bad.manifest.revisionDigest)
  assert.deepEqual(bad.evidence.steps.map(s => s.outcome), ['actionCompleted', 'passed', 'failed', 'failed', 'notRun'])
  assert.equal(JSON.stringify(input), original)
})

test('actual header hold, prompt dispatch, original bytes, isolation on two fresh runs', async () => {
  const input = await scenario({ kind: 'responseDelay', ms: 750 }, [
    text('clean', 'false,false,false', 'storage'), click('Store', 'store'), text('written', 'true,true,true', 'storage'),
    click(), text('data', healthy)])
  for (let i = 0; i < 2; i++) {
    const result = await runScenario(input)
    check(result, 'PASSED', 1, 1, 1)
    const proof = result.evidence.faults[0]
    assert.ok(proof?.kind === 'responseDelay')
    assert.equal(proof.status, 200)
    assert.equal(result.diagnostics.forwarded, 2)
    assert.ok(result.diagnostics.firstHit >= proof.at && result.diagnostics.firstHit - proof.at < 375)
    assert.ok(proof.readyAt >= result.diagnostics.firstHit && proof.releasedAt - proof.readyAt >= 750)
    assert.ok(proof.responseAt >= proof.releasedAt && proof.finishedAt >= proof.responseAt)
  }
})

test('abort is a correlated network failure, not HTTP; query is ignored and masked', async () => {
  const result = await runScenario(await scenario({ kind: 'abort' }, [click('Query'), text('result', 'transport')]))
  check(result, 'PASSED', 0, 1, 1)
  assert.equal(result.evidence.faults[0]?.kind, 'abort')
  assert.equal(result.evidence.network.at(-1)?.outcome, 'transport')
  assert.doesNotMatch(JSON.stringify(result), /query-secret|\?token=|x-faultlab/i)
})

for (const contentType of ['application/json', 'text/plain'] as const) {
  test('exact raw UTF-8 override via XHR and redacted fill/text: ' + contentType, async () => {
    const body = '{malformed-秘密-🌧'
    const value = 'synthetic-private'
    const result = await runScenario(await scenario({ kind: 'override', contentType, body }, [
      { kind: 'fill', id: 'fill', value, locator: { kind: 'role', role: 'textbox', name: 'Note' } },
      text('echo', value, 'echo'), { kind: 'fill', id: 'memo', value, locator: testId('memo') },
      { ...visible, id: 'hidden', kind: 'notVisible', locator: testId('hidden') },
      { ...visible, id: 'absent', kind: 'notVisible', locator: testId('absent') },
      click('XHR'), text('raw', '200:' + body)]))
    check(result, 'PASSED', 0, 1, 1)
    const proof = result.evidence.faults[0]
    assert.ok(proof?.kind === 'override' && proof.bytesVerified && proof.contentType === contentType)
    assert.equal(result.evidence.network.at(-1)?.resourceType, 'xhr')
    assert.doesNotMatch(JSON.stringify(result), /malformed|synthetic-private|秘密|x-faultlab/)
  })
}

test('healthy response plus passing assertion cannot pass a wrong-path scenario', async () => {
  const input = await scenario(http, [click(), text('ok', healthy)], 1, '/Data')
  const result = await runScenario(input)
  check(result, 'INCONCLUSIVE', 1, 0, 0, 'MISSING_FAULT')
  assert.equal(result.evidence.steps.at(-1)?.outcome, 'passed')
  assert.equal(result.evidence.network.at(-1)?.path.kind, 'masked')
})

test('HEAD reaches the fixture but cannot satisfy GET; HTTP document also excluded', async () => {
  const result = await runScenario(await scenario(http, [click('Head'), text('status', '200:')]))
  check(result, 'INCONCLUSIVE', 1, 0, 0, 'MISSING_FAULT')
  assert.equal(result.evidence.network.at(-1)?.method, 'HEAD')
})

test('a slow but confirmed response misses the assertion deadline, not the execution deadline', async () => {
  const input = await scenario({ kind: 'responseDelay', ms: 750 },
    [click(), { ...text('slow', healthy), timeoutMs: 150 }, visible])
  const result = await runScenario(input)
  check(result, 'FAILED', 1, 1, 1, 'ASSERTION_FAILED')
  const row = result.evidence.steps[1]
  assert.ok(row?.outcome === 'failed' && row.durationMs !== undefined && row.durationMs >= 150)
  assert.equal(row.observed, 'hidden')
  const proof = result.evidence.faults[0]
  assert.ok(proof?.kind === 'responseDelay' && row.at < proof.releasedAt)
})

test('external cancellation before launch produces no work or proof', async () => {
  const input = await scenario(http, [click(), visible])
  const controller = new AbortController()
  const pending = runScenario(input, controller.signal)
  controller.abort()
  const result = await pending
  assert.deepEqual(result.manifest.verdict, { kind: 'EXECUTION_ERROR', reason: 'CANCELLED' })
  assert.equal(result.manifest.versions.browser, 'unavailable')
  assert.equal(result.diagnostics.active, 0)
  assert.deepEqual(result.evidence.steps.map(s => s.outcome), ['notRun', 'notRun'])
  assert.equal(result.manifest.faultCounts.confirmed, 0)
})

test('maximum five injections each need a separate completion', async () => {
  const result = await runScenario(await scenario({ kind: 'httpError', status: 429 },
    [click('Twice', 'pair1'), click('Twice', 'pair2'), click(), text('raw', '429:{"error":"unavailable"}')], 5))
  check(result, 'PASSED', 0, 5, 5)
  assert.deepEqual(result.evidence.faults.map(p => p.match), [1, 2, 3, 4, 5])
})

test('short count outranks a failed assertion', async () => {
  const result = await runScenario(await scenario(http, [click(), { ...text('bad', 'Wrong'), timeoutMs: 200 }], 2))
  check(result, 'INCONCLUSIVE', 0, 1, 1, 'MISSING_FAULT')
  assert.equal(result.evidence.steps.at(-1)?.outcome, 'failed')
})

test('concurrent matches are drained even after final step; extra requests are never injected', async () => {
  const steps = [visible, click('Twice')]
  const result = await runScenario(await scenario({ kind: 'responseDelay', ms: 300 }, steps, 2))
  check(result, 'INCONCLUSIVE', 2, 2, 2, 'NO_POST_FAULT_ASSERTION')
  assert.deepEqual(result.evidence.faults.map(p => p.match), [1, 2])
  const extra = await runScenario(await scenario(http, [click(), text('first', unavailable), click('Query', 'extra'), visible]))
  check(extra, 'EXECUTION_ERROR', 0, 2, 1, 'EXTRA_MATCHES')
})

test('page cancels a matched held request: no completed response proof', async () => {
  const result = await runScenario(await scenario(hold, [click(), click('Stop request', 'stop'), text('bad', 'transport')]))
  check(result, 'EXECUTION_ERROR', 1, 1, 0, 'FAULT_PROOF_FAILED')
})

for (const [name, step, reason] of [
  ['ambiguous', { ...visible, id: 'multi', locator: testId('duplicate'), timeoutMs: 200 }, 'SELECTOR_AMBIGUOUS'],
  ['password', { kind: 'fill', value: 'never', locator: testId('password'), id: 'secret' }, 'POLICY_DENIED'],
  ['username', { kind: 'fill', value: 'never', locator: testId('username'), id: 'secret' }, 'POLICY_DENIED'],
  ['missing exact button', click('Lo'), 'ACTION_FAILED'],
  ['denied method', click('Post'), 'POLICY_DENIED'],
] as const) {
  test('execution error: ' + name, async () => {
    const result = await runScenario(await scenario(http, [step, visible]))
    check(result, 'EXECUTION_ERROR', 0, 0, 0, reason)
    assert.equal(result.evidence.steps.at(-1)?.outcome, 'notRun')
  })
}

for (const [probe, reason] of [['cancel', 'CANCELLED'], ['timeout', 'DEADLINE'],
  ['browserCrash', 'BROWSER_CRASH'], ['workerCrash', 'RUNNER_CRASH']] as const) {
  test('interrupt during actual response hold: ' + probe, async () => {
    const input = await scenario(hold, [visible, click(), text('data', healthy)])
    const result = await interruptScenario(input, probe)
    check(result, 'EXECUTION_ERROR', 1, 1, 0, reason)
    assert.equal(result.evidence.steps[0]?.outcome, 'passed')
    assert.equal(result.evidence.steps.length, 3)
    assert.equal(result.diagnostics.released, false)
  })
}
