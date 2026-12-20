import { z } from 'zod'
import { digest, id, schemaVersion, versioned } from '../../packages/contracts/src/common.ts'
import { executionErrorReasonSchema, faultCountsSchema, faultProofSchema,
  stepObservationSchema, verdictSchema } from '../../packages/contracts/src/run.ts'
import { verdict, type Reason } from '../local/src/runner/verdict.ts'
import { parseBoundedJson, parsePortableScenario, projectIdSchema, type PortableScenario, type Wire } from './portable.ts'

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
const resultSchema = versioned(z.strictObject({
  format: z.literal('faultlab-portable-result'),
  schemaVersion,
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
}))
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

export function buildResult(scenario: PortableScenario, buildDigest: string, mode: PortableResult['mode'],
  browser: PortableResult['browser'], cleanup: PortableResult['cleanup'], progress: Progress, failure?: Reason): PortableResult {
  const { matched, faults } = progress
  const steps = [...progress.steps]
  for (let index = steps.length; index < scenario.contract.steps.length; index++) {
    steps.push({ stepId: indexId(index), outcome: 'notRun', reason: 'EXECUTION_STOPPED', at: steps.at(-1)?.at ?? 0 })
  }
  return resultSchema.parse({
    format: 'faultlab-portable-result', schemaVersion: 1, identity: identity(scenario), buildDigest, mode, browser, cleanup,
    faultCounts: { expected: scenario.contract.rule.expectedMatches, matched, confirmed: faults.length }, faults, steps,
    ...assessment(scenario, steps, faults, matched, mode, cleanup === 'unverified' ? 'CLEANUP_FAILED' : failure ?? progress.failure),
  })
}

export async function parsePortableResult(wire: Wire, scenarioWire: Wire): Promise<PortableResult> {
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
  const reason = report.verdict?.kind === 'EXECUTION_ERROR' ? report.verdict.reason : undefined
  const computed = assessment(scenario, report.steps, report.faults, matched, report.mode, reason)
  if (count !== scenario.contract.rule.expectedMatches || matched > count + 1 || confirmed !== report.faults.length ||
      report.steps.length !== scenario.contract.steps.length ||
      report.steps.some((step, i) => step.stepId !== indexId(i)) ||
      (report.mode === 'baseline' && matched !== 0) ||
      new Set(report.faults.map(proof => proof.match)).size !== confirmed ||
      report.faults.some(proof => proof.match > matched || proof.kind !== 'httpError' || proof.status !== scenario.contract.fault.status) ||
      (report.cleanup === 'unverified') !== (reason === 'CLEANUP_FAILED') ||
      (report.browser === 'unavailable' && !reason) ||
      computed.verdict?.kind !== report.verdict?.kind || computed.baseline !== report.baseline) {
    throw new Error('Invalid portable result: observations and outcome do not agree.')
  }
  return report
}
