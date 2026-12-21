import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { runListSchema, type RunReport, type RunSnapshot } from '../../../../packages/contracts/src/api.ts'
import { maxEvidenceBytes, maxScreenshotBytes, type FaultProof, type StepObservation, type Verdict } from '../../../../packages/contracts/src/run.ts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { blobApi, errorMessage, jsonApi } from '@/lib/local-api'

export const ms = (value: number) => `${Math.round(value)} ms`
export const verdictReasons: Record<Exclude<Verdict, { kind: 'PASSED' }>['reason'], string> = {
  CANCELLED: 'Cancelled before the terminal result was committed.',
  DEADLINE: 'The run exceeded its execution deadline.', SETUP_FAILED: 'Chromium or the bundled fixture could not be prepared.',
  SELECTOR_AMBIGUOUS: 'A locator matched more than one element.', ACTION_FAILED: 'An action could not complete before its deadline.',
  POLICY_DENIED: 'The runner blocked an unsupported request or action.', RUNNER_CRASH: 'The execution worker stopped unexpectedly.',
  BROWSER_CRASH: 'Chromium stopped unexpectedly.', CLEANUP_FAILED: 'Process cleanup could not be verified. New runs are blocked.',
  CRITICAL_EVIDENCE_FAILED: 'Required observations could not be verified.', EXTRA_MATCHES: 'The endpoint matched more times than expected.',
  FAULT_PROOF_FAILED: 'A request matched but the required fault proof was not verified.', INTERRUPTED: 'The run was interrupted.',
  REQUIRED_STEP_NOT_RUN: 'A required step did not run.', MISSING_FAULT: 'Too few intended faults were confirmed. Passing assertions do not make this a pass.',
  ASSERTION_FAILED: 'The fault was confirmed, but a required assertion did not pass.',
  NO_POST_FAULT_ASSERTION: 'Fault confirmed, but no required Visible or Text equals check passed after final completion. Add a positive check for the expected UI response.',
}

export const stepNumber = (steps: RunSnapshot['steps'], id?: string) => steps.findIndex(step => step.id === id) + 1
export const resultLabel = {
  passed: 'Passed', failed: 'Failed', error: 'Error', notRun: 'Skipped', missing: 'Unavailable', actionCompleted: 'Completed',
} as const

export function expectedText(row?: StepObservation) {
  if (!row || !('expectation' in row)) return 'Not evaluated'
  const expectation = row.expectation
  if (expectation.kind === 'textEquals') return expectation.text
  return expectation.kind === 'visible' ? 'Visible' : 'Not visible'
}

export function proofLabel(proof: FaultProof) {
  switch (proof.kind) {
    case 'httpError': return `Chromium completed HTTP ${proof.status}.`
    case 'responseDelay': return `The gateway held the ready response for ${ms(proof.releasedAt - proof.readyAt)}; Chromium completed HTTP ${proof.status}.`
    case 'abort': return 'Chromium reported a transport failure with no HTTP response.'
    case 'override': return `Chromium completed HTTP 200 (${proof.contentType}); the response bytes matched the override.`
  }
}

export function FaultDetails({ report }: { report: RunReport }) {
  const { confirmed, expected, matched } = report.run.manifest.faultCounts
  return <div className="m4-stack">
    <p><strong>{confirmed}/{expected} confirmed</strong> · {matched} matched</p>
    {!confirmed && <p className="m4-hint">No fault was confirmed by Chromium.</p>}
    <ol className="m4-proof">{report.evidence.faults.map(proof => <li key={proof.match}>
      <strong>Match {proof.match}</strong>: {proofLabel(proof)}
      <p className="m4-hint">Matched at {ms(proof.at)} · {'failedAt' in proof
        ? `transport failure at ${ms(proof.failedAt)}`
        : `response at ${ms(proof.responseAt)} · completed at ${ms(proof.finishedAt)}`}</p>
    </li>)}</ol>
    {confirmed < matched && <p className="m4-hint">A match or an application event alone does not confirm a fault.</p>}
  </div>
}

