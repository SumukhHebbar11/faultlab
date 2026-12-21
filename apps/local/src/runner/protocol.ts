import { z } from 'zod'
import { scenarioRevisionSchema } from '../../../../packages/contracts/src/scenario.ts'
import { evidenceSchema, executionErrorReasonSchema, maxScreenshotBytes, runActivitySchema, runTargetSchema, type Evidence } from '../../../../packages/contracts/src/run.ts'
import { captureSchema } from '../../../../packages/contracts/src/settings.ts'

export { temporalRunner as runnerVersion } from '../../../../packages/contracts/src/timing.ts'
export const viewport = { width: 1280, height: 800 }
export const captureViewport = { desktop: viewport, compact: { width: 390, height: 844 } }
export const capture = { screenshot: true, console: true }
export function emptyEvidence(runId: string): Evidence & { captureStatus: NonNullable<Evidence['captureStatus']> } {
  return { schemaVersion: 1, runId, network: [], console: [], steps: [], faults: [], screenshot: null,
    captureStatus: { screenshot: 'unavailable', console: 'unavailable' }, warnings: [],
    truncated: { network: false, console: false } }
}

// Spike probes remain separate from the strictly demo-only scenario envelope.
const probe = z.enum(['hold', '503', 'isolation', 'policy', 'loss', 'missing',
  'cancel', 'timeout', 'workerCrash', 'browserCrash'])
export type Probe = z.infer<typeof probe>
export const scenarioInput = z.strictObject({
  revision: scenarioRevisionSchema,
  variant: runTargetSchema.shape.variant, buildLabel: z.string().trim().min(1).max(120)
})
const scenarioStart = z.strictObject({
  kind: z.literal('scenario'), runId: z.uuid(), revision: scenarioInput.shape.revision,
  variant: scenarioInput.shape.variant, acceptedEpoch: z.number().positive(),
  viewport: z.strictObject({ width: z.int().min(320).max(1920), height: z.int().min(320).max(1080) }),
  capture: captureSchema,
})
export type ScenarioStart = z.infer<typeof scenarioStart>
export const command = z.discriminatedUnion('kind', [
  scenarioStart,
  z.strictObject({ kind: z.literal('start'), target: z.literal('demo'), probe }),
  z.strictObject({ kind: z.enum(['proceed', 'cancel', 'timeout']) })
])

const time = z.number().nonnegative().max(120000)
const count = z.int().nonnegative().max(1000)
const proof = z.strictObject({
  match: time, hit: time, ready: time, released: time, response: time, finished: time,
  hits: count, forwarded: count, status: count.nullable(), browserWait: time.nullable(), bodyOK: z.boolean(), failed: z.boolean()
})
const block = z.enum(['fetch','image','frame','popup','websocket','beacon',
  'serviceWorker','stream','redirect','download'])
export type Block = z.infer<typeof block>
const outcome = z.strictObject({
  reason: z.enum(['observed','isolated','policyDenied','transport','missing','cancel','timeout',
    'browserCrash','workerCrash','executionError','scenario']),
  failure: executionErrorReasonSchema.optional(),
  proof: proof.optional(), counts: z.array(count).max(2).optional(),
  blocks: z.array(block).max(10).optional(), deniedConnections: count.optional()
})
export type Outcome = z.infer<typeof outcome>
const snapshot = z.strictObject({
  evidence: evidenceSchema, matched: count, hits: count, firstHit: time, forwarded: count, deniedConnections: count,
})
export type Snapshot = z.infer<typeof snapshot>
const png = Buffer.from('89504e470d0a1a0a', 'hex')
export const artifactEvent = z.strictObject({
  kind: z.literal('artifact'), runId: z.uuid(), evidenceId: z.uuid(),
  bytes: z.instanceof(Buffer).refine(bytes => bytes.length > png.length && bytes.length <= maxScreenshotBytes &&
    bytes.subarray(0, png.length).equals(png)),
})
export type Artifact = Omit<z.infer<typeof artifactEvent>, 'kind'>
export const event = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('snapshot'), data: snapshot }),
  z.strictObject({ kind: z.literal('activity'), data: runActivitySchema }),
  z.strictObject({ kind: z.literal('boot'), version: z.string().regex(/^\d+(\.\d+){3}$/),
    browser: z.int().positive(), renderer: z.int().positive(), launchMs: time }),
  z.strictObject({ kind: z.literal('holding'), hits: count, hit: time, ready: time }),
  z.strictObject({ kind: z.enum(['released', 'finishing']) }),
  z.strictObject({ kind: z.literal('done'), outcome })
])
export type Observation = z.infer<typeof event> | z.infer<typeof artifactEvent>
