import { useEffect, useId, useRef, useState } from 'react'
import { assertionPhase, temporalRunner } from '../../../../packages/contracts/src/timing.ts'
import { Link } from 'react-router'
import { runReportSchema, type RunReport } from '../../../../packages/contracts/src/api.ts'
import type { Evidence } from '../../../../packages/contracts/src/run.ts'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import {
  EvidenceTable, expectedText, ExportButton, FaultDetails, ms, OpenRun, OutcomeBadge,
  HistoryLimit, ScreenshotViewer, stepNumber, useCompletedRuns, useEvidenceRequest,
} from './evidence-ui'
import { stepLabels } from './scenario-draft'

const views = ['Assertions', 'Screenshot', 'Network', 'Faults', 'Console'] as const
type View = typeof views[number]
const observationNames = { warning: 'Warning', error: 'Console error', pageError: 'Unhandled error' }
const networkGroup = { http: 'HTTP response', transport: 'Transport failure', denied: 'Denied' }
const matchesSearch = (query: string, ...values: (string | number | undefined)[]) =>
  values.some(value => String(value ?? '').toLowerCase().includes(query.trim().toLowerCase()))

export function EvidenceExplorer() {
  const { runs, error } = useCompletedRuns()
  return <>
    <PageHeader title="Evidence Explorer" description="Inspect what Chromium observed during a completed run." />
    <section className="m4-panel" aria-labelledby="evidence-runs">
      <h2 id="evidence-runs">Completed runs</h2>
      <HistoryLimit />
      {error ? <p role="alert">{error}</p> : !runs ? <p role="status">Loading runs…</p> : !runs.length
        ? <p>No completed runs yet. <Link className="m4-link" to="/demo">Run a guided demo</Link> to collect evidence.</p>
        : <ul className="m4-run-list">{runs.map(({ manifest, title }) => <li key={manifest.runId}>
          <OpenRun id={manifest.runId}><strong>{title}</strong>
            <span>{manifest.target.variant} · {manifest.versions.runner !== temporalRunner && 'Historical · '}{manifest.phase === 'finished' && manifest.verdict.kind.replace('_', ' ')}</span>
            <time dateTime={manifest.acceptedAt}>{new Date(manifest.acceptedAt).toLocaleString()}</time>
          </OpenRun>
        </li>)}</ul>}
    </section>
  </>
}

export function RunEvidence({ id, source }: { id: string, source?: string | undefined }) {
  const state = useEvidenceRequest(`/runs/${id}/evidence`, runReportSchema)
  return <section className="m4-panel m5-evidence" aria-labelledby="run-evidence" id="evidence" tabIndex={-1}>
    <div className="m4-heading-row">
      <h2 id="run-evidence">Evidence Explorer</h2>
      {state?.data && <ExportButton path={`/runs/${id}/export`} kind="run" />}
    </div>
    {!state ? <p role="status">Loading run evidence…</p> : state.error ? <p role="alert">{state.error}</p>
      : state.data && <Explorer report={state.data} />}
    <Link className="m4-link" to={source ? `/compare?left=${source}&right=${id}` : `/compare?left=${id}`}>
      {source ? 'Compare with source run' : 'Compare this run'}
    </Link>
  </section>
}

