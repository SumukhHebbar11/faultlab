import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { createPortableScenario, parsePortableScenario } from '../../packages/contracts/src/portable-scenario.ts'
import { parsePortableResult } from '../../packages/contracts/src/portable-result.ts'

const draft = {
  projectId: 'stock-preview',
  entryPath: '/',
  rule: { method: 'GET', pathname: '/api/stock', expectedMatches: 1 },
  fault: { kind: 'httpError', status: 503 },
  steps: [
    { id: 'load', kind: 'click', locator: { kind: 'role', role: 'button', name: 'Check stock' } },
    { id: 'feedback', kind: 'textEquals', locator: { kind: 'testId', value: 'stock' }, expected: 'Try again' },
  ],
}

test('a portable revision has canonical immutable identity including project and ordered steps', async () => {
  const scenario = await createPortableScenario(draft)
  assert.deepEqual(await parsePortableScenario(JSON.stringify(scenario)), scenario)
  assert.ok(Object.isFrozen(scenario.contract.steps))
  assert.ok(Object.isFrozen(scenario.contract.fault))
  const revised = await createPortableScenario(scenario.contract, scenario.scenarioId)
  assert.equal(revised.scenarioId, scenario.scenarioId)
  assert.notEqual(revised.revisionId, scenario.revisionId)
  assert.notEqual(revised.digest, scenario.digest)
  for (const contract of [
    { ...scenario.contract, projectId: 'other-project' },
    { ...scenario.contract, steps: [...scenario.contract.steps].reverse() },
    { ...scenario.contract, rule: { ...scenario.contract.rule, pathname: '/different' } },
  ]) {
    await assert.rejects(parsePortableScenario(JSON.stringify({ ...scenario, contract })), /identity/)
  }
  await assert.rejects(parsePortableScenario(JSON.stringify({
    ...scenario, revisionId: crypto.randomUUID(),
  })), /identity/)
})

test('rejects unknown versions, nested extra fields, bad paths, unsupported steps and oversize input', async () => {
  const scenario = await createPortableScenario(draft)
  for (const input of [
    { ...scenario, schemaVersion: 2 },
    { ...scenario, url: 'https://example.invalid' },
    { ...scenario, contract: { ...draft, entryPath: '//other/' } },
    { ...scenario, contract: { ...draft, rule: { ...draft.rule, method: 'POST' } } },
    { ...scenario, contract: { ...draft, rule: { ...draft.rule, pathname: '/api?key=value' } } },
    { ...scenario, contract: { ...draft, fault: { ...draft.fault, body: 'extra' } } },
    { ...scenario, contract: { ...draft, fault: { kind: 'abort' } } },
    { ...scenario, contract: { ...draft, steps: [{ ...draft.steps[0], kind: 'evaluate' }] } },
    { ...scenario, contract: { ...draft, steps: [draft.steps[1], draft.steps[1]] } },
    { ...scenario, contract: { ...draft, steps: [draft.steps[0]] } },
    { ...scenario, contract: { ...draft, steps: [{ ...draft.steps[1], locator: { kind: 'css', value: '*' } }] } },
  ]) {
    await assert.rejects(parsePortableScenario(JSON.stringify(input)), /Invalid portable scenario/)
  }
  for (const wire of ['not json', ' '.repeat(65537), new Uint8Array([0xff])]) {
    await assert.rejects(parsePortableScenario(wire), /Invalid portable scenario/)
  }
  const oversizedFills = Array.from({ length: 19 }, (_, index) => ({
    id: 'fill-' + index, kind: 'fill', locator: { kind: 'testId', value: '\u0001'.repeat(120) },
    value: '\u0001'.repeat(512),
  }))
  await assert.rejects(createPortableScenario({ ...draft, steps: [...oversizedFills, draft.steps[1]] }), /exceeds 64 KiB/)
})

test('result import rejects inconsistent step rows and reasons, including on execution errors', async () => {
  const scenario = await readFile(new URL('../../examples/adapter-stock/stock.json', import.meta.url))
  const evidence = await readFile(new URL('../../evidence/v0.2.0-adapter/fixed.json', import.meta.url), 'utf8')
  const fixed = await parsePortableResult(evidence, scenario)
  const [action, ...rest] = fixed.steps
  assert.ok(action?.outcome === 'actionCompleted')
  const wrongAction = [{ ...action, action: 'click' }, ...rest]
  const stoppedThenCompleted = [{ stepId: '1', at: 0, outcome: 'notRun', reason: 'EXECUTION_STOPPED' }, ...rest]
  for (const report of [
    { ...fixed, verdict: { kind: 'EXECUTION_ERROR', reason: 'EXTRA_MATCHES' } },
    { ...fixed, verdict: { kind: 'EXECUTION_ERROR', reason: 'FAULT_PROOF_FAILED' } },
    { ...fixed, verdict: { kind: 'EXECUTION_ERROR', reason: 'CANCELLED' }, steps: wrongAction },
    { ...fixed, verdict: { kind: 'EXECUTION_ERROR', reason: 'CANCELLED' }, steps: stoppedThenCompleted },
    { ...fixed, steps: [{ ...action, at: 65000 }, ...rest] },
  ]) {
    await assert.rejects(parsePortableResult(JSON.stringify(report), scenario), /observations and outcome/)
  }
})
