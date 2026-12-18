import { useState, type FormEvent } from 'react'
import { z } from 'zod'
import { storageSettingsSchema } from '../../../../packages/contracts/src/api.ts'
import { settingsSchema } from '../../../../packages/contracts/src/settings.ts'
import { ConfirmAction } from '@/components/confirm-action'
import { Button } from '@/components/ui/button'
import { errorMessage, jsonApi } from '@/lib/local-api'
import { useEvidenceRequest } from './evidence-ui'

const mib = 1024 ** 2
const formatBytes = (bytes: number) => bytes < mib ? `${(bytes / 1024).toFixed(1)} KiB` : `${(bytes / mib).toFixed(1)} MiB`

export function StorageSettings() {
  const state = useEvidenceRequest('/settings', storageSettingsSchema)
  if (state?.data) return <Preferences initial={state.data} />
  return <section className="m4-panel" aria-labelledby="local-storage">
    <h2 id="local-storage">Local storage</h2>
    {state?.error ? <p role="alert">{state.error}</p> : <p role="status">Loading storage settings…</p>}
  </section>
}

function Preferences({ initial }: { initial: z.infer<typeof storageSettingsSchema> }) {
  const [current, setCurrent] = useState(initial)
  const [draft, setDraft] = useState(initial.preferences)
  const [limits, setLimits] = useState(() => ({
    days: String(draft.retention.days), runs: String(draft.retention.runs), mib: String(draft.retention.bytes / mib),
  }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const { storage } = current
  const parsed = settingsSchema.safeParse({ ...draft, retention: {
    days: Number(limits.days), runs: Number(limits.runs), bytes: Number(limits.mib) * mib,
  } })

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!parsed.success || busy) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      setCurrent(await jsonApi('/settings', storageSettingsSchema, undefined, {
        generation: current.generation, preferences: parsed.data,
      }))
      setStatus('Preferences saved.')
    } catch (error) { setError(errorMessage(error)) }
    finally { setBusy(false) }
  }

  async function cleanup() {
    setBusy(true)
    setError('')
    setStatus('')
    try {
      setCurrent(await jsonApi('/settings/cleanup', storageSettingsSchema, undefined, { confirm: true }))
      setStatus('Optional diagnostics removed. Run results and comparisons were retained.')
    } catch (error) { setError(errorMessage(error)) }
    finally { setBusy(false) }
  }

  return <section className="m4-panel" aria-labelledby="local-storage">
    <h2 id="local-storage">Local storage</h2>
    <p>FaultLab stores data under <code>%LOCALAPPDATA%\FaultLab</code> by default. It does not sync or upload it.</p>
    <dl className="m6-metrics">
      <div><dt>Tracked storage</dt><dd>{formatBytes(storage.bytes)}</dd></div>
      <div><dt>Optional diagnostics</dt><dd>{formatBytes(storage.diagnosticsBytes)}</dd></div>
      <div><dt>Runs with diagnostics</dt><dd>{storage.diagnosticsRuns}</dd></div>
      <div><dt>Runs with diagnostics removed</dt><dd>{storage.affectedRuns}</dd></div>
    </dl>
    {!!(storage.invalidRecords || storage.unsupportedRecords) && <p role="alert" className="m4-error">
      {storage.invalidRecords} damaged or unsafe and {storage.unsupportedRecords} unsupported records could not be loaded. Original files were preserved.
    </p>}
    {storage.writeFailed && <p role="alert" className="m4-error">A local write failed this launch. Check available space and permissions.</p>}
    <form className="m4-stack" onSubmit={save}>
      <fieldset className="m4-stack" disabled={busy}>
        <legend>New run defaults</legend>
        <div className="m4-field"><label htmlFor="default-viewport">Default viewport</label>
          <select id="default-viewport" value={draft.viewport}
            onChange={e => setDraft({ ...draft, viewport: e.target.value === 'compact' ? 'compact' : 'desktop' })}>
            <option value="desktop">Desktop (1280 × 800)</option><option value="compact">Compact (390 × 844)</option>
          </select></div>
        <label><input type="checkbox" checked={draft.capture.screenshot} onChange={e =>
          setDraft({ ...draft, capture: { ...draft.capture, screenshot: e.target.checked } })} /> Capture checkpoint screenshot</label>
        <label><input type="checkbox" checked={draft.capture.console} onChange={e =>
          setDraft({ ...draft, capture: { ...draft.capture, console: e.target.checked } })} /> Capture sanitized console warnings and errors</label>
      </fieldset>
      <fieldset className="m4-stack" disabled={busy}>
        <legend>Optional diagnostics retention</legend>
        <p className="m4-hint">Saving a lower limit can remove older network logs, console logs and screenshots immediately. Verdicts, assertions and fault proof remain.</p>
        <div className="m6-filters">
          {([['days', 'Maximum days', 30], ['runs', 'Maximum runs', 50], ['mib', 'Maximum size (MiB)', 250]] as const).map(([key, label, max]) =>
            <div className="m4-field" key={key}>
              <label htmlFor={key}>{label}</label>
              <input id={key} type="number" value={limits[key]} min={1} max={max} required
                onChange={e => setLimits({ ...limits, [key]: e.target.value })} />
            </div>)}
        </div>
        <div className="m5-toolbar"><Button type="submit" disabled={!parsed.success || busy}>Save preferences</Button></div>
      </fieldset>
    </form>
    <ConfirmAction label="Clear optional diagnostics" title="Clear optional diagnostics?" disabled={busy || !storage.diagnosticsRuns}
      detail="This removes screenshots and network and console logs from completed runs. It does not alter verdicts or comparison proof." confirm={() => void cleanup()} />
    {error && <p role="alert" className="m4-error">{error}</p>}
    {status && <p role="status">{status}</p>}
  </section>
}
