import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { RunReport, RunSummary } from '../../../../packages/contracts/src/api.ts'
import { comparisonSchema, type Comparison as ComparisonRecord } from '../../../../packages/contracts/src/comparison.ts'
import { id } from '../../../../packages/contracts/src/common.ts'
import { executionDuration } from '../../../../packages/contracts/src/run.ts'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { errorMessage, jsonApi } from '@/lib/local-api'
import {
  EvidenceTable, expectedText, ExportButton, FaultDetails, ms, OpenRun, resultLabel,
  HistoryLimit, ScreenshotViewer, useCompletedRuns, useEvidenceRequest,
} from './evidence-ui'
import { stepLabels } from './scenario-draft'
import { useTourEditor } from '@/app/tour-editor'
import { temporalRunner } from '../../../../packages/contracts/src/timing.ts'

const titles = {
  fixVerified: 'Fix verified for this scenario', regression: 'Regression observed',
  bothPassed: 'Both runs passed', bothFailed: 'Both runs failed', inconclusive: 'Comparison inconclusive',
}
const issues = {
  SAME_RUN: 'Select two distinct runs.',
  UNCHANGED_VARIANT: 'The same fixture variant produced different outcomes. This does not establish a fix or regression.',
  REVISION: 'The scenario revision IDs or canonical digests differ. Assertions cannot be aligned.',
  BROWSER: 'Chromium versions differ or were not observed.',
  RUNNER: 'Runner versions differ.',
  ENVIRONMENT: 'Host or Node runtime details differ or are unavailable.',
  VIEWPORT: 'Viewport settings differ.',
  TIMEOUTS: 'Execution timeouts differ.',
  CAPTURE: 'Evidence capture preferences differ.',
  TARGET: 'The runs used different target types.',
  CLEANUP: 'Process cleanup was not verified for both runs.',
  FAULTS: 'Both runs must confirm the full expected fault count with matching proof.',
  VERDICTS: 'One or both runs did not end with a conclusive pass or failure.',
  ASSERTIONS: 'Required assertion results do not support the recorded verdicts.',
  TIMING: 'Historical results or changes to preconditions cannot verify a fix. Replay both variants with post-fault checks.',
}

export function Comparison() {
  const [params, setParams] = useSearchParams()
  const left = params.get('left') ?? ''
  const right = params.get('right') ?? ''
  const leftValid = id.safeParse(left).success
  const rightValid = id.safeParse(right).success
  const valid = leftValid && rightValid
  const malformed = (left && !leftValid) || (right && !rightValid)
  const query = valid ? new URLSearchParams({ left, right }).toString() : undefined
  type Draft = { baseline: string; candidate: string; saved: boolean }
  const restored: Draft | undefined = useTourEditor<Draft>(() => ({ baseline, candidate, saved }))
  const [baseline, setBaseline] = useState(restored?.baseline ?? left)
  const [candidate, setCandidate] = useState(restored?.candidate ?? right)
  const [saved, setSaved] = useState(restored?.saved ?? false)
  const [selectionKey, setSelectionKey] = useState(left + ':' + right)
  if (selectionKey !== left + ':' + right) {
    setSelectionKey(left + ':' + right)
    setBaseline(left)
    setCandidate(right)
    setSaved(false)
  }
  const state = useEvidenceRequest(query && `/compare?${query}`, comparisonSchema)
  const { runs, error } = useCompletedRuns()
  const submitted = useRef<string | undefined>(undefined)
  const resultId = state?.data ? 'compare-outcome' : state?.error ? 'compare-error' : undefined

  useLayoutEffect(() => {
    if (query && query === submitted.current && resultId) {
      document.getElementById(resultId)?.focus()
      submitted.current = undefined
    }
  }, [query, resultId])

  function submit(left: string, right: string) {
    const next = new URLSearchParams({ left, right })
    if (next.toString() === query && resultId) {
      document.getElementById(resultId)?.focus()
      return
    }
    submitted.current = next.toString()
    setParams(next)
  }

  return <>
    <PageHeader title="Comparison" description="Compare a baseline and candidate from the same immutable revision." />
    <div className="m4-stack">
      <section className="m4-panel" aria-labelledby="compare-select">
        <h2 id="compare-select">Select completed runs</h2>
        <HistoryLimit />
        {error ? <p role="alert">{error}</p> : !runs ? <p role="status">Loading runs…</p> :
          !runs.length ? <p>No runs to compare. <Link className="m4-link" to="/demo">Start a guided demo</Link>, then replay the same revision against the corrected fixture.</p> :
          <RunPicker runs={runs} baseline={baseline} candidate={candidate}
            setBaseline={setBaseline} setCandidate={setCandidate} submit={submit} />}
      </section>
      {state?.error && <p id="compare-error" tabIndex={-1} role="alert" className="m4-panel">{state.error}</p>}
      {valid && !state && <p role="status">Loading comparison…</p>}
      {malformed && <p role="alert">Select valid run IDs to compare.</p>}
      {state?.data && query && <ComparisonDetails key={query} data={state.data} query={query} saved={saved} onSave={() => setSaved(true)} />}
    </div>
  </>
}

