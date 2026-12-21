import { z } from 'zod'
import { dateTime, digest, id, normalizedText, pathname, schemaVersion, versioned } from './common.ts'
import { delayMsSchema, errorStatusSchema, expectedMatchesSchema, overrideContentTypeSchema, stepIdSchema } from './scenario.ts'
import { captureSchema } from './settings.ts'

const offset = z.number().min(0).max(65000)
const httpStatus = z.int().min(100).max(599)
const shortLabel = z.string().trim().min(1).max(120)
const summary = normalizedText(512)
export const maxEvidenceBytes = 5 * 1024 ** 2
export const maxScreenshotBytes = 4 * 1024 ** 2

export const runTargetSchema = z.strictObject({
  kind: z.literal('demo'),
  variant: z.enum(['broken', 'fixed']),
})
const activePhase = z.enum(['accepted', 'preparing', 'running', 'finalizing'])

export const executionErrorReasonSchema = z.enum([
  'CANCELLED', 'DEADLINE', 'SETUP_FAILED', 'SELECTOR_AMBIGUOUS', 'ACTION_FAILED',
  'POLICY_DENIED', 'RUNNER_CRASH', 'BROWSER_CRASH', 'CLEANUP_FAILED',
  'CRITICAL_EVIDENCE_FAILED', 'EXTRA_MATCHES', 'FAULT_PROOF_FAILED', 'INTERRUPTED',
  'REQUIRED_STEP_NOT_RUN',
])

export const verdictSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('EXECUTION_ERROR'), reason: executionErrorReasonSchema }),
  z.strictObject({ kind: z.literal('INCONCLUSIVE'), reason: z.enum(['MISSING_FAULT', 'NO_POST_FAULT_ASSERTION']) }),
  z.strictObject({ kind: z.literal('FAILED'), reason: z.literal('ASSERTION_FAILED') }),
  z.strictObject({ kind: z.literal('PASSED') }),
])

export const faultCountsSchema = z.strictObject({
  expected: expectedMatchesSchema,
  matched: z.int().nonnegative(),
  confirmed: z.int().nonnegative(),
}).refine(({ matched, confirmed }) => confirmed <= matched, {
  path: ['confirmed'], message: 'Confirmed faults cannot outnumber matched requests.',
})

const runFields = {
  schemaVersion,
  runId: id,
  revisionId: id,
  revisionDigest: digest,
  target: runTargetSchema,
  buildLabel: shortLabel,
  versions: z.strictObject({ runner: shortLabel, browser: shortLabel }),
  environment: z.strictObject({ platform: shortLabel, release: shortLabel, arch: shortLabel, node: shortLabel }).optional(),
  viewport: z.strictObject({ width: z.int().min(320).max(1920), height: z.int().min(320).max(1080) }),
  timeouts: z.strictObject({
    launchMs: z.int().min(1).max(10000),
    navigationMs: z.int().min(1).max(10000),
    actionMs: z.int().min(1).max(3000),
    runMs: z.int().min(1).max(60000),
    cleanupMs: z.int().min(1).max(5000),
  }),
  capture: captureSchema,
  faultCounts: faultCountsSchema,
  acceptedAt: dateTime,
}
const activeRun = z.strictObject({ ...runFields, phase: activePhase, cancelRequested: z.boolean() })
const finishedRun = z.strictObject({
  ...runFields,
  phase: z.literal('finished'),
  finishedAt: dateTime,
  verdict: verdictSchema,
}).refine(({ acceptedAt, finishedAt }) => Date.parse(finishedAt) >= Date.parse(acceptedAt), {
  path: ['finishedAt'], message: 'Finish time cannot precede acceptance.',
}).refine(({ faultCounts: { expected, matched, confirmed }, verdict }) => {
  if (verdict.kind === 'EXECUTION_ERROR') return true
  if (verdict.kind === 'INCONCLUSIVE' && verdict.reason === 'MISSING_FAULT') return matched === confirmed && confirmed < expected
  return matched === expected && confirmed === expected
}, { path: ['faultCounts'], message: 'Fault counts are inconsistent with the recorded verdict.' })

// The controller owns transitions and terminal commit; these schemas validate snapshots.
export const runManifestSchema = versioned(z.discriminatedUnion('phase', [activeRun, finishedRun]))

