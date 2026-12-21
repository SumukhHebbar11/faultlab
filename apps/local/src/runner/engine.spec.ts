import { expect, it } from 'vitest'
import { scenarioContractSchema } from '../../../../packages/contracts/src/scenario.ts'
import type { FaultProof, StepObservation } from '../../../../packages/contracts/src/run.ts'
import { matches } from './matcher.ts'
import { verdict } from './verdict.ts'
import { emptyEvidence } from './protocol.ts'
import { recordNetwork } from './traffic.ts'
import { evidenceSchema } from '../../../../packages/contracts/src/run.ts'

const contract = scenarioContractSchema.parse({
  title: 'Control', target: { kind: 'demo' }, entryPath: '/',
  rule: { method: 'GET', pathname: '/data' }, fault: { kind: 'httpError', status: 503 },
  steps: [{ id: 'check', kind: 'visible', locator: { kind: 'testId', value: 'result' } }],
})
const origin = 'http://127.0.0.1:3900'
const request = { url: origin + '/data?ignored=1', method: 'GET', mainFrame: true, resourceType: 'fetch' }

it('matches only top-frame same-origin exact GET fetch/XHR; ignores only the query', () => {
  expect(matches(contract.rule, origin, request)).toBe(true)
  expect(matches(contract.rule, origin, { ...request, resourceType: 'xhr' })).toBe(true)
  for (const patch of [
    { method: 'POST' }, { method: 'HEAD' }, { resourceType: 'document' }, { mainFrame: false },
    { url: origin + '1/data' }, ...['/Data', '/data/', '/data%2F', '/dataX', '/a/../data', '/data#x'].map(path => ({ url: origin + path }))
  ]) expect(matches(contract.rule, origin, { ...request, ...patch })).toBe(false)
})

const proof: FaultProof = { kind: 'httpError', match: 1, status: 503, at: 1, responseAt: 2, finishedAt: 3 }
const pass: StepObservation = { outcome: 'passed', stepId: 'check', sampleAt: 3.5, at: 4, required: true,
  expectation: { kind: 'visible' }, observed: 'visible' }
const fail = { ...pass, outcome: 'failed' } as const
const skipped = { outcome: 'notRun', stepId: 'check', at: 5, reason: 'EXECUTION_STOPPED' } as const

it('caps network rows and warns once without dropping separately indexed proof', () => {
  const evidence = emptyEvidence(crypto.randomUUID())
  evidence.faults.push(proof)
  for (let at = 0; at < 250; at++) recordNetwork(evidence, {
    at, role: 'topFrame', method: 'GET', path: { kind: 'masked' }, resourceType: 'fetch', outcome: 'http', status: 200
  })
  expect(evidenceSchema.parse(evidence).network).toHaveLength(200)
  expect(evidence.truncated.network).toBe(true)
  expect(evidence.warnings).toEqual(['NETWORK_TRUNCATED'])
  expect(evidence.faults).toEqual([proof])
})

it('requires an exact proof and every required assertion', () => {
  expect(verdict(contract, 1, [proof], [pass])).toEqual({ kind: 'PASSED' })
  expect(verdict(contract, 1, [proof], [fail])).toEqual({ kind: 'FAILED', reason: 'ASSERTION_FAILED' })
  for (const steps of [[], [skipped], [{ ...pass, required: false }], [{ ...pass, stepId: 'different' }]]) {
    expect(verdict(contract, 1, [proof], steps)).toMatchObject({ kind: 'EXECUTION_ERROR' })
  }
})

it('refuses an assertion observation for a different expectation', () => {
  const target = scenarioContractSchema.parse({ ...contract, steps: [{ ...contract.steps[0], kind: 'textEquals', expected: 'Try again' }] })
  const wrong = { ...pass, expectation: { kind: 'textEquals', text: 'Store' } } as const
  expect(verdict(target, 1, [proof], [wrong])).toMatchObject({ reason: 'CRITICAL_EVIDENCE_FAILED' })
})

it('never accepts a pass that contradicts its own observed state', () => {
  for (const [kind, observed] of [['visible', 'absent'], ['notVisible', 'visible'], ['textEquals', 'Load']] as const) {
    const fields = kind === 'textEquals' ? { expected: 'Try again' } : {}
    const target = scenarioContractSchema.parse({ ...contract, steps: [{ ...contract.steps[0], kind, ...fields }] })
    const expectation = kind === 'textEquals' ? { kind, text: 'Try again' } : { kind }
    expect(verdict(target, 1, [proof], [{ ...pass, expectation, observed }]))
      .toEqual({ kind: 'EXECUTION_ERROR', reason: 'CRITICAL_EVIDENCE_FAILED' })
  }
})

it('errors outrank short counts, which outrank behaviour', () => {
  for (const step of [pass, fail]) {
    expect(verdict(contract, 0, [], [step])).toEqual({ kind: 'INCONCLUSIVE', reason: 'MISSING_FAULT' })
    expect(verdict(contract, 1, [], [step])).toEqual({ kind: 'EXECUTION_ERROR', reason: 'FAULT_PROOF_FAILED' })
    expect(verdict(contract, 2, [proof], [step])).toMatchObject({ reason: 'EXTRA_MATCHES' })
    for (const reason of ['DEADLINE', 'CANCELLED', 'RUNNER_CRASH', 'CLEANUP_FAILED', 'POLICY_DENIED'] as const) {
      expect(verdict(contract, 0, [], [step], reason)).toEqual({ kind: 'EXECUTION_ERROR', reason })
    }
  }
  expect(verdict(contract, 0, [], [skipped])).toMatchObject({ reason: 'REQUIRED_STEP_NOT_RUN' })
  expect(verdict(contract, 0, [], [{ stepId: 'check', outcome: 'error', at: 3, reason: 'SELECTOR_AMBIGUOUS' }]))
    .toMatchObject({ reason: 'SELECTOR_AMBIGUOUS' })
})

