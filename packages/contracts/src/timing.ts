import type { FaultProof, StepObservation } from './run.ts'

export const temporalRunner = 'm7-temporal'

// Worker-relative monotonic times only. 'at' ends the step (possibly after a
// deadline); sampleAt starts the final actual DOM observation, not the step.
export function validTiming(rows: readonly StepObservation[]) {
  let previous = 0
  for (const row of rows) {
    if (!Number.isFinite(row.at) || row.at < previous || row.at > 65000) return false
    if (row.durationMs !== undefined && (!Number.isFinite(row.durationMs) || row.durationMs < 0 ||
        row.durationMs > row.at - previous)) return false
    if ('expectation' in row) {
      const { sampleAt } = row
      if (sampleAt === undefined || !Number.isFinite(sampleAt) || sampleAt < previous || sampleAt > row.at ||
          (row.durationMs !== undefined && row.at - sampleAt > row.durationMs)) return false
    }
    previous = row.at
  }
  return true
}

export function assertionPhase(row: StepObservation, proofs: readonly FaultProof[]) {
  if (!('expectation' in row) || row.sampleAt === undefined) return 'Timing unavailable'
  if (!proofs.length) return 'No confirmed fault'
  const start = row.sampleAt
  if (proofs.every(p => start > (p.kind === 'abort' ? p.failedAt : p.finishedAt))) return 'Post-fault'
  if (proofs.every(p => row.at < p.at)) return 'Precondition'
  if (proofs.some(p => p.kind === 'responseDelay' && start > p.readyAt && row.at < p.releasedAt)) return 'During hold'
  return 'Before final completion or overlapping'
}

export function hasPostFaultCheck(rows: readonly StepObservation[], proofs: readonly FaultProof[]) {
  return rows.some(row => row.outcome === 'passed' && row.required && row.expectation.kind !== 'notVisible'
    && assertionPhase(row, proofs) === 'Post-fault')
}

// Do not credit a change in setup as a fix. A delay's progress expectation
// can change during the hold; a pass still needs a separate post-fault check.
export function changedFaultCheck(failed: readonly StepObservation[], before: readonly FaultProof[],
  passed: readonly StepObservation[], after: readonly FaultProof[]) {
  const relevant = (row: StepObservation, proofs: readonly FaultProof[]) => {
    const phase = assertionPhase(row, proofs)
    return phase === 'Post-fault' || phase === 'During hold'
  }
  return failed.some((row, i) => {
    const other = passed[i]
    return row.outcome === 'failed' && row.required && other?.outcome === 'passed' && other.required &&
      row.stepId === other.stepId && relevant(row, before) && relevant(other, after)
  })
}
