import { fork, spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { release, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { randomUUID } from 'node:crypto'
import { parseVerifiedRevision } from '../../../../packages/contracts/src/scenario.ts'
import { runManifestSchema } from '../../../../packages/contracts/src/run.ts'
import { artifactEvent, capture, command, event, scenarioInput, emptyEvidence, runnerVersion, viewport, type Artifact, type Outcome, type Probe,
  type Observation, type ScenarioStart, type Snapshot } from './protocol.ts'
import { verdict, type Reason } from './verdict.ts'
import { actionMs } from './steps.ts'
import { browserCache } from './installation.ts'

let occupied = false

function closed(child: ChildProcess) {
  return new Promise<number | null>(resolve => {
    child.once('error', () => child.kill())
    child.once('close', resolve)
  })
}

export async function run(probe: Probe) {
  const start = command.parse({ kind: 'start', target: 'demo', probe })
  return supervise(start, probe)
}

type Interruption = Extract<Probe, 'cancel' | 'timeout' | 'workerCrash' | 'browserCrash'>

export function runScenario(input: unknown, signal?: AbortSignal) {
  return admit(input, signal)
}

type Admission = Pick<ScenarioStart, 'viewport' | 'capture'> &
  { runId: string, acceptedAt: string, observe: (observation: Observation) => void }
export function runAdmittedScenario(input: unknown, signal: AbortSignal, admission: Admission) {
  return admit(input, signal, undefined, admission)
}

export function runnerAvailable() { return !occupied }
export const environment = { platform: process.platform, release: release(), arch: process.arch, node: process.version }

// Private integration harness: reuse M1's owned-process interruption probes.
// Not part of a revision, IPC command, or accepted run input.
export function interruptScenario(input: unknown, probe: Interruption) {
  return admit(input, undefined, probe)
}

async function admit(input: unknown, signal?: AbortSignal, probe?: Interruption, admission?: Admission) {
  const { revision, variant, buildLabel } = scenarioInput.parse(input)
  const runId = admission?.runId ?? randomUUID()
  const start: ScenarioStart = { kind: 'scenario', runId, revision, variant,
    viewport: admission?.viewport ?? viewport, capture: admission?.capture ?? capture,
    acceptedEpoch: performance.timeOrigin + performance.now() }
  const acceptedAt = admission?.acceptedAt ?? new Date().toISOString()
  const result = await supervise(start, probe, signal, admission?.observe)
  const { snapshot, active, cleanupMs, released, version, reaped } = result
  const evidence = snapshot?.evidence ?? emptyEvidence(runId)
  const artifact = result.artifact && evidence.screenshot?.evidenceId === result.artifact.evidenceId &&
    evidence.screenshot.bytes === result.artifact.bytes.length ? result.artifact : undefined
  if (evidence.screenshot && !artifact) {
    evidence.screenshot = null
    if (evidence.captureStatus) evidence.captureStatus.screenshot = 'failed'
    if (!evidence.warnings.includes('SCREENSHOT_UNAVAILABLE')) evidence.warnings.push('SCREENSHOT_UNAVAILABLE')
  }
  const matched = snapshot?.matched ?? 0
  const expected = revision.contract.rule.expectedMatches
  const reason: Reason | undefined = signal?.aborted || result.reason === 'cancel' ? 'CANCELLED'
    : result.reason === 'timeout' ? 'DEADLINE'
    : result.reason === 'workerCrash' ? 'RUNNER_CRASH'
    : result.reason === 'browserCrash' ? 'BROWSER_CRASH'
    : result.failure ?? (result.reason !== 'scenario' ? 'SETUP_FAILED'
      : !snapshot || !version ? 'CRITICAL_EVIDENCE_FAILED' : undefined)
  for (const step of revision.contract.steps.slice(evidence.steps.length)) {
    evidence.steps.push({ stepId: step.id, outcome: 'notRun', reason: 'EXECUTION_STOPPED',
      at: evidence.steps.at(-1)?.at ?? 0 })
  }
  const manifest = runManifestSchema.parse({
    schemaVersion: 1, runId, revisionId: revision.revisionId, revisionDigest: revision.digest,
    target: { kind: 'demo', variant }, buildLabel, versions: { runner: runnerVersion, browser: version || 'unavailable' }, environment,
    viewport: start.viewport, timeouts: { launchMs: 10000, navigationMs: 10000, actionMs, runMs: 60000, cleanupMs: 5000 },
    capture: start.capture, faultCounts: { expected, matched, confirmed: evidence.faults.length },
    phase: 'finished', acceptedAt, finishedAt: new Date().toISOString(),
    verdict: verdict(revision.contract, matched, evidence.faults, evidence.steps, reason)
  })
  if (manifest.phase !== 'finished') throw new Error('invalid terminal manifest')
  return { manifest, evidence, artifact, diagnostics: { active, cleanupMs, released, reaped,
    hits: snapshot?.hits ?? null, firstHit: snapshot?.firstHit ?? 0, forwarded: snapshot?.forwarded ?? null,
    deniedConnections: snapshot?.deniedConnections ?? null } }
}

async function supervise(start: ReturnType<typeof command.parse>, probe?: Probe, signal?: AbortSignal,
  observe?: Admission['observe']) {
  if (occupied) throw new Error('busy or cleanup not verified')
  occupied = true
  if (start.kind === 'scenario') {
    try { await parseVerifiedRevision(start.revision) }
    catch (error) { occupied = false; throw error }
  }
  const temp = await mkdtemp(join(tmpdir(), 'faultlab-m1-')).catch(() => {
    occupied = false // No process has been started.
    throw new Error('unable to prepare isolated worker directory')
  })
  const { SystemRoot, LOCALAPPDATA, USERPROFILE } = process.env
  const script = import.meta.url.endsWith('.ts') ? './worker.ts' : './worker.js'
  const worker = fork(new URL(script, import.meta.url), [], {
    execArgv: [], windowsHide: true, stdio: ['ignore', 'ignore', 'inherit', 'ipc'], serialization: 'advanced',
    env: { SystemRoot, LOCALAPPDATA, USERPROFILE, TEMP: temp, TMP: temp, PLAYWRIGHT_BROWSERS_PATH: browserCache }
  })
  const workerExit = closed(worker)
  const guard = spawn(resolve('dist/Job.exe'), [String(worker.pid)], { windowsHide: true })
  const guardExit = closed(guard)
  let integrity = -1, renderer = -1, total = -1, active = -1, reaped = -1
  let holding = false, launchMs = 0, version = '', failure = ''
  let interrupted: 'cancel' | 'timeout' | undefined
  let outcome: Outcome | undefined
  let snapshot: Snapshot | undefined
  let artifact: Artifact | undefined
  let receivedArtifact = false
  let partial: { hits: number, hit: number, ready: number } | undefined
  let released = false
  let cleanupStart = 0
  let escalation: NodeJS.Timeout | undefined
  let limit: NodeJS.Timeout | undefined
  let hardStop: NodeJS.Timeout | undefined

  function cleanup() {
    if (cleanupStart) return
    cleanupStart = performance.now()
    clearTimeout(limit)
    escalation = setTimeout(() => {
      guard.stdin.end('stop\n')
      worker.kill()
    }, 2000)
    hardStop = setTimeout(() => {
      guard.kill() // KILL_ON_JOB_CLOSE; without final accounting leave slot locked
      worker.kill()
    }, 4900)
  }

  function fail(detail: string) {
    failure ||= detail
    cleanup()
    worker.kill()
  }

  function send(kind: 'cancel' | 'timeout' | 'proceed') {
    if (worker.connected) worker.send({ kind }, error => { if (error) fail('IPC') })
  }

  function interrupt(kind: 'cancel' | 'timeout') {
    if (interrupted) return
    interrupted = kind
    cleanup()
    send(kind)
  }
  limit = setTimeout(() => interrupt('timeout'), 60000)
  const cancel = () => interrupt('cancel')
  signal?.addEventListener('abort', cancel, { once: true })
  if (signal?.aborted) cancel()
  guard.stdin.on('error', () => fail('guardian pipe'))
  guardExit.then(code => { if (code !== 0) fail('guardian exit') })
  workerExit.then(cleanup)

  createInterface({ input: guard.stdout }).on('line', line => {
    if (line === 'ready') {
      worker.send(start, error => { if (error) fail('start') })
    } else if (/^integrity \d+ \d+$/.test(line)) {
      ;[, integrity, renderer] = line.split(' ').map(Number) as [number, number, number]
      if (integrity !== 8192 || renderer > 4096) fail('unexpected browser integrity')
      else send('proceed')
    } else if (/^exit \d+ \d+ \d+$/.test(line)) {
      ;[, total, active, reaped] = line.split(' ').map(Number) as [number, number, number, number]
    } else fail(/^error -?\d+$/.test(line) ? line : 'guardian protocol')
  })
  worker.on('message', data => {
    if (data && typeof data === 'object' && 'kind' in data && data.kind === 'artifact') {
      // Optional capture must never turn a sound verdict into an error. Only
      // the first bounded PNG from the owned worker for this run is admissible.
      if (receivedArtifact) return
      receivedArtifact = true
      const parsed = artifactEvent.safeParse(data)
      if (start.kind === 'scenario' && parsed.success && parsed.data.runId === start.runId) artifact = parsed.data
      return
    }
    const parsed = event.safeParse(data)
    if (!parsed.success) return fail('invalid observation')
    const msg = parsed.data
    switch (msg.kind) {
      case 'snapshot':
        if (start.kind !== 'scenario' || msg.data.evidence.runId !== start.runId) return fail('invalid observation')
        snapshot = msg.data
        break
      case 'boot':
        version = msg.version
        launchMs = msg.launchMs
        guard.stdin.write('inspect ' + msg.browser + ' ' + msg.renderer + '\n')
        break
      case 'holding':
        holding = true
        partial = { hits: msg.hits, hit: msg.hit, ready: msg.ready }
        if (probe === 'timeout') {
          clearTimeout(limit)
          limit = setTimeout(() => interrupt('timeout'), 250)
        } else if (probe === 'cancel') interrupt('cancel')
        else if (probe === 'workerCrash') {
          cleanup()
          worker.kill()
        } else if (probe === 'browserCrash') {
          cleanup()
          guard.stdin.write('crash\n')
        }
        break
      case 'activity': break
      case 'released': released = true; break
      case 'finishing': cleanup(); break
      case 'done': outcome = msg.outcome; break
    }
    observe?.(msg)
  })

  const [workerCode, guardCode] = await Promise.all([workerExit, guardExit])
  signal?.removeEventListener('abort', cancel)
  clearTimeout(limit)
  clearTimeout(escalation)
  clearTimeout(hardStop)
  let clean = guardCode === 0 && active === 0
  if (clean) {
    try { await rm(temp, { recursive: true, force: true, maxRetries: 3 }) }
    catch { clean = false }
  }
  const cleanupMs = performance.now() - cleanupStart
  occupied = !clean || cleanupMs > 5000
  if (start.kind === 'scenario') {
    if (occupied) outcome = { reason: 'executionError', failure: 'CLEANUP_FAILED' }
    else if (interrupted) outcome = { reason: interrupted }
    else if (failure) outcome = { reason: 'executionError', failure: 'CRITICAL_EVIDENCE_FAILED' }
    else if (workerCode !== 0 || !outcome) outcome = { reason: 'workerCrash' }
  } else {
    if (occupied || failure) throw new Error(failure || 'unverified cleanup')
    if (interrupted && (workerCode !== 0 || outcome?.reason !== interrupted)) {
      throw new Error(interrupted + ': worker did not acknowledge shutdown')
    }
    if (workerCode !== 0 || !outcome) outcome = { reason: 'workerCrash' }
  }
  return { ...outcome, snapshot, artifact, version, launchMs, holding, partial, released, integrity, renderer, total, active, reaped, cleanupMs }
}
