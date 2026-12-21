import { z } from 'zod'
import { digest, id, pathname, schemaVersion, versioned } from './common.ts'
import { canonicalDigest, endpointRuleSchema, errorStatusSchema, stepSchema } from './scenario.ts'

export const maxPortableBytes = 64 * 1024
export const projectIdSchema = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/,
  'Start with a lowercase letter. Use up to 48 lowercase letters, digits or hyphens, for example synthetic-stock.')
export const portableContractSchema = z.strictObject({
  projectId: projectIdSchema,
  entryPath: pathname,
  rule: endpointRuleSchema,
  fault: z.strictObject({ kind: z.literal('httpError'), status: errorStatusSchema }).readonly(),
  steps: z.array(stepSchema).min(1).max(20).readonly(),
}).refine(({ steps }) => new Set(steps.map(step => step.id)).size === steps.length,
  { path: ['steps'], message: 'Step IDs must be unique.' })
  .refine(({ steps }) => steps.some(step => 'required' in step && step.required),
    { path: ['steps'], message: 'Add at least one required assertion.' }).readonly()

const fields = {
  format: z.literal('faultlab-portable-scenario'),
  schemaVersion,
  scenarioId: id,
  revisionId: id,
  contract: portableContractSchema,
}
export const portableScenarioSchema = versioned(z.strictObject({ ...fields, digest }).readonly())
export type PortableScenario = z.infer<typeof portableScenarioSchema>
export type Wire = string | Uint8Array

export function parseBoundedJson(wire: Wire, category: 'scenario' | 'result'): unknown {
  try {
    if (typeof wire === 'string' && wire.length > maxPortableBytes) throw new Error()
    const size = typeof wire === 'string' ? new TextEncoder().encode(wire).byteLength : wire.byteLength
    if (size > maxPortableBytes) throw new Error()
    return JSON.parse(typeof wire === 'string' ? wire : new TextDecoder('utf-8', { fatal: true }).decode(wire))
  } catch {
    throw new Error('Invalid portable ' + category + ': expected bounded UTF-8 JSON.')
  }
}

export async function createPortableScenario(contract: unknown, scenarioId: string = crypto.randomUUID()): Promise<PortableScenario> {
  const data = z.strictObject(fields).parse({
    format: 'faultlab-portable-scenario', schemaVersion: 1, scenarioId, revisionId: crypto.randomUUID(), contract,
  })
  const scenario = { ...data, digest: await canonicalDigest(data) }
  if (new TextEncoder().encode(JSON.stringify(scenario)).byteLength > maxPortableBytes) {
    throw new Error('Invalid portable scenario: serialized content exceeds 64 KiB.')
  }
  return portableScenarioSchema.parse(scenario)
}

export async function verifyPortableScenario(input: unknown): Promise<PortableScenario> {
  const parsed = portableScenarioSchema.safeParse(input)
  if (!parsed.success) throw new Error('Invalid portable scenario: unsupported version or schema.')
  const { digest: expected, ...content } = parsed.data
  if (await canonicalDigest(content) !== expected) throw new Error('Portable scenario identity does not match its content.')
  return parsed.data
}

export async function parsePortableScenario(wire: Wire) {
  return verifyPortableScenario(parseBoundedJson(wire, 'scenario'))
}
