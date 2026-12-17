import { ArrowRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { runListSchema, type RunSummary } from '../../../../packages/contracts/src/api.ts'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { errorMessage, jsonApi } from '@/lib/local-api'

export function TestRuns() {
  const [runs, setRuns] = useState<RunSummary[]>()
  const [cursor, setCursor] = useState<string | null>(null)
  const [query, setQuery] = useState({ page: '' })
  const [error, setError] = useState('')
  useEffect(() => {
    const request = new AbortController()
    const path = query.page ? `/runs?cursor=${encodeURIComponent(query.page)}` : '/runs'
    void jsonApi(path, runListSchema, request.signal).then(result => {
      if (request.signal.aborted) return
      setRuns(current => query.page ? [...(current ?? []), ...result.runs] : result.runs)
      setCursor(result.nextCursor)
    }).catch(reason => { if (!request.signal.aborted) setError(errorMessage(reason)) })
    return () => request.abort()
  }, [query])

  function load(page: string) {
    setCursor(null)
    setError('')
    setQuery({ page })
  }

  return <>
    <PageHeader title="Test Runs" description="Runs from this controller session. Restarting the controller clears the list." />
    <section className="m4-panel" aria-labelledby="session-runs">
      <div className="m4-heading-row"><h2 id="session-runs">Session runs</h2><Button variant="outline" onClick={() => load('')}>Refresh list</Button></div>
      {error && <p role="alert" className="m4-error">{error}</p>}
      {!runs && !error && <p role="status" className="m4-hint">Loading runs…</p>}
      {runs?.length === 0 && <p>No runs in this session. <Link className="m4-link" to="/scenarios/new">Build a scenario</Link> to start one.</p>}
      {!!runs?.length && <ul className="m4-run-list">{runs.map(({ manifest, title, pathname }) => <li key={manifest.runId}>
        <Link to={`/runs/${manifest.runId}`}><strong>{title}</strong><span>{manifest.target.variant} · GET {pathname}</span>
          <span>{manifest.phase === 'finished' ? manifest.verdict.kind.replace('_', ' ') : manifest.phase}</span><ArrowRight aria-hidden="true" /></Link>
      </li>)}</ul>}
      {cursor && <Button variant="outline" onClick={() => load(cursor)}>Load more runs</Button>}
    </section>
  </>
}
