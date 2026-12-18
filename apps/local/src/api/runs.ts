import { randomUUID } from 'node:crypto'
import { runEventSchema, runManifestSchema, type Evidence, type FaultProof, type RunEvent, type RunManifest,
  type StepObservation } from '../../../../packages/contracts/src/run.ts'
import { runReportSchema, type RunReport, type RunSnapshot, type StartRun } from '../../../../packages/contracts/src/api.ts'
import type { ScenarioRevision } from '../../../../packages/contracts/src/scenario.ts'
import type { Settings } from '../../../../packages/contracts/src/settings.ts'
import { captureViewport, emptyEvidence, runnerVersion, type Artifact } from '../runner/protocol.ts'
import { actionMs } from '../runner/steps.ts'
import { environment, runAdmittedScenario, runnerAvailable } from '../runner/supervisor.ts'

import { ApiError } from './error.ts'
import { summarize, type RunHistory } from '../storage/history.ts'

type Payload<T = RunEvent> = T extends RunEvent ? Pick<T, 'type' | 'data'> : never

export class SessionRun {
  readonly stop = new AbortController()
  readonly elapsedFrom = performance.now()
  readonly events: RunEvent[] = []
  readonly listeners = new Set<(event: RunEvent | null) => void>()
  readonly revision: ScenarioRevision
  private evidence: Evidence
  private artifact?: Artifact
  manifest: RunManifest
  observations: StepObservation[] = []
  faults: FaultProof[] = []
  cleanup: RunSnapshot['cleanup'] = 'pending'
  cursor = 0
  commitFailed = false

  constructor(revision: ScenarioRevision, input: StartRun, settings: Settings) {
    this.revision = revision
    this.manifest = runManifestSchema.parse({
      schemaVersion: 1, runId: randomUUID(), revisionId: revision.revisionId, revisionDigest: revision.digest,
      target: { kind: 'demo', variant: input.variant }, buildLabel: input.buildLabel,
      viewport: captureViewport[settings.viewport], timeouts: { launchMs: 10000, navigationMs: 10000, actionMs, runMs: 60000, cleanupMs: 5000 },
      versions: { runner: runnerVersion, browser: 'pending' }, environment, capture: settings.capture,
      faultCounts: { expected: revision.contract.rule.expectedMatches, matched: 0, confirmed: 0 },
      acceptedAt: new Date().toISOString(), phase: 'accepted', cancelRequested: false,
    })
    this.evidence = emptyEvidence(this.manifest.runId)
    this.publish({ type: 'snapshot', data: this.manifest })
  }

  publish(payload: Payload) {
    this.deliver(this.event(payload))
  }

  private event(payload: Payload) {
    return runEventSchema.parse({ schemaVersion: 1, runId: this.manifest.runId,
      seq: this.cursor + 1, at: Math.min(65000, performance.now() - this.elapsedFrom), ...payload })
  }

  private deliver(event: RunEvent) {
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
    if (this.commitFailed) throw new ApiError(507, 'STORAGE_WRITE_FAILED', 'The result could not be committed. Restart after restoring storage access to recover this run.')
    return { ...this.summary(), cleanup: this.cleanup, cursor: this.cursor, events: this.events, observations: this.observations, faults: this.faults,
      steps: this.revision.contract.steps.map(step => ({ id: step.id, kind: step.kind,
        required: 'required' in step && step.required })) }
  }

  async execute(input: StartRun, commit: (report: RunReport, artifact: Artifact | undefined) => void) {
    const { runId, acceptedAt } = this.manifest
    this.phase('preparing')
    let verdict: Extract<RunManifest, { phase: 'finished' }>['verdict']
    try {
      const { manifest, evidence, artifact, diagnostics } = await runAdmittedScenario({ revision: this.revision,
        variant: input.variant, buildLabel: input.buildLabel }, this.stop.signal, { runId, acceptedAt,
          capture: this.manifest.capture, viewport: this.manifest.viewport, observe: message => {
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
    if (terminal.phase === 'finished') {
      for (const code of this.evidence.warnings) this.publish({ type: 'warning', data: { code } })
      const event = this.event({ type: 'terminal', data: terminal })
      try {
        commit(runReportSchema.parse({ run: { ...this.snapshot(), manifest: terminal, cursor: event.seq,
          events: [...this.events, event].slice(-256) }, evidence: this.evidence }), this.artifact)
      } catch {
        this.commitFailed = true
        for (const listener of this.listeners) listener(null)
        return
      }
      this.manifest = terminal
      this.deliver(event)
    }
  }

  private recordSteps(steps: StepObservation[]) {
    const added = steps.slice(this.observations.length)
    this.observations = steps
    for (const step of added) this.publish({ type: 'step', data: step })
  }
}

export class SessionRuns {
  private active: { run: SessionRun, finished: Promise<void> } | undefined

  private readonly history: RunHistory

  constructor(history: RunHistory) { this.history = history }

  start(input: StartRun, revision: () => ScenarioRevision) {
    const existing = this.history.existing(input)
    if (existing) return existing
    if (this.active || !runnerAvailable()) throw new ApiError(409, 'BUSY', 'A run is active or previous cleanup could not be verified.')
    const run = new SessionRun(revision(), input, this.history.settings)
    const { runId } = run.manifest
    this.history.admit(run.snapshot(), input)
    const finished = run.execute(input, (report, artifact) => this.history.finish(report, artifact))
      .finally(() => { if (!run.commitFailed) this.active = undefined })
    this.active = { run, finished }
    return runId
  }

  live(runId: string) {
    return this.active?.run.manifest.runId === runId ? this.active.run : undefined
  }

  snapshot(runId: string) {
    return this.live(runId)?.snapshot() ?? this.history.get(runId).run
  }

  summaries() {
    return this.history.ordered().map(({ run }) => {
      const live = this.live(run.manifest.runId)
      return summarize(live && !live.commitFailed ? live.snapshot() : run)
    })
  }

  async stop() {
    this.active?.run.cancel()
    await this.active?.finished
  }
}