function RunPicker({ runs, baseline, candidate, setBaseline, setCandidate, submit }: {
  runs: RunSummary[], baseline: string, candidate: string, submit: (left: string, right: string) => void,
  setBaseline: (id: string) => void, setCandidate: (id: string) => void,
}) {
  const available = (value: string) => runs.some(run => run.manifest.runId === value)
  const options = runs.map(({ manifest, title }) => <option key={manifest.runId} value={manifest.runId}>
    {title} · {manifest.target.variant} · {manifest.versions.runner !== temporalRunner && 'Historical · '}{manifest.phase === 'finished' && manifest.verdict.kind} · {new Date(manifest.acceptedAt).toLocaleString()} · {manifest.runId.slice(0, 8)}
  </option>)
  return <form className="m4-stack" onSubmit={event => {
    event.preventDefault()
    if (available(baseline) && available(candidate)) submit(baseline, candidate)
  }}>
    <div className="m4-grid">
      <div className="m4-field"><label htmlFor="compare-left">Baseline run</label>
        <select id="compare-left" value={available(baseline) ? baseline : ''} onChange={e => setBaseline(e.target.value)}>
          <option value="">Choose a baseline</option>{options}
        </select></div>
      <div className="m4-field"><label htmlFor="compare-right">Candidate run</label>
        <select id="compare-right" value={available(candidate) ? candidate : ''} onChange={e => setCandidate(e.target.value)}>
          <option value="">Choose a candidate</option>{options}
        </select></div>
    </div>
    <div className="m5-toolbar"><Button type="submit" disabled={!available(baseline) || !available(candidate)}>Compare runs</Button></div>
  </form>
}

