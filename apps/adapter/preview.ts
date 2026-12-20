import { createHash } from 'node:crypto'
import { z } from 'zod'
import { pathname } from '../../packages/contracts/src/common.ts'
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
export const previewSchema = z.strictObject({
  id: projectIdSchema,
  assets: z.array(assetSchema).min(1).max(64),
  endpoint: pathname,
}).refine(({ assets, endpoint }) =>
  assets.every(asset => asset.pathname !== endpoint) &&
  new Set(assets.map(asset => asset.pathname)).size === assets.length &&
  assets.reduce((total, asset) => total + asset.body.length, 0) <= maxPreviewBytes)
export type Preview = z.infer<typeof previewSchema>

export const localResponseSchema = z.strictObject({
  status: z.union([z.literal(200), z.int().min(400).max(599)]),
  body: z.string().max(65536).refine(body => Buffer.byteLength(body) <= 65536),
})
export type LocalResponse = z.infer<typeof localResponseSchema>
export type PreviewProject = {
  id: string,
  assets: ReadonlyArray<Omit<z.infer<typeof assetSchema>, 'body'> & { body: string | Buffer }>,
  endpoint: { pathname: string, read: (signal: AbortSignal) => LocalResponse | Promise<LocalResponse> },
}

export function preparePreview(project: PreviewProject) {
  if (project.assets.length > 64 || typeof project.endpoint.read !== 'function') throw new Error('Invalid local preview.')
  let total = 0
  const assets = project.assets.map(asset => {
    const size = Buffer.byteLength(asset.body)
    total += size
    if (size > maxAssetBytes || total > maxPreviewBytes) throw new Error('Local preview asset budget exceeded.')
    return { ...asset, body: Buffer.from(asset.body) }
  })
  const parsed = previewSchema.safeParse({ id: project.id, assets, endpoint: project.endpoint.pathname })
  if (!parsed.success) throw new Error('Invalid local preview.')
  const sha256 = createHash('sha256')
  const sorted = [...assets].sort((left, right) => left.pathname < right.pathname ? -1 : 1)
  sha256.update(JSON.stringify([project.id, project.endpoint.pathname, sorted.map(({ pathname, contentType, body }) => [
    pathname, contentType, createHash('sha256').update(body).digest('hex'),
  ])]))
  return { preview: parsed.data, buildDigest: sha256.digest('hex') }
}
