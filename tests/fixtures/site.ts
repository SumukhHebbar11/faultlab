import { createServer, type Server } from 'node:http'
import { once } from 'node:events'

async function listen(server: Server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('fixture bind')
  return 'http://127.0.0.1:' + address.port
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
