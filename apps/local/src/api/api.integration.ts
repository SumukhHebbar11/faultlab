import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { request } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { runSnapshotSchema } from '../../../../packages/contracts/src/api.ts'
import { runEventSchema } from '../../../../packages/contracts/src/run.ts'
import { parseVerifiedRevision, revisionDigest } from '../../../../packages/contracts/src/scenario.ts'
import { listen as start } from './server.ts'

async function listen(port: number) {
  const directory = mkdtempSync(join(tmpdir(), 'faultlab-api-'))
  const app = await start(port, directory)
  return { origin: app.origin, close: async () => {
    await app.close()
    rmSync(directory, { recursive: true, force: true })
  } }
}

test('serves run-bound evidence and exports only sanitized fixed-field data', { timeout: 40000 }, async () => {
  const app = await listen(0)
  try {
    const base = app.origin + '/api/v1'
    const { token } = await (await fetch(base + '/session', { headers: { 'Sec-Fetch-Site': 'same-origin' } })).json()
    const headers = { 'X-FaultLab-Token': token, 'Content-Type': 'application/json', Origin: app.origin }
    const post = (path: string, body: unknown) => fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) })
    const get = (path: string) => fetch(base + path, { headers })
    const contract = {
      title: 'private-label', entryPath: '/', target: { kind: 'demo' },
      rule: { method: 'GET', pathname: '/data', expectedMatches: 1 }, fault: { kind: 'httpError', status: 503 },
      steps: [
        { id: 'fill', kind: 'fill', locator: { kind: 'testId', value: 'memo' }, value: 'private-synthetic-value' },
        { id: 'load', kind: 'click', locator: { kind: 'role', role: 'button', name: 'Query' } },
        { id: 'recovery', kind: 'textEquals', locator: { kind: 'testId', value: 'recovery' }, expected: 'Try again', timeoutMs: 350 },
      ],
    }
    const { revision } = await (await post('/scenarios', { contract })).json()
    async function run(variant: string) {
      const response = await post('/runs', { revisionId: revision.revisionId, variant, buildLabel: 'private-build', clientRequestId: randomUUID() })
      assert.equal(response.status, 202)
      const { runId } = await response.json()
      await (await get(`/runs/${runId}/events`)).text()
      return runId as string
    }
    const left = await run('broken')
    const right = await run('fixed')
    const leftReport = await (await get(`/runs/${left}/evidence`)).json()
    const rightReport = await (await get(`/runs/${right}/evidence`)).json()
    const shot = leftReport.evidence.screenshot
    assert.equal(shot.stepId, 'recovery')
    assert.notEqual(shot.evidenceId, rightReport.evidence.screenshot.evidenceId)
    const endpoint = `/runs/${left}/evidence/${shot.evidenceId}`
    assert.equal((await fetch(base + endpoint)).status, 403)
    assert.equal((await fetch(base + endpoint, { headers: { ...headers, Origin: 'http://127.0.0.1:9999' } })).status, 403)
    assert.equal((await get(`/runs/${right}/evidence/${shot.evidenceId}`)).status, 404)
    assert.equal((await get(`/runs/${left}/evidence/%2e%2e%2fpackage.json`)).status, 400)
    const png = await get(endpoint)
    assert.equal(png.headers.get('Content-Type'), 'image/png')
    assert.equal(png.headers.get('Cache-Control'), 'no-store')
    const bytes = Buffer.from(await png.arrayBuffer())
    assert.equal(bytes.byteLength, shot.bytes)
    assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a')
    const pair = `?left=${left}&right=${right}`
    assert.equal((await (await get('/compare' + pair)).json()).result.outcome, 'fixVerified')
    const exported = await get('/compare/export' + pair)
    assert.match(exported.headers.get('Content-Disposition') ?? '', /attachment/)
    const json = await exported.text()
    assert.doesNotMatch(json, /private-label|private-build|private-synthetic-value|query-secret|fixture=synthetic/)
    assert.equal(JSON.parse(json).result.outcome, 'fixVerified')
  } finally {
    await app.close()
  }
})

