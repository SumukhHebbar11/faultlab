import { describe, expect, it } from 'vitest'
import { evidenceSchema, runEventSchema, runManifestSchema, verdictSchema } from './run.ts'
import {
  endpointRuleSchema,
  faultSchema,
  parseVerifiedRevision,
  revisionDigest,
  scenarioContractSchema,
  scenarioRevisionSchema,
  scenarioSchema,
  stepSchema,
} from './scenario.ts'
import { settingsSchema } from './settings.ts'

const scenarioId = '4cac450c-a38d-426a-9c80-21d8eadb162a'
const revisionId = '724a7e18-36fe-41e8-8151-7d6258d04b9e'
const runId = 'e42fb703-ce91-4c21-9a6a-9d43eac4a845'
const date = '2026-12-17T10:00:00.000Z'
const button = { kind: 'role', role: 'button', name: 'Retry' }
const assertion = { id: 'check', kind: 'visible', locator: { kind: 'testId', value: 'fallback' } }
const click = { id: 'retry', kind: 'click', locator: button }
const contract = {
  title: 'Verify service fallback',
  target: { kind: 'demo' },
  entryPath: '/',
  rule: { method: 'GET', pathname: '/api/items' },
  fault: { kind: 'httpError', status: 503 },
  steps: [click, assertion],
}

describe('scenario configuration', () => {
  it('applies the planned defaults without changing step order', () => {
    const data = scenarioContractSchema.parse(contract)
    expect(data.rule.expectedMatches).toBe(1)
    expect(data.steps.map((step) => step.id)).toEqual(['retry', 'check'])
    expect(data.steps[1]).toMatchObject({ timeoutMs: 3000, required: true })
  })

  it('preserves encoded separators and exact GET paths; disallows URL or pattern inputs', () => {
    expect(endpointRuleSchema.parse({ method: 'GET', pathname: '/API/a%2Fb/' }).pathname).toBe('/API/a%2Fb/')
    for (const pathname of ['https://example.invalid/a', '//example.invalid/a', '/a?key=b', '/a#b', '/a/../b', '/a/%2e/b', '/a\\b', '/a/*', '/a/%', '/' + 'b'.repeat(512)]) {
      expect(endpointRuleSchema.safeParse({ method: 'GET', pathname }).success).toBe(false)
    }
    for (const method of ['HEAD', 'POST', 'get']) {
      expect(endpointRuleSchema.safeParse({ method, pathname: '/a' }).success).toBe(false)
    }
    for (const expectedMatches of [0, 6, 1.5]) {
      expect(endpointRuleSchema.safeParse({ method: 'GET', pathname: '/a', expectedMatches }).success).toBe(false)
    }
  })

  it('rejects external and loopback user targets, and variant fields in revisions', () => {
    for (const target of [
      { kind: 'local', origin: 'http://127.0.0.1:7123' },
      { kind: 'demo', origin: 'https://example.invalid' },
      { kind: 'demo', variant: 'broken' },
    ]) expect(scenarioContractSchema.safeParse({ ...contract, target }).success).toBe(false)
    expect(scenarioContractSchema.safeParse({ ...contract, entryPath: '//example.invalid' }).success).toBe(false)
  })

  it('allows only the four bounded faults and preserves malformed JSON override text', () => {
    for (const fault of [
      { kind: 'httpError', status: 503 },
      { kind: 'responseDelay', ms: 5000 },
      { kind: 'abort' },
      { kind: 'override', contentType: 'application/json', body: '{broken' },
    ]) expect(faultSchema.parse(fault)).toEqual(fault)
    expect(faultSchema.safeParse({ kind: 'override', contentType: 'text/plain', body: 'é'.repeat(8192) }).success).toBe(true)
    for (const fault of [
      { kind: 'httpError', status: 418 }, { kind: 'responseDelay', ms: 99 }, { kind: 'responseDelay', ms: 5001 },
      { kind: 'abort', code: 'custom' }, { kind: 'override', contentType: 'text/html', body: '' },
      { kind: 'override', contentType: 'text/plain', body: 'é'.repeat(8193) },
    ]) expect(faultSchema.safeParse(fault).success).toBe(false)
  })

  it('rejects unsupported actions, locators and bounds; requires unique IDs and a required assertion', () => {
    for (const step of [
      { id: 'x', kind: 'evaluate', code: '1' },
      { ...click, locator: { kind: 'css', value: '#retry' } },
      { ...click, force: true },
      { ...click, locator: { ...button, name: 'x'.repeat(121) } },
      { ...click, kind: 'fill', locator: { ...button, role: 'textbox' }, value: 'a'.repeat(513) },
      { ...click, kind: 'fill', locator: { ...button, role: 'textbox' }, value: 'sample', credentialField: true },
      { ...assertion, timeoutMs: 8001 },
      { ...assertion, kind: 'textEquals', expected: 'x'.repeat(513) },
    ]) expect(stepSchema.safeParse(step).success).toBe(false)
    expect(stepSchema.parse({ ...assertion, kind: 'notVisible', timeoutMs: 100 })).toMatchObject({ required: true })
    expect(stepSchema.parse({ ...assertion, kind: 'textEquals', expected: '  Too   slow ' })).toMatchObject({ expected: 'Too slow' })
    expect(stepSchema.parse({ ...click, kind: 'fill', locator: { ...button, role: 'textbox' }, value: 'sample' })).toMatchObject({ value: 'sample' })
    for (const steps of [[], [click], [{ ...assertion, required: false }], [assertion, assertion], Array.from({ length: 21 }, (_, id) => ({ ...assertion, id: `step-${id}` }))]) {
      expect(scenarioContractSchema.safeParse({ ...contract, steps }).success).toBe(false)
    }
  })
})

