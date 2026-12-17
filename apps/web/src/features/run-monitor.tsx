import { Activity, ArrowRight, RotateCcw, Square } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { runSnapshotSchema, startedRunSchema, type RunSnapshot, type StartRun } from '../../../../packages/contracts/src/api.ts'
import type { FaultProof, RunEvent, RunManifest, Verdict } from '../../../../packages/contracts/src/run.ts'
import { PageHeader } from '@/components/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { errorMessage, jsonApi, LocalApiError } from '@/lib/local-api'
import { useRunConnection } from './run-connection'
import { stepLabels, type Variant } from './scenario-draft'

const phaseLabel = { accepted: 'Run accepted', preparing: 'Initializing Chromium', running: 'Running scenario', finalizing: 'Cleaning up owned processes', finished: 'Execution finished' }
const verdictLabel = { PASSED: 'PASSED', FAILED: 'FAILED', INCONCLUSIVE: 'INCONCLUSIVE', EXECUTION_ERROR: 'EXECUTION ERROR' }
const reasons: Record<Exclude<Verdict, { kind: 'PASSED' }>['reason'], string> = {
  CANCELLED: 'Cancelled before the terminal result was committed.',
  DEADLINE: 'The run exceeded its execution deadline.', SETUP_FAILED: 'Chromium or the bundled fixture could not be prepared.',
  SELECTOR_AMBIGUOUS: 'A locator matched more than one element.', ACTION_FAILED: 'An action could not complete before its deadline.',
  POLICY_DENIED: 'The runner blocked an unsupported request or action.', RUNNER_CRASH: 'The execution worker stopped unexpectedly.',
  BROWSER_CRASH: 'Chromium stopped unexpectedly.', CLEANUP_FAILED: 'Process cleanup could not be verified. New runs are blocked.',
  CRITICAL_EVIDENCE_FAILED: 'Required observations could not be verified.', EXTRA_MATCHES: 'The endpoint matched more times than expected.',
  FAULT_PROOF_FAILED: 'A request matched but the required fault proof was not verified.', INTERRUPTED: 'The run was interrupted.',
  REQUIRED_STEP_NOT_RUN: 'A required step did not run.', MISSING_FAULT: 'Too few intended faults were confirmed. Passing assertions do not make this a pass.',
  ASSERTION_FAILED: 'The fault was confirmed, but a required assertion did not pass.',
}

const seconds = (ms: number) => `${(Math.max(0, ms) / 1000).toFixed(1)} s`

function Elapsed({ manifest }: { manifest: RunManifest }) {
  const start = Date.parse(manifest.acceptedAt)
  const finishedAt = manifest.phase === 'finished' ? manifest.finishedAt : undefined
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (finishedAt) return
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [finishedAt])
  return <span className="font-mono">{seconds((finishedAt ? Date.parse(finishedAt) : now) - start)}</span>
}

function eventLabel(event: RunEvent, steps: RunSnapshot['steps'], previous?: RunManifest['faultCounts']) {
  const label = (id: string) => {
    const index = steps.findIndex(step => step.id === id)
    return index < 0 ? 'Step' : `Step ${index + 1} · ${stepLabels[steps[index]!.kind]}`
  }
  switch (event.type) {
    case 'snapshot': return phaseLabel[event.data.phase]
    case 'phase': return event.data.cancelRequested ? 'Cancellation requested · cleaning up' : phaseLabel[event.data.phase]
    case 'activity': {
      const { data } = event
      if (data.kind === 'browserReady') return 'Chromium and bundled fixture ready'
      if (data.kind === 'stepStarted') return `${label(data.stepId)} started`
      return `Fault applied · match ${data.match}`
    }
    case 'fault': {
      const messages = []
      if (event.data.matched !== previous?.matched) messages.push(`Endpoint match · ${event.data.matched}`)
      if (event.data.confirmed > (previous?.confirmed ?? 0)) messages.push(`Fault confirmed · ${event.data.confirmed}/${event.data.expected}`)
      return messages.join(' · ')
    }
    case 'step': return `${label(event.data.stepId)} · ${{ actionCompleted: 'action completed', passed: 'assertion passed', failed: 'assertion failed', notRun: 'not run', error: 'execution error' }[event.data.outcome]}`
    case 'warning': return 'Evidence warning: ' + event.data.code
    case 'terminal': return 'Final verdict: ' + verdictLabel[event.data.verdict.kind]
  }
}

function proofLabel(proof: FaultProof) {
  switch (proof.kind) {
    case 'httpError': return `Chromium completed HTTP ${proof.status}.`
    case 'responseDelay': return `The gateway held the ready response for ${Math.round(proof.releasedAt - proof.readyAt)} ms; Chromium completed HTTP ${proof.status}.`
    case 'abort': return 'Chromium reported a transport failure with no HTTP response.'
    case 'override': return `Chromium completed HTTP 200 (${proof.contentType}); the response bytes matched the override.`
  }
}

