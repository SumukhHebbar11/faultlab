import { z } from 'zod'
import { dateTime, digest, id, schemaVersion } from './common.ts'
import { evidenceSchema, faultProofSchema, runEventSchema, runManifestSchema, runTargetSchema, stepObservationSchema,
  supportsPass, type Evidence } from './run.ts'
import { scenarioContractSchema, scenarioRevisionSchema, scenarioMetadataSchema, stepIdSchema } from './scenario.ts'
import { settingsSchema } from './settings.ts'
import { hasPostFaultCheck, temporalRunner, validTiming } from './timing.ts'

export const sessionSchema = z.strictObject({ token: z.string().regex(/^[a-f0-9]{64}$/) })
export const capabilitiesSchema = z.strictObject({
  targetPolicy: z.literal('demoOnly'), reason: z.string().max(256), browser: z.literal('chromium'),
  browserInstalled: z.boolean(), storage: z.literal('localJson'),
  limits: z.strictObject({ activeRuns: z.literal(1), steps: z.literal(20), runMs: z.literal(60000), cleanupMs: z.literal(5000) }),
})
export const apiErrorSchema = z.strictObject({
  code: z.string(), message: z.string(), fieldErrors: z.record(z.string(), z.string()).optional(),
})
export const createScenarioSchema = z.strictObject({
  contract: scenarioContractSchema,
})
export const createdScenarioSchema = z.strictObject({ scenario: scenarioMetadataSchema, revision: scenarioRevisionSchema })
export const appendRevisionSchema = createScenarioSchema.extend({ baseRevisionId: id })
export const duplicateScenarioSchema = z.strictObject({ revisionId: id })
export const archiveScenarioSchema = z.strictObject({ generation: z.int().positive(), archived: z.boolean() })
export const startRunSchema = z.strictObject({
  revisionId: id, variant: runTargetSchema.shape.variant, buildLabel: z.string().trim().min(1).max(120), clientRequestId: id,
})
export const startedRunSchema = z.strictObject({ runId: id })
export const runSummarySchema = z.strictObject({
  manifest: runManifestSchema,
  title: z.string(), pathname: z.string(),
  assertions: z.strictObject({ passed: z.int().nonnegative(), failed: z.int().nonnegative(), total: z.int().nonnegative() }).optional(),
})
export const runListSchema = z.strictObject({ runs: z.array(runSummarySchema).max(25), nextCursor: id.nullable() })
export const runSnapshotSchema = runSummarySchema.extend({
  cleanup: z.enum(['pending', 'verified', 'unverified']),
  cursor: z.int().positive(), events: z.array(runEventSchema).max(256),
  steps: z.array(z.strictObject({ id: stepIdSchema,
    kind: z.enum(['click', 'fill', 'visible', 'notVisible', 'textEquals']), required: z.boolean(),
  })).max(20),
  observations: z.array(stepObservationSchema).max(20), faults: z.array(faultProofSchema).max(5),
})
export type RunSnapshot = z.infer<typeof runSnapshotSchema>
export type RunSummary = z.infer<typeof runSummarySchema>
export type StartRun = z.infer<typeof startRunSchema>

type ReportData = { run: RunSnapshot, evidence: Evidence }

export function proofAgrees({ run, evidence }: ReportData) {
  return run.manifest.faultCounts.confirmed === evidence.faults.length &&
    evidence.faults.every((proof, index) => proof.match === index + 1) &&
    JSON.stringify(run.faults) === JSON.stringify(evidence.faults)
}