const networkFields = {
  at: offset,
  role: z.enum(['topFrame', 'subresource']),
  resourceType: z.enum(['document', 'fetch', 'xhr', 'script', 'stylesheet', 'image', 'font', 'other']),
  method: z.enum(['GET', 'HEAD', 'OTHER']),
  correlation: z.strictObject({
    request: z.int().positive(), startedAt: offset, responseAt: offset.optional(),
    match: expectedMatchesSchema.optional(), stepId: stepIdSchema.optional(),
  }).optional(),
  path: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('matched'), pathname }),
    z.strictObject({ kind: z.literal('masked') }),
  ]),
}
const transportFailure = z.enum(['aborted', 'timeout', 'connection', 'other'])
export const networkRowSchema = z.discriminatedUnion('outcome', [
  z.strictObject({ ...networkFields, outcome: z.literal('http'), status: httpStatus }),
  z.strictObject({ ...networkFields, outcome: z.literal('transport'), failure: transportFailure }),
  z.strictObject({ ...networkFields, outcome: z.literal('denied') }),
]).refine(({ at, correlation }) => !correlation ||
  correlation.startedAt <= (correlation.responseAt ?? at) && (correlation.responseAt ?? at) <= at,
  'Network timestamps must follow request order.')

// Indexed critical proof is stored separately so network truncation cannot drop it.
const proofFields = { match: expectedMatchesSchema, at: offset }
const completedResponse = { responseAt: offset, finishedAt: offset }
export const faultProofSchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...proofFields, ...completedResponse, kind: z.literal('httpError'), status: errorStatusSchema }),
  z.strictObject({
    ...proofFields, ...completedResponse, kind: z.literal('responseDelay'), status: httpStatus,
    readyAt: offset, releasedAt: offset, durationMs: delayMsSchema,
  }),
  z.strictObject({ ...proofFields, kind: z.literal('abort'), failure: z.literal('aborted'), failedAt: offset }),
  z.strictObject({
    ...proofFields, ...completedResponse, kind: z.literal('override'), status: z.literal(200),
    contentType: overrideContentTypeSchema, bytesVerified: z.literal(true),
  }),
]).refine((proof) => {
  if (proof.kind === 'abort') return proof.failedAt >= proof.at
  if (proof.responseAt < proof.at || proof.finishedAt < proof.responseAt) return false
  if (proof.kind !== 'responseDelay') return true
  return proof.at <= proof.readyAt && proof.releasedAt - proof.readyAt >= proof.durationMs
    && proof.responseAt >= proof.releasedAt
}, 'Fault proof timestamps do not support the recorded mode.')

// Older v1 observations only carried the monotonic completion offset.
const observation = { stepId: stepIdSchema, at: offset, durationMs: offset.optional() }
const expectation = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.enum(['visible', 'notVisible']) }),
  z.strictObject({ kind: z.literal('textEquals'), text: summary }),
])
export const stepObservationSchema = z.discriminatedUnion('outcome', [
  z.strictObject({ ...observation, outcome: z.literal('actionCompleted'), action: z.enum(['click', 'fill']) }),
  z.strictObject({ ...observation, outcome: z.literal('passed'), sampleAt: offset.optional(), required: z.boolean(), expectation, observed: summary }),
  z.strictObject({ ...observation, outcome: z.literal('failed'), sampleAt: offset.optional(), required: z.boolean(), expectation, observed: summary }),
  z.strictObject({ ...observation, outcome: z.literal('notRun'), reason: z.enum(['EARLIER_ASSERTION_FAILED', 'EXECUTION_STOPPED']) }),
  z.strictObject({ ...observation, outcome: z.literal('error'), reason: executionErrorReasonSchema }),
])

// A matching sample after the deadline can still fail. Only a claimed pass
// must agree with the sample. Text is compared after the worker's redaction.
export function supportsPass(row: StepObservation) {
  if (row.outcome !== 'passed') return true
  switch (row.expectation.kind) {
    case 'visible': return row.observed === 'visible'
    case 'notVisible': return row.observed === 'absent' || row.observed === 'hidden'
    case 'textEquals': return row.observed === row.expectation.text
  }
}

const evidenceWarning = z.enum(['SCREENSHOT_UNAVAILABLE', 'CONSOLE_UNAVAILABLE', 'NETWORK_TRUNCATED', 'CONSOLE_TRUNCATED', 'EVIDENCE_BUDGET_REACHED'])
export const screenshotSchema = z.strictObject({
  evidenceId: id, contentType: z.literal('image/png'), bytes: z.int().positive().max(maxEvidenceBytes),
  stepId: stepIdSchema.optional(), checkpointAt: offset.optional(),
  startedAt: offset.optional(), finishedAt: offset.optional(),
  checkpoint: z.enum(['requiredFailure', 'lastStep']).optional(),
}).refine(({ stepId, checkpoint, checkpointAt, startedAt, finishedAt }) =>
  [stepId, checkpoint, checkpointAt, startedAt, finishedAt].every(value => value === undefined) ||
  (stepId !== undefined && checkpoint !== undefined && checkpointAt !== undefined && startedAt !== undefined &&
    finishedAt !== undefined && checkpointAt <= startedAt && startedAt <= finishedAt), 'Invalid screenshot checkpoint.')
