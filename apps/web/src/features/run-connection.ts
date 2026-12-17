import { useEffect, useState } from 'react'
import { runSnapshotSchema, type RunSnapshot } from '../../../../packages/contracts/src/api.ts'
import type { RunEvent } from '../../../../packages/contracts/src/run.ts'
import { errorMessage, jsonApi, LocalApiError, streamRun } from '@/lib/local-api'

function applyEvent(state: RunSnapshot, event: RunEvent): RunSnapshot {
  if (event.seq <= state.cursor) return state
  let { manifest, observations } = state
  if (event.type === 'phase' && manifest.phase !== 'finished') manifest = { ...manifest, ...event.data }
  if (event.type === 'fault') manifest = { ...manifest, faultCounts: event.data }
  if (event.type === 'step') observations = [...observations, event.data]
  // A terminal event closes the stream; GET supplies the final manifest and proof together.
  return { ...state, manifest, observations, cursor: event.seq, events: [...state.events.slice(-255), event] }
}

export function useRunConnection(runId: string) {
  const [state, setState] = useState<RunSnapshot>()
  const [connection, setConnection] = useState<'opening' | 'live' | 'retrying' | 'closed'>('opening')
  const [failure, setFailure] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let timer: ReturnType<typeof setTimeout> | undefined
    let backoff = 250
    function schedule() {
      setConnection('retrying')
      timer = setTimeout(() => { void sync() }, backoff)
      backoff = Math.min(backoff * 2, 5000)
    }
    async function sync() {
      try {
        const snapshot = await jsonApi(`/runs/${runId}`, runSnapshotSchema, signal)
        if (signal.aborted) return
        setState(snapshot)
        setFailure('')
        if (snapshot.manifest.phase === 'finished') { setConnection('closed'); return }
        let terminal = false
        await streamRun(runId, snapshot.cursor, signal, event => {
          terminal ||= event.type === 'terminal'
          backoff = 250
          setState(current => current ? applyEvent(current, event) : current)
        }, () => { if (!signal.aborted) setConnection('live') })
        if (signal.aborted) return
        if (terminal) timer = setTimeout(() => { void sync() }, 0)
        else schedule()
      } catch (error) {
        if (signal.aborted) return
        setFailure(errorMessage(error))
        if (error instanceof LocalApiError && ['RUN_NOT_FOUND', 'INVALID_INPUT'].includes(error.code)) {
          setConnection('closed')
          return
        }
        schedule()
      }
    }
    void sync()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [runId, retry])

  return { state, connection, failure, refresh: () => setRetry(value => value + 1) }
}
