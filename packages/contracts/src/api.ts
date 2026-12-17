import { z } from 'zod'
import { id } from './common.ts'
import { evidenceSchema, faultProofSchema, runEventSchema, runManifestSchema, runTargetSchema, stepObservationSchema } from './run.ts'
import { scenarioContractSchema, scenarioRevisionSchema, scenarioSchema, stepIdSchema } from './scenario.ts'

export const sessionSchema = z.strictObject({ token: z.string().regex(/^[a-f0-9]{64}$/) })
export const apiErrorSchema = z.strictObject({
  code: z.string(), message: z.string(), fieldErrors: z.record(z.string(), z.string()).optional(),
})
export const createScenarioSchema = z.strictObject({
  contract: scenarioContractSchema.refine(({ entryPath }) => entryPath === '/', 'Unsupported fixture entry path.'),
})
export const createdScenarioSchema = z.strictObject({ scenario: scenarioSchema, revision: scenarioRevisionSchema })
export const startRunSchema = z.strictObject({
  revisionId: id, variant: runTargetSchema.shape.variant, buildLabel: z.string().trim().min(1).max(120), clientRequestId: id,
})
export const startedRunSchema = z.strictObject({ runId: id })
export const runSummarySchema = z.strictObject({
  manifest: runManifestSchema,
  title: z.string(), pathname: z.string(),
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

export const runReportSchema = z.strictObject({
  run: runSnapshotSchema,
  evidence: evidenceSchema,
}).refine(({ run, evidence }) => run.manifest.phase === 'finished' && run.manifest.runId === evidence.runId,
  'Only a completed run may have an evidence report.')
export type RunReport = z.infer<typeof runReportSchema>