export function stepsAgree({ run, evidence }: ReportData) {
  const { manifest, steps, observations } = run
  if (manifest.phase !== 'finished' || steps.length !== observations.length ||
    new Set(steps.map(step => step.id)).size !== steps.length ||
    JSON.stringify(observations) !== JSON.stringify(evidence.steps)) return false
  let failed = false
  let required = false
  for (const [index, step] of steps.entries()) {
    const row = observations[index]!
    if (row.stepId !== step.id) return false
    if (failed) {
      if (row.outcome !== 'notRun' || row.reason !== 'EARLIER_ASSERTION_FAILED') return false
    } else if (row.outcome === 'actionCompleted') {
      if (row.action !== step.kind || step.required) return false
    } else {
      if (!('expectation' in row) || row.expectation.kind !== step.kind || row.required !== step.required || !supportsPass(row)) return false
      required ||= row.required
      failed = row.required && row.outcome === 'failed'
    }
  }
  if (!required) return false
  const { verdict } = manifest
  if (manifest.versions.runner !== temporalRunner) {
    return observations.every(row => !('expectation' in row) || row.sampleAt === undefined) &&
      (verdict.kind === 'INCONCLUSIVE' ? verdict.reason === 'MISSING_FAULT' : failed === (verdict.kind === 'FAILED'))
  }
  if (!validTiming(observations)) return false
  if (verdict.kind === 'INCONCLUSIVE' && verdict.reason === 'MISSING_FAULT') return true
  if (failed) return verdict.kind === 'FAILED'
  return hasPostFaultCheck(observations, evidence.faults) ? verdict.kind === 'PASSED'
    : verdict.kind === 'INCONCLUSIVE' && verdict.reason === 'NO_POST_FAULT_ASSERTION'
}

export const runReportSchema = z.strictObject({
  run: runSnapshotSchema,
  evidence: evidenceSchema,
}).refine(({ run, evidence }) => run.manifest.phase === 'finished' && run.manifest.runId === evidence.runId,
  'Only a completed run may have an evidence report.')
  // Preserve partial and contradictory evidence for execution errors, including interruptions.
  .refine(report => report.run.manifest.phase === 'finished' && (report.run.manifest.verdict.kind === 'EXECUTION_ERROR' ||
    report.run.cleanup === 'verified' && proofAgrees(report) && stepsAgree(report)), 'Terminal evidence does not support this verdict.')
export type RunReport = z.infer<typeof runReportSchema>

export const scenarioListSchema = z.strictObject({
  scenarios: z.array(z.strictObject({ scenario: scenarioMetadataSchema, title: z.string(), pathname: z.string(),
    headAvailable: z.boolean(), latestRun: runSummarySchema.nullable() })).max(25),
  nextCursor: id.nullable(),
})
export const scenarioDetailsSchema = z.strictObject({
  scenario: scenarioMetadataSchema, revision: scenarioRevisionSchema.nullable(),
  revisions: z.array(z.strictObject({ revisionId: id, parentRevisionId: id.nullable(), createdAt: dateTime, digest, title: z.string() })).max(1000),
  latestRun: runSummarySchema.nullable(),
})
export const comparisonPairSchema = z.strictObject({ left: id, right: id })
export const comparisonRecordSchema = comparisonPairSchema.extend({
  schemaVersion, recordedAt: dateTime, outcome: z.enum(['fixVerified', 'regression']),
})
export const verdictKindSchema = z.enum(['PASSED', 'FAILED', 'INCONCLUSIVE', 'EXECUTION_ERROR'])
export const dashboardSchema = z.strictObject({
  savedScenarios: z.int().nonnegative(), archivedScenarios: z.int().nonnegative(),
  verdicts: z.array(z.strictObject({ kind: verdictKindSchema, count: z.int().nonnegative() })).max(4),
  recentRuns: z.array(runSummarySchema).max(8), comparisons: z.array(comparisonRecordSchema).max(8),
})
export const storageStatusSchema = z.strictObject({
  bytes: z.int().nonnegative(), diagnosticsBytes: z.int().nonnegative(), diagnosticsRuns: z.int().nonnegative(),
  affectedRuns: z.int().nonnegative(), invalidRecords: z.int().nonnegative(), unsupportedRecords: z.int().nonnegative(),
  writeFailed: z.boolean(),
})
export const storageSettingsSchema = z.strictObject({
  preferences: settingsSchema, generation: z.int().nonnegative(), storage: storageStatusSchema,
})
export const updateSettingsSchema = z.strictObject({ preferences: settingsSchema, generation: z.int().nonnegative() })
