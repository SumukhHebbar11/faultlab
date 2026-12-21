import { z } from 'zod'
import { digest, id, schemaVersion } from './common.ts'
import { canonicalDigest } from './scenario.ts'
import { executionErrorReasonSchema, faultCountsSchema, faultProofSchema,
  stepObservationSchema, supportsPass, verdictSchema } from './run.ts'
import { verdict, type Reason } from './verdict.ts'
import { validTiming } from './timing.ts'
import { parseBoundedJson, parsePortableScenario, projectIdSchema, type PortableScenario, type Wire } from './portable-scenario.ts'

export const chromiumVersion = '160.0.8195.19'
export const modeSchema = z.enum(['fault', 'baseline'])
export const redactText = () => '[redacted]'
export const indexId = (index: number) => String(index + 1)

const safeStep = stepObservationSchema.refine(row => {
  if (row.outcome !== 'passed' && row.outcome !== 'failed') return true
  if (row.expectation.kind === 'textEquals' && row.expectation.text !== redactText()) return false
  return ['visible', 'hidden', 'absent', redactText()].includes(row.observed)
})
const httpProof = faultProofSchema.refine(proof => proof.kind === 'httpError')
export const progressSchema = z.strictObject({
  matched: z.int().min(0).max(6),
  faults: z.array(httpProof).max(5),
  steps: z.array(safeStep).max(20),
  failure: executionErrorReasonSchema.optional(),
})
export type Progress = z.infer<typeof progressSchema>

const cleanupSchema = z.enum(['verified', 'unverified'])
export const browserSchema = z.enum([chromiumVersion, 'unavailable'])
const identitySchema = z.strictObject({ scenarioId: id, revisionId: id, digest, projectId: projectIdSchema }).readonly()
export const maxSupporting = 16
export const errorBodySchema = z.enum(['json', 'empty'])
const executionSchema = z.strictObject({
  endpoint: digest,
  supporting: z.array(digest).max(maxSupporting),
  errorBody: errorBodySchema,
  fixtureDigest: digest.nullable(),
}).refine(({ endpoint, supporting }) => supporting.every((path, i) =>
  path !== endpoint && (i === 0 || supporting[i - 1]! < path)))
type Execution = z.infer<typeof executionSchema>

// Bind the GET policy independently of the frontend build. No raw paths in reports.
export async function executionIdentity(projectId: string, mode: z.infer<typeof modeSchema>, execution: Execution) {
  return canonicalDigest({ policy: 'adapter-get-v2', projectId, mode, chromiumVersion, execution })
}

const common = {
  format: z.literal('faultlab-portable-result'),
  identity: identitySchema,
  buildDigest: digest,
  mode: modeSchema,
  browser: browserSchema,
  cleanup: cleanupSchema,
  faultCounts: faultCountsSchema,
  faults: progressSchema.shape.faults,
  steps: progressSchema.shape.steps,
  verdict: verdictSchema.nullable(),
  baseline: z.enum(['healthy', 'assertionFailed']).nullable(),
}
const withExecution = { ...common, execution: executionSchema, executionDigest: digest }
const currentSchema = z.strictObject({ ...withExecution, schemaVersion: z.literal(3) })
const resultSchema = z.discriminatedUnion('schemaVersion', [z.strictObject({ ...common, schemaVersion }),
  z.strictObject({ ...withExecution, schemaVersion: z.literal(2) }), currentSchema])
export type PortableResult = z.infer<typeof resultSchema>

function identity(scenario: PortableScenario) {
  const { scenarioId, revisionId, digest, contract: { projectId } } = scenario
  return { scenarioId, revisionId, digest, projectId }
}

function assessment(scenario: PortableScenario, steps: PortableResult['steps'], faults: PortableResult['faults'],
  matched: number, mode: PortableResult['mode'], failure?: Reason) {
  const contract = { ...scenario.contract, steps: scenario.contract.steps.map((step, index) => ({
    ...step, id: indexId(index),
  })) }
  const judged = verdict(contract, matched, faults, steps, failure, redactText)
  if (mode === 'fault' || judged.kind === 'EXECUTION_ERROR') return { verdict: judged, baseline: null } as const
  const failed = steps.some(step => step.outcome === 'failed' && step.required)
  return { verdict: null, baseline: failed ? 'assertionFailed' : 'healthy' } as const
}

export async function buildResult(scenario: PortableScenario, buildDigest: string, mode: PortableResult['mode'],
  execution: Execution, browser: PortableResult['browser'], cleanup: PortableResult['cleanup'], progress: Progress, failure?: Reason) {
  const { matched, faults } = progress
  const steps = [...progress.steps]
  for (let index = steps.length; index < scenario.contract.steps.length; index++) {
    steps.push({ stepId: indexId(index), outcome: 'notRun', reason: 'EXECUTION_STOPPED', at: steps.at(-1)?.at ?? 0 })
  }
  return currentSchema.parse({
    format: 'faultlab-portable-result', schemaVersion: 3, identity: identity(scenario), buildDigest, mode, browser, cleanup,
    execution, executionDigest: await executionIdentity(scenario.contract.projectId, mode, execution),
    faultCounts: { expected: scenario.contract.rule.expectedMatches, matched, confirmed: faults.length }, faults, steps,
    ...assessment(scenario, steps, faults, matched, mode, cleanup === 'unverified' ? 'CLEANUP_FAILED' : failure ?? progress.failure),
  })
}

