import { randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { basename, dirname, join, resolve } from 'node:path'
import express, { type ErrorRequestHandler, type RequestHandler } from 'express'
import { chromium } from 'playwright'
import { z } from 'zod'
import { appendRevisionSchema, archiveScenarioSchema, comparisonPairSchema, createScenarioSchema, duplicateScenarioSchema,
  startRunSchema, updateSettingsSchema, verdictKindSchema, type RunSummary } from '../../../../packages/contracts/src/api.ts'
import { SessionRuns } from './runs.ts'
import { ApiError } from './error.ts'
import { DataFiles, dataDirectory } from '../storage/files.ts'
import { RunHistory } from '../storage/history.ts'
import { ScenarioLibrary } from '../storage/library.ts'
import { StorageHealth } from '../storage/records.ts'
import { compareRuns } from '../../../../packages/contracts/src/comparison.ts'
import { exportComparison, exportRun } from './evidence-export.ts'

const host = '127.0.0.1'
const emptyQuery = z.strictObject({})
const listQuery = z.strictObject({ cursor: z.uuid().optional(), q: z.string().trim().max(120).default('') })
const libraryQuery = listQuery.extend({ archived: z.enum(['true', 'false']).default('false') })
const runQuery = listQuery.extend({
  variant: z.enum(['broken', 'fixed']).optional(), verdict: verdictKindSchema.optional(), revision: z.uuid().optional(),
})

function page<T>(items: T[], key: (item: T) => string, cursor: string | undefined) {
  const start = cursor ? items.findIndex(item => key(item) === cursor) + 1 : 0
  if (cursor && !start) throw new ApiError(404, 'CURSOR_EXPIRED', 'Refresh the list to resume from the latest records.')
  const records = items.slice(start, start + 25)
  const last = records.at(-1)
  return { records, nextCursor: items.length > start + 25 && last ? key(last) : null }
}

function contains(query: string, ...terms: string[]) {
  return terms.some(term => term.toLowerCase().includes(query))
}

function headlessChromiumInstalled() {
  // The pinned Windows Playwright release uses one revision for full Chromium and
  // the headless shell. The runner launches the shell even on an --only-shell install.
  const chromiumDir = dirname(dirname(chromium.executablePath()))
  const revision = /^chromium-(\d+)$/.exec(basename(chromiumDir))?.[1]
  return process.platform === 'win32' && process.arch === 'x64' && !!revision && existsSync(join(
    dirname(chromiumDir), `chromium_headless_shell-${revision}`, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe',
  ))
}

export async function listen(port: number, directory = dataDirectory()) {
  const files = await DataFiles.open(directory)
  const health = new StorageHealth()
  const library = new ScenarioLibrary(files, health)
  const history = new RunHistory(files, health)
  try {
    await library.load()
    history.load()
  } catch {
    await files.close()
    throw new Error('FaultLab could not load its local data directory. Existing files were preserved.')
  }
  const app = express()
  const server = createServer({ maxHeaderSize: 8192, requestTimeout: 15000, headersTimeout: 10000 }, app)
  server.maxConnections = 64
  await new Promise<void>((done, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => { server.off('error', reject); done() })
  }).catch(async error => { await files.close(); throw error })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Could not bind the local console.')
  const exactHost = `${host}:${address.port}`
  const origin = `http://${exactHost}`
  const secret = randomBytes(32).toString('hex')
  const expectedToken = Buffer.from(secret)
  const runs = new SessionRuns(history)
  const retention = setInterval(() => { try { history.prune() } catch { health.writeFailed = true } }, 60000).unref()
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
    if (req.method !== 'GET' || !['/scenarios', '/runs', '/compare', '/compare/export'].includes(req.path)) emptyQuery.parse(req.query)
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
      limits: { activeRuns: 1, steps: 20, runMs: 60000, cleanupMs: 5000 }, storage: 'localJson' })
  })
  api.post('/scenarios', ...json, async (req, res) => {
    const { contract } = createScenarioSchema.parse(req.body)
    res.status(201).json(await library.save(contract))
  })
  function latestRun(revisions: string[], summaries: RunSummary[]) {
    const ids = new Set(revisions)
    return summaries.find(run => ids.has(run.manifest.revisionId) && run.manifest.phase === 'finished') ?? null
  }
  api.get('/scenarios', (req, res) => {
    const { cursor, q, archived } = libraryQuery.parse(req.query)
    const summaries = runs.summaries()
    const items = [...library.heads.values()].sort((a, b) =>
      b.scenario.updatedAt.localeCompare(a.scenario.updatedAt) || b.scenario.scenarioId.localeCompare(a.scenario.scenarioId))
      .flatMap(({ scenario, revisionIds }) => {
        if (scenario.archived !== (archived === 'true')) return []
        const head = library.revisions.get(scenario.currentRevisionId)
        const lastReadable = head ?? revisionIds.slice().reverse().map(id => library.revisions.get(id)).find(Boolean)
        const title = lastReadable?.contract.title ?? 'Unavailable scenario'
        const pathname = lastReadable?.contract.rule.pathname ?? ''
        if (!contains(q.toLowerCase(), title, lastReadable?.contract.description ?? '', pathname)) return []
        return [{ scenario, title, pathname, headAvailable: !!head, latestRun: latestRun(revisionIds, summaries) }]
      })
    const { records, nextCursor } = page(items, item => item.scenario.scenarioId, cursor)
    res.json({ scenarios: records, nextCursor })
  })
  api.get('/scenarios/:id', (req, res) => {
    const scenarioId = z.uuid().parse(req.params.id)
    res.json({ ...library.details(scenarioId), latestRun: latestRun(library.get(scenarioId).revisionIds, runs.summaries()) })
  })
  api.get('/scenarios/:id/revisions/:rid', (req, res) => {
    res.json(library.ownedRevision(z.uuid().parse(req.params.id), z.uuid().parse(req.params.rid)))
  })
  api.post('/scenarios/:id/revisions', ...json, async (req, res) => {
    const { baseRevisionId, contract } = appendRevisionSchema.parse(req.body)
    const scenarioId = z.uuid().parse(req.params.id)
    res.status(201).json(await library.save(contract, scenarioId, baseRevisionId))
  })
  api.post('/scenarios/:id/duplicate', ...json, async (req, res) => {
    const { revisionId } = duplicateScenarioSchema.parse(req.body)
    const { contract } = library.ownedRevision(z.uuid().parse(req.params.id), revisionId)
    const title = contract.title.slice(0, 113) + ' (copy)'
    res.status(201).json(await library.save({ ...contract, title }))
  })
  api.post('/scenarios/:id/archive', ...json, (req, res) => {
    const { generation, archived } = archiveScenarioSchema.parse(req.body)
    res.json(library.archive(z.uuid().parse(req.params.id), generation, archived))
  })
  api.post('/runs', ...json, (req, res) => {
    const input = startRunSchema.parse(req.body)
    res.status(202).json({ runId: runs.start(input, () => library.revision(input.revisionId)) })
  })
  api.get('/runs', (req, res) => {
    const { cursor, q, variant, verdict, revision } = runQuery.parse(req.query)
    const items = runs.summaries().filter(({ title, pathname, manifest }) =>
      (!variant || manifest.target.variant === variant) && (!revision || manifest.revisionId === revision) &&
      (!verdict || manifest.phase === 'finished' && manifest.verdict.kind === verdict) &&
      contains(q.toLowerCase(), title, pathname, manifest.revisionId, manifest.buildLabel))
    const { records, nextCursor } = page(items, item => item.manifest.runId, cursor)
    res.json({ runs: records, nextCursor })
  })
  api.get('/dashboard', (_req, res) => {
    const summaries = runs.summaries()
    const archivedScenarios = [...library.heads.values()].filter(({ scenario }) => scenario.archived).length
    res.json({ savedScenarios: library.heads.size, archivedScenarios, recentRuns: summaries.slice(0, 8),
      verdicts: verdictKindSchema.options.map(kind => ({ kind, count: summaries.filter(({ manifest }) =>
        manifest.phase === 'finished' && manifest.verdict.kind === kind).length })), comparisons: history.comparisons() })
  })
  api.get('/settings', (_req, res) => { res.json(history.settingsStatus()) })
  api.post('/settings', ...json, (req, res) => { res.json(history.updateSettings(updateSettingsSchema.parse(req.body))) })
  api.post('/settings/cleanup', ...json, (req, res) => {
    z.strictObject({ confirm: z.literal(true) }).parse(req.body)
    history.prune(true)
    res.json(history.settingsStatus())
  })
  api.get('/runs/:id', (req, res) => { res.json(runs.snapshot(z.uuid().parse(req.params.id))) })
  api.get('/runs/:id/evidence', (req, res) => { res.json(history.report(z.uuid().parse(req.params.id))) })
  api.get('/runs/:id/evidence/:evidenceId', (req, res) => {
    const runId = z.uuid().parse(req.params.id)
    const evidenceId = z.uuid().parse(req.params.evidenceId)
    res.type('image/png').send(history.png(runId, evidenceId))
  })
  api.get('/runs/:id/export', (req, res) => {
    res.attachment('faultlab-run.json').json(exportRun(history.report(z.uuid().parse(req.params.id))))
  })
  api.post('/compare', ...json, (req, res) => {
    const { left, right } = comparisonPairSchema.parse(req.body)
    res.json(history.recordComparison(left, right))
  })
  api.get(['/compare', '/compare/export'], (req, res) => {
    const { left, right } = comparisonPairSchema.parse(req.query)
    const comparison = compareRuns(history.report(left), history.report(right))
    if (req.path === '/compare/export') res.attachment('faultlab-comparison.json').json(exportComparison(comparison))
    else res.json(comparison)
  })
  api.post('/runs/:id/cancel', ...json, (req, res) => {
    emptyQuery.parse(req.body)
    const runId = z.uuid().parse(req.params.id)
    runs.live(runId)?.cancel()
    const snapshot = runs.snapshot(runId)
    res.status(snapshot.manifest.phase === 'finished' ? 200 : 202).json(snapshot)
  })

  api.get('/runs/:id/events', (req, res) => {
    const runId = z.uuid().parse(req.params.id)
    const run = runs.live(runId)
    const snapshot = runs.snapshot(runId)
    const lastId = z.string().regex(/^\d{1,9}$/).parse(req.get('Last-Event-ID') ?? '0')
    const cursor = Number(lastId)
    if (streams >= 8 || (run?.listeners.size ?? 0) >= 4) throw new ApiError(429, 'STREAM_LIMIT', 'Too many monitors are open.')
    res.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform' })
    res.flushHeaders()
    if (cursor > snapshot.cursor || cursor < (snapshot.events[0]?.seq ?? snapshot.cursor + 1) - 1) {
      res.end('event: reset\ndata: {}\n\n')
      return
    }
    function write(chunk: string) {
      if (!res.destroyed && !res.writableEnded && !res.write(chunk)) res.destroy()
    }
    const send = (event: (typeof snapshot.events)[number] | null) => {
      if (!event) { res.end('event: reset\ndata: {}\n\n'); return }
      write(`id: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`)
      if (event.type === 'terminal') res.end()
    }
    for (const event of snapshot.events) if (event.seq > cursor) send(event)
    if (!run || snapshot.manifest.phase === 'finished' || res.destroyed) { res.end(); return }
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
    try {
      await runs.stop()
      await new Promise<void>((done, reject) => {
        server.close(error => error ? reject(error) : done())
        server.closeAllConnections()
      })
    } finally { await files.close() }
  } }
}
