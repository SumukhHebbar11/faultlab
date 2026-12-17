import { z } from 'zod'

export const schemaVersion = z.literal(1, { error: 'Unsupported or missing schema version; expected version 1.' })
const versionEnvelope = z.looseObject({ schemaVersion })

// Check the envelope before nested discriminators, which can change in future versions.
export function versioned<T extends z.ZodType>(schema: T) {
  return z.preprocess((input, context) => {
    const result = versionEnvelope.safeParse(input)
    if (!result.success) {
      for (const { path, message } of result.error.issues) context.addIssue({ code: 'custom', path, message })
    }
    return input
  }, schema)
}

export const id = z.uuid()
export const dateTime = z.iso.datetime()
export const digest = z.string().regex(/^[a-f0-9]{64}$/, 'Expected a lowercase SHA-256 digest.')
export const normalizedText = (max: number) => z.string().max(max).transform((text) => text.trim().replace(/\s+/g, ' '))
const base = 'http://127.0.0.1'

// Require an already-canonical, rooted path. URL parsing must not normalize it
// into a different path or authority. In particular, never decode %2F/%5C.
export const pathname = z.string().min(1).max(512).refine((value) => {
  if (!value.startsWith('/') || value.startsWith('//') || /[\\?#*\s]|\p{Cc}|%(?![a-f\d]{2})/iu.test(value)) return false
  const parsed = new URL(value, base)
  return parsed.origin === base && parsed.pathname === value
}, 'Expected a canonical rooted path, without a query, fragment, or pattern.')
