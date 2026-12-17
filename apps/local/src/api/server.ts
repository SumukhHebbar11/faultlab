import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { basename, dirname, join, resolve } from 'node:path'
import express, { type ErrorRequestHandler, type RequestHandler } from 'express'
import { chromium } from 'playwright'
import { z } from 'zod'
import { createScenarioSchema, startRunSchema } from '../../../../packages/contracts/src/api.ts'
import { revisionDigest, scenarioRevisionSchema, type ScenarioRevision } from '../../../../packages/contracts/src/scenario.ts'
import { ApiError, SessionRuns } from './runs.ts'
import { compareRuns } from '../../../../packages/contracts/src/comparison.ts'
import { exportComparison, exportRun } from './evidence-export.ts'

const host = '127.0.0.1'
const emptyQuery = z.strictObject({})
const listQuery = z.strictObject({ cursor: z.uuid().optional() })
const comparisonQuery = z.strictObject({ left: z.uuid(), right: z.uuid() })

function headlessChromiumInstalled() {
  // The pinned Windows Playwright release uses one revision for full Chromium and
  // the headless shell. The runner launches the shell even on an --only-shell install.
  const chromiumDir = dirname(dirname(chromium.executablePath()))
  const revision = /^chromium-(\d+)$/.exec(basename(chromiumDir))?.[1]
  return process.platform === 'win32' && process.arch === 'x64' && !!revision && existsSync(join(
    dirname(chromiumDir), `chromium_headless_shell-${revision}`, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe',
  ))
}

