import { z } from 'zod'
import { comparisonRecordSchema, runReportSchema, runSnapshotSchema, type RunReport, type RunSnapshot,
  type StartRun } from '../../../../packages/contracts/src/api.ts'
import { digest, id } from '../../../../packages/contracts/src/common.ts'
import { maxScreenshotBytes, runManifestSchema, type Evidence } from '../../../../packages/contracts/src/run.ts'
import { settingsSchema } from '../../../../packages/contracts/src/settings.ts'
import { compareRuns } from '../../../../packages/contracts/src/comparison.ts'
import { ApiError } from '../api/error.ts'
import { artifactEvent, emptyEvidence, type Artifact } from '../runner/protocol.ts'
import { sha256, type DataFiles } from './files.ts'
import type { StorageHealth } from './records.ts'
import { selectRemovals } from './retention.ts'

const preferencesSchema = z.strictObject({
  schemaVersion: z.literal(1), generation: z.int().nonnegative(), preferences: settingsSchema,
})
const admissionSchema = z.strictObject({
  clientRequestId: id, fingerprint: digest, run: runSnapshotSchema,
})
const entrySchema = z.discriminatedUnion('state', [
  admissionSchema.extend({ state: z.literal('admitted') }).refine(({ run }) => run.manifest.phase === 'accepted'),
  admissionSchema.extend({ state: z.literal('terminal'), report: runReportSchema, png: digest.nullable() })
    .refine(({ run, report, png }) => JSON.stringify(run) === JSON.stringify(report.run) &&
      !!png === !!report.evidence.screenshot && run.manifest.faultCounts.confirmed === report.evidence.faults.length),
])
const envelopeSchema = z.strictObject({ schemaVersion: z.literal(1), checksum: digest, payload: entrySchema })
type Entry = z.infer<typeof entrySchema>
type Terminal = Extract<Entry, { state: 'terminal' }>

const maxRecords = 1000
const pngName = (runId: string) => runId + '.png'
const jsonName = (runId: string) => runId + '.json'
const optionalBytes = (evidence: Evidence) =>
  (evidence.network.length ? Buffer.byteLength(JSON.stringify(evidence.network)) : 0) +
  (evidence.console.length ? Buffer.byteLength(JSON.stringify(evidence.console)) : 0) + (evidence.screenshot?.bytes ?? 0)
const fileLimit = 1024 * 1024

export function summarize(run: RunSnapshot) {
  const { manifest, title, pathname, observations, steps } = run
  return { manifest, title, pathname, assertions: {
    passed: observations.filter(row => row.outcome === 'passed').length,
    failed: observations.filter(row => row.outcome === 'failed').length,
    total: steps.filter(step => step.kind !== 'click' && step.kind !== 'fill').length,
  } }
}

export class RunHistory {
  readonly records = new Map<string, Entry>()
  readonly paired = new Map<string, z.infer<typeof comparisonRecordSchema>>()
  private readonly requests = new Map<string, string>()
  private unreadableRuns = false
  private preferences = preferencesSchema.parse({ schemaVersion: 1, generation: 0, preferences: { schemaVersion: 1 } })

  private readonly files: DataFiles
  private readonly health: StorageHealth

  constructor(files: DataFiles, health: StorageHealth) {
    this.files = files
    this.health = health
  }

  load() {
    const saved = this.health.read('preferences', () => this.files.read('settings', 'preferences.json', 4096), preferencesSchema)
    if (saved) this.preferences = saved
    for (const name of this.files.list('runs')) {
      const runId = name.slice(0, -5)
      if (!name.endsWith('.json') || !id.safeParse(runId).success) continue
      const entry = this.health.read(runId, () => this.files.read('runs', name, fileLimit), envelopeSchema)
      if (!entry) { this.unreadableRuns = true; continue }
      const { payload } = entry
      if (payload.run.manifest.runId !== runId || sha256(JSON.stringify(payload)) !== entry.checksum ||
          this.requests.has(payload.clientRequestId)) {
        this.health.invalid.add(runId)
        this.unreadableRuns = true
        continue
      }
      this.records.set(runId, payload)
      this.requests.set(payload.clientRequestId, runId)
      if (payload.state === 'admitted') {
        try { this.interrupt(payload) } catch { /* expose the interruption even when the disk is unwritable */ }
      }
    }
    for (const name of this.files.list('comparisons')) {
      if (!name.endsWith('.json')) continue
      const key = name.slice(0, -5)
      const pair = this.health.read(key, () => this.files.read('comparisons', name, 4096), comparisonRecordSchema)
      if (pair && key === this.pairKey(pair.left, pair.right)) this.paired.set(key, pair)
      else if (pair) this.health.invalid.add(key)
    }
    this.maintain()
  }

