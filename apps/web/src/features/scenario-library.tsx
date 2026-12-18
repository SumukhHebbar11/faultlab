import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { z } from 'zod'
import { createdScenarioSchema, scenarioDetailsSchema, scenarioListSchema } from '../../../../packages/contracts/src/api.ts'
import { id } from '../../../../packages/contracts/src/common.ts'
import { scenarioMetadataSchema } from '../../../../packages/contracts/src/scenario.ts'
import { ConfirmAction } from '@/components/confirm-action'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { errorMessage, jsonApi } from '@/lib/local-api'
import { useEvidenceRequest } from './evidence-ui'
import { ReplayRevision } from './replay-revision'
import { faultLabels, stepLabels } from './scenario-draft'
import { RunVerdict } from './run-summary'

export function ScenarioLibrary() {
  const [query, setQuery] = useState('')
  const [archived, setArchived] = useState(false)
  const [cursor, setCursor] = useState('')
  const params = new URLSearchParams({ q: query, archived: String(archived), ...(cursor && { cursor }) })
  const state = useEvidenceRequest('/scenarios?' + params, scenarioListSchema)
  return <>
    <PageHeader title="Scenario Library" description="Find saved scenarios and replay an exact revision." />
    <section className="m4-panel" aria-labelledby="saved-scenarios">
      <div className="m4-heading-row"><h2 id="saved-scenarios">Saved scenarios</h2>
        <Button asChild><Link to="/scenarios/new">New scenario</Link></Button></div>
      <div className="m4-grid">
        <div className="m4-field"><label htmlFor="scenario-search">Search scenarios</label>
          <input id="scenario-search" type="search" maxLength={120} value={query} onChange={e => { setCursor(''); setQuery(e.target.value) }} /></div>
        <div className="m4-field"><label htmlFor="scenario-status">Library view</label>
          <select id="scenario-status" value={String(archived)} onChange={e => { setCursor(''); setArchived(e.target.value === 'true') }}>
            <option value="false">Active scenarios</option><option value="true">Archived scenarios</option>
          </select></div>
      </div>
      {state?.error && <p role="alert" className="m4-error">{state.error}</p>}
      {!state && <p role="status">Loading scenarios…</p>}
      {state?.data?.scenarios.length === 0 && <p role="status">{query ? 'No scenarios match your search.' : archived ? 'No archived scenarios.' : 'No saved scenarios yet.'}</p>}
      {state?.data?.scenarios.length === 0 && !query && !archived && <Link className="m4-link" to="/demo">Start with a bundled template</Link>}
      {!!state?.data?.scenarios.length && <ul className="m6-list">
        {state.data.scenarios.map(({ scenario, title, pathname, headAvailable, latestRun }) => <li key={scenario.scenarioId}>
          <div className="m4-heading-row">
            <Link className="m4-link m6-title" to={`/scenarios/${scenario.scenarioId}`}>{title}</Link>
            {latestRun && <RunVerdict manifest={latestRun.manifest} />}
          </div>
          <p className="m4-hint">{!headAvailable && 'Current revision unavailable · '}{pathname && `GET ${pathname} · `}Updated {new Date(scenario.updatedAt).toLocaleString()}</p>
          {latestRun && latestRun.manifest.revisionId !== scenario.currentRevisionId &&
            <p className="m4-hint">Latest execution used an earlier revision ({latestRun.manifest.revisionId.slice(0, 8)}).</p>}
          {latestRun && <Link className="m4-link" to={`/runs/${latestRun.manifest.runId}`}>Latest execution</Link>}
        </li>)}
      </ul>}
      <div className="m5-toolbar">
        {cursor && <Button variant="outline" onClick={() => setCursor('')}>Back to newest</Button>}
        {state?.data?.nextCursor && <Button variant="outline" onClick={() => setCursor(state.data!.nextCursor!)}>Older scenarios</Button>}
      </div>
    </section>
  </>
}

export function ScenarioDetails() {
  const { id: scenarioId } = useParams()
  const valid = id.safeParse(scenarioId).success
  const state = useEvidenceRequest(valid && scenarioId ? '/scenarios/' + scenarioId : undefined, scenarioDetailsSchema)
  return state?.data ? <Details key={state.data.scenario.scenarioId} details={state.data} /> : <>
    <PageHeader title="Scenario Details" />
    {!valid || state?.error ? <p role="alert">{state?.error ?? 'Invalid scenario ID.'}</p> : <p role="status">Loading scenario…</p>}
    <Link className="m4-link" to="/scenarios">Back to Scenario Library</Link>
  </>
}