export type Screenshot = z.infer<typeof screenshotSchema>
export const consoleRowSchema = z.strictObject({
  at: offset, level: z.enum(['warning', 'error', 'pageError']), message: summary,
  stepId: stepIdSchema.optional(),
})
export const evidenceSchema = z.strictObject({
  schemaVersion,
  runId: id,
  network: z.array(networkRowSchema).max(200),
  console: z.array(consoleRowSchema).max(100),
  steps: z.array(stepObservationSchema).max(20),
  faults: z.array(faultProofSchema).max(5),
  screenshot: screenshotSchema.nullable(),
  captureStatus: z.strictObject({
    screenshot: z.enum(['unavailable', 'failed', 'limit', 'captured']),
    console: z.enum(['unavailable', 'partial', 'complete']),
  }).optional(),
  warnings: z.array(evidenceWarning).max(5),
  truncated: z.strictObject({ network: z.boolean(), console: z.boolean() }),
  diagnosticsRemoved: z.strictObject({ reason: z.enum(['retention', 'manual']),
    network: z.boolean(), console: z.boolean(), screenshot: z.boolean() }).optional(),
}).refine(
  ({ faults }) => new Set(faults.map(({ match }) => match)).size === faults.length,
  { path: ['faults'], message: 'Fault proof may only be recorded once per match.' },
).refine(
  (record) => new TextEncoder().encode(JSON.stringify(record)).byteLength + (record.screenshot?.bytes ?? 0) <= maxEvidenceBytes,
  'Evidence metadata and screenshot together must fit within 5 MiB.',
).refine(
  ({ captureStatus, screenshot, steps }) => {
    if (captureStatus && (captureStatus.screenshot === 'captured') !== !!screenshot) return false
    if (!screenshot?.stepId) return true // Legacy v1 images have no step attribution.
    const last = steps.findLast(step => step.outcome !== 'notRun')
    return !!last && last.outcome !== 'error' && last.stepId === screenshot.stepId && last.at === screenshot.checkpointAt &&
      screenshot.checkpoint === (last.outcome === 'failed' && last.required ? 'requiredFailure' : 'lastStep')
  },
  'Screenshot must refer to the recorded checkpoint.',
)

const eventFields = { schemaVersion, runId: id, seq: z.int().positive(), at: offset }
export const runActivitySchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('browserReady') }),
  z.strictObject({ kind: z.literal('stepStarted'), stepId: stepIdSchema }),
  z.strictObject({ kind: z.literal('faultApplied'), match: expectedMatchesSchema }),
])
export const runEventSchema = versioned(z.discriminatedUnion('type', [
  z.strictObject({ ...eventFields, type: z.literal('snapshot'), data: runManifestSchema }),
  z.strictObject({ ...eventFields, type: z.literal('phase'), data: z.strictObject({ phase: activePhase, cancelRequested: z.boolean() }) }),
  z.strictObject({ ...eventFields, type: z.literal('step'), data: stepObservationSchema }),
  z.strictObject({ ...eventFields, type: z.literal('activity'), data: runActivitySchema }),
  z.strictObject({ ...eventFields, type: z.literal('fault'), data: faultCountsSchema }),
  z.strictObject({ ...eventFields, type: z.literal('warning'), data: z.strictObject({ code: evidenceWarning }) }),
  z.strictObject({ ...eventFields, type: z.literal('terminal'), data: finishedRun }),
]).refine(
  (event) => event.type !== 'snapshot' && event.type !== 'terminal' || event.data.runId === event.runId,
  { path: ['runId'], message: 'Event and snapshot run IDs must match.' },
))

export type RunManifest = z.infer<typeof runManifestSchema>
export type RunEvent = z.infer<typeof runEventSchema>
export type Evidence = z.infer<typeof evidenceSchema>
export type FaultProof = z.infer<typeof faultProofSchema>
export type StepObservation = z.infer<typeof stepObservationSchema>
export type Verdict = z.infer<typeof verdictSchema>

/** The recovery timestamp is not a measurement of the interrupted execution. */
export function executionDuration(manifest: RunManifest) {
  if (manifest.phase !== 'finished' ||
      manifest.verdict.kind === 'EXECUTION_ERROR' && manifest.verdict.reason === 'INTERRUPTED') return null
  return Date.parse(manifest.finishedAt) - Date.parse(manifest.acceptedAt)
}
