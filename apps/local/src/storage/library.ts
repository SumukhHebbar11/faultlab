import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { id } from '../../../../packages/contracts/src/common.ts'
import { parseVerifiedRevision, revisionDigest, scenarioRevisionSchema, scenarioMetadataSchema,
  type Scenario, type ScenarioContract, type ScenarioRevision } from '../../../../packages/contracts/src/scenario.ts'
import { ApiError } from '../api/error.ts'
import type { DataFiles } from './files.ts'
import type { StorageHealth } from './records.ts'

const maxRevisions = 1000
const metadataSchema = z.strictObject({
  schemaVersion: z.literal(1), scenario: scenarioMetadataSchema, revisionIds: z.array(id).min(1).max(maxRevisions),
}).refine(({ scenario, revisionIds }) => scenario.currentRevisionId === revisionIds.at(-1) &&
  new Set(revisionIds).size === revisionIds.length)
type Metadata = z.infer<typeof metadataSchema>

export class ScenarioLibrary {
  readonly heads = new Map<string, Metadata>()
  readonly revisions = new Map<string, ScenarioRevision>()

  private readonly files: DataFiles
  private readonly health: StorageHealth

  constructor(files: DataFiles, health: StorageHealth) {
    this.files = files
    this.health = health
  }

  async load() {
    for (const name of this.files.list('scenarios')) {
      const scenarioId = name.slice(0, -5)
      if (!name.endsWith('.json') || !id.safeParse(scenarioId).success) continue
      const metadata = this.health.read(scenarioId, () => this.files.read('scenarios', name, 65536), metadataSchema)
      if (!metadata) continue
      if (metadata.scenario.scenarioId !== scenarioId) { this.health.invalid.add(scenarioId); continue }
      this.heads.set(scenarioId, metadata)
      for (const [index, revisionId] of metadata.revisionIds.entries()) {
        const revision = this.health.read(revisionId, () => this.files.read('revisions', revisionId + '.json', 196608), scenarioRevisionSchema)
        try {
          if (!revision || revision.revisionId !== revisionId || revision.scenarioId !== scenarioId ||
              revision.parentRevisionId !== (metadata.revisionIds[index - 1] ?? null) || revision.contract.entryPath !== '/') {
            if (!this.health.unsupported.has(revisionId)) this.health.invalid.add(revisionId)
            continue
          }
          this.revisions.set(revisionId, await parseVerifiedRevision(revision))
        } catch { this.health.invalid.add(revisionId) }
      }
    }
  }

  get(scenarioId: string) {
    return this.heads.get(scenarioId) ?? this.health.missing(scenarioId, 'SCENARIO_NOT_FOUND', 'This saved scenario was not found.')
  }

  revision(revisionId: string) {
    return this.revisions.get(revisionId) ?? this.health.missing(revisionId, 'REVISION_NOT_FOUND', 'This saved revision was not found.')
  }

  ownedRevision(scenarioId: string, revisionId: string) {
    if (!this.get(scenarioId).revisionIds.includes(revisionId)) throw new ApiError(404, 'REVISION_NOT_FOUND', 'This revision does not belong to that scenario.')
    return this.revision(revisionId)
  }

  details(scenarioId: string) {
    const { scenario, revisionIds } = this.get(scenarioId)
    const revisions = revisionIds.slice().reverse().flatMap(revisionId => {
      const revision = this.revisions.get(revisionId)
      return revision ? [{ revisionId, parentRevisionId: revision.parentRevisionId, createdAt: revision.createdAt,
        digest: revision.digest, title: revision.contract.title }] : []
    })
    return { scenario, revision: this.revisions.get(scenario.currentRevisionId) ?? null, revisions }
  }

  async save(contract: ScenarioContract, scenarioId: string = randomUUID(), parentRevisionId: string | null = null) {
    const digest = await revisionDigest(contract)
    // No await from the compare-and-swap through publishing the new head.
    const metadata = parentRevisionId ? this.get(scenarioId) : undefined
    if (metadata && (metadata.scenario.currentRevisionId !== parentRevisionId || metadata.scenario.archived)) {
      throw new ApiError(409, 'STALE_SCENARIO', 'The scenario changed or was archived. Reload it before editing again.')
    }
    if (parentRevisionId) this.revision(parentRevisionId)
    if (this.revisions.size >= maxRevisions) throw new ApiError(409, 'LIBRARY_FULL', 'The local library has reached its revision limit.')
    const createdAt = new Date().toISOString()
    const revisionId = randomUUID()
    const revision = scenarioRevisionSchema.parse({ schemaVersion: 1, scenarioId, revisionId, parentRevisionId, createdAt, digest, contract })
    const scenario = scenarioMetadataSchema.parse({ schemaVersion: 1, scenarioId, currentRevisionId: revisionId,
      generation: (metadata?.scenario.generation ?? 0) + 1, archived: false, updatedAt: createdAt })
    this.health.write(() => {
      this.files.write('revisions', revisionId + '.json', JSON.stringify(revision))
      this.writeMetadata(scenario, [...(metadata?.revisionIds ?? []), revisionId], !!metadata)
    })
    this.revisions.set(revisionId, revision)
    return { scenario, revision }
  }

  archive(scenarioId: string, generation: number, archived: boolean) {
    const metadata = this.get(scenarioId)
    if (generation !== metadata.scenario.generation) {
      throw new ApiError(409, 'STALE_SCENARIO', 'The scenario changed. Reload it before changing its archive status.')
    }
    if (archived === metadata.scenario.archived) return metadata.scenario
    const scenario = scenarioMetadataSchema.parse({ ...metadata.scenario, archived, generation: generation + 1, updatedAt: new Date().toISOString() })
    this.health.write(() => this.writeMetadata(scenario, metadata.revisionIds, true))
    return scenario
  }

  private writeMetadata(scenario: Scenario, revisionIds: string[], replace: boolean) {
    const metadata = metadataSchema.parse({ schemaVersion: 1, scenario, revisionIds })
    this.files.write('scenarios', scenario.scenarioId + '.json', JSON.stringify(metadata), replace)
    this.heads.set(scenario.scenarioId, metadata)
  }
}
