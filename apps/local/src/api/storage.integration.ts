import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { listen } from './server.ts'
import { sha256 } from '../storage/files.ts'

const contract = {
  title: 'Retry path', entryPath: '/', target: { kind: 'demo' },
  rule: { method: 'GET', pathname: '/data', expectedMatches: 1 },
  fault: { kind: 'httpError', status: 503 },
  steps: [
    { id: 'load', kind: 'click', locator: { kind: 'testId', value: 'load' } },
    { id: 'recovery', kind: 'textEquals', locator: { kind: 'testId', value: 'recovery' }, expected: 'Try again', timeoutMs: 500 },
  ],
}

async function connect(origin: string) {
  const base = origin + '/api/v1'
  const { token } = await (await fetch(base + '/session', { headers: { 'Sec-Fetch-Site': 'same-origin' } })).json()
  const headers = { 'X-FaultLab-Token': token, 'Content-Type': 'application/json', Origin: origin }
  return (path: string, body?: unknown) => fetch(base + path, body === undefined
    ? { headers } : { method: 'POST', headers, body: JSON.stringify(body) })
}

test('serializes scenario edits, preserves revisions and archives without erasing history', async () => {
  const root = mkdtempSync(join(tmpdir(), 'faultlab-storage-'))
  let app = await listen(0, root)
  try {
    await assert.rejects(listen(0, root), /exclusive ownership/)
    let api = await connect(app.origin)
    const created = await api('/scenarios', { contract })
    assert.equal(created.status, 201)
    const { scenario, revision } = await created.json()
    const path = '/scenarios/' + scenario.scenarioId
    const edit = { baseRevisionId: revision.revisionId, contract: { ...contract, title: 'Edited retry' } }
    const replies = await Promise.all([api(path + '/revisions', edit), api(path + '/revisions', edit)])
    assert.deepEqual(replies.map(reply => reply.status).sort(), [201, 409])
    const { revision: head, scenario: edited } = await replies.find(r => r.status === 201)!.json()
    assert.equal(head.parentRevisionId, revision.revisionId)
    assert.notEqual(head.digest, revision.digest)
    const copy = await api(path + '/duplicate', { revisionId: revision.revisionId })
    assert.equal(copy.status, 201)
    const duplicated = await copy.json()
    assert.notEqual(duplicated.scenario.scenarioId, scenario.scenarioId)
    assert.equal(duplicated.revision.parentRevisionId, null)
    assert.equal((await api(path + '/archive', { generation: edited.generation, archived: true })).status, 200)
    await app.close()
    app = await listen(0, root)
    api = await connect(app.origin)
    const loaded = await (await api(path)).json()
    assert.equal(loaded.scenario.archived, true)
    assert.deepEqual(loaded.revisions.map((r: { revisionId: string }) => r.revisionId), [head.revisionId, revision.revisionId])
    assert.deepEqual(await (await api(path + '/revisions/' + revision.revisionId)).json(), revision)
    assert.equal((await api('/scenarios?archived=false')).status, 200)
    assert.equal((await api('/scenarios/%2e%2e%2fsettings')).status, 400)
    const started = await api('/runs', { revisionId: revision.revisionId, clientRequestId: randomUUID(), variant: 'fixed', buildLabel: 'fixed' })
    assert.equal(started.status, 202)
  } finally {
    await app.close()
    rmSync(root, { force: true, recursive: true })
  }
})

