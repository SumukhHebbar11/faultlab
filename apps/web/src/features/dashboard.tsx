import { ArrowRight, FlaskConical } from 'lucide-react'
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
    <PageHeader title="Dashboard" description="Your local frontend resilience lab." />
    <div className="m4-stack">
      <section className="m7-hero" aria-labelledby="start-demo">
        <div className="m7-hero-content">
          <h2 id="start-demo">Run a failure. Verify the recovery.</h2>
          <p>Choose a bundled app, simulate a failure, and decide what the app should show. Run the scenario, inspect the result, then replay the same test to check the fix.</p>
          <div className="m5-toolbar">
            <Button asChild><Link to="/demo">Start guided demo <ArrowRight aria-hidden="true" /></Link></Button>
            <Button asChild variant="outline"><Link to="/scenarios/new">New scenario</Link></Button>
            <Button asChild variant="outline"><Link to="/local-applications">Test a trusted local application</Link></Button>
          </div>
          <p className="m4-hint">Bundled demos run in FaultLab. For your own preview, run the developer adapter separately and import its results.</p>
        </div>
        <FlaskConical aria-hidden="true" className="m7-hero-mark" strokeWidth={1.25} />
      </section>
      <section className="m4-panel" aria-labelledby="local-totals">
        <h2 id="local-totals">Local activity</h2>
        {state?.error && <p className="m4-error" role="alert">{state.error}</p>}
        {!state && <p role="status">Loading local totals…</p>}
        {metrics && <>
          <dl className="m6-metrics">
            <div><dt>Saved scenarios</dt><dd data-testid="saved-scenarios">{metrics.savedScenarios}</dd></div>
            {metrics.verdicts.map(({ kind, count }) => <div key={kind}><dt>{kind.replace('_', ' ')}</dt>
              <dd data-testid={`verdict-${kind}`}>{count}</dd></div>)}
          </dl>
          <p className="m4-hint">{metrics.archivedScenarios} archived · Counts include historical verdicts, which did not require post-fault checks.</p>
        </>}
      </section>
      <div className="m4-grid items-start">
        <section className="m4-panel" aria-labelledby="recent-runs">
          <div className="m4-heading-row"><h2 id="recent-runs">Recent test runs</h2>
            <Link className="m4-link" to="/runs">View run history</Link></div>
          {metrics?.recentRuns.length === 0 && <p>No runs yet. Completed runs and their evidence will appear here.</p>}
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