export function RunDetails() {
  const { id } = useParams()
  return id ? <Monitor key={id} id={id} /> : null
}

function Monitor({ id }: { id: string }) {
  const { state, connection, failure, refresh } = useRunConnection(id)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState('')
  const cancelRequest = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => cancelRequest.current?.abort(), [])

  async function cancel() {
    if (!state || state.manifest.phase === 'finished' || state.manifest.cancelRequested || cancelRequest.current) return
    const request = new AbortController()
    cancelRequest.current = request
    setCancelling(true)
    setCancelError('')
    try {
      const current = await jsonApi(`/runs/${id}/cancel`, runSnapshotSchema, request.signal, {})
      if (!request.signal.aborted && (connection !== 'live' || current.manifest.phase === 'finished')) refresh()
    } catch (error) {
      if (!request.signal.aborted) { setCancelError(errorMessage(error)); refresh() }
    } finally {
      cancelRequest.current = undefined
      if (!request.signal.aborted) setCancelling(false)
    }
  }

  const manifest = state?.manifest
  const finished = manifest?.phase === 'finished'
  const awaitingResult = state?.events.at(-1)?.type === 'terminal' && !finished
  const pending = manifest && manifest.phase !== 'finished' && manifest.cancelRequested
  const started = state?.events.findLast(event => event.type === 'activity' && event.data.kind === 'stepStarted')
  const currentStep = started?.type === 'activity' && started.data.kind === 'stepStarted' ? started.data.stepId : undefined
  const activeStep = manifest?.phase === 'running' && currentStep && !state?.observations.some(step => step.stepId === currentStep)
    ? state?.steps.find(step => step.id === currentStep) : undefined
  let previous: RunManifest['faultCounts'] | undefined
  return <>
    <PageHeader title="Run Details" description={state?.title ?? 'Follow the Chromium execution and its observed verdict.'} />
    <div role="status" className="sr-only">{finished ? verdictLabel[manifest.verdict.kind] : manifest ? pending ? 'Cancellation requested' : phaseLabel[manifest.phase] : 'Loading run'}{connection === 'retrying' ? '. Connection interrupted; reconnecting.' : ''}</div>
    {failure && <div className="m4-panel" role="alert"><p>{failure}</p><Button variant="outline" onClick={refresh}>Retry connection</Button></div>}
    {!state || !manifest ? <p className="m4-hint">{failure ? <Link className="m4-link" to="/runs">Back to Test Runs</Link> : 'Loading current run…'}</p> :
      <div className="m4-stack">
        <section className="m4-panel m4-run-banner" aria-labelledby="run-state">
          <div className="m4-heading-row"><h2 id="run-state"><Activity aria-hidden="true" /> {finished ? verdictLabel[manifest.verdict.kind] : phaseLabel[manifest.phase]}</h2>
            <Badge variant={finished ? manifest.verdict.kind === 'PASSED' ? 'success' : manifest.verdict.kind === 'INCONCLUSIVE' ? 'warning' : 'destructive' : 'outline'}>
              {finished ? 'Final verdict' : connection === 'live' ? 'Live' : connection === 'retrying' ? 'Reconnecting' : 'Connecting'}</Badge>
          </div>
          {finished && <p>{manifest.verdict.kind === 'PASSED' ? 'All required assertions passed with the exact fault count confirmed.' : reasons[manifest.verdict.reason]}</p>}
          {activeStep && <p className="m4-hint">Current step: {state.steps.indexOf(activeStep) + 1} · {stepLabels[activeStep.kind]}</p>}
          <dl className="m4-metrics">
            <div><dt>Confirmed / expected faults</dt><dd data-testid="fault-count">{manifest.faultCounts.confirmed} / {manifest.faultCounts.expected}</dd></div>
            <div><dt>Elapsed time</dt><dd><Elapsed manifest={manifest} /></dd></div>
            <div><dt>Bundled fixture</dt><dd className="capitalize">{manifest.target.variant}</dd></div>
          </dl>
          {connection === 'retrying' && !finished && <p className="m4-hint">Connection interrupted. Reconnecting will resume the monitor, not start another run.</p>}
          {!finished && <Button variant="outline" onClick={() => void cancel()} disabled={!!pending || cancelling || awaitingResult}>
            <Square aria-hidden="true" /> {pending || cancelling ? 'Cancelling…' : 'Cancel run'}</Button>}
          {cancelError && !finished && <p role="alert" className="m4-error">{cancelError}</p>}
        </section>
        <div className="m4-layout m4-monitor">
          <div className="m4-stack">
            {finished && <Results state={state} />}
            <section className="m4-panel" aria-labelledby="timeline-title">
              <h2 id="timeline-title">Execution timeline</h2>
              <ol className="m4-timeline">{state.events.map(event => {
                const label = eventLabel(event, state.steps, previous)
                if (event.type === 'fault') previous = event.data
                if (event.type === 'snapshot') previous = event.data.faultCounts
                return <li key={event.seq}><span className="font-mono">{seconds(event.at)}</span><span>{label}</span></li>
              })}</ol>
            </section>
          </div>
          <aside className="m4-stack" aria-label="Run contract">
            <section className="m4-panel">
              <h2>Revision</h2>
              <dl className="m4-meta"><div><dt>Match rule</dt><dd className="font-mono">GET {state.pathname}</dd></div>
                <div><dt>Revision ID</dt><dd data-testid="revision-id" className="font-mono">{manifest.revisionId}</dd></div>
                <div><dt>SHA-256</dt><dd data-testid="revision-digest" className="font-mono">{manifest.revisionDigest}</dd></div></dl>
              {finished && <Replay manifest={manifest} />}
              <p className="m4-hint">Available only in this controller session.</p>
            </section>
          </aside>
        </div>
      </div>}
  </>
}