test('isolates invalid, unsupported and linked records without overwriting or exposing them', async () => {
  const root = mkdtempSync(join(tmpdir(), 'faultlab-storage-'))
  const outside = mkdtempSync(join(tmpdir(), 'faultlab-denied-'))
  let app = await listen(0, root)
  try {
    let api = await connect(app.origin)
    const { scenario, revision } = await (await api('/scenarios', { contract })).json()
    await app.close()
    const bad = randomUUID()
    const unknown = randomUUID()
    const linked = randomUUID()
    const staged = join(root, 'scenarios', '.write-' + randomUUID() + '.tmp')
    const foreign = join(outside, 'synthetic.json')
    writeFileSync(foreign, '{"sentinel":"outside-owned-test"}')
    writeFileSync(join(root, 'scenarios', bad + '.json'), '{"schemaVersion":')
    writeFileSync(join(root, 'scenarios', unknown + '.json'), '{"schemaVersion":2}')
    linkSync(foreign, join(root, 'scenarios', linked + '.json'))
    writeFileSync(staged, '{"partial":')
    writeFileSync(join(root, 'settings', 'preferences.json'), '{"schemaVersion":2}')
    app = await listen(0, root)
    api = await connect(app.origin)
    const listing = await (await api('/scenarios')).json()
    assert.equal(listing.scenarios.length, 1)
    assert.equal(listing.scenarios[0].scenario.scenarioId, scenario.scenarioId)
    for (const [key, code] of [[bad, 'INVALID_STORAGE'], [unknown, 'UNSUPPORTED_STORAGE'], [linked, 'INVALID_STORAGE']]) {
      const response = await api('/scenarios/' + key)
      assert.equal(response.status, 409)
      const body = await response.text()
      assert.match(body, new RegExp(code!))
      assert.doesNotMatch(body, /sentinel|synthetic\.json|[A-Z]:\\/)
    }
    assert.equal((await (await api('/scenarios/' + scenario.scenarioId)).json()).revision.digest, revision.digest)
    const settings = await (await api('/settings')).json()
    assert.equal(settings.storage.invalidRecords, 2)
    assert.equal(settings.storage.unsupportedRecords, 2)
    assert.equal((await api('/settings', { generation: 0, preferences: settings.preferences })).status, 409)
    assert.equal(readFileSync(join(root, 'settings', 'preferences.json'), 'utf8'), '{"schemaVersion":2}')
    assert.equal(readFileSync(staged, 'utf8'), '{"partial":')
    assert.match(readFileSync(foreign, 'utf8'), /outside-owned-test/)
    await app.close()
    renameSync(join(root, 'artifacts'), join(root, 'original-artifacts'))
    symlinkSync(outside, join(root, 'artifacts'), 'junction')
    await assert.rejects(listen(0, root), /unsafe or inaccessible/)
    rmSync(join(root, 'artifacts'))
    app = await listen(0, root)
    assert.match(readFileSync(foreign, 'utf8'), /outside-owned-test/)
  } finally {
    await app.close().catch(() => {})
    rmSync(root, { force: true, recursive: true })
    rmSync(outside, { force: true, recursive: true })
  }
})

