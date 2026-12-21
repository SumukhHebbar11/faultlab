import { useTourEditor } from '@/app/tour-editor'
import { Download, Plus } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { maxPortableBytes, createPortableScenario, parsePortableScenario, portableContractSchema,
  type PortableScenario } from '../../../../packages/contracts/src/portable-scenario.ts'
import { parsePortableResult, type PortableResult } from '../../../../packages/contracts/src/portable-result.ts'
import { errorStatusSchema } from '../../../../packages/contracts/src/scenario.ts'
import { BuilderMode, Field, StepEditor, TimingHint, type Errors } from './scenario-fields'
import { newStep, stepDrafts, stepInputs, type DraftStep, type Variant } from './scenario-draft'
import { AdapterInstructions, PortableReports } from './local-application-results'

type Draft = { projectId: string, entryPath: string, endpoint: string, count: string, status: string, steps: DraftStep[] }
type Revision = { scenario: PortableScenario, wire: string }
type EditorSnapshot = { draft: Draft; advanced: boolean; revision: Revision | undefined; reports: Partial<Record<Variant, PortableResult>> }
type Feedback = { at: 'draft' | 'revision' | Variant, kind: 'notice' | 'error', message: string }

function messageAt(feedback: Feedback | undefined, at: Feedback['at']) {
  if (!feedback || feedback.at !== at) return null
  const error = feedback.kind === 'error'
  return <p className={error ? 'm4-error' : 'm4-hint'} role={error ? 'alert' : 'status'}>{feedback.message}</p>
}

function stockDraft(): Draft {
  return {
    projectId: 'synthetic-stock', entryPath: '/', endpoint: '/api/stock', count: '1', status: '503',
    steps: [
      { ...newStep('fill'), locatorKind: 'role', role: 'textbox', name: 'SKU', value: 'SYNTH-001' },
      { ...newStep('click'), locatorKind: 'role', name: 'Check stock' },
      { ...newStep('visible'), testId: 'stock', deadline: '1500' },
      { ...newStep('textEquals'), testId: 'stock', expected: 'Unavailable. Try again.', deadline: '800' },
    ],
  }
}

function revisionFrom(scenario: PortableScenario): Revision {
  return { scenario, wire: JSON.stringify(scenario) }
}

async function readJson(file: File) {
  if (file.size > maxPortableBytes) throw new Error('The JSON file exceeds 64 KiB.')
  return new Uint8Array(await file.arrayBuffer())
}

