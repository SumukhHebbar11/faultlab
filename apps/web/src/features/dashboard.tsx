import { Link } from 'react-router'
import { dashboardSchema } from '../../../../packages/contracts/src/api.ts'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { useEvidenceRequest } from './evidence-ui'
import { RunSummary } from './run-summary'

export function Dashboard() {
  const state = useEvidenceRequest('/dashboard', dashboardSchema)
  const metrics = state?.data
  return <>
    <PageHeader title="Dashboard" description="Saved scenarios and observed results from the bundled fixture." />
    <div className="m4-stack">
      <section className="m4-panel" aria-labelledby="local-totals">
        <div className="m4-heading-row"><h2 id="local-totals">Local totals</h2><Button asChild><Link to="/scenarios/new">New scenario</Link></Button></div>
        {state?.error && <p className="m4-error" role="alert">{state.error}</p>}
        {!state && <p role="status">Loading local totals…</p>}
        {metrics && <>
          <dl className="m6-metrics">
            <div><dt>Saved scenarios</dt><dd data-testid="saved-scenarios">{metrics.savedScenarios}</dd></div>
            {metrics.verdicts.map(({ kind, count }) => <div key={kind}><dt>{kind.replace('_', ' ')}</dt>
              <dd data-testid={`verdict-${kind}`}>{count}</dd></div>)}
          </dl>
          <p className="m4-hint">{metrics.archivedScenarios} archived · Verdict counts describe completed FaultLab runs only.</p>
        </>}
      </section>
      <div className="m4-grid items-start">
        <section className="m4-panel" aria-labelledby="recent-runs">
          <div className="m4-heading-row"><h2 id="recent-runs">Recent test runs</h2>
            <Link className="m4-link" to="/runs">View run history</Link></div>
          {metrics?.recentRuns.length === 0 && <p>No runs yet. <Link className="m4-link" to="/scenarios">Open the scenario library</Link> to get started.</p>}
          {!!metrics?.recentRuns.length && <ul className="m6-list">{metrics.recentRuns.map(run => <li key={run.manifest.runId}><RunSummary run={run} /></li>)}</ul>}
        </section>
        <section className="m4-panel" aria-labelledby="saved-comparisons">
          <h2 id="saved-comparisons">Recent fixes and regressions</h2>
          {metrics?.comparisons.length === 0 && <p>No saved fixes or regressions yet. Verified changes appear here when you save a comparison.</p>}
          {!!metrics?.comparisons.length && <ul className="m6-list">{metrics.comparisons.map(({ left, right, recordedAt, outcome }) =>
            <li key={left + right}>
              <Link className="m4-link" to={`/compare?left=${left}&right=${right}`}>{outcome === 'fixVerified' ? 'Verified fix' : 'Observed regression'} · {right.slice(0, 8)}</Link>
              <time className="m4-hint" dateTime={recordedAt}>{new Date(recordedAt).toLocaleString()}</time>
            </li>)}</ul>}
        </section>
      </div>
    </div>
  </>
}