describe('versioned documents', () => {
  it('hashes canonical validated bytes regardless of key order, but keeps step order', async () => {
    const digest = await revisionDigest(contract)
    expect(digest).toMatch(/^[a-f0-9]{64}$/)
    expect(await revisionDigest({ ...contract, rule: { expectedMatches: 1, pathname: '/api/items', method: 'GET' } })).toBe(digest)
    expect(await revisionDigest({ ...contract, steps: [assertion, click] })).not.toBe(digest)
    const revision = scenarioRevisionSchema.parse({ schemaVersion: 1, scenarioId, revisionId, parentRevisionId: null, createdAt: date, digest, contract })
    expect(Object.isFrozen(revision.contract.steps)).toBe(true)
    expect(Object.isFrozen(revision.contract.steps[0]?.locator)).toBe(true)
    expect(scenarioSchema.parse({ schemaVersion: 1, scenarioId, currentRevisionId: revisionId })).toMatchObject({ scenarioId, currentRevisionId: revisionId })
    expect(scenarioRevisionSchema.safeParse({ ...revision, parentRevisionId: revisionId }).success).toBe(false)
  })

  it('rejects unknown versions with an explicit diagnostic and no coercion', () => {
    for (const schema of [scenarioSchema, scenarioRevisionSchema, runManifestSchema, evidenceSchema, settingsSchema, runEventSchema]) {
      for (const schemaVersion of [2, '1', undefined]) {
        const parsed = schema.safeParse({ schemaVersion })
        expect(parsed.error?.issues).toEqual(expect.arrayContaining([expect.objectContaining({
          path: ['schemaVersion'], message: expect.stringMatching(/schema version/i),
        })]))
      }
    }
  })

  it('rejects a revision whose contents no longer match its stored digest', async () => {
    const digest = await revisionDigest(contract)
    const revision = { schemaVersion: 1, scenarioId, revisionId, parentRevisionId: null, createdAt: date, digest, contract }
    await expect(parseVerifiedRevision(revision)).resolves.toMatchObject({ revisionId, digest })
    await expect(parseVerifiedRevision({ ...revision, contract: { ...contract, title: 'Edited in place' } }))
      .rejects.toThrow(/revision digest does not match/i)
  })
})

const staged = {
  schemaVersion: 1, runId, revisionId, revisionDigest: 'a'.repeat(64),
  target: { kind: 'demo', variant: 'broken' }, buildLabel: 'Before',
  versions: { runner: '0.1.0', browser: '160.0.8195.19' },
  viewport: { width: 1280, height: 800 },
  timeouts: { launchMs: 10000, navigationMs: 10000, actionMs: 3000, runMs: 60000, cleanupMs: 5000 },
  capture: { screenshot: true, console: true },
  faultCounts: { expected: 1, matched: 0, confirmed: 0 },
  acceptedAt: date, phase: 'running', cancelRequested: true,
}
const evidence = { schemaVersion: 1, runId, network: [], console: [], steps: [], faults: [], screenshot: null, warnings: [], truncated: { network: false, console: false } }