function Explorer({ report }: { report: RunReport }) {
  const { run, evidence } = report
  const [view, setView] = useState<View>('Assertions')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [selected, setSelected] = useState<string>()
  const target = useRef<HTMLElement>(null)
  const returnTo = useRef<string | undefined>(undefined)
  const searchId = useId()
  const filterId = useId()
  const viewId = useId()
  useEffect(() => {
    if (view === 'Screenshot' && selected) target.current?.focus()
    if (view === 'Assertions' && returnTo.current) {
      document.getElementById(viewId + returnTo.current)?.focus()
      returnTo.current = undefined
    }
  }, [view, selected, viewId])

  function switchView(view: View) {
    setView(view)
    setQuery('')
    setFilter('')
    setSelected(undefined)
  }

  const filters = view === 'Network' ? networkGroup : view === 'Console' ? observationNames
    : view === 'Assertions' ? { failed: 'Failed', passed: 'Passed', required: 'Required' } : undefined
  return <>
    <p className="m4-hint">Chromium {run.manifest.versions.browser} · build {run.manifest.buildLabel} · {run.manifest.viewport.width} × {run.manifest.viewport.height}</p>
    {run.manifest.phase === 'finished' && run.manifest.verdict.kind === 'EXECUTION_ERROR' &&
      <p className="m5-notice">Execution stopped: {run.manifest.verdict.reason}. Available records may be partial.</p>}
    {run.events[0] && run.events[0].seq > 1 && <p className="m5-notice">Early timeline events were truncated.</p>}
    <div className="m5-toolbar" role="group" aria-label="Evidence views">
      {views.map(item => <Button key={item} variant="ghost" aria-pressed={item === view}
        aria-controls={viewId} onClick={() => switchView(item)}>{item}</Button>)}
    </div>
    <div id={viewId} className="m4-stack">
      {filters && <div className="m4-grid">
        <div className="m4-field"><label htmlFor={searchId}>Search evidence</label>
          <input id={searchId} type="search" value={query} maxLength={160} onChange={e => setQuery(e.target.value)} /></div>
        <div className="m4-field"><label htmlFor={filterId}>Filter {view.toLowerCase()}</label>
          <select id={filterId} value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="">All</option>
            {Object.entries(filters).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>}
      {view === 'Assertions' && <Assertions report={report} filter={filter} query={query} prefix={viewId}
        show={step => { switchView('Screenshot'); setSelected(step) }} />}
      {view === 'Screenshot' && <section className="m4-stack" ref={target} tabIndex={-1} aria-label="Screenshot checkpoint">
        {selected && <h3>Evidence for step {stepNumber(run.steps, selected)}</h3>}
        <ScreenshotViewer report={report} onlyStep={selected} />
        {selected && <Button variant="outline" onClick={() => {
          returnTo.current = selected
          switchView('Assertions')
        }}>Back to assertions</Button>}
      </section>}
      {view === 'Network' && <Network evidence={evidence} steps={run.steps} query={query} filter={filter} />}
      {view === 'Console' && <Console evidence={evidence} steps={run.steps} query={query} filter={filter} />}
      {view === 'Faults' && <>
        <FaultDetails report={report} />
        <ul className="m4-proof">{run.events.flatMap(event => event.type === 'activity' && event.data.kind === 'faultApplied'
          ? [<li key={event.seq}>Fault applied to match {event.data.match} · {ms(event.at)} since acceptance.</li>] : [])}</ul>
      </>}
    </div>
  </>
}

function Assertions({ report, filter, query, show, prefix }: {
  report: RunReport, filter: string, query: string, show: (step: string) => void, prefix: string,
}) {
  const steps = report.run.steps
  const rows = steps.flatMap((step, index) => {
    if (step.kind === 'click' || step.kind === 'fill') return []
    const row = report.evidence.steps.find(row => row.stepId === step.id)
    const outcome = row?.outcome ?? ('missing' as const)
    const observed = row && ('observed' in row ? row.observed : 'reason' in row ? row.reason : undefined)
    const expected = expectedText(row)
    const label = `Step ${index + 1} · ${stepLabels[step.kind]}`
    if (filter && (filter === 'required' ? !step.required : outcome !== filter) ||
        !matchesSearch(query, label, outcome, expected, observed)) return []
    return [{ label, step, index, outcome, expected, observed, row }]
  })
  return rows.length ? <EvidenceTable name="Assertion outcomes" headings={['Step', 'Outcome', 'Expected', 'Observed', 'Screenshot']}>
    {rows.map(({ step, index, label, outcome, expected, observed, row }) => <tr key={step.id}>
      <th scope="row">{label}<span className="m5-detail">{step.required ? 'Required' : 'Optional'}</span>
        {row && 'expectation' in row && <span className="m5-detail">{assertionPhase(row, report.evidence.faults)}
          {row.sampleAt !== undefined && ' · sampled at ' + ms(row.sampleAt)}</span>}</th>
      <td><OutcomeBadge outcome={outcome} /></td><td>{expected}</td>
      <td>{observed === '' ? '(empty text)' : observed ?? 'Not observed'}</td>
      <td>{outcome === 'failed' || report.evidence.screenshot?.stepId === step.id
        ? <Button id={prefix + step.id} variant="outline" onClick={() => show(step.id)}>View evidence for step {index + 1}</Button>
        : <span className="m4-hint">—</span>}</td>
    </tr>)}
  </EvidenceTable> : <p role="status">No records match your filters.</p>
}

type Steps = RunReport['run']['steps']
function contextLabel(steps: Steps, stepId?: string) {
  const index = stepNumber(steps, stepId)
  return index ? `Step ${index}` : 'Outside a step'
}

function Network({ evidence, steps, filter, query }: { evidence: Evidence, steps: Steps, filter: string, query: string }) {
  if (evidence.diagnosticsRemoved?.network) return <p>Network diagnostics were removed. Confirmed fault records are retained.</p>
  const rows = evidence.network.map((row, index) => {
    const endpoint = row.path.kind === 'matched' ? row.path.pathname : 'Masked'
    const outcome = row.outcome === 'http' ? `HTTP ${row.status}`
      : row.outcome === 'transport' ? `Transport: ${row.failure}` : 'Denied'
    const step = contextLabel(steps, row.correlation?.stepId)
    return { row, index, endpoint, outcome, step }
  }).filter(({ row, endpoint, outcome, step }) => (!filter || row.outcome === filter) &&
    matchesSearch(query, endpoint, outcome, row.method, row.resourceType, step, row.correlation?.match && `Match ${row.correlation.match}`))
  return <>
    {evidence.truncated.network && <p className="m5-notice">Network evidence was truncated at 200 requests. Fault proof is retained separately.</p>}
    {rows.length ? <>
      <p className="m4-hint">Timings are relative to the worker clock. Unmatched paths and all query strings are omitted.</p>
      <EvidenceTable name="Network requests" headings={['Request', 'Endpoint', 'Outcome', 'Start / response / end', 'Association']}>
        {rows.map(({ row, index, endpoint, outcome, step }) => <tr key={index}>
          <th scope="row">#{row.correlation?.request ?? index + 1} {row.method}
            <span className="m5-detail">{row.resourceType} · {row.role === 'topFrame' ? 'Top frame' : 'Subresource'}</span></th>
          <td>{endpoint}</td><td>{outcome}</td>
          <td>{row.correlation ? ms(row.correlation.startedAt) : '—'} / {row.correlation?.responseAt === undefined
            ? '—' : ms(row.correlation.responseAt)} / {ms(row.at)}</td>
          <td>{step}{row.correlation?.match && <span className="m5-detail">Fault match {row.correlation.match}</span>}</td>
        </tr>)}
      </EvidenceTable>
    </> : <p role="status">{evidence.network.length ? 'No records match your filters.' : 'No completed network requests were recorded.'}</p>}
  </>
}

function Console({ evidence, steps, filter, query }: { evidence: Evidence, steps: Steps, filter: string, query: string }) {
  if (evidence.diagnosticsRemoved?.console) return <p>Console diagnostics were removed.</p>
  const rows = evidence.console.map((row, index) => ({ row, index, step: contextLabel(steps, row.stepId) }))
    .filter(({ row, step }) => (!filter || row.level === filter) && matchesSearch(query, row.message, observationNames[row.level], step))
  const status = evidence.captureStatus?.console
  return <>
    {evidence.truncated.console && <p className="m5-notice">Console evidence was truncated at 100 records.</p>}
    {status === 'partial' && <p className="m5-notice">Console capture ended early. These records may be incomplete.</p>}
    {rows.length ? <EvidenceTable name="Browser console and errors" headings={['Worker time', 'Source', 'Message', 'Association']}>
      {rows.map(({ row, index, step }) => <tr key={index}>
        <td>{ms(row.at)}</td><th scope="row">{observationNames[row.level]}</th><td>{row.message}</td><td>{step}</td>
      </tr>)}
    </EvidenceTable> : <p role="status">{evidence.console.length ? 'No records match your filters.'
      : status === 'unavailable' || !status ? 'Console evidence is unavailable.' : 'No console warnings or errors were recorded.'}</p>}
  </>
}