function Results({ state }: { state: RunSnapshot }) {
  const assertions = state.steps.filter(step => step.kind !== 'click' && step.kind !== 'fill')
  const rows = assertions.map(step => ({ step, outcome: state.observations.find(record => record.stepId === step.id)?.outcome ?? 'notRun' }))
  return <section className="m4-panel" aria-labelledby="result-title">
    <h2 id="result-title">Result summary</h2>
    <dl className="m4-metrics">{([['passed', 'Passed'], ['failed', 'Failed'], ['notRun', 'Skipped']] as const).map(([outcome, label]) =>
      <div key={outcome}><dt>{label} assertions</dt><dd>{rows.filter(row => row.outcome === outcome).length}</dd></div>)}</dl>
    <ul className="m4-result-list">{rows.map(({ step, outcome }) => <li key={step.id}>
      <span>{stepLabels[step.kind]} · {step.required ? 'Required' : 'Optional'}</span>
      <Badge variant={outcome === 'passed' ? 'success' : outcome === 'failed' || outcome === 'error' ? 'destructive' : 'outline'}>
        {outcome === 'notRun' ? 'Skipped' : outcome === 'error' ? 'Error' : outcome === 'passed' ? 'Passed' : 'Failed'}</Badge>
    </li>)}</ul>
    <h3>Fault confirmation</h3>
    {state.faults.length ? <ol className="m4-proof">{state.faults.map(proof => <li key={proof.match}>Match {proof.match}: {proofLabel(proof)}</li>)}</ol>
      : <p className="m4-hint">No fault was confirmed by Chromium.</p>}
    <p className={state.cleanup === 'verified' ? 'm4-hint' : 'm4-error'}>{state.cleanup === 'verified'
      ? 'Worker and browser cleanup verified.' : 'Worker and browser cleanup was not verified.'}</p>
  </section>
}

function Replay({ manifest }: { manifest: Extract<RunManifest, { phase: 'finished' }> }) {
  const navigate = useNavigate()
  const [variant, setVariant] = useState<Variant>(manifest.target.variant === 'broken' ? 'fixed' : 'broken')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const pending = useRef<StartRun | undefined>(undefined)
  const flight = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => flight.current?.abort(), [])

  async function replay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (flight.current) return
    const request = new AbortController()
    flight.current = request
    setBusy(true)
    setFailure('')
    pending.current ??= { revisionId: manifest.revisionId, variant, buildLabel: variant, clientRequestId: crypto.randomUUID() }
    try {
      const { runId } = await jsonApi('/runs', startedRunSchema, request.signal, pending.current)
      if (!request.signal.aborted) void navigate(`/runs/${runId}`)
    } catch (error) {
      if (!request.signal.aborted) setFailure(error instanceof LocalApiError && error.code === 'REVISION_NOT_FOUND'
        ? 'The revision is no longer available. Create a new scenario to run again.' : errorMessage(error))
    } finally {
      flight.current = undefined
      if (!request.signal.aborted) setBusy(false)
    }
  }

  return <form className="m4-stack" onSubmit={replay}>
    <div className="m4-field"><label htmlFor="replay-variant">Replay variant</label>
      <select disabled={busy} id="replay-variant" value={variant} onChange={e => { pending.current = undefined; setVariant(e.target.value as Variant) }}>
        <option value="broken">Broken</option><option value="fixed">Fixed</option></select></div>
    <Button type="submit" disabled={busy}><RotateCcw aria-hidden="true" /> {busy ? 'Starting replay…' : 'Replay revision'}</Button>
    {failure && <p role="alert" className="m4-error">{failure}</p>}
    <Button asChild variant="ghost"><Link to="/scenarios/new">New scenario <ArrowRight aria-hidden="true" /></Link></Button>
  </form>
}