function Details({ details }: { details: z.infer<typeof scenarioDetailsSchema> }) {
  const navigate = useNavigate()
  const [scenario, setScenario] = useState(details.scenario)
  const [selected, setSelected] = useState(details.revision?.revisionId ?? details.revisions[0]?.revisionId ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const path = '/scenarios/' + scenario.scenarioId
  const history = useEvidenceRequest(!selected || selected === details.revision?.revisionId ? undefined : path + '/revisions/' + selected,
    createdScenarioSchema.shape.revision)
  const revision = selected === details.revision?.revisionId ? details.revision : history?.data
  const { latestRun } = details
  const duplication = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => duplication.current?.abort(), [])

  async function changeArchive() {
    setBusy(true)
    setError('')
    try {
      setScenario(await jsonApi(path + '/archive', scenarioMetadataSchema, undefined,
        { generation: scenario.generation, archived: !scenario.archived }))
    } catch (error) { setError(errorMessage(error)) }
    finally { setBusy(false) }
  }

  async function duplicate() {
    if (duplication.current) return
    const request = new AbortController()
    duplication.current = request
    setBusy(true)
    setError('')
    try {
      const { scenario: copy } = await jsonApi(path + '/duplicate', createdScenarioSchema, request.signal, { revisionId: selected })
      if (!request.signal.aborted) void navigate('/scenarios/' + copy.scenarioId)
    } catch (error) {
      if (!request.signal.aborted) setError(errorMessage(error))
    } finally {
      duplication.current = undefined
      if (!request.signal.aborted) setBusy(false)
    }
  }

  return <>
    <PageHeader title={details.revision?.contract.title ?? details.revisions[0]?.title ?? 'Unavailable scenario'}
      description={scenario.archived ? 'Archived scenario' : details.revision?.contract.description ?? ''} />
    <div className="m4-layout">
      <div className="m4-stack">
        <section className="m4-panel" aria-labelledby="revision-history">
          <div className="m4-heading-row"><h2 id="revision-history">Revision history</h2>
            {!scenario.archived && details.revision && <Button asChild variant="outline"><Link to={path + '/edit'}>Edit scenario</Link></Button>}
          </div>
          {!details.revision && <p role="alert">The current revision is unreadable. Earlier readable revisions are still available.</p>}
          {selected && <div className="m4-field"><label htmlFor="selected-revision">Select revision</label>
            <select id="selected-revision" disabled={busy} value={selected} onChange={event => setSelected(event.target.value)}>
              {details.revisions.map(({ revisionId, createdAt, title }) => <option key={revisionId} value={revisionId}>
                {revisionId === scenario.currentRevisionId ? 'Current · ' : ''}{title} · {new Date(createdAt).toLocaleString()} · {revisionId.slice(0, 8)}
              </option>)}
            </select></div>}
          {history?.error && <p role="alert">{history.error}</p>}
          {selected && !revision && !history?.error && <p role="status">Loading revision…</p>}
          {revision && <>
            <dl className="m4-meta">
              <div><dt>Revision ID</dt><dd className="font-mono" data-testid="selected-revision">{revision.revisionId}</dd></div>
              <div><dt>Canonical SHA-256</dt><dd className="font-mono">{revision.digest}</dd></div>
              <div><dt>Request and fault</dt><dd>GET {revision.contract.rule.pathname} · {faultLabels[revision.contract.fault.kind]}</dd></div>
              <div><dt>Ordered steps</dt><dd><ol className="m4-proof">{revision.contract.steps.map(step => <li key={step.id}>
                {stepLabels[step.kind]} · {step.locator.kind === 'role' ? step.locator.name : step.locator.value}
              </li>)}</ol></dd></div>
            </dl>
            <Button variant="outline" disabled={busy} onClick={() => void duplicate()}>Duplicate selected revision</Button>
          </>}
        </section>
        <section className="m4-panel" aria-labelledby="latest-execution">
          <h2 id="latest-execution">Latest execution</h2>
          {latestRun ? <><RunVerdict manifest={latestRun.manifest} />
            <p className="m4-hint">{latestRun.manifest.revisionId === scenario.currentRevisionId ? 'Current' : 'Earlier'} revision · {latestRun.manifest.revisionId.slice(0, 8)}</p>
            <Link className="m4-link" to={`/runs/${latestRun.manifest.runId}`}>Open latest run ({latestRun.manifest.target.variant})</Link></>
            : <p>No completed runs for this scenario.</p>}
        </section>
      </div>
      <aside className="m4-stack" aria-label="Scenario actions">
        <section className="m4-panel"><h2>Replay selected revision</h2>
          {revision && <ReplayRevision key={revision.revisionId} revisionId={revision.revisionId} />}
        </section>
        <section className="m4-panel"><h2>Archive status</h2>
          <p>{scenario.archived ? 'Archived. This scenario and its runs are still available.' : 'Archiving hides this scenario from the active library. Existing runs and revisions are kept.'}</p>
          {scenario.archived ? <Button variant="outline" disabled={busy} onClick={() => void changeArchive()}>Restore scenario</Button>
            : <ConfirmAction label="Archive scenario" title="Archive scenario?" disabled={busy}
              detail="The scenario will move to the archive. Run history, revisions and comparisons will be kept." confirm={() => void changeArchive()} />}
          {error && <p role="alert" className="m4-error">{error}</p>}
        </section>
      </aside>
    </div>
  </>
}
