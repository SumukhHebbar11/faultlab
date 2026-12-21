import { open } from 'node:fs/promises'
import { runGuarded } from './guardian.ts'
import { maxPortableBytes, parsePortableScenario, type Wire } from '../../packages/contracts/src/portable-scenario.ts'
import { executionConfig, preparePreview, type PreviewProject } from './preview.ts'
import { buildResult, modeSchema } from '../../packages/contracts/src/portable-result.ts'

export { createPortableScenario, parsePortableScenario } from '../../packages/contracts/src/portable-scenario.ts'
export { parsePortableResult, type PortableResult } from '../../packages/contracts/src/portable-result.ts'
export type { PreviewProject } from './preview.ts'

/** For paths chosen by trusted local test code, never by a scenario or report. */
export async function readPortableFile(path: string | URL) {
  await using file = await open(path, 'r')
  if (!(await file.stat()).isFile()) throw new Error('Expected a regular portable JSON file.')
  const bytes = Buffer.alloc(maxPortableBytes + 1)
  let size = 0
  while (size < bytes.length) {
    const { bytesRead } = await file.read(bytes, size, bytes.length - size, size)
    if (bytesRead === 0) break
    size += bytesRead
  }
  if (size > maxPortableBytes) throw new Error('Portable JSON exceeds 64 KiB.')
  return bytes.subarray(0, size)
}

/** Called only by the developer's own test entry point, not the controller. */
export async function runPortableScenario(wire: Wire, project: PreviewProject,
  options: { mode?: 'fault' | 'baseline', signal?: AbortSignal } = {}) {
  const scenario = await parsePortableScenario(wire)
  const mode = modeSchema.parse(options.mode ?? 'fault')
  if (project.id !== scenario.contract.projectId) throw new Error('Local preview project identity does not match the scenario.')
  const { preview, buildDigest, handlers, fixtureDigest } = preparePreview(project)
  if (!preview.assets.some(asset => asset.pathname === scenario.contract.entryPath && asset.contentType === 'text/html')) {
    throw new Error('Scenario entry is not registered as a local preview document.')
  }
  const { progress, browser, cleanup, failure } = await runGuarded({ kind: 'start', scenario, preview, mode },
    handlers, options.signal)
  return buildResult(scenario, buildDigest, mode, await executionConfig(preview, fixtureDigest), browser, cleanup, progress, failure)
}
