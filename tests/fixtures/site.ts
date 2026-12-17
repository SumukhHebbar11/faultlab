import { createServer, type Server } from 'node:http'
import { once } from 'node:events'

async function listen(server: Server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('fixture bind')
  return 'http://127.0.0.1:' + address.port
}

// This script belongs to the owned page, not a runner action. No user input.
function page(sink: string) {
  return `<!doctype html><html lang="en"><title>Owned probe</title>
    <body data-sink="${sink}">
    <button id="load">Load</button><button id="store">Store</button>
    <button id="channels">Channels</button>
    <output id="result"></output><output id="storage"></output><output id="sw"></output>
    <script>
      const byId = id => document.getElementById(id)
      function state() {
        byId('storage').textContent = [!!document.cookie, !!localStorage.probe, !!sessionStorage.probe].join()
      }
      state()
      byId('store').onclick = () => {
        document.cookie = 'probe=1; SameSite=Strict'
        localStorage.probe = sessionStorage.probe = '1'
        state()
      }
      byId('load').onclick = async () => {
        try {
          const res = await fetch('/data')
          byId('result').textContent = res.status + ':' + await res.text()
        } catch { byId('result').textContent = 'transport' }
      }
      byId('channels').onclick = async () => {
        const sink = document.body.dataset.sink
        window.open(sink + '/popup')
        document.body.appendChild(document.createElement('iframe')).src = sink + '/frame'
        document.body.appendChild(new Image()).src = sink + '/image'
        fetch(sink + '/fetch', { mode: 'no-cors' }).catch(() => {})
        navigator.sendBeacon(sink + '/beacon', 'test')
        new WebSocket(sink.replace('http:', 'ws:') + '/websocket')
        const stream = new EventSource('/stream')
        stream.onerror = () => stream.close()
        for (const path of ['/redirect', '/download']) fetch(path).catch(() => {})
        const registration = await navigator.serviceWorker.register('/sw.js')
        byId('sw').textContent = registration === undefined &&
          (await navigator.serviceWorker.getRegistrations()).length === 0 ? 'blocked' : 'unexpected'
      }
    </script></body></html>`
}

export async function fixture() {
  let deniedConnections = 0
  let requests = 0
  let leaked = false
  const hits: number[] = []
  const trap = createServer((_, res) => res.end())
  trap.on('connection', () => deniedConnections++)
  const sink = await listen(trap)
  const server = createServer((req, res) => {
    requests++
    leaked ||= Boolean(req.headers.authorization || req.headers.cookie || req.headers['x-faultlab'])
    res.setHeader('cache-control', 'no-store')
    res.setHeader('set-cookie', 'fixture=synthetic')
    switch (req.url) {
      case '/':
        res.setHeader('content-type', 'text/html; charset=utf-8')
        res.end(page(sink))
        break
      case '/download':
        res.writeHead(200, { 'content-disposition': 'attachment; filename=test.txt' }).end('test')
        break
      case '/data':
        hits.push(performance.now())
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify({ count: hits.length }))
        break
      case '/same':
      case '/redirect':
        res.writeHead(302, { location: req.url === '/same' ? '/data' : sink + '/' }).end()
        break
      default:
        res.writeHead(404).end()
    }
  })
  const origin = await listen(server).catch(async error => {
    await trap[Symbol.asyncDispose]()
    throw error
  })
  return {
    origin, sink, hits,
    get requests() { return requests },
    get leaked() { return leaked },
    get deniedConnections() { return deniedConnections },
    async [Symbol.asyncDispose]() {
      for (const listener of [server, trap]) {
        listener.closeAllConnections()
        await listener[Symbol.asyncDispose]()
      }
    }
  }
}
