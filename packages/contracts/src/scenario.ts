import { z } from 'zod'
import { dateTime, digest, id, normalizedText, pathname, schemaVersion } from './common.ts'
import { demoEntryPaths } from './demo.ts'

// Deliberately no local-target branch until independent confinement is verified.
export const demoTargetSchema = z.strictObject({ kind: z.literal('demo') }).readonly()
export const expectedMatchesSchema = z.int().min(1).max(5)
export const endpointRuleSchema = z.strictObject({
  method: z.literal('GET'),
  pathname,
  expectedMatches: expectedMatchesSchema.default(1),
}).readonly()

export const errorStatusSchema = z.literal([400, 401, 403, 404, 429, 500, 502, 503, 504])
const holdHint = 'Enter a whole number from 100 to 5,000 ms, for example 1100.'
export const delayMsSchema = z.int(holdHint).min(100, holdHint).max(5000, holdHint)
export const overrideContentTypeSchema = z.enum(['application/json', 'text/plain'])
export const faultSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('httpError'), status: errorStatusSchema }),
  z.strictObject({ kind: z.literal('responseDelay'), ms: delayMsSchema }),
  z.strictObject({ kind: z.literal('abort') }),
  z.strictObject({
    kind: z.literal('override'),
    contentType: overrideContentTypeSchema,
    body: z.string().max(16 * 1024).refine(
      (body) => new TextEncoder().encode(body).byteLength <= 16 * 1024,
      'Override must fit in 16 KiB of UTF-8 text.',
    ),
  }),
]).readonly()

const locatorText = z.string().min(1).max(120).refine((text) => text.trim().length > 0, 'Expected a non-blank locator.')
export const locatorRoleSchema = z.enum(['alert', 'button', 'checkbox', 'combobox', 'heading', 'link', 'list', 'listitem', 'radio', 'region', 'status', 'tab', 'tabpanel', 'textbox'])
const roles = locatorRoleSchema
const roleLocator = z.strictObject({ kind: z.literal('role'), role: roles, name: locatorText })
const testIdLocator = z.strictObject({ kind: z.literal('testId'), value: locatorText })
export const locatorSchema = z.discriminatedUnion('kind', [roleLocator, testIdLocator]).readonly()

export const stepIdSchema = z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/)
const stepFields = { id: stepIdSchema, locator: locatorSchema }
const assertionFields = {
  ...stepFields,
  timeoutMs: z.int().min(100).max(8000).default(3000),
  required: z.boolean().default(true),
}
export const stepSchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...stepFields, kind: z.literal('click') }),
  z.strictObject({
    ...stepFields,
    kind: z.literal('fill'),
    // The runner must also inspect the resolved element before filling by test ID or role.
    locator: z.discriminatedUnion('kind', [roleLocator.extend({ role: z.literal('textbox') }), testIdLocator]).readonly(),
    value: z.string().max(512),
  }),
  z.strictObject({ ...assertionFields, kind: z.literal('visible') }),
  z.strictObject({ ...assertionFields, kind: z.literal('notVisible') }),
  z.strictObject({ ...assertionFields, kind: z.literal('textEquals'), expected: normalizedText(512) }),
]).readonly()

export const scenarioContractSchema = z.strictObject({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1024).optional(),
  target: demoTargetSchema,
  entryPath: z.enum(demoEntryPaths),
  rule: endpointRuleSchema,
  fault: faultSchema,
  steps: z.array(stepSchema).min(1).max(20).readonly(),
}).refine(
  ({ steps }) => new Set(steps.map((step) => step.id)).size === steps.length,
  { path: ['steps'], message: 'Step IDs must be unique.' },
).refine(
  ({ steps }) => steps.some((step) => 'required' in step && step.required),
  { path: ['steps'], message: 'At least one required assertion is needed.' },
).readonly()

export const scenarioSchema = z.strictObject({
  schemaVersion,
  scenarioId: id,
  currentRevisionId: id,
}).readonly()

export const scenarioMetadataSchema = scenarioSchema.unwrap().extend({
  generation: z.int().positive(),
  archived: z.boolean(),
  updatedAt: dateTime,
}).readonly()

export const scenarioRevisionSchema = z.strictObject({
  schemaVersion,
  scenarioId: id,
  revisionId: id,
  parentRevisionId: id.nullable(),
  createdAt: dateTime,
  digest,
  contract: scenarioContractSchema,
}).refine(
  ({ parentRevisionId, revisionId }) => parentRevisionId !== revisionId,
  { path: ['parentRevisionId'], message: 'A revision cannot be its own parent.' },
).readonly()

type CanonicalJson = string | number | boolean | null | readonly CanonicalJson[] | { readonly [key: string]: CanonicalJson }
function canonicalJson(value: CanonicalJson): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']'
  const fields = value as { readonly [key: string]: CanonicalJson }
  return '{' + Object.keys(fields).sort().map((key) => JSON.stringify(key) + ':' + canonicalJson(fields[key]!)).join(',') + '}'
}

/** Computes identity after validation and defaults. */
export async function revisionDigest(contract: unknown): Promise<string> {
  const { description, ...required } = scenarioContractSchema.parse(contract)
  return canonicalDigest(description === undefined ? required : { ...required, description })
}

export async function canonicalDigest(value: CanonicalJson): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJson(value))
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Validate a persisted revision and verify its canonical identity without rewriting it. */
export async function parseVerifiedRevision(input: unknown): Promise<ScenarioRevision> {
  const revision = scenarioRevisionSchema.parse(input)
  if (await revisionDigest(revision.contract) !== revision.digest) {
    throw new Error('Revision digest does not match the validated contract.')
  }
  return revision
}

export type EndpointRule = z.infer<typeof endpointRuleSchema>
export type Fault = z.infer<typeof faultSchema>
export type Locator = z.infer<typeof locatorSchema>
export type Step = z.infer<typeof stepSchema>
export type ScenarioContract = z.infer<typeof scenarioContractSchema>
export type Scenario = z.infer<typeof scenarioMetadataSchema>
export type ScenarioRevision = z.infer<typeof scenarioRevisionSchema>
