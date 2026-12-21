import { createHash } from 'node:crypto'
import { z } from 'zod'
import { digest, pathname } from '../../packages/contracts/src/common.ts'
import { errorBodySchema, maxSupporting } from '../../packages/contracts/src/portable-result.ts'
import { canonicalDigest } from '../../packages/contracts/src/scenario.ts'
import { projectIdSchema } from '../../packages/contracts/src/portable-scenario.ts'

const maxAssetBytes = 2 * 1024 * 1024
const maxPreviewBytes = 8 * 1024 * 1024
export const mediaTypes = {
  'text/html': 'document',
  'application/javascript': 'script',
  'text/css': 'stylesheet',
  'image/png': 'image',
  'image/jpeg': 'image',
  'image/webp': 'image',
  'image/svg+xml': 'image',
  'font/woff2': 'font',
} as const
const assetType = z.enum(Object.keys(mediaTypes) as [keyof typeof mediaTypes, ...(keyof typeof mediaTypes)[]])
export const requestsLimit = 128
export const requestId = z.int().min(1).max(requestsLimit)

const assetSchema = z.strictObject({
  pathname, contentType: assetType, body: z.instanceof(Buffer).refine(body => body.length <= maxAssetBytes),
})
const supportingPath = pathname.refine(path => /^\/[a-zA-Z0-9._~-]+(?:\/[a-zA-Z0-9._~-]+)*$/.test(path))
export const previewSchema = z.strictObject({
  id: projectIdSchema,
  assets: z.array(assetSchema).min(1).max(64),
  endpoint: pathname,
  supporting: z.array(supportingPath).max(maxSupporting),
  errorBody: errorBodySchema,
}).refine(({ assets, endpoint, supporting }) =>
  new Set([endpoint, ...supporting, ...assets.map(asset => asset.pathname)]).size === assets.length + supporting.length + 1 &&
  assets.reduce((total, asset) => total + asset.body.length, 0) <= maxPreviewBytes)
export type Preview = z.infer<typeof previewSchema>

export const localResponseSchema = z.strictObject({
  status: z.union([z.literal(200), z.int().min(400).max(599)]),
  body: z.string().max(65536).refine(body => Buffer.byteLength(body) <= 65536),
})
export type LocalResponse = z.infer<typeof localResponseSchema>
type Read = (signal: AbortSignal) => LocalResponse | Promise<LocalResponse>
const handler = z.strictObject({ pathname, read: z.custom<Read>(value => typeof value === 'function') })
const registration = z.strictObject({
  id: projectIdSchema, assets: z.array(z.unknown()).min(1).max(64),
  endpoint: handler, supporting: z.array(handler).max(maxSupporting).default([]),
  errorBody: errorBodySchema.default('json'), fixtureDigest: digest.optional(),
})
export type PreviewProject = {
  id: string,
  assets: ReadonlyArray<Omit<z.infer<typeof assetSchema>, 'body'> & { body: string | Buffer }>,
  endpoint: z.infer<typeof handler>,
  supporting?: ReadonlyArray<z.infer<typeof handler>>,
  errorBody?: z.infer<typeof errorBodySchema>,
  fixtureDigest?: string,
}

export async function executionConfig(preview: Preview, fixtureDigest?: string) {
  return {
    endpoint: await canonicalDigest(preview.endpoint),
    supporting: (await Promise.all(preview.supporting.map(path => canonicalDigest(path)))).sort(),
    errorBody: preview.errorBody, fixtureDigest: fixtureDigest ?? null,
  }
}

export function preparePreview(project: PreviewProject) {
  const registered = registration.safeParse(project)
  if (!registered.success) throw new Error('Invalid local preview.')
  const { id, endpoint, supporting, errorBody, fixtureDigest } = registered.data
  let total = 0
  const assets = project.assets.map(asset => {
    const size = Buffer.byteLength(asset.body)
    total += size
    if (size > maxAssetBytes || total > maxPreviewBytes) throw new Error('Local preview asset budget exceeded.')
    return { ...asset, body: Buffer.from(asset.body) }
  })
  const parsed = previewSchema.safeParse({ id, assets, endpoint: endpoint.pathname, errorBody,
    supporting: supporting.map(route => route.pathname) })
  if (!parsed.success) throw new Error('Invalid local preview.')
  const sha256 = createHash('sha256')
  const sorted = [...assets].sort((left, right) => left.pathname < right.pathname ? -1 : 1)
  sha256.update(JSON.stringify([id, endpoint.pathname, sorted.map(({ pathname, contentType, body }) => [
    pathname, contentType, createHash('sha256').update(body).digest('hex'),
  ])]))
  return { preview: parsed.data, buildDigest: sha256.digest('hex'), fixtureDigest,
    handlers: [endpoint, ...supporting].map(route => route.read) }
}