function downloadScenario(wire: string) {
  const url = URL.createObjectURL(new Blob([wire], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'faultlab-scenario.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

export function LocalApplications() {
  const restored: EditorSnapshot | undefined = useTourEditor<EditorSnapshot>(() => ({ draft, advanced, revision, reports }))
  const [draft, setDraft] = useState(() => restored?.draft ?? stockDraft())
  const [advanced, setAdvanced] = useState(restored?.advanced ?? false)
  const [revision, setRevision] = useState(restored?.revision)
  const [reports, setReports] = useState(restored?.reports ?? {})
  const [errors, setErrors] = useState<Errors>({})
  const [feedback, setFeedback] = useState<Feedback>()
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  const focusStep = useRef<string | undefined>(undefined)
  const validationMessage = useRef<HTMLDivElement>(null)
  const addStep = useRef<HTMLButtonElement>(null)
  const contract = portableContractSchema.safeParse({
    projectId: draft.projectId,
    entryPath: draft.entryPath,
    rule: { method: 'GET', pathname: draft.endpoint, expectedMatches: Number(draft.count) },
    fault: { kind: 'httpError', status: Number(draft.status) },
    steps: stepInputs(draft.steps),
  })
  const unchanged = Boolean(revision && contract.success &&
    JSON.stringify(revision.scenario.contract) === JSON.stringify(contract.data))

  useEffect(() => {
    if (!focusStep.current) return
    if (focusStep.current === 'add') addStep.current?.focus()
    else document.getElementById('step-' + focusStep.current)?.focus()
    focusStep.current = undefined
  }, [draft.steps])

  function edit(patch: Partial<Draft>) {
    setErrors({})
    setFeedback(undefined)
    setDraft(current => ({ ...current, ...patch }))
  }

  async function perform(at: Feedback['at'], operation: () => Promise<void>) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setFeedback(undefined)
    try {
      await operation()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The file could not be processed.'
      const kept = (at === 'broken' || at === 'fixed') && reports[at] ? ' The previous result is still shown.' : ''
      setFeedback({ at, kind: 'error', message: message + kept })
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  function exportDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!contract.success) {
      const fields = Object.fromEntries(contract.error.issues.map(issue => [issue.path.join('.'), issue.message]))
      setErrors(fields)
      const [firstPath, message] = Object.entries(fields)[0]!
      setFeedback({ at: 'draft', kind: 'error', message: 'Check the scenario fields: ' + message })
      const invalidField = document.getElementById(firstPath)
      setAdvanced(true)
      const focusTarget = invalidField ?? validationMessage.current
      focusTarget?.focus()
      return
    }
    void perform('draft', async () => {
      const next = unchanged && revision
        ? revision
        : revisionFrom(await createPortableScenario(contract.data, revision?.scenario.scenarioId))
      if (next !== revision) {
        setRevision(next)
        setReports({})
      }
      downloadScenario(next.wire)
      setFeedback({ at: 'draft', kind: 'notice', message: 'Scenario revision exported.' })
    })
  }

  function openScenario(file: File) {
    return perform('revision', async () => {
      const scenario = await parsePortableScenario(await readJson(file))
      const { projectId, entryPath, rule, fault, steps } = scenario.contract
      setRevision(revisionFrom(scenario))
      if (scenario.digest !== revision?.scenario.digest) setReports({})
      setDraft({ projectId, entryPath, endpoint: rule.pathname, count: String(rule.expectedMatches),
        status: String(fault.status), steps: stepDrafts(steps) })
      setErrors({})
      setFeedback({ at: 'revision', kind: 'notice', message: 'Scenario revision opened.' })
    })
  }

  function importResult(variant: Variant, file: File) {
    if (!revision) return
    void perform(variant, async () => {
      const report = await parsePortableResult(await readJson(file), revision.wire)
      setReports(current => ({ ...current, [variant]: report }))
      setFeedback({ at: variant, kind: 'notice', message: variant === 'broken' ? 'Broken result imported.' : 'Fixed result imported.' })
    })
  }

  return <>
    <PageHeader title="Local Applications" description="Test a trusted preview with the developer adapter. FaultLab does not connect to your app or run it from this page." />
    <section className="m4-panel onboarding-start" aria-labelledby="portable-start">
      <h2 id="portable-start">Before you start</h2>
      <p>Register the GET to test and any supporting GET handlers in your preview script. This form starts with the stock example; no live server or URL is needed.</p>
      <ol className="m7-flow">
        <li><strong>Configure and export</strong><span>Set the request failure and what the screen should show. Export the test as JSON.</span></li>
        <li><strong>Run in your terminal</strong><span>Follow the <a className="m4-link" href="#portable-execute">adapter instructions</a> for your trusted preview.</span></li>
        <li><strong>Import and compare</strong><span>Run Broken and Fixed with the same exported test, then import both result files.</span></li>
      </ol>
    </section>
    <div className="m4-layout local-app-layout">
      <form className="m4-stack" noValidate onSubmit={exportDraft}>
        <section className="m4-panel" aria-labelledby="portable-author">
          <h2 id="portable-author">Configure scenario</h2>
          <BuilderMode advanced={advanced} onChange={setAdvanced} />
          <div className="m4-grid">
            <Field path="projectId" label="Project ID" errors={errors} help="Match the ID in your adapter script. Use lowercase letters, numbers and hyphens.">
              {props => <input {...props} value={draft.projectId} onChange={e => edit({ projectId: e.target.value })} />}
            </Field>
            {advanced && <Field path="entryPath" label="Preview entry path" errors={errors} help="The registered HTML document, usually /.">
              {props => <input {...props} value={draft.entryPath} onChange={e => edit({ entryPath: e.target.value })} />}
            </Field>}
            <Field path="rule.pathname" label="GET endpoint" errors={errors} help="The exact request path your app calls, e.g. /api/stock. No URLs, queries or wildcards.">
              {props => <input {...props} value={draft.endpoint} onChange={e => edit({ endpoint: e.target.value })} />}
            </Field>
            <Field path="fault.status" label="HTTP error status" errors={errors}>
              {props => <select {...props} value={draft.status} onChange={e => edit({ status: e.target.value })}>
                {Array.from(errorStatusSchema.values, status => <option key={status}>{status}</option>)}
              </select>}
            </Field>
            {advanced && <Field path="rule.expectedMatches" label="Expected fault count" errors={errors} help="How many times the browser must receive the fault.">
              {props => <input {...props} type="number" min={1} max={5} value={draft.count} onChange={e => edit({ count: e.target.value })} />}
            </Field>}
          </div>
          {!advanced && <p className="m4-hint">Preview: <code>{draft.entryPath || 'Not set'}</code> · Expected faults: {draft.count || 'Not set'}</p>}
        </section>
        <section className="m4-panel" aria-labelledby="portable-steps">
          <h2 id="portable-steps">Actions and assertions</h2>
          <p className="m4-hint">An action does something, like clicking Check stock. An assertion checks what the screen shows, like “Unavailable. Try again.” Use synthetic data; the file includes the text you enter.</p>
          <TimingHint steps={draft.steps} />
          {errors.steps && <p className="m4-error">{errors.steps}</p>}
          <ol className="m4-stack">{draft.steps.map((step, index) => <StepEditor key={step.id} step={step}
            index={index} total={draft.steps.length} errors={errors} advanced={advanced}
            fillHelp="Synthetic text only. The adapter fills text fields marked data-synthetic without autocomplete."
            update={patch => edit({ steps: draft.steps.map(row => row.id === step.id ? { ...row, ...patch } : row) })}
            move={direction => {
              const steps = [...draft.steps]
              steps.splice(index, 1)
              steps.splice(index + direction, 0, step)
              focusStep.current = step.id
              edit({ steps })
            }}
            remove={() => {
              const steps = draft.steps.filter(row => row.id !== step.id)
              focusStep.current = steps[index]?.id ?? steps.at(-1)?.id ?? 'add'
              edit({ steps })
            }}
          />)}</ol>
          <div className="local-app-actions">
            <Button ref={addStep} type="button" variant="outline" disabled={draft.steps.length === 20} onClick={() => {
              const step = newStep()
              focusStep.current = step.id
              edit({ steps: [...draft.steps, step] })
            }}><Plus data-icon="inline-start" aria-hidden="true" /> Add step</Button>
            <Button type="submit" disabled={busy}><Download data-icon="inline-start" aria-hidden="true" /> Export scenario JSON</Button>
          </div>
          <div ref={validationMessage} tabIndex={-1}>{messageAt(feedback, 'draft')}</div>
        </section>
      </form>
      <aside className="m4-stack" aria-label="Adapter instructions and scenario file">
        <section className="m4-panel" aria-labelledby="portable-revision">
          <h2 id="portable-revision">Scenario revision</h2>
          {revision ? <>
            <code className="local-app-digest">{revision.scenario.revisionId}</code>
            <p className="m4-hint">{unchanged ? 'Use this exact JSON for both builds.'
              : 'Draft changes are not in this revision. Export them to start a new comparison.'}</p>
          </> : <p className="m4-hint">A revision is an exact copy of the test. Export a new one or open the original file to inspect its results.</p>}
          <Field path="open-portable" label="Open scenario JSON" errors={{}}>
            {props => <input {...props} type="file" accept=".json,application/json" onChange={event => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void openScenario(file)
            }} />}
          </Field>
          {messageAt(feedback, 'revision')}
        </section>
        <AdapterInstructions />
      </aside>
    </div>
    <PortableReports scenario={revision?.scenario} reports={reports} onImport={importResult}
      messages={{ broken: messageAt(feedback, 'broken'), fixed: messageAt(feedback, 'fixed') }} />
  </>
}
