import { RotateCcw } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { startedRunSchema, type StartRun } from '../../../../packages/contracts/src/api.ts'
import { Button } from '@/components/ui/button'
import { errorMessage, jsonApi } from '@/lib/local-api'
import type { Variant } from './scenario-draft'

export function ReplayRevision({ revisionId, source, initialVariant = 'broken' }: {
  revisionId: string, source?: string, initialVariant?: Variant,
}) {
  const navigate = useNavigate()
  const selectId = useId()
  const [variant, setVariant] = useState(initialVariant)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const pending = useRef<StartRun | undefined>(undefined)
  const flight = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => flight.current?.abort(), [])

  async function replay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (flight.current) return
    const request = new AbortController()
    flight.current = request
    setBusy(true)
    setFailure('')
    pending.current ??= { revisionId, variant, buildLabel: variant, clientRequestId: crypto.randomUUID() }
    try {
      const { runId } = await jsonApi('/runs', startedRunSchema, request.signal, pending.current)
      if (!request.signal.aborted) void navigate(`/runs/${runId}${source ? '?source=' + source : ''}`)
    } catch (error) {
      if (!request.signal.aborted) setFailure(errorMessage(error))
    } finally {
      flight.current = undefined
      if (!request.signal.aborted) setBusy(false)
    }
  }

  return <form className="m4-stack" onSubmit={replay}>
    <div className="m4-field"><label htmlFor={selectId}>Replay variant</label>
      <select disabled={busy} id={selectId} value={variant} onChange={e => { pending.current = undefined; setVariant(e.target.value as Variant) }}>
        <option value="broken">Broken</option><option value="fixed">Fixed</option></select></div>
    <Button type="submit" disabled={busy}><RotateCcw aria-hidden="true" /> {busy ? 'Starting replay…' : 'Replay revision'}</Button>
    {failure && <p role="alert" className="m4-error">{failure}</p>}
  </form>
}
