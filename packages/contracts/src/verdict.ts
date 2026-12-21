import type { EndpointRule, Fault, Step } from './scenario.ts'
import { faultProofSchema, supportsPass, type FaultProof, type StepObservation, type Verdict } from './run.ts'
import { demoFeedback } from './demo.ts'
import { hasPostFaultCheck, validTiming } from './timing.ts'

export type Reason = Extract<Verdict, { kind: 'EXECUTION_ERROR' }>['reason']

// Both expected and rendered text may contain echoed fills or response bytes.
// Preserve reviewed fixture labels only; the full expectation lives in the revision.
const reviewedText = new Set<string>(['Try again', 'Load', 'Store', 'transport', 'true,true,true', 'false,false,false',
  ...Object.values(demoFeedback)])
export function safeText(text: string) { return reviewedText.has(text) ? text : '[redacted]' }

function confirms(fault: Fault, proof: FaultProof) {
  if (!faultProofSchema.safeParse(proof).success) return false
  switch (fault.kind) {
    case 'abort': return proof.kind === 'abort'
    case 'httpError': return proof.kind === 'httpError' && proof.status === fault.status
    case 'override': return proof.kind === 'override' && proof.contentType === fault.contentType
    case 'responseDelay': return proof.kind === 'responseDelay' && proof.durationMs === fault.ms
  }
}

const error = (reason: Reason): Verdict => ({ kind: 'EXECUTION_ERROR', reason })

// The controller and adapter decide after shutdown, not from a worker-supplied verdict.
export function verdict(contract: { rule: EndpointRule, fault: Fault, steps: readonly Step[] },
  matched: number, proofs: FaultProof[], observations: StepObservation[], failure?: Reason,
  redactText = safeText): Verdict {
  if (failure) return error(failure)
  const expected = contract.rule.expectedMatches
  if (matched > expected) return error('EXTRA_MATCHES')
  if (proofs.length !== matched || new Set(proofs.map(p => p.match)).size !== matched ||
      proofs.some(p => p.match > matched || !confirms(contract.fault, p))) return error('FAULT_PROOF_FAILED')

  let failed = false
  for (const [index, step] of contract.steps.entries()) {
    const row = observations[index]
    if (!row || row.stepId !== step.id) return error('REQUIRED_STEP_NOT_RUN')
    if (!supportsPass(row)) return error('CRITICAL_EVIDENCE_FAILED')
    if (row.outcome === 'error') return error(row.reason)
    if (failed && row.outcome === 'notRun' && row.reason === 'EARLIER_ASSERTION_FAILED') continue
    if (failed || row.outcome === 'notRun') return error('REQUIRED_STEP_NOT_RUN')
    if (row.outcome === 'actionCompleted') {
      if (row.action !== step.kind) return error('CRITICAL_EVIDENCE_FAILED')
    } else {
      if (!('required' in step) || step.required !== row.required || step.kind !== row.expectation.kind) {
        return error('CRITICAL_EVIDENCE_FAILED')
      }
      if (step.kind === 'textEquals' && (row.expectation.kind !== 'textEquals' ||
          row.expectation.text !== redactText(step.expected))) return error('CRITICAL_EVIDENCE_FAILED')
      failed = row.required && row.outcome === 'failed'
    }
  }
  if (observations.length !== contract.steps.length || !validTiming(observations)) return error('CRITICAL_EVIDENCE_FAILED')
  if (matched < expected) return { kind: 'INCONCLUSIVE', reason: 'MISSING_FAULT' }
  if (failed) return { kind: 'FAILED', reason: 'ASSERTION_FAILED' }
  return hasPostFaultCheck(observations, proofs) ? { kind: 'PASSED' }
    : { kind: 'INCONCLUSIVE', reason: 'NO_POST_FAULT_ASSERTION' }
}
