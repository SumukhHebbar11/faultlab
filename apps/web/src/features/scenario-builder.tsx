import { ArrowDown, ArrowUp, Play, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { bundledExamples, demoEntryPaths, fixtureEndpoint } from '../../../../packages/contracts/src/demo.ts'
import { findDemoTemplate } from '../../../../packages/contracts/src/demo-templates.ts'
import { createdScenarioSchema, scenarioDetailsSchema, startedRunSchema, type StartRun } from '../../../../packages/contracts/src/api.ts'
import { delayMsSchema, errorStatusSchema, expectedMatchesSchema, locatorRoleSchema,
  overrideContentTypeSchema, type ScenarioRevision } from '../../../../packages/contracts/src/scenario.ts'
import { id as uuid } from '../../../../packages/contracts/src/common.ts'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { errorMessage, jsonApi, LocalApiError } from '@/lib/local-api'
import { draftFromContract, faultLabels, initialDraft, newStep, stepLabels, validateDraft, type Draft, type DraftStep, type Variant } from './scenario-draft'
import { useEvidenceRequest } from './evidence-ui'

type Errors = Record<string, string>
type FieldProps = { id: string, 'aria-invalid': boolean, 'aria-describedby'?: string }

function Field({ path, label, errors, help, children }: { path: string, label: string, errors: Errors,
  help?: string, children: (props: FieldProps) => ReactNode }) {
  const error = errors[path]
  const hint = error ?? help
  return <div className="m4-field">
    <label htmlFor={path}>{label}</label>
    {children({ id: path, 'aria-invalid': !!error, ...(hint && { 'aria-describedby': `${path}-hint` }) })}
    {hint && <p className={error ? 'm4-error' : 'm4-hint'} id={`${path}-hint`}>{hint}</p>}
  </div>
}

function StepEditor({ step, index, total, errors, update, move, remove }: { step: DraftStep, index: number, total: number,
  errors: Errors, update: (patch: Partial<DraftStep>) => void, move: (direction: -1 | 1) => void, remove: () => void }) {
  const prefix = `steps.${index}`
  const assertion = step.kind !== 'click' && step.kind !== 'fill'
  return <li className="m4-step">
    <fieldset>
      <legend id={`step-${step.id}`} tabIndex={-1}>Step {index + 1} <span>{stepLabels[step.kind]}</span></legend>
      <div className="m4-step-actions">
        <Button type="button" variant="outline" aria-label={`Move step ${index + 1} up`} disabled={index === 0} onClick={() => move(-1)}><ArrowUp aria-hidden="true" /></Button>
        <Button type="button" variant="outline" aria-label={`Move step ${index + 1} down`} disabled={index === total - 1} onClick={() => move(1)}><ArrowDown aria-hidden="true" /></Button>
        <Button type="button" variant="outline" aria-label={`Remove step ${index + 1}`} onClick={remove}><Trash2 aria-hidden="true" /></Button>
      </div>
      <div className="m4-grid">
        <Field path={`${prefix}.kind`} label="Step type" errors={errors}>{props => <select {...props} value={step.kind} onChange={e => {
          const kind = e.target.value as DraftStep['kind']
          update(kind === 'fill' ? { kind, role: 'textbox' } : { kind })
        }}>{Object.entries(stepLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>}</Field>
        <Field path={`${prefix}.locator.kind`} label="Locator type" errors={errors}>{props => <select {...props} value={step.locatorKind} onChange={e => update({ locatorKind: e.target.value as DraftStep['locatorKind'] })}>
          <option value="role">Role and exact name</option><option value="testId">Exact test ID</option>
        </select>}</Field>
        {step.locatorKind === 'role' ? <>
          <Field path={`${prefix}.locator.role`} label="Role" errors={errors}>{props => <select {...props} value={step.role} onChange={e => update({ role: e.target.value as DraftStep['role'] })}>
            {(step.kind === 'fill' ? ['textbox'] : locatorRoleSchema.options).map(role => <option key={role}>{role}</option>)}
          </select>}</Field>
          <Field path={`${prefix}.locator.name`} label="Exact accessible name" errors={errors}>{props => <input {...props} value={step.name} onChange={e => update({ name: e.target.value })} />}</Field>
        </> : <Field path={`${prefix}.locator.value`} label="Exact test ID" errors={errors}>{props => <input {...props} value={step.testId} onChange={e => update({ testId: e.target.value })} />}</Field>}
        {step.kind === 'fill' && <Field path={`${prefix}.value`} label="Synthetic text" help="Audited fixture fields only: Note or memo. Do not enter credentials." errors={errors}>{props => <input {...props} value={step.value} onChange={e => update({ value: e.target.value })} />}</Field>}
        {step.kind === 'textEquals' && <Field path={`${prefix}.expected`} label="Expected text" errors={errors}>{props => <input {...props} value={step.expected} onChange={e => update({ expected: e.target.value })} />}</Field>}
        {assertion && <>
          <Field path={`${prefix}.timeoutMs`} label="Assertion deadline (ms)" errors={errors}>{props => <input {...props} type="number" min={100} max={8000} value={step.deadline} onChange={e => update({ deadline: e.target.value })} />}</Field>
          <label className="m4-check"><input type="checkbox" checked={step.required} onChange={e => update({ required: e.target.checked })} /> Required assertion</label>
        </>}
      </div>
    </fieldset>
  </li>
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
  const [draft, setDraft] = useState(() => startingContract ? draftFromContract(startingContract) : initialDraft())
  const [showErrors, setShowErrors] = useState(false)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const flight = useRef<AbortController | undefined>(undefined)
  const pending = useRef<StartRun | undefined>(undefined)
  const savedScenario = useRef<string | undefined>(undefined)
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
    if (flight.current) return
    if (!parsed.success) {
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
      if (!pending.current) {
        const path = initial ? `/scenarios/${initial.scenarioId}/revisions` : '/scenarios'
        const { scenario, revision } = await jsonApi(path, createdScenarioSchema, request.signal, {
          contract: parsed.data, ...(initial && { baseRevisionId: initial.revisionId }),
        })
        savedScenario.current = scenario.scenarioId
        if (saveOnly) {
          if (!request.signal.aborted) void navigate(`/scenarios/${scenario.scenarioId}`)
          return
        }
        pending.current = { revisionId: revision.revisionId, variant: draft.variant, buildLabel: draft.variant, clientRequestId: crypto.randomUUID() }
      }
      if (saveOnly) {
        // A prior save-and-run already committed this revision, but admission failed.
        const scenarioId = initial?.scenarioId ?? savedScenario.current
        if (scenarioId && !request.signal.aborted) void navigate(`/scenarios/${scenarioId}`)
        return
      }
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
    <PageHeader title="Scenario Builder" description="Match an exact request, inject a fault, and check what Chromium actually shows." />
    {templateKey && <p className="m7-draft-notice" role={template ? 'status' : 'alert'}>{template
      ? 'Template loaded as a draft. Run the Broken variant first to save this revision and see the actual failure.'
      : <>That template is unavailable. <Link className="m4-link" to="/demo">Choose a bundled template</Link> or edit the regression fixture draft below.</>}</p>}
    <form noValidate onSubmit={submit} className="m4-layout">
      <fieldset disabled={busy} className="m4-stack">
        <section className="m4-panel" aria-labelledby="target-rule">
          <h2 id="target-rule">Target &amp; request rule</h2>
          <div className="m4-grid">
            <Field path="title" label="Scenario name" errors={errors}>{props => <input {...props} value={draft.title} onChange={e => edit({ title: e.target.value })} />}</Field>
            <Field path="entryPath" label="Bundled example" errors={errors}>{props => <select {...props} value={draft.entryPath} onChange={e => {
              const entryPath = demoEntryPaths.find(path => path === e.target.value)
              if (entryPath) edit({ entryPath, pathname: fixtureEndpoint(entryPath) })
            }}>{demoEntryPaths.map(path => <option key={path} value={path}>{path === '/' ? 'Synthetic regression fixture' : bundledExamples[path].name}</option>)}</select>}</Field>
            <div className="m4-wide"><Field path="description" label="Description (optional)" errors={errors}>{props => <textarea {...props} rows={2} value={draft.description} onChange={e => edit({ description: e.target.value })} />}</Field></div>
            <Field path="rule.pathname" label="Exact GET endpoint" errors={errors} help={`This fixture requests ${fixtureEndpoint(draft.entryPath)}. Queries are ignored.`}>{props => <input {...props} className="font-mono" value={draft.pathname} onChange={e => edit({ pathname: e.target.value })} />}</Field>
            <Field path="variant" label="Run variant" errors={errors} help="Changing the variant does not change the revision.">{props => <select {...props} value={draft.variant} onChange={e => edit({ variant: e.target.value as Variant })}><option value="broken">Broken</option><option value="fixed">Fixed</option></select>}</Field>
          </div>
        </section>
        <section className="m4-panel" aria-labelledby="fault-title">
          <h2 id="fault-title">Fault configuration</h2>
          <div className="m4-grid">
            <Field path="fault.kind" label="Fault mode" errors={errors}>{props => <select {...props} value={draft.mode} onChange={e => edit({ mode: e.target.value as Draft['mode'] })}>{Object.entries(faultLabels).map(([mode, name]) => <option key={mode} value={mode}>{name}</option>)}</select>}</Field>
            <Field path="rule.expectedMatches" label="Expected fault count" errors={errors}>{props => <input {...props} type="number" min={expectedMatchesSchema.minValue ?? 1} max={expectedMatchesSchema.maxValue ?? 5} value={draft.count} onChange={e => edit({ count: e.target.value })} />}</Field>
            {draft.mode === 'httpError' && <Field path="fault.status" label="HTTP status" errors={errors}>{props => <select {...props} value={draft.status} onChange={e => edit({ status: e.target.value })}>{[...errorStatusSchema.values].map(status => <option key={status}>{status}</option>)}</select>}</Field>}
            {draft.mode === 'responseDelay' && <Field path="fault.ms" label="Hold duration (ms)" errors={errors} help="Starts after upstream response headers are ready.">{props => <input {...props} type="number" min={delayMsSchema.minValue ?? 100} max={delayMsSchema.maxValue ?? 5000} value={draft.hold} onChange={e => edit({ hold: e.target.value })} />}</Field>}
            {draft.mode === 'abort' && <p className="m4-hint m4-wide">Chromium reports a transport failure, not an HTTP response.</p>}
            {draft.mode === 'override' && <>
              <Field path="fault.contentType" label="Content type" errors={errors}>{props => <select {...props} value={draft.contentType} onChange={e => edit({ contentType: e.target.value })}>{overrideContentTypeSchema.options.map(type => <option key={type}>{type}</option>)}</select>}</Field>
              <div className="m4-wide"><Field path="fault.body" label="Override body" errors={errors} help="Synthetic UTF-8 text, up to 16 KiB. Sent unchanged.">{props => <textarea {...props} className="font-mono" rows={4} value={draft.body} onChange={e => edit({ body: e.target.value })} />}</Field></div>
            </>}
          </div>
        </section>
        <section className="m4-panel" aria-labelledby="steps">
          <div className="m4-heading-row"><h2 id="steps" tabIndex={-1}>Ordered steps</h2><Button type="button" variant="outline" disabled={draft.steps.length >= 20} onClick={() => {
            const step = newStep()
            pendingFocus.current = `step-${step.id}`
            edit({ steps: [...draft.steps, step] })
            setNotice(`Added step ${draft.steps.length + 1}.`)
          }}><Plus aria-hidden="true" /> Add step</Button></div>
          <p className="m4-hint">At least one assertion must be required. Actions have a fixed 3,000 ms deadline.</p>
          {errors.steps && <p className="m4-error">{errors.steps}</p>}
          <ol className="m4-stack">{draft.steps.map((step, index) => <StepEditor key={step.id} step={step} index={index} total={draft.steps.length} errors={errors}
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
          <dl className="m4-meta"><div><dt>Request</dt><dd className="font-mono">GET {draft.pathname || '—'}</dd></div>
            <div><dt>Fault</dt><dd>{faultLabels[draft.mode]}</dd></div>
            <div><dt>Variant</dt><dd className="capitalize">{draft.variant}</dd></div><div><dt>Steps</dt><dd>{draft.steps.length}</dd></div></dl>
          <details className="m4-preview"><summary>Scenario configuration preview</summary>
            {parsed.success ? <pre>{JSON.stringify(parsed.data, null, 2)}</pre> : <p className="m4-hint">Resolve the validation errors to preview the exact contract.</p>}
          </details>
          <div ref={errorSummary} tabIndex={-1} aria-label="Scenario validation" role="region">
            {Object.keys(errors).length > 0 && <div role="alert" className="m4-error"><strong>Check these fields before running:</strong>
              <ul>{Object.entries(errors).map(([path, message]) => <li key={path}><a href={`#${path}`} onClick={e => { e.preventDefault(); document.getElementById(path)?.focus() }}>{fieldName(path)}</a>: {message}</li>)}</ul></div>}
          </div>
          {failure && <p role="alert" className="m4-error">{failure}</p>}
          <div className="m5-toolbar">
            <Button type="submit" disabled={busy}><Play aria-hidden="true" /> {busy ? 'Saving…' : 'Run scenario'}</Button>
            <Button type="submit" value="save" variant="outline" disabled={busy}>{initial ? 'Save new revision' : 'Save scenario'}</Button>
          </div>
          <p className="m4-hint">Running saves a revision first. Saved revisions are immutable.</p>
        </section>
      </aside>
    </form>
  </>
}
