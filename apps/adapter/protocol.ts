import { z } from 'zod'
import { portableScenarioSchema } from '../../packages/contracts/src/portable-scenario.ts'
import { chromiumVersion, maxSupporting, modeSchema, progressSchema } from '../../packages/contracts/src/portable-result.ts'
import { localResponseSchema, previewSchema, requestId } from './preview.ts'

export const startSchema = z.strictObject({
  kind: z.literal('start'), scenario: portableScenarioSchema, preview: previewSchema, mode: modeSchema,
})
export const commandSchema = z.discriminatedUnion('kind', [
  startSchema,
  z.strictObject({ kind: z.literal('proceed') }),
  z.strictObject({ kind: z.literal('stop') }),
  z.strictObject({ kind: z.literal('response'), id: requestId, response: localResponseSchema.nullable() }),
])
export const eventSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('inspect'), browser: z.int().positive(), renderer: z.int().positive(),
    version: z.literal(chromiumVersion) }),
  z.strictObject({ kind: z.literal('read'), id: requestId, handler: z.int().min(0).max(maxSupporting) }),
  z.strictObject({ kind: z.literal('progress'), data: progressSchema }),
  z.strictObject({ kind: z.literal('done'), data: progressSchema }),
])
export type Start = z.infer<typeof startSchema>
export type Command = z.infer<typeof commandSchema>
export type Event = z.infer<typeof eventSchema>
