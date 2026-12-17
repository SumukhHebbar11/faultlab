import { randomUUID } from 'node:crypto'
import { runEventSchema, runManifestSchema, type Evidence, type FaultProof, type RunEvent, type RunManifest,
  type StepObservation } from '../../../../packages/contracts/src/run.ts'
import { runReportSchema, type RunReport, type RunSnapshot, type StartRun } from '../../../../packages/contracts/src/api.ts'
import type { ScenarioRevision } from '../../../../packages/contracts/src/scenario.ts'
import { capture, emptyEvidence, viewport, type Artifact } from '../runner/protocol.ts'
import { actionMs } from '../runner/steps.ts'
import { environment, runAdmittedScenario, runnerAvailable } from '../runner/supervisor.ts'

export class ApiError extends Error {
  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
  readonly status: number
  readonly code: string
}

type Payload<T = RunEvent> = T extends RunEvent ? Pick<T, 'type' | 'data'> : never

class SessionRun {
  readonly stop = new AbortController()
  readonly elapsedFrom = performance.now()
  readonly events: RunEvent[] = []
  readonly listeners = new Set<(event: RunEvent) => void>()
  readonly revision: ScenarioRevision
  private evidence: Evidence
  private artifact?: Artifact
  manifest: RunManifest
  observations: StepObservation[] = []
  faults: FaultProof[] = []
  cleanup: RunSnapshot['cleanup'] = 'pending'
  cursor = 0

  constructor(revision: ScenarioRevision, input: StartRun) {
    this.revision = revision
    this.manifest = runManifestSchema.parse({
      schemaVersion: 1, runId: randomUUID(), revisionId: revision.revisionId, revisionDigest: revision.digest,
      target: { kind: 'demo', variant: input.variant }, buildLabel: input.buildLabel,
      viewport, timeouts: { launchMs: 10000, navigationMs: 10000, actionMs, runMs: 60000, cleanupMs: 5000 },
      versions: { runner: 'm5', browser: 'pending' }, environment, capture,
      faultCounts: { expected: revision.contract.rule.expectedMatches, matched: 0, confirmed: 0 },
      acceptedAt: new Date().toISOString(), phase: 'accepted', cancelRequested: false,
    })
    this.evidence = emptyEvidence(this.manifest.runId)
    this.publish({ type: 'snapshot', data: this.manifest })
  }

  publish(payload: Payload) {
    const event = runEventSchema.parse({ schemaVersion: 1, runId: this.manifest.runId,
      seq: this.cursor + 1, at: Math.min(65000, performance.now() - this.elapsedFrom), ...payload })
    this.cursor = event.seq
    this.events.push(event)
    if (this.events.length > 256) this.events.shift()
    for (const listener of this.listeners) listener(event)
  }

  phase(phase: Exclude<RunManifest['phase'], 'finished'>) {
    if (this.manifest.phase === 'finished') return
    // A late browser observation cannot move a cancelling run back to running.
    if (this.manifest.phase === 'finalizing' && phase !== 'finalizing') return
    this.manifest = { ...this.manifest, phase, cancelRequested: this.stop.signal.aborted }
    this.publish({ type: 'phase', data: { phase, cancelRequested: this.manifest.cancelRequested } })
  }

  cancel() {
    if (this.manifest.phase === 'finished' || this.stop.signal.aborted) return
    this.stop.abort()
    this.phase('finalizing')
  }

  summary() {
    const { title, rule: { pathname } } = this.revision.contract
    return { manifest: this.manifest, title, pathname }
  }

  snapshot(): RunSnapshot {
    return { ...this.summary(), cleanup: this.cleanup, cursor: this.cursor, events: this.events, observations: this.observations, faults: this.faults,
      steps: this.revision.contract.steps.map(step => ({ id: step.id, kind: step.kind,
        required: 'required' in step && step.required })) }
  }

  report(): RunReport {
    if (this.manifest.phase !== 'finished') throw new ApiError(409, 'RUN_ACTIVE', 'Evidence is available after cleanup and terminal commit.')
    return runReportSchema.parse({ run: this.snapshot(), evidence: this.evidence })
  }

  png(evidenceId: string): Buffer {
    if (this.manifest.phase !== 'finished' || this.artifact?.evidenceId !== evidenceId ||
        this.evidence.screenshot?.evidenceId !== evidenceId) {
      throw new ApiError(404, 'ARTIFACT_NOT_FOUND', 'This screenshot is not available for that run.')
    }
    return this.artifact.bytes
  }