test('rejects unrelated origins, invalid bodies and unknown run IDs', async () => {
  const app = await listen(0)
  const base = app.origin + '/api/v1'
  try {
    const rebind = await new Promise<number | undefined>((resolve, reject) => {
      const req = request(base + '/session', { headers: { Host: 'console.example.test', 'Sec-Fetch-Site': 'same-origin' } }, response => {
        response.resume()
        resolve(response.statusCode)
      })
      req.on('error', reject).end()
    })
    assert.equal(rebind, 403)
    assert.equal((await fetch(base + '/session')).status, 403)
    const bootstrap = await fetch(base + '/session', { headers: { 'Sec-Fetch-Site': 'same-origin' } })
    assert.equal(bootstrap.status, 200)
    const { token } = await bootstrap.json()
    const headers = { 'X-FaultLab-Token': token, 'Content-Type': 'application/json', Origin: app.origin }
    const capabilities = await fetch(base + '/capabilities', { headers })
    assert.equal(capabilities.status, 200)
    assert.equal((await capabilities.json()).browserInstalled, true, 'the pinned headless-only install is runnable')
    const run = '/runs/' + randomUUID()
    for (const [method, url] of [['POST', '/runs'], ['POST', run + '/cancel'], ['GET', run + '/events']] as const) {
      const result = await fetch(base + url, { method, headers: { ...headers, Origin: 'http://127.0.0.1:9999', 'Sec-Fetch-Site': 'same-site' } })
      assert.equal(result.status, 403)
      assert.equal(result.headers.get('Access-Control-Allow-Origin'), null)
    }
    assert.equal((await fetch(base + run + '/events')).status, 403)
    const invalidToken = (token[0] === 'a' ? 'b' : 'a') + token.slice(1)
    const invalidSession = await fetch(base + '/capabilities', { headers: { ...headers, 'X-FaultLab-Token': invalidToken } })
    assert.equal(invalidSession.status, 403)
    assert.equal((await invalidSession.json()).code, 'SESSION_DENIED')
    const unsupportedMethod = await fetch(base + '/settings', { method: 'PUT', headers })
    assert.equal(unsupportedMethod.status, 405)
    assert.equal((await unsupportedMethod.json()).code, 'METHOD_DENIED')
    assert.equal((await fetch(base + run, { headers })).status, 404)
    assert.equal((await fetch(base + '/runs/nope', { headers })).status, 400)
    assert.equal((await fetch(base + '/runs', { method: 'POST', headers, body: '{' })).status, 400)
    assert.equal((await fetch(base + '/runs', { method: 'POST', headers, body: JSON.stringify({ body: 'x'.repeat(220000) }) })).status, 413)
  } finally {
    await app.close()
  }
})

