import { z } from 'zod'
import { runReportSchema, type RunReport } from './api.ts'
import { schemaVersion } from './common.ts'
import { stepIdSchema } from './scenario.ts'
import type { FaultProof, StepObservation } from './run.ts'

const outcome = z.enum(['fixVerified', 'regression', 'bothPassed', 'bothFailed', 'inconclusive'])
const condition = z.enum(['SAME_RUN', 'REVISION', 'BROWSER', 'RUNNER', 'ENVIRONMENT', 'VIEWPORT', 'TIMEOUTS',
  'CAPTURE', 'TARGET', 'CLEANUP', 'FAULTS', 'VERDICTS', 'ASSERTIONS'])
const assertionOutcome = z.enum(['passed', 'failed', 'error', 'notRun', 'missing'])
const assertionPair = z.strictObject({
  stepId: stepIdSchema, index: z.int().min(1).max(20), required: z.boolean(), left: assertionOutcome, right: assertionOutcome,
  observedChanged: z.boolean(),
})
const resultSchema = z.strictObject({
  outcome, issues: z.array(condition).max(condition.options.length), assertions: z.array(assertionPair).max(20),
})
export const comparisonSchema = z.strictObject({
  schemaVersion, left: runReportSchema, right: runReportSchema, result: resultSchema,
})
export type Comparison = z.infer<typeof comparisonSchema>
type Issue = z.infer<typeof condition>

function assertionResult(row: StepObservation | undefined): z.infer<typeof assertionOutcome> {
  return !row || row.outcome === 'actionCompleted' ? 'missing' : row.outcome
}

function proofSignature(proof: FaultProof) {
  switch (proof.kind) {
    case 'abort': return [proof.match, proof.kind, proof.failure]
    case 'httpError': return [proof.match, proof.kind, proof.status]
    case 'responseDelay': return [proof.match, proof.kind, proof.status, proof.durationMs]
    case 'override': return [proof.match, proof.kind, proof.status, proof.contentType, proof.bytesVerified]
  }
}

// The controller compares validated terminal reports produced by the same run
// admission/commit path. Never infer proof from configuration or screenshots.
export function compareRuns(left: RunReport, right: RunReport): Comparison {
  const a = left.run.manifest
  const b = right.run.manifest
  const issues: Issue[] = []
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y)
  const revisionMatches = a.revisionId === b.revisionId && a.revisionDigest === b.revisionDigest
  if (!revisionMatches) issues.push('REVISION')
  if (a.runId === b.runId) issues.push('SAME_RUN')
  if (a.versions.browser !== b.versions.browser || !/^\d+(\.\d+){3}$/.test(a.versions.browser)) issues.push('BROWSER')
  if (a.versions.runner !== b.versions.runner) issues.push('RUNNER')
  if (!a.environment || !same(a.environment, b.environment)) issues.push('ENVIRONMENT')
  if (!same(a.viewport, b.viewport)) issues.push('VIEWPORT')
  if (!same(a.timeouts, b.timeouts)) issues.push('TIMEOUTS')
  if (!same(a.capture, b.capture)) issues.push('CAPTURE')
  if (a.target.kind !== b.target.kind) issues.push('TARGET')
  if (left.run.cleanup !== 'verified' || right.run.cleanup !== 'verified') issues.push('CLEANUP')
  const confirmed = ({ run, evidence }: RunReport) => {
    const { expected, matched, confirmed } = run.manifest.faultCounts
    return expected === matched && expected === confirmed && confirmed === evidence.faults.length
  }
  if (!confirmed(left) || !confirmed(right) || !same(
    left.evidence.faults.map(proofSignature), right.evidence.faults.map(proofSignature),
  )) issues.push('FAULTS')
  const av = a.phase === 'finished' ? a.verdict.kind : undefined
  const bv = b.phase === 'finished' ? b.verdict.kind : undefined
  if ((av !== 'PASSED' && av !== 'FAILED') || (bv !== 'PASSED' && bv !== 'FAILED')) issues.push('VERDICTS')

  const align = revisionMatches && same(left.run.steps, right.run.steps)
  const assertions = align ? left.run.steps.flatMap((step, index) => {
    if (step.kind === 'click' || step.kind === 'fill') return []
    const before = left.evidence.steps.find(row => row.stepId === step.id)
    const after = right.evidence.steps.find(row => row.stepId === step.id)
    return [{ stepId: step.id, index: index + 1, required: step.required,
      left: assertionResult(before), right: assertionResult(after),
      observedChanged: !!before && !!after && 'observed' in before && 'observed' in after && before.observed !== after.observed }]
  }) : []
  const required = assertions.filter(row => row.required)
  const supports = (verdict: typeof av, side: 'left' | 'right') =>
    verdict === 'PASSED' ? required.every(row => row[side] === 'passed')
      : verdict !== 'FAILED' || required.some(row => row[side] === 'failed')
  if (revisionMatches && (!align || !required.length || !supports(av, 'left') || !supports(bv, 'right'))) issues.push('ASSERTIONS')

  let outcome: z.infer<typeof resultSchema>['outcome'] = 'inconclusive'
  if (!issues.length) {
    if (av === 'FAILED') outcome = bv === 'PASSED' ? 'fixVerified' : 'bothFailed'
    else outcome = bv === 'FAILED' ? 'regression' : 'bothPassed'
  }
  return { schemaVersion: 1, left, right, result: { outcome, issues, assertions } }
}
