import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type Server } from 'node:http'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

export async function listen(server: Server, port = 0) {
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string' && address.address === '127.0.0.1')
  return 'http://127.0.0.1:' + address.port
}

async function bundle(fixed: boolean) {
  const output = await build({
    configFile: false, envFile: false, logLevel: 'error',
    define: { FIXED: JSON.stringify(fixed), 'process.env.NODE_ENV': '"production"' },
    build: { write: false, lib: { entry: fileURLToPath(new URL('./stock.tsx', import.meta.url)),
      formats: ['iife'], name: 'Stock' } }
  })
  const result = Array.isArray(output) ? output[0] : output
  assert.ok(result && 'output' in result)
  const chunk = result.output[0]
  assert.ok(chunk?.type === 'chunk' && chunk.code.length < 1024 * 1024)
  return chunk.code
}

// The project owns the listener for the entire replay pair. Only the build changes.
export async function preview(sink: string) {
  const broken = await bundle(false), fixed = await bundle(true)
  assert.notEqual(broken, fixed)
  let script = broken
  const hits: string[] = []
  const server = createServer((req, res) => {
    assert.equal(req.method, 'GET')
    assert.ok(!req.headers.cookie && !req.headers.authorization && !req.headers['x-faultlab'])
    hits.push(req.url!)
    switch (req.url) {
      case '/': return res.writeHead(200, { 'content-type': 'text/html' }).end(
        '<body data-sink="' + sink + '"><div id="root"></div><script src="/stock.js"></script></body>')
      case '/stock.js': return res.writeHead(200, { 'content-type': 'text/javascript' }).end(script)
      case '/api/stock': return res.writeHead(200, { 'content-type': 'application/json' }).end('{"stock":"In stock"}')
      case '/same': return res.writeHead(302, { location: '/api/stock' }).end()
      case '/away': return res.writeHead(307, { location: sink + '/redirect' }).end()
      case '/offhost': return res.writeHead(308, { location: 'http://192.0.2.1:5173/never' }).end()
      default: return res.writeHead(404).end()
    }
  })
  return { server, hits, fix() { script = fixed } }
}
