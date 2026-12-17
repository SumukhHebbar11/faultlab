import { apiErrorSchema, sessionSchema } from '../../../../packages/contracts/src/api.ts'
import { runEventSchema, type RunEvent } from '../../../../packages/contracts/src/run.ts'

export class LocalApiError extends Error {
  readonly code: string
  constructor(code: string, message: string) { super(message); this.code = code }
}

let session: Promise<string> | undefined

async function sessionToken() {
  const response = await fetch('/api/v1/session', { cache: 'no-store', signal: AbortSignal.timeout(10000) })
  if (!response.ok) throw new LocalApiError('BOOTSTRAP_FAILED', 'Open FaultLab through its local controller and try again.')
  return sessionSchema.parse(await response.json()).token
}

async function authenticated(path: string, init: RequestInit) {
  const pending = session ??= sessionToken().catch(error => { session = undefined; throw error })
  const headers = new Headers(init.headers)
  headers.set('X-FaultLab-Token', await pending)
  const response = await fetch('/api/v1' + path, { ...init, headers, cache: 'no-store', redirect: 'error' })
  if (response.ok) return response
  const parsed = apiErrorSchema.safeParse(await response.json().catch(() => null))
  if (parsed.success) {
    if (parsed.data.code === 'SESSION_DENIED' && session === pending) session = undefined
    throw new LocalApiError(parsed.data.code, parsed.data.message)
  }
  throw new LocalApiError('REQUEST_FAILED', 'The local controller could not complete the request.')
}

export async function jsonApi<T>(path: string, schema: { parse: (input: unknown) => T }, signal?: AbortSignal, body?: unknown) {
  const timeout = AbortSignal.timeout(12000)
  const request: RequestInit = { signal: signal ? AbortSignal.any([signal, timeout]) : timeout }
  if (body !== undefined) {
    request.method = 'POST'
    request.headers = { 'Content-Type': 'application/json' }
    request.body = JSON.stringify(body)
  }
  return schema.parse(await (await authenticated(path, request)).json())
}

export async function blobApi(path: string, mime: string, limit: number, signal: AbortSignal) {
  const response = await authenticated(path, { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) })
  const contentType = response.headers.get('Content-Type')?.split(';', 1)[0]
  const size = Number(response.headers.get('Content-Length'))
  if (contentType !== mime || !Number.isSafeInteger(size) || size <= 0 || size > limit) {
    void response.body?.cancel()
    throw new LocalApiError('INVALID_EVIDENCE', 'The controller returned an invalid evidence payload.')
  }
  const blob = await response.blob()
  if (blob.size !== size) throw new LocalApiError('INVALID_EVIDENCE', 'The evidence download was incomplete.')
  return blob
}

export async function streamRun(runId: string, cursor: number, signal: AbortSignal, onEvent: (event: RunEvent) => void,
  onConnected: () => void) {
  const idle = new AbortController()
  let deadline = setTimeout(() => idle.abort(), 35000)
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  try {
    const response = await authenticated(`/runs/${runId}/events`, {
      headers: { 'Last-Event-ID': String(cursor), Accept: 'text/event-stream' },
      signal: AbortSignal.any([signal, idle.signal]),
    })
    reader = response.body?.getReader()
    if (!reader || !response.headers.get('Content-Type')?.startsWith('text/event-stream')) throw new Error('Invalid event stream.')
    onConnected()
    const decoder = new TextDecoder()
    let buffer = ''
    let last = cursor
    while (!signal.aborted) {
      const { value, done } = await reader.read()
      if (done) return
      clearTimeout(deadline)
      deadline = setTimeout(() => idle.abort(), 35000)
      buffer += decoder.decode(value, { stream: true })
      let boundary = buffer.indexOf('\n\n')
      while (boundary >= 0) {
        const frame = buffer.slice(0, boundary)
        buffer = buffer.slice(boundary + 2)
        if (frame.startsWith('event: reset')) return
        if (!frame.startsWith(':')) {
          const [id, data] = frame.split('\n')
          if (!id?.startsWith('id: ') || !data?.startsWith('data: ')) throw new Error('Invalid event framing.')
          const event = runEventSchema.parse(JSON.parse(data.slice(6)))
          if (event.runId !== runId || event.seq !== Number(id.slice(4))) throw new Error('Invalid event identity.')
          if (event.seq > last) {
            if (event.seq !== last + 1) return // Reconcile against the authoritative snapshot.
            last = event.seq
            if (!signal.aborted) onEvent(event)
            if (event.type === 'terminal') return
          }
        }
        boundary = buffer.indexOf('\n\n')
      }
      if (buffer.length > 65536) throw new Error('Event exceeded the stream limit.')
    }
  } finally {
    clearTimeout(deadline)
    if (reader) void reader.cancel().catch(() => {})
  }
}

export function errorMessage(error: unknown) {
  return error instanceof LocalApiError ? error.message : 'Could not reach the local controller. Check that it is running and try again.'
}
