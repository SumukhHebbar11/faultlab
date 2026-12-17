import type { RunReport } from '../../../../packages/contracts/src/api.ts'
import type { Comparison } from '../../../../packages/contracts/src/comparison.ts'

function safeManifest<T extends RunReport['run']['manifest']>({ buildLabel: _, ...manifest }: T) {
  return manifest
}

function stepAlias(report: RunReport, id: string) {
  const position = report.run.steps.findIndex(step => step.id === id)
  return position < 0 ? 'step-unknown' : `step-${position + 1}`
}

// This projection deliberately excludes free-form run labels, titles, authored
// locator names, raw scenario inputs and all binary data. Step IDs are aliases.
export function exportRun(report: RunReport) {
  const { run, evidence } = report
  const alias = <T extends { stepId?: string | undefined }>(row: T) =>
    row.stepId === undefined ? row : { ...row, stepId: stepAlias(report, row.stepId) }
  return {
    schemaVersion: 1, manifest: safeManifest(run.manifest), cleanup: run.cleanup,
    timeline: run.events.map(event => {
      if (event.type === 'snapshot' || event.type === 'terminal') return { ...event, data: safeManifest(event.data) }
      if (event.type === 'step') return { ...event, data: alias(event.data) }
      if (event.type === 'activity' && event.data.kind === 'stepStarted') return { ...event, data: alias(event.data) }
      return event
    }),
    evidence: { ...evidence, steps: evidence.steps.map(alias), console: evidence.console.map(alias),
      network: evidence.network.map(row => row.correlation ? { ...row, correlation: alias(row.correlation) } : row),
      screenshot: evidence.screenshot && alias(evidence.screenshot) },
  }
}

export function exportComparison(comparison: Comparison) {
  const { left, right, result } = comparison
  return { schemaVersion: 1, left: exportRun(left), right: exportRun(right),
    result: { ...result, assertions: result.assertions.map(row => ({ ...row, stepId: stepAlias(left, row.stepId) })) } }
}