  get(runId: string) {
    return this.records.get(runId) ?? this.health.missing(runId, 'RUN_NOT_FOUND', 'This run was not found in saved history.')
  }

  report(runId: string) {
    const item = this.get(runId)
    if (item.state !== 'terminal') throw new ApiError(409, 'RUN_ACTIVE', 'Evidence is available after cleanup and terminal commit.')
    return item.report
  }

  private maintain() {
    try { this.prune() } catch { /* visible through storage status; do not interrupt a committed run */ }
  }

  existing(input: StartRun) {
    const runId = this.requests.get(input.clientRequestId)
    if (runId && this.get(runId).fingerprint !== this.fingerprint(input)) {
      throw new ApiError(409, 'DUPLICATE_KEY', 'This request ID already refers to different run inputs.')
    }
    return runId
  }

  admit(run: RunSnapshot, input: StartRun) {
    if (this.unreadableRuns) throw new ApiError(409, 'HISTORY_UNAVAILABLE',
      'Some run records could not be loaded. Restore them before starting another run so a previous request cannot be executed twice.')
    if (this.records.size >= maxRecords) throw new ApiError(409, 'HISTORY_FULL', 'Local history has reached its run limit. See the storage recovery guide.')
    const entry = { state: 'admitted', run, clientRequestId: input.clientRequestId, fingerprint: this.fingerprint(input) } as const
    this.write(entry, false)
    this.requests.set(entry.clientRequestId, run.manifest.runId)
  }

  private fingerprint(input: StartRun) {
    return sha256(JSON.stringify([input.revisionId, input.variant, input.buildLabel]))
  }

  private write(entry: Entry, replace = true) {
    const payload = entrySchema.parse(entry)
    const runId = payload.run.manifest.runId
    const raw = JSON.stringify({ schemaVersion: 1, checksum: sha256(JSON.stringify(payload)), payload })
    this.health.write(() => this.files.write('runs', jsonName(runId), raw, replace))
    this.records.set(runId, payload)
  }

  private interrupt(entry: Entry) {
    const { run } = entry
    if (run.manifest.phase === 'finished') return
    const { cancelRequested: _, ...fields } = run.manifest
    const manifest = runManifestSchema.parse({ ...fields, phase: 'finished',
      finishedAt: new Date(Math.max(Date.now(), Date.parse(fields.acceptedAt))).toISOString(),
      verdict: { kind: 'EXECUTION_ERROR', reason: 'INTERRUPTED' } })
    const terminal = { ...run, manifest, cleanup: 'unverified' as const, events: [], cursor: run.cursor + 1 }
    const ended = { ...entry, state: 'terminal' as const, run: terminal, png: null,
      report: runReportSchema.parse({ run: terminal, evidence: emptyEvidence(fields.runId) }) }
    // If recovery itself hits a write failure the authoritative UI state is still
    // interrupted; the original admission remains recoverable on the next start.
    this.records.set(fields.runId, ended)
    this.write(ended)
    this.removeArtifact(fields.runId)
  }

  finish(report: RunReport, artifact: Artifact | undefined) {
    const runId = report.run.manifest.runId
    const prior = this.get(runId)
    let png: string | null = null
    const shot = report.evidence.screenshot
    if (shot) {
      try {
        if (!artifact || artifact.runId !== runId || artifact.evidenceId !== shot.evidenceId || artifact.bytes.length !== shot.bytes ||
            !artifactEvent.safeParse({ kind: 'artifact', ...artifact }).success) throw new Error('Screenshot does not match checkpoint.')
        this.health.write(() => this.files.write('artifacts', pngName(runId), artifact.bytes))
        png = sha256(artifact.bytes)
      } catch {
        report = { ...report, evidence: { ...report.evidence, screenshot: null,
          captureStatus: { screenshot: 'failed', console: report.evidence.captureStatus?.console ?? 'unavailable' } } }
      }
    }
    this.write({ ...prior, state: 'terminal', run: report.run, report, png })
    this.maintain()
  }

  png(runId: string, evidenceId: string) {
    const entry = this.get(runId)
    if (entry.state === 'terminal' && entry.png && entry.report.evidence.screenshot?.evidenceId === evidenceId) {
      try {
        const bytes = this.files.read('artifacts', pngName(runId), maxScreenshotBytes)
        if (bytes && bytes.length === entry.report.evidence.screenshot.bytes &&
            sha256(bytes) === entry.png && artifactEvent.safeParse({ kind: 'artifact', runId, evidenceId, bytes }).success) return bytes
      } catch { /* do not disclose a filesystem path */ }
    }
    throw new ApiError(404, 'ARTIFACT_NOT_FOUND', 'This screenshot is not available for that run.')
  }