// Validate reported observations even when an execution error takes precedence
// over the verdict derived from the fault and step data.
function consistentSteps(scenario: PortableScenario, steps: PortableResult['steps'], executionError: boolean) {
  if (steps.length !== scenario.contract.steps.length) return false
  let previous = 0
  let requiredFailed = false
  let stopped = false
  for (const [index, row] of steps.entries()) {
    const step = scenario.contract.steps[index]!
    if (row.stepId !== indexId(index) || row.at < previous) return false
    previous = row.at
    if (row.outcome === 'notRun') {
      if (row.reason === 'EARLIER_ASSERTION_FAILED') {
        if (!requiredFailed || stopped) return false
      } else {
        if (!executionError) return false
        stopped = true
      }
      continue
    }
    if (stopped || requiredFailed) return false
    if (row.outcome === 'error') {
      if (!executionError) return false
      stopped = true
    } else if (row.outcome === 'actionCompleted') {
      if (row.action !== step.kind) return false
    } else {
      if (!('required' in step) || row.required !== step.required || row.expectation.kind !== step.kind ||
          !supportsPass(row) || (row.observed === redactText() && step.kind !== 'textEquals')) return false
      requiredFailed = row.outcome === 'failed' && row.required
    }
  }
  return true
}

// V1/V2 recorded only step completion. Validate their original claims without
// making up sample times or promoting them to the current verdict policy.
function legacyOutcome(report: PortableResult) {
  const { expected, matched, confirmed } = report.faultCounts
  if (report.steps.some(row => 'expectation' in row && row.sampleAt !== undefined)) return false
  if (report.verdict?.kind === 'EXECUTION_ERROR') return report.baseline === null
  if (matched !== confirmed || matched > expected) return false
  const failed = report.steps.some(row => row.outcome === 'failed' && row.required)
  if (report.mode === 'baseline') return !report.verdict && report.baseline === (failed ? 'assertionFailed' : 'healthy')
  return report.baseline === null && (matched < expected
    ? report.verdict?.kind === 'INCONCLUSIVE' && report.verdict.reason === 'MISSING_FAULT'
    : report.verdict?.kind === (failed ? 'FAILED' : 'PASSED'))
}

export async function parsePortableResult(wire: Wire, scenarioWire: Wire, expectedExecutionDigest?: string): Promise<PortableResult> {
  const scenario = await parsePortableScenario(scenarioWire)
  const parsed = resultSchema.safeParse(parseBoundedJson(wire, 'result'))
  if (!parsed.success) throw new Error('Invalid portable result: unsupported version or schema.')
  const report = parsed.data
  const expected = identity(scenario)
  if (Object.keys(expected).some(key => {
    const field = key as keyof typeof expected
    return report.identity[field] !== expected[field]
  })) throw new Error('Portable result identity does not match the supplied scenario.')
  const { matched, confirmed, expected: count } = report.faultCounts
  if (report.schemaVersion !== 1) {
    const actual = await executionIdentity(expected.projectId, report.mode, report.execution)
    if (actual !== report.executionDigest || (expectedExecutionDigest !== undefined && actual !== expectedExecutionDigest) ||
        (matched > 0 && report.execution.endpoint !== await canonicalDigest(scenario.contract.rule.pathname))) {
      throw new Error('Portable result execution identity does not match.')
    }
  } else if (expectedExecutionDigest !== undefined) {
    throw new Error('Legacy result has no execution identity.')
  }
  const reason = report.verdict?.kind === 'EXECUTION_ERROR' ? report.verdict.reason : undefined
  const agrees = () => {
    if (report.schemaVersion !== 3) return legacyOutcome(report)
    const computed = assessment(scenario, report.steps, report.faults, matched, report.mode, reason)
    return validTiming(report.steps) && JSON.stringify(computed.verdict) === JSON.stringify(report.verdict)
      && computed.baseline === report.baseline
  }
  if (count !== scenario.contract.rule.expectedMatches || matched > count + 1 || confirmed !== report.faults.length ||
      !consistentSteps(scenario, report.steps, reason !== undefined) ||
      (report.mode === 'baseline' && matched !== 0) ||
      (reason === 'EXTRA_MATCHES' && matched <= count) ||
      (reason === 'FAULT_PROOF_FAILED' && confirmed >= Math.min(matched, count)) ||
      new Set(report.faults.map(proof => proof.match)).size !== confirmed ||
      report.faults.some(proof => proof.match > matched || proof.kind !== 'httpError' || proof.status !== scenario.contract.fault.status) ||
      (report.cleanup === 'unverified') !== (reason === 'CLEANUP_FAILED') ||
      (report.browser === 'unavailable' && !reason) ||
      !agrees()) {
    throw new Error('Invalid portable result: observations and outcome do not agree.')
  }
  return report
}
