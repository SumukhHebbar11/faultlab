import { z } from 'zod'

// M1 private spike protocol. No product scenario or general target input.
const probe = z.enum(['hold', '503', 'isolation', 'policy', 'loss', 'missing',
  'cancel', 'timeout', 'workerCrash', 'browserCrash'])
export type Probe = z.infer<typeof probe>
export const command = z.discriminatedUnion('kind', [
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
    'browserCrash','workerCrash','executionError']),
  proof: proof.optional(), counts: z.array(count).max(2).optional(),
  blocks: z.array(block).max(10).optional(), deniedConnections: count.optional()
})
export type Outcome = z.infer<typeof outcome>
export const event = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('boot'), version: z.string().regex(/^\d+(\.\d+){3}$/),
    browser: z.int().positive(), renderer: z.int().positive(), launchMs: time }),
  z.strictObject({ kind: z.literal('holding'), hits: count, hit: time, ready: time }),
  z.strictObject({ kind: z.enum(['released', 'finishing']) }),
  z.strictObject({ kind: z.literal('done'), outcome })
])
export type Observation = z.infer<typeof event>
