import { useTourEditor } from '@/app/tour-editor'
import { Play, Plus } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { bundledExamples, demoEntryPaths, fixtureEndpoint } from '../../../../packages/contracts/src/demo.ts'
import { demoTemplates, findDemoTemplate } from '../../../../packages/contracts/src/demo-templates.ts'
import { createdScenarioSchema, scenarioDetailsSchema, startedRunSchema, type StartRun } from '../../../../packages/contracts/src/api.ts'
import { delayMsSchema, errorStatusSchema, expectedMatchesSchema,
  overrideContentTypeSchema, type ScenarioRevision } from '../../../../packages/contracts/src/scenario.ts'
import { id as uuid } from '../../../../packages/contracts/src/common.ts'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { errorMessage, jsonApi, LocalApiError } from '@/lib/local-api'
import { draftFromContract, faultLabels, initialDraft, newStep, validateDraft, type Draft, type Variant } from './scenario-draft'
import { BuilderMode, Field, StepEditor, TimingHint, type Errors } from './scenario-fields'
import { useEvidenceRequest } from './evidence-ui'

type BuilderSnapshot = { draft: Draft; advanced: boolean; switching: Draft['entryPath'] | undefined; revision: ScenarioRevision | undefined; run: StartRun | undefined }

function starter(path: Draft['entryPath']) {
  if (path === '/') return initialDraft()
  const templates = { '/catalogue': demoTemplates['catalogue-503'], '/profile': demoTemplates['profile-override'],
    '/analytics': demoTemplates['analytics-delay'] }
  return draftFromContract(templates[path])
}

const fieldNames: Record<string, string> = {
  title: 'Scenario name', description: 'Description', 'rule.pathname': 'Exact endpoint', 'rule.expectedMatches': 'Expected faults',
  'fault.body': 'Override body', 'fault.ms': 'Hold duration', steps: 'Ordered steps',
  'locator.name': 'Exact accessible name', 'locator.value': 'Exact test ID', expected: 'Expected text', value: 'Synthetic text', timeoutMs: 'Assertion deadline',
}

function fieldName(path: string) {
  const match = /^steps\.(\d+)\.(.+)$/.exec(path)
  return match ? `Step ${Number(match[1]) + 1}: ${fieldNames[match[2]!] ?? match[2]}` : fieldNames[path] ?? path
}

export function ScenarioBuilder() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const key = params.get('template')
  return id ? <EditBuilder key={id} id={id} /> : <Builder key={key ?? 'new'} templateKey={key} />
}

function EditBuilder({ id }: { id: string }) {
  const path = uuid.safeParse(id).success ? '/scenarios/' + id : undefined
  const state = useEvidenceRequest(path, scenarioDetailsSchema)
  if (state?.data?.revision && !state.data.scenario.archived) return <Builder initial={state.data.revision} />
  return <><PageHeader title="Scenario Builder" />
    <section className="m4-panel">
      {state?.data ? <p>{state.data.scenario.archived ? 'Restore this scenario before editing.' : 'The current revision cannot be read.'}</p> : state?.error || !path
        ? <p role="alert">{state?.error ?? 'Invalid scenario ID.'}</p> : <p role="status">Loading saved revision…</p>}
      <Button asChild variant="outline"><Link to="/scenarios">Back to Scenario Library</Link></Button>
    </section></>
}