  async execute(input: StartRun) {
    const { runId, acceptedAt } = this.manifest
    this.phase('preparing')
    let verdict: Extract<RunManifest, { phase: 'finished' }>['verdict']
    try {
      const { manifest, evidence, artifact, diagnostics } = await runAdmittedScenario({ revision: this.revision,
        variant: input.variant, buildLabel: input.buildLabel }, this.stop.signal, { runId, acceptedAt, observe: message => {
          if (message.kind === 'activity') {
            if (message.data.kind === 'browserReady') this.phase('running')
            this.publish({ type: 'activity', data: message.data })
          } else if (message.kind === 'boot') {
            this.manifest = { ...this.manifest, versions: { ...this.manifest.versions, browser: message.version } }
          } else if (message.kind === 'snapshot') {
            const { evidence, matched } = message.data
            this.evidence = evidence
            const previous = this.manifest.faultCounts
            const confirmed = evidence.faults.length
            this.faults = evidence.faults
            if (matched !== previous.matched || confirmed !== previous.confirmed) {
              const faultCounts = { ...previous, matched, confirmed }
              this.manifest = { ...this.manifest, faultCounts }
              this.publish({ type: 'fault', data: faultCounts })
            }
            this.recordSteps(evidence.steps)
          } else if (message.kind === 'finishing' && this.manifest.phase !== 'finalizing') {
            this.phase('finalizing')
          }
        } })
      this.recordSteps(evidence.steps)
      this.faults = evidence.faults
      this.evidence = evidence
      if (artifact) this.artifact = artifact
      this.manifest = { ...this.manifest, versions: manifest.versions, faultCounts: manifest.faultCounts }
      this.cleanup = diagnostics.active === 0 && runnerAvailable() ? 'verified' : 'unverified'
      verdict = manifest.verdict
    } catch {
      this.evidence.screenshot = null
      if (this.evidence.captureStatus?.screenshot === 'captured') this.evidence.captureStatus.screenshot = 'failed'
      this.cleanup = 'unverified'
      verdict = { kind: 'EXECUTION_ERROR', reason: 'RUNNER_CRASH' }
    }
    if (this.manifest.phase !== 'finalizing') this.phase('finalizing')
    // No await between arbitration and the terminal commit.
    if (this.stop.signal.aborted) verdict = { kind: 'EXECUTION_ERROR', reason: 'CANCELLED' }
    const { cancelRequested: _, ...fields } = this.manifest as Exclude<RunManifest, { phase: 'finished' }>
    const terminal = runManifestSchema.parse({ ...fields, phase: 'finished', verdict,
      finishedAt: new Date(Math.max(Date.now(), Date.parse(acceptedAt))).toISOString() })
    this.manifest = terminal
    if (terminal.phase === 'finished') {
      for (const code of this.evidence.warnings) this.publish({ type: 'warning', data: { code } })
      this.publish({ type: 'terminal', data: terminal })
    }
  }

  private recordSteps(steps: StepObservation[]) {
    const added = steps.slice(this.observations.length)
    this.observations = steps
    for (const step of added) this.publish({ type: 'step', data: step })
  }
}

export class SessionRuns {
  readonly records = new Map<string, SessionRun>()
  private readonly requests = new Map<string, { input: string, runId: string }>()
  private active: { run: SessionRun, finished: Promise<void> } | undefined

  start(input: StartRun, revision: ScenarioRevision | undefined) {
    this.prune()
    const existing = this.requests.get(input.clientRequestId)
    const signature = JSON.stringify([input.revisionId, input.variant, input.buildLabel])
    if (existing) {
      if (existing.input !== signature) throw new ApiError(409, 'DUPLICATE_KEY', 'This request ID already refers to different run inputs.')
      this.get(existing.runId)
      return existing.runId
    }
    if (!revision) throw new ApiError(404, 'REVISION_NOT_FOUND', 'This scenario revision is not in the current session.')
    if (this.active || !runnerAvailable()) throw new ApiError(409, 'BUSY', 'A run is active or previous cleanup could not be verified.')
    if (this.requests.size >= 256) throw new ApiError(409, 'SESSION_FULL', 'The launch has reached its run limit. Restart the console to start a new session.')
    if (this.records.size >= 50) this.records.delete(this.records.keys().next().value!)
    const run = new SessionRun(revision, input)
    const { runId } = run.manifest
    this.records.set(runId, run)
    this.requests.set(input.clientRequestId, { input: signature, runId })
    const finished = run.execute(input).finally(() => { this.active = undefined })
    this.active = { run, finished }
    return runId
  }

  get(runId: string) {
    this.prune()
    const run = this.records.get(runId)
    if (!run) throw new ApiError(404, 'RUN_NOT_FOUND', 'This run is not in the current session.')
    return run
  }

  prune(now = Date.now()) {
    const cutoff = now - 30 * 24 * 60 * 60 * 1000
    for (const [id, { manifest }] of this.records) {
      if (manifest.phase === 'finished' && Date.parse(manifest.finishedAt) <= cutoff) this.records.delete(id)
    }
    // Every run has a 5 MiB evidence ceiling and this store admits at most 50.
  }

  async stop() {
    this.active?.run.cancel()
    await this.active?.finished
  }
}