it('rejects forged, duplicate, out-of-order timing and wrong-mode proofs', () => {
  const two = { ...contract, rule: { ...contract.rule, expectedMatches: 2 } }
  expect(verdict(two, 1, [proof], [pass])).toMatchObject({ kind: 'INCONCLUSIVE' })
  expect(verdict(two, 2, [proof, proof], [pass])).toMatchObject({ reason: 'FAULT_PROOF_FAILED' })
  for (const bad of [{ ...proof, status: 500 }, { ...proof, match: 2 }, { ...proof, finishedAt: 1 },
    { kind: 'abort', match: 1, at: 0, failure: 'aborted', failedAt: 1 }] as const) {
    expect(verdict(contract, 1, [bad], [pass])).toMatchObject({ reason: 'FAULT_PROOF_FAILED' })
  }
})

it('allows optional misses but only explains skipped suffixes by a required failure', () => {
  const next = { ...pass, stepId: 'next', sampleAt: 4.5, at: 5 }
  const both = scenarioContractSchema.parse({ ...contract, steps: [contract.steps[0], { ...contract.steps[0], id: 'next' }] })
  expect(verdict(both, 1, [proof], [fail, { ...skipped, stepId: 'next', reason: 'EARLIER_ASSERTION_FAILED' }]))
    .toMatchObject({ kind: 'FAILED' })
  const optional = scenarioContractSchema.parse({ ...both, steps: [{ ...contract.steps[0], required: false }, both.steps[1]] })
  expect(verdict(optional, 1, [proof], [{ ...fail, required: false }, next])).toEqual({ kind: 'PASSED' })
})

it('requires a positive required sample strictly after the last terminal event, not just a late step return', () => {
  const inconclusive = { kind: 'INCONCLUSIVE', reason: 'NO_POST_FAULT_ASSERTION' }
  for (const sampleAt of [0, 1, 2.9, 3]) {
    expect(verdict(contract, 1, [proof], [{ ...pass, sampleAt }])).toEqual(inconclusive)
  }
  const both = scenarioContractSchema.parse({ ...contract, steps: [
    contract.steps[0], { ...contract.steps[0], id: 'other', required: false },
  ] })
  const early = { ...pass, sampleAt: 0, at: 0.5 }
  expect(verdict(both, 1, [proof], [early, { ...pass, stepId: 'other', required: false }])).toEqual(inconclusive)
  const negative = scenarioContractSchema.parse({ ...contract, steps: [{ ...contract.steps[0], kind: 'notVisible' }] })
  expect(verdict(negative, 1, [proof], [{ ...pass, expectation: { kind: 'notVisible' }, observed: 'absent' }])).toEqual(inconclusive)
  const two = { ...contract, rule: { ...contract.rule, expectedMatches: 2 } }
  const late = { ...proof, finishedAt: 5 }
  expect(verdict(two, 2, [late, { ...proof, match: 2 }], [pass])).toEqual(inconclusive)
  expect(verdict(two, 2, [late, { ...proof, match: 2 }], [{ ...pass, sampleAt: 6, at: 7 }])).toEqual({ kind: 'PASSED' })
})

it('rejects absent, reversed, non-finite and overlapping sample times', () => {
  for (const sampleAt of [undefined, -1, 5, NaN, Infinity]) {
    expect(verdict(contract, 1, [proof], [{ ...pass, sampleAt }])).toMatchObject({ reason: 'CRITICAL_EVIDENCE_FAILED' })
  }
  const both = scenarioContractSchema.parse({ ...contract, steps: [contract.steps[0], { ...contract.steps[0], id: 'next' }] })
  expect(verdict(both, 1, [proof], [pass, { ...pass, stepId: 'next', at: 6 }])).toMatchObject({ reason: 'CRITICAL_EVIDENCE_FAILED' })
})

it('allows a precondition and progress during a hold, but requires a check after browser completion', () => {
  const delayed = scenarioContractSchema.parse({ ...contract, fault: { kind: 'responseDelay', ms: 100 } })
  const hold = { kind: 'responseDelay', match: 1, at: 10, readyAt: 11, releasedAt: 111,
    responseAt: 112, finishedAt: 120, durationMs: 100, status: 200 } as const
  const progress = { ...pass, sampleAt: 25, at: 30 }
  for (const row of [progress, { ...pass, sampleAt: 113, at: 121 }]) {
    expect(verdict(delayed, 1, [hold], [row])).toMatchObject({ reason: 'NO_POST_FAULT_ASSERTION' })
  }
  const combined = scenarioContractSchema.parse({ ...delayed,
    steps: ['pre', 'check', 'done'].map(id => ({ ...contract.steps[0], id })) })
  const rows = [{ ...pass, stepId: 'pre' }, progress, { ...pass, stepId: 'done', sampleAt: 122, at: 126 }]
  expect(verdict(combined, 1, [hold], rows)).toEqual({ kind: 'PASSED' })
})
