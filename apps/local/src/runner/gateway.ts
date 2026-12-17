import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer, request } from 'node:http'
import { pipeline } from 'node:stream/promises'
import { setTimeout as delay } from 'node:timers/promises'

export function canonical(origin: string, reserved: number[]) {
  if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(origin)) return false
  const port = Number(origin.slice(origin.lastIndexOf(':') + 1))
  // Chromium removes the default port; require an unambiguous explicit authority.
  return port <= 65535 && port !== 80 && !reserved.includes(port)
}

export function permitted(origin: string, method: string, url: string) {
  if (method !== 'GET' && method !== 'HEAD') return false
  if (!url.startsWith(origin + '/') || url.includes('#') || !URL.canParse(url)) return false
  const parsed = new URL(url)
  return parsed.origin === origin && parsed.href === url && !parsed.pathname.startsWith('//')
}

type Hold = {
  ms: number
  times: { ready: number, released: number }
  onReady?: () => void
  onRelease?: () => void
}

async function holdResponse(hold: Hold, signal: AbortSignal) {
  hold.times.ready = performance.now()
  hold.onReady?.()
  const deadline = hold.times.ready + hold.ms
  // Node timers can round down. Recheck against the same monotonic clock.
  while (performance.now() < deadline) {
    await delay(Math.ceil(deadline - performance.now()), undefined, { signal })
  }
  signal.throwIfAborted()
  hold.times.released = performance.now()
  hold.onRelease?.()
}

// A single upstream, never a destination selected by the incoming request.
export async function gateway(upstream: string) {
  if (!canonical(upstream, [])) throw new Error('invalid upstream')
  const target = new URL(upstream)
  const pending = new Map<string, { method: string, url: string, hold?: Hold }>()
  let forwarded = 0
  let redirects = 0
  const server = createServer({ maxHeaderSize: 16384 }, (req, res) => {
    const { method = '', url = '', headers } = req
    const marker = headers['x-faultlab']
    const ticket = typeof marker === 'string' ? pending.get(marker) : undefined
    if (!ticket || ticket.method !== method || ticket.url !== url ||
        headers.host !== target.host || !permitted(upstream, method, url) ||
        headers.upgrade || headers['transfer-encoding'] || Number(headers['content-length'] ?? 0) !== 0) {
      res.writeHead(403, { connection: 'close' }).end()
      return
    }
    pending.delete(marker as string)
    const abort = new AbortController()
    res.once('close', () => abort.abort())
    forwarded++
    const remote = request({
      hostname: '127.0.0.1', port: target.port, path: url.slice(upstream.length),
      method, agent: false, signal: abort.signal
    }, async response => {
      const status = response.statusCode!
      if ((status >= 300 && status < 400) || response.headers['content-disposition']) {
        if (status < 400 && status >= 300) redirects++
        res.writeHead(403).end()
        response.destroy()
        return
      }
      // No client headers copied upstream; no cookies, redirects or private
      // headers copied back. The response remains paused until release.
      response.on('error', () => res.destroy())
      try {
        if (ticket.hold) await holdResponse(ticket.hold, abort.signal)
        res.writeHead(status, {
          'content-type': response.headers['content-type'] ?? 'application/octet-stream',
          'cache-control': 'no-store'
        })
        await pipeline(response, res, { signal: abort.signal })
      } catch {
        response.destroy()
        res.destroy()
      }
    })
    remote.on('error', () => res.destroy())
    remote.end()
  })
  for (const event of ['connect', 'upgrade'] as const) {
    server.on(event, (_, socket) => {
      socket.on('error', () => socket.destroy())
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
    })
  }
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('gateway bind')
  return {
    origin: 'http://127.0.0.1:' + address.port,
    get forwarded() { return forwarded },
    get redirects() { return redirects },
    issue(method: string, url: string, hold?: Hold) {
      if (!permitted(upstream, method, url) || pending.size >= 32 ||
          (hold && (!Number.isInteger(hold.ms) || hold.ms < 100 || hold.ms > 5000))) {
        throw new Error('policy denial')
      }
      const marker = randomUUID()
      pending.set(marker, { method, url, ...(hold && { hold }) })
      return marker
    },
    async [Symbol.asyncDispose]() {
      if (!server.listening) return
      pending.clear()
      server.closeAllConnections()
      await server[Symbol.asyncDispose]()
    }
  }
}
