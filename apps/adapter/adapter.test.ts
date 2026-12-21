import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { createPortableScenario, parsePortableScenario } from '../../packages/contracts/src/portable-scenario.ts'
import { parsePortableResult, runPortableScenario } from './index.ts'
import { stockPreview } from '../../examples/adapter-stock/preview.ts'

const example = new URL('../../examples/adapter-stock/stock.json', import.meta.url)
const healthy = new URL('../../examples/adapter-stock/healthy.json', import.meta.url)

test('precondition-only adapter observations cannot establish a pass or be imported as one', async () => {
  const { contract } = await parsePortableScenario(await readFile(example))
  const [fill, click] = contract.steps
  const wire = JSON.stringify(await createPortableScenario({ ...contract, steps: [
    { id: 'pre', kind: 'visible', locator: click!.locator }, fill, click,
  ] }))
  const result = await runPortableScenario(wire, (await stockPreview(false)).project)
  assert.deepEqual(result.verdict, { kind: 'INCONCLUSIVE', reason: 'NO_POST_FAULT_ASSERTION' })
  assert.equal(result.faultCounts.confirmed, 1)
  await parsePortableResult(JSON.stringify(result), wire)
  await assert.rejects(parsePortableResult(JSON.stringify({ ...result, verdict: { kind: 'PASSED' } }), wire))
})

test('real Chromium: healthy, broken, fixed replay, missing fault, sanitized report and cleanup', async () => {
  const bytes = await readFile(example)
  const baselineBytes = await readFile(healthy)
  const scenario = await parsePortableScenario(bytes)
  const broken = await stockPreview(false)
  const fixed = await stockPreview(true)
  const missing = await createPortableScenario({
    ...scenario.contract, rule: { ...scenario.contract.rule, pathname: '/absent' },
    steps: scenario.contract.steps.map(step => step.kind === 'textEquals' ? { ...step, expected: 'In stock' } : step),
  })
  const baseline = await runPortableScenario(baselineBytes, broken.project, { mode: 'baseline' })
  assert.equal(baseline.baseline, 'healthy')
  assert.equal(baseline.verdict, null)
  assert.deepEqual(baseline.faultCounts, { expected: 1, matched: 0, confirmed: 0 })
  assert.equal(broken.hits(), 1)
  const failed = await runPortableScenario(bytes, broken.project)
  assert.deepEqual(failed.verdict, { kind: 'FAILED', reason: 'ASSERTION_FAILED' })
  assert.equal(broken.hits(), 1)
  const passed = await runPortableScenario(bytes, fixed.project)
  assert.deepEqual(passed.verdict, { kind: 'PASSED' })
  assert.deepEqual(passed.identity, failed.identity)
  assert.notEqual(passed.buildDigest, failed.buildDigest)
  assert.equal(fixed.hits(), 0)
  for (const result of [failed, passed]) {
    assert.deepEqual(result.faultCounts, { expected: 1, matched: 1, confirmed: 1 })
    assert.equal(result.faults[0]?.status, 503)
  }
  const control = await runPortableScenario(JSON.stringify(missing), fixed.project)
  assert.deepEqual(control.verdict, { kind: 'INCONCLUSIVE', reason: 'MISSING_FAULT' })
  assert.equal(control.steps.at(-1)?.outcome, 'passed')
  assert.equal(fixed.hits(), 1)
  for (const result of [baseline, failed, passed, control]) {
    assert.equal(result.cleanup, 'verified')
    assert.equal(result.browser, '160.0.8195.19')
    const wire = JSON.stringify(result)
    assert.doesNotMatch(wire, /In stock|Sold out|Try again|\/api\/stock|private-query|Check stock|127\.0\.0\.1/)
    await parsePortableResult(wire, result === control ? JSON.stringify(missing) : result === baseline ? baselineBytes : bytes)
    console.log(JSON.stringify({ mode: result.mode, verdict: result.verdict, baseline: result.baseline,
      faultCounts: result.faultCounts, cleanup: result.cleanup }))
  }
  await assert.rejects(parsePortableResult(JSON.stringify(passed), JSON.stringify(missing)), /identity/)
  await assert.rejects(parsePortableResult(JSON.stringify({ ...passed, faultCounts: { ...passed.faultCounts, confirmed: 0 } }), bytes), /Invalid portable result/)
  await assert.rejects(parsePortableResult(JSON.stringify({ ...passed, url: 'https://example.invalid' }), bytes), /Invalid portable result/)
  await assert.rejects(runPortableScenario(JSON.stringify({ ...scenario, command: 'untrusted' }), broken.project), /Invalid portable scenario/)
  await assert.rejects(runPortableScenario(bytes, { ...fixed.project, id: 'another-project' }), /project identity/)
})

