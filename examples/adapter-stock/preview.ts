import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import type { PreviewProject } from '../../apps/adapter/index.ts'

// Separate Vite project: its React entry imports no FaultLab code. Only this
// developer-owned test entry point registers compiled assets and the local GET.
export async function stockPreview(fixed: boolean) {
  const output = await build({
    root: fileURLToPath(new URL('./', import.meta.url)),
    configFile: false, envFile: false, logLevel: 'error',
    define: { FIXED: JSON.stringify(fixed) }, build: { write: false },
  })
  if (Array.isArray(output) || !('output' in output)) throw new Error('Expected one preview build.')
  let hits = 0
  const assets: PreviewProject['assets'] = output.output.map(asset => {
    if (asset.type === 'chunk') {
      return { pathname: '/' + asset.fileName, contentType: 'application/javascript', body: asset.code }
    }
    if (asset.fileName !== 'index.html' || typeof asset.source !== 'string') throw new Error('Unexpected preview asset.')
    return { pathname: '/', contentType: 'text/html', body: asset.source }
  })
  const project: PreviewProject = {
    id: 'synthetic-stock',
    assets,
    endpoint: { pathname: '/api/stock', read: () => {
      hits++
      return { status: 200, body: '{"stock":"In stock"}' }
    } },
  }
  return { project, hits: () => hits }
}