test('retains comparison proof and handles tampered PNGs and diagnostics limits across restart', { timeout: 40000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'faultlab-storage-'))
  let app = await listen(0, root)
  try {
    let api = await connect(app.origin)
    const { revision } = await (await api('/scenarios', { contract })).json()
    const input = { revisionId: revision.revisionId, clientRequestId: randomUUID(), variant: 'broken', buildLabel: 'broken' }
    const left = (await (await api('/runs', input)).json()).runId
    await (await api('/runs/' + left + '/events')).text()
    const initial = await (await api('/runs/' + left + '/evidence')).json()
    assert.equal(initial.run.manifest.verdict.kind, 'FAILED')
    const path = '/runs/' + left + '/evidence/' + initial.evidence.screenshot.evidenceId
    const png = Buffer.from(await (await api(path)).arrayBuffer())
    assert.ok(png.length > 100)
    await app.close()
    app = await listen(0, root)
    api = await connect(app.origin)
    assert.deepEqual(await (await api('/runs', input)).json(), { runId: left })
    assert.equal((await api('/runs', { ...input, variant: 'fixed' })).status, 409)
    assert.deepEqual(Buffer.from(await (await api(path)).arrayBuffer()), png)
    const pngFile = join(root, 'artifacts', left + '.png')
    const changed = Buffer.from(png)
    changed[changed.length - 1] = (changed.at(-1) ?? 0) ^ 1
    writeFileSync(pngFile, changed)
    assert.equal((await api(path)).status, 404)
    writeFileSync(pngFile, png)
    const right = (await (await api('/runs', { ...input, clientRequestId: randomUUID(), variant: 'fixed', buildLabel: 'fixed' })).json()).runId
    await (await api('/runs/' + right + '/events')).text()
    assert.equal((await (await api('/compare', { left, right })).json()).result.outcome, 'fixVerified')
    assert.equal((await (await api('/compare', { left: right, right: left })).json()).result.outcome, 'regression')
    let settings = await (await api('/settings')).json()
    const preferences = { ...settings.preferences, retention: { days: 30, runs: 1, bytes: 1024 ** 2 },
      viewport: 'compact', capture: { console: false, screenshot: false } }
    const updated = await api('/settings', { preferences, generation: settings.generation })
    assert.equal(updated.status, 200)
    assert.equal((await api('/settings', { preferences, generation: settings.generation })).status, 409)
    settings = await updated.json()
    assert.equal(settings.storage.diagnosticsRuns, 1)
    assert.equal(settings.storage.affectedRuns, 1)
    assert.equal((await api(path)).status, 404)
    assert.equal(existsSync(pngFile), false)
    assert.equal((await api('/settings/cleanup', { confirm: false })).status, 400)
    assert.equal((await api('/settings/cleanup', { confirm: true })).status, 200)
    await app.close()
    app = await listen(0, root)
    api = await connect(app.origin)
    settings = await (await api('/settings')).json()
    assert.deepEqual(settings.preferences, preferences)
    assert.equal(settings.storage.diagnosticsRuns, 0)
    const result = await (await api(`/compare?left=${left}&right=${right}`)).json()
    assert.equal(result.left.evidence.diagnosticsRemoved.reason, 'retention')
    assert.equal(result.right.evidence.diagnosticsRemoved.reason, 'manual')
    assert.equal(result.result.outcome, 'fixVerified')
    assert.equal(result.left.run.manifest.verdict.kind, 'FAILED')
    assert.equal(result.right.run.manifest.verdict.kind, 'PASSED')
    const dashboard = await (await api('/dashboard')).json()
    assert.equal(dashboard.savedScenarios, 1)
    assert.equal(dashboard.recentRuns.length, 2)
    assert.deepEqual(dashboard.comparisons.map(({ outcome }: { outcome: string }) => outcome).sort(), ['fixVerified', 'regression'])
    assert.equal((await (await api('/runs?q=Retry&verdict=FAILED&variant=broken')).json()).runs.length, 1)
    const compact = (await (await api('/runs', { ...input, clientRequestId: randomUUID(), variant: 'fixed' })).json()).runId
    await (await api('/runs/' + compact + '/events')).text()
    const snapshot = await (await api('/runs/' + compact + '/evidence')).json()
    assert.deepEqual(snapshot.run.manifest.viewport, { width: 390, height: 844 })
    assert.deepEqual(snapshot.run.manifest.capture, preferences.capture)
    assert.equal(snapshot.evidence.captureStatus.console, 'unavailable')
    assert.equal(snapshot.evidence.screenshot, null)
    assert.equal(snapshot.run.manifest.verdict.kind, 'PASSED')

    // Simulate a pre-temporal store, including its previously saved pairs.
    await app.close()
    for (const id of [left, right]) {
      const file = join(root, 'runs', id + '.json')
      const entry = JSON.parse(readFileSync(file, 'utf8'), (key, value) =>
        key === 'sampleAt' ? undefined : key === 'runner' ? 'm7' : value)
      entry.checksum = sha256(JSON.stringify(entry.payload))
      writeFileSync(file, JSON.stringify(entry))
    }
    app = await listen(0, root)
    api = await connect(app.origin)
    const legacy = await (await api(`/compare?left=${left}&right=${right}`)).json()
    assert.equal(legacy.right.run.manifest.verdict.kind, 'PASSED')
    assert.equal(legacy.result.outcome, 'inconclusive')
    assert.deepEqual((await (await api('/dashboard')).json()).comparisons, [])
  } finally {
    await app.close()
    rmSync(root, { force: true, recursive: true })
  }
})

