import { Activity, Square } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import { id as runIdSchema } from '../../../../packages/contracts/src/common.ts'
import { runSnapshotSchema, type RunSnapshot } from '../../../../packages/contracts/src/api.ts'
import { executionDuration, type RunEvent, type RunManifest, type Verdict } from '../../../../packages/contracts/src/run.ts'
import { PageHeader } from '@/components/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { errorMessage, jsonApi } from '@/lib/local-api'
import { useRunConnection } from './run-connection'
import { stepLabels } from './scenario-draft'
import { ReplayRevision } from './replay-revision'
import { RunEvidence } from './evidence-explorer'
import { proofLabel } from './evidence-ui'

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
  const elapsed = finishedAt ? executionDuration(manifest) : now - start
  return <span className="font-mono">{elapsed === null ? 'Unavailable' : seconds(elapsed)}</span>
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

export function RunDetails() {
  const { id } = useParams()
  if (!id || !runIdSchema.safeParse(id).success) return <>
    <PageHeader title="Run Details" />
    <p role="alert">Invalid run ID.</p>
    <Link className="m4-link" to="/runs">Back to Test Runs</Link>
  </>
  return <Monitor key={id} id={id} />
}

function Monitor({ id }: { id: string }) {
  const { state, connection, failure, refresh } = useRunConnection(id)
  const [params] = useSearchParams()
  const source = runIdSchema.safeParse(params.get('source')).data
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState('')
  const cancelRequest = useRef<AbortController | undefined>(undefined)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const statusHeading = useRef<HTMLHeadingElement>(null)
  const restoreCancelFocus = useRef(false)
  useEffect(() => () => cancelRequest.current?.abort(), [])

  async function cancel() {
    if (!state || state.manifest.phase === 'finished' || state.manifest.cancelRequested || cancelRequest.current) return
    const request = new AbortController()
    cancelRequest.current = request
    restoreCancelFocus.current = document.activeElement === cancelButton.current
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
  useLayoutEffect(() => {
    if (!finished || !restoreCancelFocus.current) return
    if (document.activeElement === document.body) statusHeading.current?.focus()
    restoreCancelFocus.current = false
  }, [finished])
  const { hash } = useLocation()
  useEffect(() => {
    if (finished && hash === '#evidence') document.getElementById('evidence')?.focus()
  }, [finished, hash])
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
          <div className="m4-heading-row"><h2 id="run-state" ref={statusHeading} tabIndex={-1}><Activity aria-hidden="true" /> {finished ? verdictLabel[manifest.verdict.kind] : phaseLabel[manifest.phase]}</h2>
            <Badge variant={finished ? manifest.verdict.kind === 'PASSED' ? 'success' : manifest.verdict.kind === 'INCONCLUSIVE' ? 'warning' : 'destructive' : 'outline'}>
              {finished ? 'Final verdict' : connection === 'live' ? 'Live' : connection === 'retrying' ? 'Reconnecting' : 'Connecting'}</Badge>
          </div>
          {finished && <p>{manifest.verdict.kind === 'PASSED' ? 'All required assertions passed with the exact fault count confirmed.' : reasons[manifest.verdict.reason]}</p>}
          {finished && <Button asChild variant="outline"><Link to={`/runs/${id}${source ? '?source=' + source : ''}#evidence`}>Inspect evidence</Link></Button>}
          {activeStep && <p className="m4-hint">Current step: {state.steps.indexOf(activeStep) + 1} · {stepLabels[activeStep.kind]}</p>}
          <dl className="m4-metrics">
            <div><dt>Confirmed / expected faults</dt><dd data-testid="fault-count">{manifest.faultCounts.confirmed} / {manifest.faultCounts.expected}</dd></div>
            <div><dt>Elapsed time</dt><dd><Elapsed manifest={manifest} /></dd></div>
            <div><dt>Bundled fixture</dt><dd className="capitalize">{manifest.target.variant}</dd></div>
          </dl>
          {connection === 'retrying' && !finished && <p className="m4-hint">Connection interrupted. Reconnecting will resume the monitor, not start another run.</p>}
          {!finished && <Button ref={cancelButton} variant="outline" onClick={() => void cancel()} disabled={!!pending || cancelling || awaitingResult}>
            <Square aria-hidden="true" /> {pending || cancelling ? 'Cancelling…' : 'Cancel run'}</Button>}
          {cancelError && !finished && <p role="alert" className="m4-error">{cancelError}</p>}
        </section>
        <div className="m4-layout m4-monitor">
          <div className="m4-stack">
            {finished && <Results state={state} />}
            <section className="m4-panel" aria-labelledby="timeline-title">
              <h2 id="timeline-title">Execution timeline</h2>
              {!state.events.length && <p className="m4-hint">No execution timeline was durably committed.</p>}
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
              {finished && <>
                <p className="m4-hint">Replay changes the implementation, not the saved contract.</p>
                <ReplayRevision revisionId={manifest.revisionId} source={manifest.runId}
                  initialVariant={manifest.target.variant === 'broken' ? 'fixed' : 'broken'} />
              </>}

            </section>
          </aside>
        </div>
        {finished && <RunEvidence id={id} source={source} />}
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