function ComparisonDetails({ data, query, saved, onSave }: {
  data: ComparisonRecord, query: string, saved: boolean, onSave: () => void,
}) {
  const { left, right, result } = data
  const [a, b] = [left.run.manifest, right.run.manifest]
  const [recording, setRecording] = useState(false)
  const [recordError, setRecordError] = useState('')
  const bothShots = left.evidence.screenshot && right.evidence.screenshot
  const paired = bothShots && a.revisionId === b.revisionId && a.revisionDigest === b.revisionDigest &&
    left.evidence.screenshot?.stepId && left.evidence.screenshot.stepId === right.evidence.screenshot?.stepId
  const candidateRows = runRows(right)
  async function record() {
    setRecording(true)
    setRecordError('')
    try {
      const savedPair = await jsonApi('/compare', comparisonSchema, undefined, { left: a.runId, right: b.runId })
      if (savedPair.result.outcome === 'fixVerified' || savedPair.result.outcome === 'regression') onSave()
      else setRecordError('These runs no longer support a saved fix or regression.')
    } catch (error) { setRecordError(errorMessage(error)) }
    finally { setRecording(false) }
  }

  return <>
    <section className="m4-panel m5-comparison-result" aria-labelledby="compare-outcome" data-outcome={result.outcome}>
      <div className="m4-heading-row"><h2 id="compare-outcome" tabIndex={-1}>{titles[result.outcome]}</h2>
        <ExportButton kind="comparison" path={`/compare/export?${query}`} /></div>
      {(result.outcome === 'fixVerified' || result.outcome === 'regression') && <div className="m5-toolbar">
        <Button variant="outline" onClick={() => void record()} disabled={recording || saved}>Save comparison</Button>
        {saved && <p role="status">Comparison saved.</p>}
        {recordError && <p role="alert">{recordError}</p>}
      </div>}
      {result.outcome === 'fixVerified' && <p>The previously failing required assertion now passes, with the intended fault confirmed in both runs. This result applies to this revision and these runs; it does not establish causation or rule out other defects.</p>}
      {result.outcome === 'regression' && <p>A required assertion failed in the candidate under the same confirmed fault.</p>}
      {!!result.issues.length && <ul className="m5-issues">{result.issues.map(issue => <li key={issue}>{issues[issue]}</li>)}</ul>}
    </section>
    <section className="m4-panel" aria-labelledby="compare-conditions">
      <h2 id="compare-conditions">Run conditions</h2>
      <EvidenceTable name="Run conditions" headings={['Condition', 'Baseline', 'Candidate']}>
        <tr><th scope="row">Open run</th><td><OpenRun id={a.runId}>{left.run.title}</OpenRun></td>
          <td><OpenRun id={b.runId}>{right.run.title}</OpenRun></td></tr>
        {runRows(left).map(([label, before], index) => {
          const after = candidateRows[index]![1]
          return <tr key={label} className={before !== after ? 'm5-changed' : undefined}>
            <th scope="row">{label}</th><td>{before}</td><td>{after}</td>
          </tr>
        })}
      </EvidenceTable>
    </section>
    <section className="m4-panel" aria-labelledby="compare-assertions">
      <h2 id="compare-assertions">Assertion differences</h2>
      {!result.assertions.length ? <p>No corresponding assertions could be aligned.</p>
        : <EvidenceTable name="Assertion differences" headings={['Assertion', 'Expected', 'Baseline observed', 'Candidate observed', 'Outcome change']}>
          {result.assertions.map(pair => {
            const before = left.evidence.steps.find(row => row.stepId === pair.stepId)
            const after = right.evidence.steps.find(row => row.stepId === pair.stepId)
            const type = left.run.steps[pair.index - 1]!.kind
            const changed = pair.left !== pair.right || pair.observedChanged
            return <tr key={pair.stepId} className={changed ? 'm5-changed' : undefined}>
              <th scope="row">Step {pair.index} · {stepLabels[type]}<span className="m5-detail">{pair.required ? 'Required' : 'Optional'}</span></th>
              <td>{expectedText(before && 'expectation' in before ? before : after)}</td>
              <td>{observed(before)}</td><td>{observed(after)}</td>
              <td>{resultLabel[pair.left]} → {resultLabel[pair.right]}
                {pair.observedChanged && <span className="m5-detail">Observed value changed</span>}</td>
            </tr>
          })}
        </EvidenceTable>}
    </section>
    <section className="m4-panel" aria-labelledby="compare-proof">
      <h2 id="compare-proof">Fault proof and screenshots</h2>
      {bothShots && !paired && <p className="m5-notice">The screenshots show different checkpoints and are not a like-for-like pair.</p>}
      <div className="m4-grid m5-pair">
        <div className="m4-stack"><h3>Baseline · {a.target.variant}</h3>
          <FaultDetails report={left} /><ScreenshotViewer report={left} /></div>
        <div className="m4-stack"><h3>Candidate · {b.target.variant}</h3>
          <FaultDetails report={right} /><ScreenshotViewer report={right} /></div>
      </div>
    </section>
  </>
}

function observed(row: RunReport['evidence']['steps'][number] | undefined) {
  return row && 'observed' in row ? row.observed || '(empty text)' : 'Not observed'
}

function runRows({ run }: RunReport): [string, string][] {
  const m = run.manifest
  const { environment, timeouts, capture, viewport, faultCounts } = m
  const duration = executionDuration(m)
  return [
    ['Final verdict', m.phase === 'finished' ? m.verdict.kind.replace('_', ' ') : 'Unavailable'],
    ['Confirmed / expected faults', `${faultCounts.confirmed} / ${faultCounts.expected}`],
    ['Fixture variant', m.target.variant],
    ['Build label', m.buildLabel],
    ['Revision ID', m.revisionId],
    ['Canonical SHA-256', m.revisionDigest],
    ['Runner / Chromium', `${m.versions.runner} / ${m.versions.browser}`],
    ['Host / runtime', environment ? `${environment.platform} ${environment.release} ${environment.arch} · Node ${environment.node}` : 'Unavailable'],
    ['Viewport', `${viewport.width} × ${viewport.height}`],
    ['Timeouts', `Launch ${ms(timeouts.launchMs)} · navigation ${ms(timeouts.navigationMs)} · action ${ms(timeouts.actionMs)} · run ${ms(timeouts.runMs)} · cleanup ${ms(timeouts.cleanupMs)}`],
    ['Capture', `Screenshots ${capture.screenshot ? 'on' : 'off'} · console ${capture.console ? 'on' : 'off'}`],
    ['Cleanup', run.cleanup],
    ['Elapsed (context only)', duration === null ? 'Unavailable' : ms(duration)],
  ]
}