  ordered() {
    return Array.from(this.records.values()).sort((a, b) =>
      b.run.manifest.acceptedAt.localeCompare(a.run.manifest.acceptedAt) || b.run.manifest.runId.localeCompare(a.run.manifest.runId))
  }

  private diagnosticRuns() {
    return this.ordered().filter((entry): entry is Terminal => entry.state === 'terminal' && optionalBytes(entry.report.evidence) > 0)
  }

  private removeArtifact(runId: string) {
    this.health.write(() => this.files.remove('artifacts', pngName(runId)))
  }

  prune(manual = false) {
    const entries = this.diagnosticRuns()
    const removals = manual ? entries.reverse().map(entry => entry.run.manifest.runId) : selectRemovals(entries.flatMap(entry => {
      const { manifest } = entry.run
      return manifest.phase === 'finished' ? [{ id: manifest.runId, finishedAt: Date.parse(manifest.finishedAt),
        bytes: optionalBytes(entry.report.evidence) }] : []
    }), this.preferences.preferences.retention, Date.now())
    for (const runId of removals) {
      const entry = this.get(runId)
      if (entry.state !== 'terminal') continue
      const evidence = entry.report.evidence
      const screenshot = evidence.captureStatus?.screenshot
      this.write({ ...entry, png: null, report: { ...entry.report, evidence: {
        ...evidence, network: [], console: [], screenshot: null,
        diagnosticsRemoved: { reason: manual ? 'manual' : 'retention',
          network: !!evidence.network.length, console: !!evidence.console.length, screenshot: !!evidence.screenshot },
        captureStatus: { screenshot: screenshot && screenshot !== 'captured' ? screenshot : 'unavailable',
          console: evidence.captureStatus?.console ?? 'unavailable' },
      } } })
    }
    // Retry known orphan cleanup after a crash between committing a removal and
    // unlinking the image. Never touch files for an unknown or damaged record.
    for (const name of this.files.list('artifacts')) {
      const runId = name.slice(0, -4)
      const entry = this.records.get(runId)
      if (name.endsWith('.png') && entry?.state === 'terminal' && !entry.png) this.removeArtifact(runId)
    }
  }

  get settings() { return this.preferences.preferences }

  settingsStatus() {
    const diagnostics = this.diagnosticRuns()
    return { preferences: this.settings, generation: this.preferences.generation, storage: {
      bytes: this.files.usage(), diagnosticsBytes: diagnostics.reduce((sum, entry) => sum + optionalBytes(entry.report.evidence), 0),
      diagnosticsRuns: diagnostics.length,
      affectedRuns: this.ordered().filter(entry => entry.state === 'terminal' && entry.report.evidence.diagnosticsRemoved).length,
      invalidRecords: this.health.invalid.size, unsupportedRecords: this.health.unsupported.size, writeFailed: this.health.writeFailed,
    } }
  }

  updateSettings(input: Omit<z.infer<typeof preferencesSchema>, 'schemaVersion'>) {
    if (this.health.invalid.has('preferences') || this.health.unsupported.has('preferences')) {
      this.health.missing('preferences', 'SETTINGS_NOT_FOUND', 'Preferences were not found.')
    }
    if (input.generation !== this.preferences.generation) throw new ApiError(409, 'STALE_SETTINGS', 'Preferences changed. Refresh and try again.')
    const updated = preferencesSchema.parse({ ...input, schemaVersion: 1, generation: input.generation + 1 })
    this.health.write(() => this.files.write('settings', 'preferences.json', JSON.stringify(updated), input.generation !== 0))
    this.preferences = updated
    this.maintain()
    return this.settingsStatus()
  }

  private pairKey(left: string, right: string) { return left + '_' + right }

  recordComparison(left: string, right: string) {
    const comparison = compareRuns(this.report(left), this.report(right))
    const { outcome } = comparison.result
    if (outcome !== 'fixVerified' && outcome !== 'regression') return comparison
    const key = this.pairKey(left, right)
    if (this.paired.has(key)) return comparison
    if (this.paired.size >= maxRecords) throw new ApiError(409, 'COMPARISONS_FULL', 'The saved comparison limit has been reached.')
    const record = comparisonRecordSchema.parse({ schemaVersion: 1, left, right, outcome, recordedAt: new Date().toISOString() })
    this.health.write(() => this.files.write('comparisons', jsonName(key), JSON.stringify(record)))
    this.paired.set(key, record)
    return comparison
  }

  comparisons() {
    return Array.from(this.paired.values()).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)).filter(pair => {
      const left = this.records.get(pair.left)
      const right = this.records.get(pair.right)
      return left?.state === 'terminal' && right?.state === 'terminal' && compareRuns(left.report, right.report).result.outcome === pair.outcome
    }).slice(0, 8)
  }
}