export function EvidenceTable({ name, headings, children }: {
  name: string, headings: string[], children: ReactNode,
}) {
  return <div className="m5-table-wrap" tabIndex={0} role="region" aria-label={name + ' table scroll area'}>
    <table className="m5-table">
      <caption className="sr-only">{name}</caption>
      <thead><tr>{headings.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
}

export function useEvidenceRequest<T>(path: string | undefined, schema: { parse: (data: unknown) => T }) {
  const [state, setState] = useState<{ path: string, data?: T, error?: string }>()
  useEffect(() => {
    if (!path) return
    const request = new AbortController()
    void jsonApi(path, schema, request.signal).then(data => {
      if (!request.signal.aborted) setState({ path, data })
    }).catch(error => {
      if (!request.signal.aborted) setState({ path, error: errorMessage(error) })
    })
    return () => request.abort()
  }, [path, schema])
  return state?.path === path ? state : undefined
}

const historyLimit = 1000

export function HistoryLimit() {
  return <p className="m4-hint">Completed runs from the latest {historyLimit.toLocaleString('en-US')} records only.
    {' '}For older records, page through <Link className="m4-link" to="/runs">Test Runs</Link>.</p>
}

export function useCompletedRuns() {
  const [state, setState] = useState<{ runs?: Awaited<ReturnType<typeof read>>, error?: string }>({})
  useEffect(() => {
    const request = new AbortController()
    void read(request.signal).then(runs => {
      if (!request.signal.aborted) setState({ runs })
    }).catch(error => {
      if (!request.signal.aborted) setState({ error: errorMessage(error) })
    })
    return () => request.abort()
  }, [])
  return state
}

async function read(signal: AbortSignal) {
  const runs = []
  let cursor: string | null = null
  do {
    const path: string = cursor ? `/runs?cursor=${cursor}` : '/runs'
    const result = await jsonApi(path, runListSchema, signal)
    runs.push(...result.runs)
    cursor = result.nextCursor
  } while (cursor && runs.length < historyLimit)
  return runs.filter(run => run.manifest.phase === 'finished')
}

export function ScreenshotViewer({ report, onlyStep }: { report: RunReport, onlyStep?: string | undefined }) {
  const { evidence, run } = report
  const shot = evidence.screenshot
  const status = evidence.captureStatus?.screenshot
  if (evidence.diagnosticsRemoved?.screenshot) return <p>Screenshot removed {evidence.diagnosticsRemoved.reason === 'manual'
    ? 'by local cleanup' : 'by the retention policy'}.</p>
  if (onlyStep && shot?.stepId !== onlyStep) {
    return <p>No screenshot was captured for this assertion. {status === 'failed' && 'The checkpoint capture failed.'}
      {status === 'limit' && 'The screenshot exceeded the capture limit.'}</p>
  }
  if (!shot) return <p>{status === 'failed' ? 'Screenshot capture failed.' : status === 'limit'
    ? 'The screenshot exceeded the capture limit.' : 'No screenshot is available for this run.'}</p>
  const index = stepNumber(run.steps, shot.stepId)
  return <figure className="m5-shot">
    <ImageBlob key={shot.evidenceId} path={`/runs/${evidence.runId}/evidence/${shot.evidenceId}`}
      label={index ? `Fixture viewport after step ${index} (${run.manifest.target.variant})` : 'Fixture viewport'} />
    <figcaption>
      <strong>{shot.checkpoint === 'requiredFailure' ? 'Required assertion checkpoint' : 'Last recorded step'}{index ? ` · Step ${index}` : ''}</strong>
      {shot.startedAt !== undefined && shot.finishedAt !== undefined && shot.checkpointAt !== undefined &&
        <span>Observed at {ms(shot.checkpointAt)}; captured {ms(shot.startedAt)}–{ms(shot.finishedAt)} (worker clock).</span>}
      <span>Viewport only. Input, echo and response payload areas are masked.</span>
    </figcaption>
  </figure>
}

function ImageBlob({ path, label }: { path: string, label: string }) {
  const [source, setSource] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const request = new AbortController()
    let url: string | undefined
    void blobApi(path, 'image/png', maxScreenshotBytes, request.signal).then(blob => {
      if (!request.signal.aborted) {
        url = URL.createObjectURL(blob)
        setSource(url)
      }
    }).catch(() => { if (!request.signal.aborted) setFailed(true) })
    return () => {
      request.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [path])
  if (failed) return <p role="status">Screenshot unavailable. It may have expired or could not be loaded.</p>
  return source ? <img src={source} alt={label} onError={() => setFailed(true)} />
    : <p role="status" className="m4-hint">Loading screenshot…</p>
}

export function OutcomeBadge({ outcome }: { outcome: keyof typeof resultLabel }) {
  return <Badge variant={outcome === 'passed' ? 'success' : outcome === 'failed' || outcome === 'error' ? 'destructive' : 'outline'}>
    {resultLabel[outcome]}
  </Badge>
}

export function ExportButton({ path, kind }: { path: string, kind: 'run' | 'comparison' }) {
  const flight = useRef<AbortController | null>(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => () => flight.current?.abort(), [])

  async function download() {
    if (flight.current) return
    const request = new AbortController()
    flight.current = request
    setBusy(true)
    setStatus('')
    try {
      const blob = await blobApi(path, 'application/json', maxEvidenceBytes, request.signal)
      if (request.signal.aborted) return
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `faultlab-${kind}.json`
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setStatus('JSON download started.')
    } catch (error) {
      if (!request.signal.aborted) setStatus(errorMessage(error))
    } finally {
      flight.current = null
      if (!request.signal.aborted) setBusy(false)
    }
  }

  return <div className="m5-export">
    <Button variant="outline" disabled={busy} onClick={() => void download()}>Export {kind} JSON</Button>
    {status && <p role="status" className="m4-hint">{status}</p>}
  </div>
}

export function OpenRun({ id, children }: { id: string, children: ReactNode }) {
  return <Link className="m4-link" to={`/runs/${id}`}>{children}</Link>
}
