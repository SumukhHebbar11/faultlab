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
function page(sink: string, variant?: 'broken' | 'fixed') {
  return `<!doctype html><html lang="en"><title>Owned probe</title>
    <body data-sink="${sink}">
    <button id="load" data-testid="load">Load</button><button id="store">Store</button>
    <output id="result" data-testid="result"></output><output id="storage" data-testid="storage"></output>
    ${variant ? `<button id="query">Query</button><button id="xhr">XHR</button>
      <button id="twice">Twice</button><button id="stop">Stop request</button><button id="post">Post</button>
      <button id="head">Head</button><button id="diagnostics">Emit diagnostics</button>
      <button id="warning-burst">Emit warning burst</button>
      <input type="text" data-synthetic aria-label="Note" id="note"><textarea data-synthetic data-testid="memo"></textarea>
      <input type="password" data-testid="password"><input type="text" autocomplete="username" data-testid="username">
      <span hidden data-testid="hidden">Hidden</span><span data-testid="duplicate">A</span><span data-testid="duplicate">B</span>
      <output data-testid="echo" id="echo"></output><output data-testid="recovery" id="recovery"></output>`
      : '<button id="channels">Channels</button><output id="sw"></output>'}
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
      let pending
      async function load(path, method = 'GET') {
        pending = new AbortController()
        try {
          const res = await fetch(path, { method, signal: pending.signal })
          byId('result').textContent = res.status + ':' + await res.text()
          if (!res.ok && ${Boolean(variant)}) {
            console.warn('Fixture received an HTTP error.')
            if (${variant === 'fixed'}) byId('recovery').textContent = 'Try again'
          }
        } catch { byId('result').textContent = 'transport' }
      }
      byId('load').onclick = () => load('/data')
      if (byId('query')) {
        byId('diagnostics').onclick = () => {
          console.warn('private fixture details: Bearer synthetic-only')
          throw new Error('Fixture diagnostic error.')
        }
        byId('warning-burst').onclick = () => {
          for (let i = 0; i < 105; i++) console.warn('Fixture diagnostic warning.')
        }
        byId('query').onclick = () => load('/data?token=query-secret')
        byId('head').onclick = () => load('/data', 'HEAD')
        byId('twice').onclick = () => { load('/data'); load('/data?second') }
        byId('stop').onclick = () => pending.abort()
        byId('post').onclick = () => fetch('/data', { method: 'POST' }).catch(() => {})
        byId('note').oninput = event => byId('echo').textContent = event.target.value
        byId('xhr').onclick = () => {
          const xhr = new XMLHttpRequest()
          xhr.open('GET', '/data')
          xhr.onload = () => byId('result').textContent = xhr.status + ':' + xhr.responseText
          xhr.send()
        }
      } else byId('channels').onclick = async () => {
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

export async function fixture(variant?: 'broken' | 'fixed') {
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
    switch (req.url?.split('?')[0]) {
      case '/':
        res.setHeader('content-type', 'text/html; charset=utf-8')
        res.end(page(sink, variant))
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