test('preserves revision identity, resumes real events, and arbitrates both sides of terminal commit', { timeout: 45000 }, async () => {
  const app = await listen(0)
  try {
    const base = app.origin + '/api/v1'
    const bootstrap = await fetch(base + '/session', { headers: { 'Sec-Fetch-Site': 'same-origin' } })
    const { token } = await bootstrap.json()
    const headers = { 'X-FaultLab-Token': token, 'Content-Type': 'application/json', Origin: app.origin }
    const post = (path: string, body: object) => fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) })
    const contract = {
      title: 'Hold', description: 'M4 synthetic API control', entryPath: '/', target: { kind: 'demo' },
      rule: { method: 'GET', pathname: '/data', expectedMatches: 1 }, fault: { kind: 'responseDelay', ms: 5000 },
      steps: [
        { kind: 'click', id: 'click', locator: { kind: 'testId', value: 'load' } },
        { kind: 'visible', id: 'visible', locator: { kind: 'testId', value: 'never' }, timeoutMs: 6500 },
      ],
    }
    assert.equal((await post('/scenarios', { contract: { ...contract, target: { kind: 'local', url: 'http://127.0.0.1:1234' } } })).status, 400)
    assert.equal((await post('/scenarios', { contract: { ...contract, entryPath: '/unsupported' } })).status, 400)
    assert.equal((await post('/scenarios', { contract: { ...contract, rule: { ...contract.rule, method: 'POST' } } })).status, 400)
    const created = await post('/scenarios', { contract })
    assert.equal(created.status, 201)
    const revision = await parseVerifiedRevision((await created.json()).revision)
    assert.ok(Object.isFrozen(revision.contract) && Object.isFrozen(revision.contract.steps))
    assert.equal(revision.digest, await revisionDigest(contract))
    contract.description = 'edited outside the revision'
    assert.notEqual(revision.digest, await revisionDigest(contract))

    const input = { revisionId: revision.revisionId, variant: 'fixed', buildLabel: 'fixture', clientRequestId: randomUUID() }
    const accepted = await post('/runs', input)
    assert.equal(accepted.status, 202)
    const { runId } = await accepted.json()
    const run = '/runs/' + runId
    assert.equal((await post('/runs', { ...input, clientRequestId: randomUUID() })).status, 409)
    assert.equal((await post('/runs', { ...input, variant: 'broken' })).status, 409)
    assert.deepEqual(await (await post('/runs', input)).json(), { runId })
    const get = async () => runSnapshotSchema.parse(await (await fetch(base + run, { headers })).json())
    const initial = await get()
    const after = initial.cursor
    const stream = await fetch(base + run + '/events', { headers: { ...headers, 'Last-Event-ID': String(after) } })
    assert.equal(stream.status, 200)
    const reader = stream.body!.getReader()
    const decoder = new TextDecoder()
    let partial = ''
    let cursor = after
    let applied = initial.events.some(event => event.type === 'activity' && event.data.kind === 'faultApplied')
    try {
      while (!applied) {
        const { done, value } = await reader.read()
        assert.equal(done, false)
        const lines = (partial + decoder.decode(value, { stream: true })).split('\n')
        partial = lines.pop()!
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const event = runEventSchema.parse(JSON.parse(line.slice(6)))
          assert.equal(event.seq, cursor + 1)
          cursor = event.seq
          applied ||= event.type === 'activity' && event.data.kind === 'faultApplied'
        }
      }
    } finally { await reader.cancel() }
    assert.equal((await post(run + '/cancel', {})).status, 202)
    const resumed = await fetch(base + run + '/events', { headers: { ...headers, 'Last-Event-ID': String(cursor) } })
    const replay = (await resumed.text()).split('\n').filter(line => line.startsWith('data: '))
      .map(line => runEventSchema.parse(JSON.parse(line.slice(6))))
    assert.deepEqual(replay.map(event => event.seq), replay.map((_, index) => cursor + index + 1))
    assert.equal(replay.at(-1)?.type, 'terminal')
    const terminal = await get()
    assert.equal(terminal.manifest.phase, 'finished')
    assert.deepEqual(terminal.manifest.verdict, { kind: 'EXECUTION_ERROR', reason: 'CANCELLED' })
    assert.equal(terminal.manifest.faultCounts.confirmed, 0)
    assert.equal(terminal.cleanup, 'verified')
    const lateCancel = await post(run + '/cancel', {})
    assert.equal(lateCancel.status, 200)
    assert.deepEqual(await lateCancel.json(), terminal)
    const reset = await fetch(base + run + '/events', { headers: { ...headers, 'Last-Event-ID': '999999999' } })
    assert.match(await reset.text(), /^event: reset/)

    const next = await post('/runs', { ...input, clientRequestId: randomUUID() })
    assert.equal(next.status, 202, 'supervisor released the slot after verified cleanup')
    const nextId = (await next.json()).runId
    assert.equal((await post(`/runs/${nextId}/cancel`, {})).status, 202)
  } finally { await app.close() }
})
