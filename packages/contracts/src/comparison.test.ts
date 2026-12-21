import { describe, expect, it } from 'vitest'
import { runReportSchema } from './api.ts'
import { compareRuns, comparisonSchema } from './comparison.ts'
import type { Verdict } from './run.ts'

const leftId = '00000000-0000-4000-8000-000000000001'
const rightId = '00000000-0000-4000-8000-000000000002'
const revisionId = '00000000-0000-4000-8000-000000000003'
const at = '2026-12-17T12:00:00.000Z'
const passed = { kind: 'PASSED' } as const
const failed = { kind: 'FAILED', reason: 'ASSERTION_FAILED' } as const
const missing = { kind: 'INCONCLUSIVE', reason: 'MISSING_FAULT' } as const

function report(runId: string, kind: Verdict, overrides: object = {}) {
  const confirmed = kind.kind === 'INCONCLUSIVE' ? 0 : 1
  const steps = [{ id: 'recovery', kind: 'visible', required: true }]
  const observations = [{ stepId: 'recovery', sampleAt: 18, at: 20, outcome: kind.kind === 'FAILED' ? 'failed' : 'passed',
    required: true, expectation: { kind: 'visible' }, observed: kind.kind === 'FAILED' ? 'absent' : 'visible' }]
  const faults = confirmed ? [{ kind: 'httpError', match: 1, at: 10, responseAt: 12, finishedAt: 14, status: 503 }] : []
  return runReportSchema.parse({
    run: { cursor: 1, events: [], steps, observations, faults, cleanup: 'verified', title: 'Control', pathname: '/data',
      manifest: {
        phase: 'finished', schemaVersion: 1, runId, revisionId, revisionDigest: 'a'.repeat(64), verdict: kind,
        versions: { browser: '160.0.8195.19', runner: 'm7-temporal' }, target: { kind: 'demo', variant: runId === leftId ? 'broken' : 'fixed' },
        buildLabel: 'fixture', viewport: { width: 1280, height: 800 }, environment: { platform: 'win32', release: 'Windows test', arch: 'x64', node: 'v24.18.0' },
        capture: { screenshot: true, console: true }, acceptedAt: at, finishedAt: at,
        timeouts: { launchMs: 10000, navigationMs: 10000, actionMs: 3000, runMs: 60000, cleanupMs: 5000 },
        faultCounts: { expected: 1, matched: confirmed, confirmed }, ...overrides,
      },
    },
    evidence: { schemaVersion: 1, runId, network: [], console: [], steps: observations, faults,
      screenshot: null, warnings: [], truncated: { network: false, console: false } },
  })
}

describe('same-revision verification', () => {
  it('does not verify a setup failure against a passing outcome or accept a forged comparison', () => {
    const before = report(leftId, failed)
    const after = report(rightId, passed)
    for (const row of [...before.run.observations, ...before.evidence.steps]) {
      if ('expectation' in row) { row.sampleAt = 2; row.at = 3 }
    }
    const comparison = compareRuns(before, after)
    expect(comparison.result.issues).toContain('TIMING')
    expect(comparisonSchema.safeParse(comparison).success).toBe(true)
    comparison.result.outcome = 'fixVerified'
    expect(comparisonSchema.safeParse(comparison).success).toBe(false)
  })
  it('reads legacy passes without verifying them and rejects current passes with ambiguous timing', () => {
    const before = report(leftId, failed)
    const after = report(rightId, passed)
    for (const side of [before, after]) {
      side.run.manifest.versions.runner = 'm7'
      for (const row of [...side.run.observations, ...side.evidence.steps]) {
        if ('expectation' in row) delete row.sampleAt
      }
      expect(runReportSchema.safeParse(side).success).toBe(true)
    }
    expect(compareRuns(before, after).result.outcome).toBe('inconclusive')
    const current = report(rightId, passed)
    for (const row of [...current.run.observations, ...current.evidence.steps]) {
      if ('expectation' in row) row.sampleAt = 14
    }
    expect(runReportSchema.safeParse(current).success).toBe(false)
    expect(compareRuns(report(leftId, failed), current).result.outcome).toBe('inconclusive')
  })
  it('rejects contradictory observations, missing snapshot copies and misnumbered proof', () => {
    for (const change of ['contradiction', 'copy', 'missing proof', 'index', 'required'] as const) {
      const baseline = report(leftId, failed)
      const candidate = report(rightId, passed)
      const { run, evidence } = candidate
      const row = evidence.steps[0]!
      if (row.outcome !== 'passed') throw new Error('Expected a passing control')
      if (change === 'contradiction') row.observed = 'absent'
      if (change === 'required') row.required = false
      run.observations = change === 'copy' ? [] : [row]
      if (change === 'missing proof') run.faults = []
      if (change === 'index') {
        baseline.evidence.faults[0]!.match = baseline.run.faults[0]!.match = 2
        evidence.faults[0]!.match = run.faults[0]!.match = 2
      }
      expect(runReportSchema.safeParse(candidate).success, change).toBe(false)
      expect(compareRuns(baseline, candidate).result.outcome, change).toBe('inconclusive')
    }
  })

  it('does not call an outcome flip on the same fixture a verified change, regardless of label', () => {
    const a = report(leftId, failed)
    const b = report(rightId, passed, { target: { kind: 'demo', variant: 'broken' }, buildLabel: 'new label' })
    for (const result of [compareRuns(a, b).result, compareRuns(b, a).result]) {
      expect(result.outcome).toBe('inconclusive')
      expect(result.issues).toContain('UNCHANGED_VARIANT')
    }
    expect(compareRuns(a, report(rightId, failed, { target: a.run.manifest.target })).result.outcome).toBe('bothFailed')
  })

  it.each([
    [failed, passed, 'fixVerified'], [passed, failed, 'regression'],
    [passed, passed, 'bothPassed'], [failed, failed, 'bothFailed'],
  ] as const)('compares %j to %j as %s', (before, after, outcome) => {
    expect(compareRuns(report(leftId, before), report(rightId, after)).result.outcome).toBe(outcome)
  })

  it.each([
    ['REVISION', { revisionId: leftId }], ['REVISION', { revisionDigest: 'b'.repeat(64) }],
    ['VIEWPORT', { viewport: { width: 800, height: 800 } }],
    ['TIMEOUTS', { timeouts: { launchMs: 10000, navigationMs: 10000, actionMs: 2800, runMs: 60000, cleanupMs: 5000 } }],
    ['CAPTURE', { capture: { screenshot: false, console: true } }],
    ['ENVIRONMENT', { environment: undefined }], ['BROWSER', { versions: { browser: 'unavailable', runner: 'm7-temporal' } }],
  ])('rejects changed conditions: %s', (issue, overrides) => {
    const { result } = compareRuns(report(leftId, failed), report(rightId, passed, overrides))
    expect(result.outcome).toBe('inconclusive')
    expect(result.issues).toContain(issue)
    if (issue === 'REVISION') expect(result.assertions).toEqual([])
  })

  it('cannot verify a fix if fault proof is absent or a required outcome is unsupported', () => {
    const baseline = report(leftId, failed)
    expect(compareRuns(baseline, report(rightId, missing)).result.issues).toEqual(['FAULTS', 'VERDICTS'])
    const unsupported = report(rightId, passed)
    unsupported.evidence.steps = []
    expect(compareRuns(baseline, unsupported).result).toMatchObject({ outcome: 'inconclusive', issues: ['ASSERTIONS'] })
    expect(compareRuns(baseline, baseline).result.issues).toContain('SAME_RUN')
  })
})