test('off-preview Chromium HTTP is denied and observed as an execution error', async () => {
  const bytes = await readFile(example)
  let connections = 0
  await using sink = createServer((_, response) => response.end())
  sink.on('connection', () => connections++)
  sink.listen(0, '127.0.0.1')
  await once(sink, 'listening')
  const address = sink.address()
  assert.ok(address && typeof address !== 'string')
  const { contract } = await parsePortableScenario(bytes)
  const result = await runPortableScenario(bytes, {
    id: contract.projectId, endpoint: { pathname: contract.rule.pathname, read: () => ({ status: 200, body: '{}' }) },
    assets: [{ pathname: '/', contentType: 'text/html',
      body: '<img src="http://127.0.0.1:' + address.port + '/image">' }],
  })
  assert.equal(connections, 0)
  assert.deepEqual(result.verdict, { kind: 'EXECUTION_ERROR', reason: 'POLICY_DENIED' })
  assert.equal(result.cleanup, 'verified')
})

test('extra matching requests are execution errors, not extra confirmations or assertion results', async () => {
  const scenario = await createPortableScenario({
    projectId: 'extra-control', entryPath: '/', rule: { method: 'GET', pathname: '/data' },
    fault: { kind: 'httpError', status: 503 },
    steps: [
      { id: 'load', kind: 'click', locator: { kind: 'role', role: 'button', name: 'Load' } },
      { id: 'done', kind: 'visible', locator: { kind: 'testId', value: 'done' }, timeoutMs: 1500 },
    ],
  })
  const result = await runPortableScenario(JSON.stringify(scenario), {
    id: scenario.contract.projectId,
    endpoint: { pathname: '/data', read: () => { throw new Error('an injected GET reached the handler') } },
    assets: [{ pathname: '/', contentType: 'text/html', body: `
      <button type="button">Load</button>
      <p data-testid="done" hidden>Done</p>
      <script>
        document.querySelector('button').onclick = async () => {
          const read = () => fetch('/data').then(response => response.json());
          await Promise.allSettled([read(), read()]);
          document.querySelector('p').hidden = false;
        };
      </script>
    ` }],
  })
  assert.deepEqual(result.verdict, { kind: 'EXECUTION_ERROR', reason: 'EXTRA_MATCHES' })
  assert.deepEqual(result.faultCounts, { expected: 1, matched: 2, confirmed: 1 })
  assert.equal(result.cleanup, 'verified')
})

test('cancellation revokes an active local handler and waits for guardian cleanup', async () => {
  const bytes = await readFile(example)
  const { project } = await stockPreview(true)
  const stop = new AbortController()
  const reached = Promise.withResolvers<void>()
  const released = Promise.withResolvers<void>()
  const result = runPortableScenario(bytes, {
    ...project, endpoint: { ...project.endpoint, read: async signal => {
      signal.addEventListener('abort', () => released.resolve(), { once: true })
      reached.resolve()
      await released.promise
      return { status: 200, body: '{}' }
    } },
  }, { mode: 'baseline', signal: stop.signal })
  await Promise.race([reached.promise, result.then(() => { throw new Error('run ended before the handler started') })])
  stop.abort()
  const cancelled = await result
  await released.promise
  assert.deepEqual(cancelled.verdict, { kind: 'EXECUTION_ERROR', reason: 'CANCELLED' })
  assert.equal(cancelled.cleanup, 'verified')
})