function Builder({ initial, templateKey = null }: { initial?: ScenarioRevision; templateKey?: string | null }) {
  const navigate = useNavigate()
  const template = findDemoTemplate(templateKey)
  const startingContract = initial?.contract ?? template
  const restored: BuilderSnapshot | undefined = useTourEditor<BuilderSnapshot>(() => ({ draft, advanced, switching, revision: savedRevision.current, run: pending.current }))
  const [switching, setSwitching] = useState(restored?.switching)
  const [draft, setDraft] = useState(() => restored?.draft ?? (startingContract ? draftFromContract(startingContract) : initialDraft()))
  const [advanced, setAdvanced] = useState(restored?.advanced ?? false)
  const [showErrors, setShowErrors] = useState(false)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const flight = useRef<AbortController | undefined>(undefined)
  const pending = useRef(restored?.run)
  const savedRevision = useRef(restored?.revision ?? initial)
  const errorSummary = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<string | undefined>(undefined)
  const parsed = validateDraft(draft)
  const errors: Errors = showErrors && !parsed.success ? Object.fromEntries(parsed.error.issues.map(issue => [issue.path.join('.'), issue.message])) : {}

  useEffect(() => () => flight.current?.abort(), [])
  useEffect(() => {
    if (pendingFocus.current) document.getElementById(pendingFocus.current)?.focus()
    pendingFocus.current = undefined
  }, [draft.steps])

  function edit(patch: Partial<Draft>) {
    pending.current = undefined
    setFailure('')
    setDraft(current => ({ ...current, ...patch }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (flight.current || switching) return
    if (!parsed.success) {
      setAdvanced(true)
      setShowErrors(true)
      errorSummary.current?.focus()
      return
    }
    setShowErrors(false)
    setFailure('')
    const request = new AbortController()
    flight.current = request
    setBusy(true)
    try {
      const saveOnly = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'save'
      let revision = savedRevision.current
      // A successful save advances the edit base even when run admission failed.
      // Changing only run inputs must reuse that immutable revision.
      if (!revision || JSON.stringify(revision.contract) !== JSON.stringify(parsed.data)) {
        const path = revision ? `/scenarios/${revision.scenarioId}/revisions` : '/scenarios'
        const result = await jsonApi(path, createdScenarioSchema, request.signal, {
          contract: parsed.data, ...(revision && { baseRevisionId: revision.revisionId }),
        })
        revision = savedRevision.current = result.revision
        pending.current = undefined
      }
      if (saveOnly) {
        if (!request.signal.aborted) void navigate(`/scenarios/${revision.scenarioId}`)
        return
      }
      pending.current ??= { revisionId: revision.revisionId, variant: draft.variant, buildLabel: draft.variant, clientRequestId: crypto.randomUUID() }
      const { runId } = await jsonApi('/runs', startedRunSchema, request.signal, pending.current)
      if (!request.signal.aborted) void navigate(`/runs/${runId}`)
    } catch (error) {
      if (!request.signal.aborted) {
        if (error instanceof LocalApiError && error.code === 'REVISION_NOT_FOUND') pending.current = undefined
        setFailure(errorMessage(error))
      }
    } finally {
      flight.current = undefined
      if (!request.signal.aborted) setBusy(false)
    }
  }

  return <>
    <PageHeader title="Scenario Builder" description="Choose a bundled app, simulate a request failure, and check what the app shows." />
    {templateKey && <p className="m7-draft-notice" role={template ? 'status' : 'alert'}>{template
      ? 'Template loaded as a draft. Run the Broken variant first to save this revision and see the actual failure.'
      : <>That template is unavailable. <Link className="m4-link" to="/demo">Choose a bundled template</Link> or edit the regression fixture draft below.</>}</p>}
    <form noValidate onSubmit={submit} className="m4-layout">
      <fieldset disabled={busy} className="m4-stack">
        <section className="m4-panel" aria-labelledby="target-rule">
          <h2 id="target-rule">Choose a bundled application</h2>
          <BuilderMode advanced={advanced} onChange={setAdvanced} />
          <div className="m4-grid">
            <Field path="title" label="Scenario name" errors={errors}>{props => <input {...props} value={draft.title} onChange={e => edit({ title: e.target.value })} />}</Field>
            <Field path="entryPath" label="Bundled example" errors={errors}>{props => <select {...props} value={switching ?? draft.entryPath} onChange={e => {
              const entryPath = demoEntryPaths.find(path => path === e.target.value)
              setSwitching(entryPath === draft.entryPath ? undefined : entryPath)
            }}>{demoEntryPaths.map(path => <option key={path} value={path}>{path === '/' ? 'Synthetic regression fixture' : bundledExamples[path].name}</option>)}</select>}</Field>
            {switching && <div className="m4-wide">
              <p role="status">Load a starter to replace this draft’s name, description, fault and steps. Or keep your settings and review the locators. Both choices use GET {fixtureEndpoint(switching)}.</p>
              <div className="m5-toolbar">
                <Button type="button" onClick={() => {
                  edit({ ...starter(switching), variant: draft.variant })
                  setShowErrors(false)
                  setSwitching(undefined)
                }}>Load starter</Button>
                <Button type="button" variant="outline" onClick={() => {
                  edit({ entryPath: switching, pathname: fixtureEndpoint(switching) })
                  setSwitching(undefined)
                }}>Keep my settings</Button>
                <Button type="button" variant="ghost" onClick={() => setSwitching(undefined)}>Cancel switch</Button>
              </div>
            </div>}
            {advanced && <>
              <div className="m4-wide"><Field path="description" label="Description (optional)" errors={errors}>{props => <textarea {...props} rows={2} value={draft.description} onChange={e => edit({ description: e.target.value })} />}</Field></div>
              <Field path="rule.pathname" label="Exact GET endpoint" errors={errors} help={`The request path this app calls, for example ${fixtureEndpoint(draft.entryPath)}. Queries are ignored.`}>{props => <input {...props} className="font-mono" value={draft.pathname} onChange={e => edit({ pathname: e.target.value })} />}</Field>
            </>}
            <Field path="variant" label="Run variant" errors={errors} help="Start with Broken to see the problem. Fixed runs the same test against the corrected app.">{props => <select {...props} value={draft.variant} onChange={e => edit({ variant: e.target.value as Variant })}><option value="broken">Broken</option><option value="fixed">Fixed</option></select>}</Field>
          </div>
        </section>
        <section className="m4-panel" aria-labelledby="fault-title">
          <h2 id="fault-title">Configure a failure</h2>
          <p className="m4-hint">A fault is a problem you simulate, such as a service returning HTTP 503 (unavailable).</p>
          <div className="m4-grid">
            <Field path="fault.kind" label="Fault mode" errors={errors}>{props => <select {...props} value={draft.mode} onChange={e => edit({ mode: e.target.value as Draft['mode'] })}>{Object.entries(faultLabels).map(([mode, name]) => <option key={mode} value={mode}>{name}</option>)}</select>}</Field>
            {advanced && <Field path="rule.expectedMatches" label="Expected fault count" errors={errors} help="How many requests must receive the fault.">{props => <input {...props} type="number" min={expectedMatchesSchema.minValue ?? 1} max={expectedMatchesSchema.maxValue ?? 5} value={draft.count} onChange={e => edit({ count: e.target.value })} />}</Field>}
            {draft.mode === 'httpError' && <Field path="fault.status" label="HTTP status" errors={errors} help="The error the browser receives, such as 503 (service unavailable).">{props => <select {...props} value={draft.status} onChange={e => edit({ status: e.target.value })}>{[...errorStatusSchema.values].map(status => <option key={status}>{status}</option>)}</select>}</Field>}
            {draft.mode === 'responseDelay' && <Field path="fault.ms" label="Hold duration (ms)" errors={errors} help="1,500 ms is 1.5 seconds. The hold starts after the upstream response headers are ready.">{props => <input {...props} type="number" min={delayMsSchema.minValue ?? 100} max={delayMsSchema.maxValue ?? 5000} value={draft.hold} onChange={e => edit({ hold: e.target.value })} />}</Field>}
            {draft.mode === 'abort' && <p className="m4-hint m4-wide">Chromium reports a transport failure, not an HTTP response.</p>}
            {draft.mode === 'override' && <>
              <Field path="fault.contentType" label="Content type" errors={errors}>{props => <select {...props} value={draft.contentType} onChange={e => edit({ contentType: e.target.value })}>{overrideContentTypeSchema.options.map(type => <option key={type}>{type}</option>)}</select>}</Field>
              <div className="m4-wide"><Field path="fault.body" label="Override body" errors={errors} help="Synthetic text sent unchanged, up to 16 KiB. For Profile, try {&quot;profile&quot;:null}.">{props => <textarea {...props} className="font-mono" rows={4} value={draft.body} onChange={e => edit({ body: e.target.value })} />}</Field></div>
            </>}
          </div>
        </section>
        <section className="m4-panel" aria-labelledby="steps">
          <div className="m4-heading-row"><h2 id="steps" tabIndex={-1}>Define expectations</h2><Button type="button" variant="outline" disabled={draft.steps.length >= 20} onClick={() => {
            const step = newStep()
            pendingFocus.current = `step-${step.id}`
            edit({ steps: [...draft.steps, step] })
            setNotice(`Added step ${draft.steps.length + 1}.`)
          }}><Plus aria-hidden="true" /> Add step</Button></div>
          <p className="m4-hint">Actions do something, like clicking Load. Assertions check what the app shows, such as “Try again”. At least one check must be required.</p>
          <TimingHint steps={draft.steps} />
          {errors.steps && <p className="m4-error">{errors.steps}</p>}
          <ol className="m4-stack">{draft.steps.map((step, index) => <StepEditor key={step.id} step={step} index={index} total={draft.steps.length} errors={errors} advanced={advanced}
            update={patch => edit({ steps: draft.steps.map(item => item.id === step.id ? { ...item, ...patch } : item) })}
            move={direction => {
              const steps = [...draft.steps]
              const position = index + direction
              steps.splice(index, 1)
              steps.splice(position, 0, step)
              pendingFocus.current = `step-${step.id}`
              edit({ steps })
              setNotice(`Moved step ${index + 1} to position ${position + 1}.`)
            }} remove={() => {
              const steps = draft.steps.filter(item => item.id !== step.id)
              const next = steps[index] ?? steps.at(-1)
              pendingFocus.current = next ? `step-${next.id}` : 'steps'
              edit({ steps })
              setNotice(`Removed step ${index + 1}.`)
            }} />)}</ol>
          <p className="sr-only" role="status">{notice}</p>
        </section>
      </fieldset>
      <aside className="m4-stack m4-review" aria-label="Review and run">
        <section className="m4-panel" aria-labelledby="review-title">
          <h2 id="review-title">Review &amp; run</h2>
          <dl className="m4-meta"><div><dt>Endpoint (request path)</dt><dd className="font-mono">GET {draft.pathname || '—'}</dd></div>
            <div><dt>Fault</dt><dd>{faultLabels[draft.mode]}</dd></div>
            <div><dt>Expected faults</dt><dd>{draft.count || '—'}</dd></div>
            <div><dt>Variant</dt><dd className="capitalize">{draft.variant}</dd></div><div><dt>Steps</dt><dd>{draft.steps.length}</dd></div></dl>
          <details className="m4-preview"><summary>Scenario configuration preview</summary>
            {parsed.success ? <pre>{JSON.stringify(parsed.data, null, 2)}</pre> : <p className="m4-hint">Resolve the validation errors to preview the exact contract.</p>}
          </details>
          <div ref={errorSummary} tabIndex={-1} aria-label="Scenario validation" role="region">
            {Object.keys(errors).length > 0 && <div role="alert" className="m4-error"><strong>Check these fields before running:</strong>
              <ul>{Object.entries(errors).map(([path, message]) => <li key={path}><a href={`#${path}`} onClick={e => { e.preventDefault(); document.getElementById(path)?.focus() }}>{fieldName(path)}</a>: {message}</li>)}</ul></div>}
          </div>
          {failure && <p role="alert" className="m4-error">{failure}</p>}
          <div className="m5-toolbar" id="tour-run-controls">
            <Button type="submit" disabled={busy || !!switching}><Play aria-hidden="true" /> {busy ? 'Saving…' : 'Run scenario'}</Button>
            <Button type="submit" value="save" variant="outline" disabled={busy || !!switching}>{initial ? 'Save new revision' : 'Save scenario'}</Button>
          </div>
          <p className="m4-hint">Running saves a revision: the exact settings used for this test. Replay it on Fixed without changing the test.</p>
        </section>
      </aside>
    </form>
  </>
}
