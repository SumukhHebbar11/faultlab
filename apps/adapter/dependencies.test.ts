import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPortableScenario, parsePortableResult, runPortableScenario } from './index.ts'
import { executionIdentity } from '../../packages/contracts/src/portable-result.ts'
import { executionConfig, preparePreview, type PreviewProject } from './preview.ts'

const handler = (pathname: string) => ({ pathname, read: () => ({ status: 200, body: '42' }) })
const project: PreviewProject = {
  id: 'dependencies', endpoint: handler('/tickets'),
  assets: [{ pathname: '/', contentType: 'text/html', body: `
    <p hidden data-testid="done"></p>
    <script>
      Promise.all([fetch('/stats').then(r => r.json()), fetch('/tickets').then(r => r.status)])
        .then(([count, status]) => {
          if (count === 42 && status === 503) {
            document.querySelector('p').textContent = 'OK'
            document.querySelector('p').hidden = false
          }
        })
    </script>` }],
  supporting: [handler('/stats')],
}
async function scenario(pathname = '/tickets') {
  return JSON.stringify(await createPortableScenario({
    projectId: project.id, entryPath: '/', rule: { method: 'GET', pathname },
    fault: { kind: 'httpError', status: 503 },
    steps: [{ id: 'done', kind: 'visible', locator: { kind: 'testId', value: 'done' }, timeoutMs: 1000 }],
  }))
}

test('registration rejects invalid, ambiguous or excessive supporting routes', () => {
  const one = handler('/stats')
  for (const supporting of [
    ...['/', '/tickets', '//host/x', 'https://example.invalid', '/a?x=1', '/a#b', '/a/../b', '/a/*',
      '/a/:id', '/a/%2f', '/a\\b', ' /a'].map(path => [handler(path)]),
    [one, one], [{ ...one, method: 'POST' }], [{ ...one, read: 42 }], [{ ...one, url: '/a' }],
    Array.from({ length: 17 }, (_, i) => handler('/' + i)), null, {},
  ]) assert.throws(() => preparePreview({ ...project, supporting } as PreviewProject), /Invalid local preview/)
  assert.throws(() => preparePreview({ ...project, errorBody: 'other' } as unknown as PreviewProject))
  assert.throws(() => preparePreview({ ...project, assets: [...project.assets,
    { pathname: '/stats', contentType: 'text/css', body: '' }] }))
  assert.throws(() => preparePreview({ ...project, fixtureDigest: 'unbounded-label' }))
})

test('execution identity binds handler roles, path set, fixture, mode and body, not order or build', async () => {
  const supporting = [handler('/stats'), handler('/detail')]
  const identify = async (changes: Partial<PreviewProject>, mode: 'fault' | 'baseline' = 'fault') => {
    const { preview, fixtureDigest } = preparePreview({ ...project, supporting, ...changes })
    return executionIdentity(project.id, mode, await executionConfig(preview, fixtureDigest))
  }
  const digest = await identify({})
  assert.equal(await identify({ supporting: supporting.toReversed() }), digest)
  assert.equal(await identify({ assets: [{ pathname: '/', contentType: 'text/html', body: 'changed' }] }), digest)
  assert.notEqual(await identify({ endpoint: handler('/stats'), supporting: [handler('/tickets'), handler('/detail')] }), digest)
  assert.notEqual(await identify({ supporting: [handler('/stats')] }), digest)
  assert.notEqual(await identify({ errorBody: 'empty' }), digest)
  assert.notEqual(await identify({ fixtureDigest: 'a'.repeat(64) }), digest)
  assert.notEqual(await identify({}, 'baseline'), digest)
})

test('unread JSON is not proof; empty HTTP error requires completion; supporting handlers never inject', async () => {
  const wire = await scenario()
  const unread = await runPortableScenario(wire, project)
  assert.deepEqual(unread.verdict, { kind: 'EXECUTION_ERROR', reason: 'FAULT_PROOF_FAILED' })
  assert.equal(unread.faultCounts.confirmed, 0)
  const empty = { ...project, errorBody: 'empty' as const }
  const result = await runPortableScenario(wire, empty)
  assert.deepEqual(result.verdict, { kind: 'PASSED' })
  assert.deepEqual(result.faultCounts, { expected: 1, matched: 1, confirmed: 1 })
  assert.equal(result.cleanup, 'verified')
  assert.equal(result.schemaVersion, 3)
  const old = { ...result, schemaVersion: 2, steps: result.steps.map(({ stepId, at, ...rest }) => {
    if ('sampleAt' in rest) delete rest.sampleAt
    return { stepId, at, ...rest }
  }) }
  assert.equal((await parsePortableResult(JSON.stringify(old), wire)).schemaVersion, 2)
  const early = { ...result, steps: [{ ...result.steps[0], sampleAt: result.faults[0]!.at }] }
  await assert.rejects(parsePortableResult(JSON.stringify(early), wire), /Invalid portable result/)
  const inconclusive = { ...early, verdict: { kind: 'INCONCLUSIVE', reason: 'NO_POST_FAULT_ASSERTION' } }
  await parsePortableResult(JSON.stringify(inconclusive), wire)
  await assert.rejects(parsePortableResult(JSON.stringify({ ...early, verdict: { kind: 'INCONCLUSIVE', reason: 'MISSING_FAULT' } }), wire))
  await assert.rejects(parsePortableResult(JSON.stringify({ ...old, schemaVersion: 3 }), wire))
  assert.doesNotMatch(JSON.stringify(result), /tickets|stats/)
  await parsePortableResult(JSON.stringify(result), wire)
  await assert.rejects(parsePortableResult(JSON.stringify(result), wire, unread.executionDigest), /execution identity/)
  const swapped = { ...result.execution, endpoint: result.execution.supporting[0]!, supporting: [result.execution.endpoint] }
  const executionDigest = await executionIdentity(project.id, 'fault', swapped)
  await assert.rejects(parsePortableResult(JSON.stringify({ ...result, execution: swapped, executionDigest }), wire), /execution identity/)
  for (const changes of [
    { executionDigest: '0'.repeat(64) }, { execution: { ...result.execution, errorBody: 'json' } },
    { execution: { ...result.execution, supporting: [] } }, { execution: undefined },
  ]) await assert.rejects(parsePortableResult(JSON.stringify({ ...result, ...changes }), wire))
  const other = await runPortableScenario(await scenario('/stats'), empty)
  assert.deepEqual(other.verdict, { kind: 'INCONCLUSIVE', reason: 'MISSING_FAULT' })
  assert.equal(other.faultCounts.matched, 0)
  assert.equal(other.cleanup, 'verified')
})

test('supporting paths do not grant prefix, POST or redirect access', async () => {
  const wire = await scenario()
  for (const [path, method, reason] of [
    ['/stats/more', 'GET', 'POLICY_DENIED'], ['/stats?x=1', 'GET', 'POLICY_DENIED'],
    ['/stats', 'POST', 'POLICY_DENIED'], ['/stats', 'GET', 'SETUP_FAILED'],
  ] as const) {
    let hits = 0
    const result = await runPortableScenario(wire, {
      ...project, supporting: [{ pathname: '/stats', read: () => { hits++; return { status: 302, body: '' } } }],
      assets: [{ pathname: '/', contentType: 'text/html',
        body: `<script>fetch('${path}', { method: '${method}' })</script>` }],
    })
    assert.deepEqual(result.verdict, { kind: 'EXECUTION_ERROR', reason })
    assert.equal(hits, reason === 'SETUP_FAILED' ? 1 : 0)
    assert.equal(result.cleanup, 'verified')
  }
})