export async function listen(port: number) {
  const app = express()
  const server = createServer({ maxHeaderSize: 8192, requestTimeout: 15000, headersTimeout: 10000 }, app)
  server.maxConnections = 64
  await new Promise<void>((done, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => { server.off('error', reject); done() })
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Could not bind the local console.')
  const exactHost = `${host}:${address.port}`
  const origin = `http://${exactHost}`
  const secret = randomBytes(32).toString('hex')
  const expectedToken = Buffer.from(secret)
  const revisions = new Map<string, ScenarioRevision>()
  const runs = new SessionRuns()
  const retention = setInterval(() => runs.prune(), 60000).unref()
  let revisionWrites = 0
  let changes = 0
  let windowEnds = performance.now() + 60000
  let streams = 0
  let closing = false
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Resource-Policy': 'same-origin',
    })
    if (req.get('Host') !== exactHost || req.socket.remoteAddress !== host) {
      throw new ApiError(403, 'HOST_DENIED', 'Use the exact loopback address printed by the console.')
    }
    next()
  })

  const api = express.Router({ strict: true, caseSensitive: true })
  app.use('/api/v1', api)
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const site = req.get('Sec-Fetch-Site')
    const requestOrigin = req.get('Origin')
    if (closing) throw new ApiError(503, 'STOPPING', 'The console is shutting down.')
    if ((site && site !== 'same-origin') || (requestOrigin && requestOrigin !== origin)
      || req.method !== 'GET' && requestOrigin !== origin) {
      throw new ApiError(403, 'ORIGIN_DENIED', 'Only the local console origin can access this API.')
    }
    if (req.method !== 'POST' && req.method !== 'GET') throw new ApiError(405, 'METHOD_DENIED', 'Unsupported API method.')
    if (req.method === 'POST' || req.path === '/session') {
      if (performance.now() >= windowEnds) {
        changes = 0
        windowEnds = performance.now() + 60000
      }
      if (++changes > 120) throw new ApiError(429, 'RATE_LIMIT', 'Too many requests. Wait a minute and retry.')
    }
    if (req.method !== 'GET' || !['/runs', '/compare', '/compare/export'].includes(req.path)) emptyQuery.parse(req.query)
    next()
  })
  api.get('/session', (req, res) => {
    if (req.get('Sec-Fetch-Site') !== 'same-origin') {
      throw new ApiError(403, 'BOOTSTRAP_DENIED', 'Open the FaultLab console to initialize a session.')
    }
    res.json({ token: secret })
  })
  api.use((req, _res, next) => {
    const supplied = Buffer.from(req.get('X-FaultLab-Token') ?? '')
    if (supplied.length !== expectedToken.length || !timingSafeEqual(supplied, expectedToken)) {
      throw new ApiError(403, 'SESSION_DENIED', 'This request needs a valid console session.')
    }
    next()
  })

  const requireJson: RequestHandler = (req, _res, next) => {
    if (!req.is('application/json')) throw new ApiError(415, 'JSON_REQUIRED', 'Send an application/json body.')
    next()
  }
  const json = [requireJson, express.json({ limit: '192kb', inflate: false })]
  api.get('/capabilities', (_req, res) => {
    res.json({ targetPolicy: 'demoOnly', reason: 'Independent Chromium egress confinement is not verified.',
      browser: chromium.name(), browserInstalled: headlessChromiumInstalled(),
      limits: { activeRuns: 1, steps: 20, runMs: 60000, cleanupMs: 5000 }, storage: 'sessionMemory' })
  })
  api.post('/scenarios', ...json, async (req, res) => {
    const { contract } = createScenarioSchema.parse(req.body)
    if (revisions.size + revisionWrites >= 100) throw new ApiError(409, 'SESSION_FULL', 'This launch has reached its revision limit.')
    revisionWrites++
    try {
      const revision = scenarioRevisionSchema.parse({ schemaVersion: 1, scenarioId: randomUUID(), revisionId: randomUUID(),
        parentRevisionId: null, createdAt: new Date().toISOString(), contract, digest: await revisionDigest(contract) })
      revisions.set(revision.revisionId, revision)
      res.status(201).json({ scenario: { schemaVersion: 1, scenarioId: revision.scenarioId,
        currentRevisionId: revision.revisionId }, revision })
    } finally { revisionWrites-- }
  })
  api.post('/runs', ...json, (req, res) => {
    const input = startRunSchema.parse(req.body)
    res.status(202).json({ runId: runs.start(input, revisions.get(input.revisionId)) })
  })
  api.get('/runs', (req, res) => {
    const { cursor } = listQuery.parse(req.query)
    runs.prune()
    const ids = [...runs.records.keys()].reverse()
    const start = cursor ? ids.indexOf(cursor) + 1 : 0
    if (cursor && !start) throw new ApiError(404, 'CURSOR_EXPIRED', 'Refresh the run list to resume from the latest results.')
    const page = ids.slice(start, start + 25)
    res.json({ runs: page.map(id => runs.get(id).summary()), nextCursor: ids.length > start + 25 ? page.at(-1) : null })
  })
  api.get('/runs/:id', (req, res) => { res.json(runs.get(z.uuid().parse(req.params.id)).snapshot()) })
  api.get('/runs/:id/evidence', (req, res) => { res.json(runs.get(z.uuid().parse(req.params.id)).report()) })
  api.get('/runs/:id/evidence/:evidenceId', (req, res) => {
    const runId = z.uuid().parse(req.params.id)
    const evidenceId = z.uuid().parse(req.params.evidenceId)
    res.type('image/png').send(runs.get(runId).png(evidenceId))
  })
  api.get('/runs/:id/export', (req, res) => {
    res.attachment('faultlab-run.json').json(exportRun(runs.get(z.uuid().parse(req.params.id)).report()))
  })
  api.get(['/compare', '/compare/export'], (req, res) => {
    const { left, right } = comparisonQuery.parse(req.query)
    const comparison = compareRuns(runs.get(left).report(), runs.get(right).report())
    if (req.path === '/compare/export') res.attachment('faultlab-comparison.json').json(exportComparison(comparison))
    else res.json(comparison)
  })
  api.post('/runs/:id/cancel', ...json, (req, res) => {
    emptyQuery.parse(req.body)
    const run = runs.get(z.uuid().parse(req.params.id))
    run.cancel()
    res.status(run.manifest.phase === 'finished' ? 200 : 202).json(run.snapshot())
  })

  api.get('/runs/:id/events', (req, res) => {
    const run = runs.get(z.uuid().parse(req.params.id))
    const lastId = z.string().regex(/^\d{1,9}$/).parse(req.get('Last-Event-ID') ?? '0')
    const cursor = Number(lastId)
    if (streams >= 8 || run.listeners.size >= 4) throw new ApiError(429, 'STREAM_LIMIT', 'Too many monitors are open.')
    res.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform' })
    res.flushHeaders()
    if (cursor > run.cursor || cursor < run.events[0]!.seq - 1) {
      res.end('event: reset\ndata: {}\n\n')
      return
    }
    function write(chunk: string) {
      if (!res.destroyed && !res.writableEnded && !res.write(chunk)) res.destroy()
    }
    const send = (event: (typeof run.events)[number]) => {
      write(`id: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`)
      if (event.type === 'terminal') res.end()
    }
    for (const event of run.events) if (event.seq > cursor) send(event)
    if (run.manifest.phase === 'finished' || res.destroyed) { res.end(); return }
    streams++
    run.listeners.add(send)
    const heartbeat = setInterval(() => write(': heartbeat\n\n'), 15000)
    res.once('close', () => {
      streams--
      run.listeners.delete(send)
      clearInterval(heartbeat)
    })
  })
  app.use('/api', (_req, _res) => { throw new ApiError(404, 'NOT_FOUND', 'This API route is not available.') })
  const web = resolve('apps/web/dist')
  app.use(express.static(web, { dotfiles: 'deny', redirect: false }))
  app.get(/.*/, (req, res, next) => {
    if (!req.accepts('html')) { next(); return }
    res.sendFile(resolve(web, 'index.html'))
  })

  const errors: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) { next(new Error('Response interrupted.')); return }
    if (error instanceof ApiError) { res.status(error.status).json({ code: error.code, message: error.message }); return }
    if (error instanceof z.ZodError) {
      res.status(400).json({ code: 'INVALID_INPUT', message: 'Check the supplied fields.',
        fieldErrors: Object.fromEntries(error.issues.map(({ path, code }) => [path.join('.'), code === 'custom' ? 'Value not supported.' : 'Invalid value.'])) })
      return
    }
    const status = error?.status
    if (status === 413 || status === 400 || status === 415 || status === 404) {
      res.status(status).json({ code: 'REQUEST_REJECTED', message: status === 413 ? 'Request exceeds the size limit.' : 'Request could not be read.' })
      return
    }
    res.status(500).json({ code: 'INTERNAL_ERROR', message: 'The local controller could not complete this request.' })
  }
  app.use(errors)
  return { origin, close: async () => {
    closing = true
    clearInterval(retention)
    await runs.stop()
    await new Promise<void>((done, reject) => {
      server.close(error => error ? reject(error) : done())
      server.closeAllConnections()
    })
  } }
}
