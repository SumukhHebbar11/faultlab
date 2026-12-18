import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { samples } from '../../../demo/src/sample-data.ts'
import { bundledExamples, type DemoPath } from '../../../../packages/contracts/src/demo.ts'

export async function reactFixture(path: DemoPath, variant: 'broken' | 'fixed') {
  const [script, styles] = await Promise.all([
    readFile('apps/demo/dist/fixture.js', 'utf8'),
    readFile('apps/demo/dist/fixture.css', 'utf8'),
  ])
  if (/<\/script/i.test(script) || /<\/style/i.test(styles)) throw new Error('Invalid bundled fixture assets')
  const hash = (content: string) => "'sha256-" + createHash('sha256').update(content).digest('base64') + "'"
  const { name, endpoint } = bundledExamples[path]
  const policy = `default-src 'none'; script-src ${hash(script)}; style-src ${hash(styles)}; connect-src 'self'; base-uri 'none'; form-action 'none'`
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="${policy}"><title>${name}</title><style>${styles}</style>
    <body><div id="fixture" data-variant="${variant}"></div><script>${script}</script></body></html>`
  const data = JSON.stringify(samples[path])
  let requests = 0
  let leaked = false
  const hits: number[] = []
  const server = createServer((req, res) => {
    requests++
    leaked ||= Boolean(req.headers.authorization || req.headers.cookie || req.headers['x-faultlab'])
    res.setHeader('cache-control', 'no-store')
    if (req.method === 'GET' && req.url === path) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html)
      return
    }
    if (req.method === 'GET' && req.url?.split('?')[0] === endpoint) {
      hits.push(performance.now())
      res.writeHead(200, { 'content-type': 'application/json' }).end(data)
      return
    }
    res.writeHead(404).end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const bound = server.address()
  if (!bound || typeof bound === 'string') {
    await server[Symbol.asyncDispose]()
    throw new Error('Fixture bind failed')
  }
  return {
    origin: 'http://127.0.0.1:' + bound.port, hits,
    get requests() { return requests },
    get leaked() { return leaked },
    deniedConnections: 0, // Only the regression fixture provisions a standalone denial sink.
    async [Symbol.asyncDispose]() {
      server.closeAllConnections()
      await server[Symbol.asyncDispose]()
    },
  }
}