test('does not publish a terminal verdict if the final disk commit fails', { timeout: 30000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'faultlab-storage-'))
  let app = await listen(0, root)
  try {
    let api = await connect(app.origin)
    const { revision } = await (await api('/scenarios', { contract })).json()
    const input = { revisionId: revision.revisionId, clientRequestId: randomUUID(), variant: 'fixed', buildLabel: 'fixed' }
    const { runId } = await (await api('/runs', input)).json()
    const filename = join(root, 'runs', runId + '.json')
    const original = join(root, 'accepted-copy.json')
    renameSync(filename, original)
    mkdirSync(filename)
    const events = await (await api(`/runs/${runId}/events`)).text()
    assert.doesNotMatch(events, /"type":"terminal"/)
    assert.equal((await api('/runs/' + runId)).status, 507)
    assert.equal((await api('/runs', { ...input, clientRequestId: randomUUID() })).status, 409)
    await app.close()
    rmSync(filename, { recursive: true })
    renameSync(original, filename)
    app = await listen(0, root)
    api = await connect(app.origin)
    const recovered = await (await api('/runs/' + runId)).json()
    assert.deepEqual(recovered.manifest.verdict, { kind: 'EXECUTION_ERROR', reason: 'INTERRUPTED' })
    assert.equal(recovered.cleanup, 'unverified')
    assert.equal(existsSync(join(root, 'artifacts', runId + '.png')), false)
  } finally {
    await app.close()
    rmSync(root, { force: true, recursive: true })
  }
})

test('keeps readable historical revisions and blocks new admissions when a run key cannot be validated', async () => {
  const root = mkdtempSync(join(tmpdir(), 'faultlab-storage-'))
  let app = await listen(0, root)
  try {
    let api = await connect(app.origin)
    const { scenario, revision } = await (await api('/scenarios', { contract })).json()
    const path = '/scenarios/' + scenario.scenarioId
    const { revision: head } = await (await api(path + '/revisions', {
      baseRevisionId: revision.revisionId, contract: { ...contract, title: 'Changed' },
    })).json()
    await app.close()
    const corruptedHead = join(root, 'revisions', head.revisionId + '.json')
    writeFileSync(corruptedHead, JSON.stringify({ ...head, contract: { ...contract, title: 'Changed on disk' } }))
    const missingKey = randomUUID()
    writeFileSync(join(root, 'runs', missingKey + '.json'), '{"schemaVersion":2}')
    app = await listen(0, root)
    api = await connect(app.origin)
    const details = await (await api(path)).json()
    assert.equal(details.revision, null)
    assert.deepEqual(details.revisions.map((record: { revisionId: string }) => record.revisionId), [revision.revisionId])
    assert.deepEqual(await (await api(path + '/revisions/' + revision.revisionId)).json(), revision)
    assert.equal((await api(path + '/revisions/' + head.revisionId)).status, 409)
    const blocked = await api('/runs', { revisionId: revision.revisionId, clientRequestId: randomUUID(), variant: 'fixed', buildLabel: 'fixed' })
    assert.equal(blocked.status, 409)
    assert.equal((await blocked.json()).code, 'HISTORY_UNAVAILABLE')
    assert.match(readFileSync(corruptedHead, 'utf8'), /Changed on disk/)
  } finally {
    await app.close()
    rmSync(root, { force: true, recursive: true })
  }
})