describe('run snapshots and evidence', () => {
  it('binds a screenshot to the final executed step, not an earlier action or a skipped suffix', () => {
    const load = { stepId: 'load', outcome: 'actionCompleted', action: 'click', at: 1 }
    const failure = { stepId: 'check', outcome: 'failed', required: true, at: 2,
      expectation: { kind: 'visible' }, observed: 'absent' }
    const skipped = { stepId: 'skip', outcome: 'notRun', reason: 'EARLIER_ASSERTION_FAILED', at: 3 }
    const base = { evidenceId: revisionId, contentType: 'image/png', bytes: 100 }
    const shot = { ...base, checkpoint: 'requiredFailure', stepId: 'check', checkpointAt: 2, startedAt: 4, finishedAt: 5 }
    const valid = (screenshot: object) => evidenceSchema.safeParse({ ...evidence, steps: [load, failure, skipped], screenshot }).success
    expect(valid(base)).toBe(true) // v1 descriptor with no attributed checkpoint
    expect(valid(shot)).toBe(true)
    expect(valid({ ...shot, checkpoint: 'lastStep', stepId: 'load', checkpointAt: 1 })).toBe(false)
    expect(valid({ ...shot, checkpoint: 'lastStep', stepId: 'skip', checkpointAt: 3 })).toBe(false)
    expect(valid({ ...shot, checkpoint: 'lastStep' })).toBe(false)
  })

  it('keeps cancellation a lifecycle action and requires a terminal verdict', () => {
    expect(runManifestSchema.parse(staged).phase).toBe('running')
    expect(runManifestSchema.safeParse({ ...staged, verdict: { kind: 'PASSED' } }).success).toBe(false)
    const { cancelRequested: _cancel, ...shared } = staged
    const finished = { ...shared, phase: 'finished', finishedAt: date }
    expect(runManifestSchema.safeParse(finished).success).toBe(false)
    expect(runManifestSchema.parse({ ...finished, verdict: { kind: 'EXECUTION_ERROR', reason: 'CANCELLED' } }).phase).toBe('finished')
    expect(runManifestSchema.safeParse({ ...finished, verdict: { kind: 'PASSED' } }).success).toBe(false)
    expect(runManifestSchema.safeParse({ ...finished, verdict: { kind: 'INCONCLUSIVE', reason: 'MISSING_FAULT' } }).success).toBe(true)
    expect(runManifestSchema.safeParse({ ...finished, faultCounts: { expected: 1, matched: 2, confirmed: 1 }, verdict: { kind: 'PASSED' } }).success).toBe(false)
    expect(verdictSchema.safeParse({ kind: 'CANCELLED' }).success).toBe(false)
    expect(verdictSchema.safeParse({ kind: 'PASSED', reason: 'MISSING_FAULT' }).success).toBe(false)
    expect(verdictSchema.safeParse({ kind: 'INCONCLUSIVE', reason: 'MISSING_FAULT' }).success).toBe(true)
    expect(runEventSchema.safeParse({ schemaVersion: 1, runId, seq: 0, at: 150, type: 'terminal', data: finished }).success).toBe(false)
  })

  it('never conflates HTTP responses with transport failures or accepts raw network data', () => {
    const request = { at: 0, role: 'topFrame', resourceType: 'fetch', path: { kind: 'matched', pathname: '/api/items' }, method: 'GET' }
    const http = { ...request, outcome: 'http', status: 503 }
    const transport = { ...request, outcome: 'transport', failure: 'aborted' }
    expect(evidenceSchema.parse({ ...evidence, network: [http, transport] }).network).toHaveLength(2)
    for (const row of [
      { ...transport, status: 503 }, { ...http, headers: {} }, { ...http, body: 'not stored' },
      { ...http, path: { kind: 'matched', pathname: '/api/items?q=1' } },
      { ...http, path: { kind: 'masked', pathname: '/private' } },
    ]) expect(evidenceSchema.safeParse({ ...evidence, network: [row] }).success).toBe(false)
    expect(evidenceSchema.safeParse({ ...evidence, console: Array(101).fill({ at: 0, level: 'warning', message: 'test' }) }).success).toBe(false)
    expect(evidenceSchema.safeParse({ ...evidence, network: Array(201).fill(http) }).success).toBe(false)
    expect(evidenceSchema.safeParse({ ...evidence, screenshot: { evidenceId: revisionId, bytes: 5 * 1024 ** 2 + 1, contentType: 'image/png' } }).success).toBe(false)
    expect(evidenceSchema.safeParse({ ...evidence, faults: [{ kind: 'responseDelay', match: 1, readyAt: 100, releasedAt: 120, durationMs: 100, status: 200 }] }).success).toBe(false)
  })

  it('sets bounded demo settings without exposing a target policy switch', () => {
    expect(settingsSchema.parse({ schemaVersion: 1 })).toMatchObject({
      viewport: 'desktop', capture: { screenshot: true, console: true },
      retention: { days: 30, runs: 50, bytes: 250 * 1024 ** 2 },
    })
    expect(settingsSchema.safeParse({ schemaVersion: 1, allowUserTargets: true }).success).toBe(false)
  })
})
