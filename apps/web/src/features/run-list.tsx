import { useState } from 'react'
import { Link } from 'react-router'
import { runListSchema, verdictKindSchema } from '../../../../packages/contracts/src/api.ts'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { useEvidenceRequest } from './evidence-ui'
import { ReplayRevision } from './replay-revision'
import { RunSummary } from './run-summary'
import { useTourEditor } from '@/app/tour-editor'

export function TestRuns() {
  type Selection = { cursor: string; q: string; variant: string; verdict: string; baseline: string; candidate: string }
  const restored: Selection | undefined = useTourEditor<Selection>(() => ({ cursor, q, variant, verdict, baseline, candidate }))
  const [cursor, setCursor] = useState(restored?.cursor ?? '')
  const [q, setSearch] = useState(restored?.q ?? '')
  const [variant, setVariant] = useState(restored?.variant ?? '')
  const [verdict, setVerdict] = useState(restored?.verdict ?? '')
  const [baseline, setBaseline] = useState(restored?.baseline ?? '')
  const [candidate, setCandidate] = useState(restored?.candidate ?? '')
  const query = new URLSearchParams({ q, ...(variant && { variant }), ...(verdict && { verdict }), ...(cursor && { cursor }) })
  const state = useEvidenceRequest('/runs?' + query, runListSchema)
  const next = state?.data?.nextCursor
  return <>
    <PageHeader title="Test Runs" description="Search stored executions, inspect evidence, or compare two runs of one revision." />
    <section className="m4-panel" aria-labelledby="run-history">
      <h2 id="run-history">Run history</h2>
      <div className="m6-filters">
        <div className="m4-field"><label htmlFor="runs-search">Search runs</label>
          <input id="runs-search" type="search" maxLength={120} value={q} onChange={e => { setSearch(e.target.value); setCursor('') }} /></div>
        <div className="m4-field"><label htmlFor="runs-variant">Fixture variant</label>
          <select id="runs-variant" value={variant} onChange={e => { setVariant(e.target.value); setCursor('') }}>
            <option value="">All variants</option><option value="broken">Broken</option><option value="fixed">Fixed</option>
          </select></div>
        <div className="m4-field"><label htmlFor="runs-verdict">Verdict</label>
          <select id="runs-verdict" value={verdict} onChange={e => { setVerdict(e.target.value); setCursor('') }}>
            <option value="">All verdicts</option>{verdictKindSchema.options.map(kind => <option key={kind} value={kind}>{kind.replace('_', ' ')}</option>)}
          </select></div>
      </div>
      {(baseline || candidate) && <div className="m5-toolbar" aria-label="Comparison selection" role="group">
        <span role="status">Baseline: {baseline.slice(0, 8) || 'not selected'} · Candidate: {candidate.slice(0, 8) || 'not selected'}</span>
        {baseline && candidate && baseline !== candidate && <Button asChild><Link to={`/compare?left=${baseline}&right=${candidate}`}>Compare selected runs</Link></Button>}
        <Button variant="outline" onClick={() => { setBaseline(''); setCandidate('') }}>Clear selection</Button>
      </div>}
      {state?.error && <p role="alert" className="m4-error">{state.error}</p>}
      {!state && <p role="status">Loading runs…</p>}
      {state?.data?.runs.length === 0 && <p role="status">{q || variant || verdict ? 'No runs match these filters.' : 'No test runs yet.'}</p>}
      {state?.data?.runs.length === 0 && !q && !variant && !verdict && <Link className="m4-link" to="/demo">Start guided demo</Link>}
      {!!state?.data?.runs.length && <ul className="m6-list">{state.data.runs.map(run => {
        const { manifest } = run
        const id = manifest.runId
        return <li key={id}>
          <RunSummary run={run} />
          {manifest.phase === 'finished' && <>
            <div className="m5-toolbar">
              <Button variant="outline" asChild><Link to={`/runs/${id}#evidence`}>Open evidence</Link></Button>
              <Button variant="ghost" aria-pressed={baseline === id} onClick={() => setBaseline(baseline === id ? '' : id)}>Use as baseline</Button>
              <Button variant="ghost" aria-pressed={candidate === id} onClick={() => setCandidate(candidate === id ? '' : id)}>Use as candidate</Button>
            </div>
            <details className="m4-preview"><summary>Replay original revision</summary>
              <ReplayRevision revisionId={manifest.revisionId} source={id} initialVariant={manifest.target.variant} />
            </details>
          </>}
        </li>
      })}</ul>}
      <div className="m5-toolbar">
        {cursor && <Button variant="outline" onClick={() => setCursor('')}>Back to newest</Button>}
        {next && <Button variant="outline" onClick={() => setCursor(next)}>Older runs</Button>}
      </div>
    </section>
  </>
}
