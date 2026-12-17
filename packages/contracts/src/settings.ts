import { z } from 'zod'
import { schemaVersion } from './common.ts'

const mib = 1024 ** 2
export const captureSchema = z.strictObject({ screenshot: z.boolean(), console: z.boolean() })
export const settingsSchema = z.strictObject({
  schemaVersion,
  viewport: z.enum(['desktop', 'compact']).default('desktop'),
  capture: captureSchema.default({ screenshot: true, console: true }),
  retention: z.strictObject({
    days: z.int().min(1).max(30),
    runs: z.int().min(1).max(50),
    bytes: z.int().min(mib).max(250 * mib),
  }).default({ days: 30, runs: 50, bytes: 250 * mib }),
})

export type Settings = z.infer<typeof settingsSchema>
