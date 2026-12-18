import { chromium, type Browser, type Request } from 'playwright'
import { fixture } from '../../../../tests/fixtures/site.ts'
import { gateway, permitted } from './gateway.ts'
import type { Block, Observation, Outcome, Probe, ScenarioStart } from './protocol.ts'
import { executeScenario } from './scenario.ts'
import { reactFixture } from './demo-fixture.ts'

type Site = Awaited<ReturnType<typeof fixture>>
type Gateway = Awaited<ReturnType<typeof gateway>>
type Emit = (message: Observation) => void

export async function execute(probe: Probe | ScenarioStart, emit: Emit, proceed: Promise<void>,
  stop: AbortSignal): Promise<Outcome> {
  stop.throwIfAborted()
  const entry = typeof probe === 'string' ? '/' : probe.revision.contract.entryPath
  await using site = await (typeof probe !== 'string' && entry !== '/'
    ? reactFixture(entry, probe.variant) : fixture(typeof probe === 'string' ? undefined : probe.variant))
  await using proxy = await gateway(site.origin)
  const start = performance.now()
  const browser = await chromium.launch({
    headless: true, chromiumSandbox: true, timeout: 10000, args: ['--enable-automation'],
    proxy: { server: proxy.origin, bypass: '<-loopback>' }
  })
  const launchMs = performance.now() - start
  const abort = () => { void browser.close().catch(() => {}) }
  stop.addEventListener('abort', abort, { once: true })
  try {
    stop.throwIfAborted()
    const counts: number[] = []
    for (let index = 0; index < (probe === 'isolation' ? 2 : 1); index++) {
      const verify = async () => {
        if (index) return
        const cdp = await browser.newBrowserCDPSession()
        const { arguments: args } = await cdp.send('Browser.getBrowserCommandLine')
        if (args.some(arg => /^--(no-sandbox|disable-web-security|disable-gpu-sandbox|single-process)(=|$)/.test(arg))) {
          throw new Error('unsafe flags')
        }
        const { processInfo } = await cdp.send('SystemInfo.getProcessInfo')
        const browserPid = processInfo.find(p => p.type === 'browser')?.id
        const renderer = processInfo.find(p => p.type === 'renderer')?.id
        if (!browserPid || !renderer) throw new Error('missing browser processes')
        emit({ kind: 'boot', version: browser.version(), browser: browserPid, renderer, launchMs })
        await proceed
        stop.throwIfAborted()
        await cdp.detach()
      }
      if (typeof probe !== 'string') return await executeScenario(browser, site, proxy, probe, emit, verify, stop)
      if (!('sink' in site)) throw new Error('Expected the regression fixture')
      const result = await observe(browser, site, proxy, probe, emit, verify)
      if (result.reason === 'policyDenied') {
        return { ...result, deniedConnections: site.deniedConnections }
      }
      if (result.reason !== 'isolated') return result
      counts.push(...result.counts!)
    }
    return { reason: 'isolated', counts }
  } catch (error) {
    if (stop.aborted) return { reason: stop.reason }
    if (!browser.isConnected()) return { reason: 'browserCrash' }
    throw error
  } finally {
    // Setup failures may precede the first context.
    stop.removeEventListener('abort', abort)
    await browser.close()
  }
}

async function observe(browser: Browser, site: Site, proxy: Gateway, probe: Probe, emit: Emit,
  verify: () => Promise<void>): Promise<Outcome> {
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false })
  context.setDefaultTimeout(3000)
  const page = await context.newPage()
  const denied = new Set<Block>()
  const allBlocked = Promise.withResolvers<void>()
  function block(channel: Block) {
    denied.add(channel)
    if (denied.size === 10) allBlocked.resolve()
  }
  let invalid = false
  let matched: Request | undefined
  const times = { ready: 0, released: 0 }
  const proof = { match: 0, hit: 0, response: 0, finished: 0, hits: 0, forwarded: 0,
    status: null as number | null, failed: false, bodyOK: false, ...times }
  const terminal = Promise.withResolvers<void>()

  context.on('response', response => {
    if (response.request() === matched) {
      proof.response = performance.now()
      proof.status = response.status()
    }
    if (response.status() === 403 && response.url() === site.origin + '/redirect') block('redirect')
    if (response.status() === 403 && response.url() === site.origin + '/download') block('download')
  })
  context.on('requestfinished', request => {
    if (request !== matched) return
    proof.finished = performance.now()
    terminal.resolve()
  })
  context.on('requestfailed', request => {
    if (request !== matched) return
    proof.failed = true
    terminal.resolve()
  })
  context.on('page', popup => { void popup.close().catch(() => {}) })
  page.on('download', download => { invalid = true; void download.cancel().catch(() => {}) })
  await context.routeWebSocket('**/*', socket => {
    block('websocket')
    void socket.close()
  })
  let initial = true
  await context.route('**/*', async route => {
    const request = route.request()
    const url = request.url()
    const method = request.method()
    const path = new URL(url).pathname
    const navigation = initial && request.isNavigationRequest() && url === site.origin + '/'
    const api = request.resourceType() === 'fetch' && ['/data','/redirect','/download'].includes(path)
    if (!permitted(site.origin, method, url) || !(navigation || api) ||
        request.frame() !== page.mainFrame()) {
      if (probe === 'policy' && ['/popup','/frame','/image','/fetch','/beacon','/stream'].includes(path)) {
        block(path.slice(1) as Block)
      } else invalid = true
      await route.abort('blockedbyclient')
      return
    }
    initial = false
    const rulePath = probe === 'missing' ? '/absent' : '/data'
    const data = path === rulePath && method === 'GET'
    if (data) {
      if (matched) { invalid = true; return route.abort() }
      matched = request
      proof.match = performance.now()
      if (probe === '503') {
        return route.fulfill({ status: 503, contentType: 'application/json',
          headers: { 'cache-control': 'no-store' }, body: '{"error":"unavailable"}' })
      }
    }
    const hold = data && probe !== 'loss' && probe !== 'isolation' ? {
      ms: probe === 'hold' ? 750 : 5000, times,
      onReady: () => emit({ kind: 'holding', hits: site.hits.length, hit: site.hits[0]!, ready: times.ready }),
      onRelease: () => emit({ kind: 'released' })
    } : undefined
    const marker = proxy.issue(method, url, hold)
    await route.continue({ headers: { ...request.headers(), 'x-faultlab': marker } })
  })
  try {
    const document = await page.goto(site.origin + '/', { waitUntil: 'domcontentloaded', timeout: 10000 })
    if (document?.status() !== 200 || proxy.forwarded !== site.requests) throw new Error('gateway bypass')
    await verify()
    if (probe === 'policy') {
      await page.getByRole('button', { name: 'Channels' }).click()
      await page.locator('#sw').getByText('blocked', { exact: true }).waitFor()
      if (!context.serviceWorkers().length) block('serviceWorker')
      const deadline = setTimeout(() => allBlocked.resolve(), 3000)
      try { await allBlocked.promise } finally { clearTimeout(deadline) }
      if (invalid || proxy.redirects !== 1 || site.requests !== 3 || site.leaked) throw new Error('policy')
      return { reason: 'policyDenied', blocks: [...denied] }
    }
    if (probe === 'isolation') {
      const state = page.locator('#storage')
      if (await state.textContent() !== 'false,false,false') throw new Error('storage leak')
      await page.getByRole('button', { name: 'Store' }).click()
      if (await state.textContent() !== 'true,true,true') throw new Error('storage write')
    }
    if (probe === 'loss') await proxy[Symbol.asyncDispose]()
    await page.getByRole('button', { name: 'Load' }).click()
    const result = page.locator('#result')
    await result.waitFor({ state: 'visible', timeout: 8000 })
    const text = await result.textContent()
    if (invalid || denied.size || site.leaked || site.deniedConnections) throw new Error('invalid')
    if (!matched) return { reason: 'missing', counts: [site.hits.length] }
    await terminal.promise
    if (probe === 'isolation') {
      if (text !== '200:{"count":' + site.hits.length + '}') throw new Error('seed')
      return { reason: 'isolated', counts: [site.hits.length] }
    }
    const expected = probe === '503' ? '503:{"error":"unavailable"}' : '200:{"count":1}'
    const response = await matched.response()
    const bytes = Buffer.from(expected.slice(4))
    proof.bodyOK = text === expected && !!response && (await response.body()).equals(bytes)
    // Chromium's clock is independent of the worker. Compare durations only.
    const timing = matched.timing()
    const browserWait = timing.responseStart < 0 || timing.requestStart < 0 ? null :
      timing.responseStart - timing.requestStart
    return { reason: proof.failed ? 'transport' : 'observed', proof: {
      ...proof, ...times, browserWait, hit: site.hits[0] ?? 0, hits: site.hits.length, forwarded: proxy.forwarded
    } }
  } finally {
    if (probe !== 'isolation' || site.hits.length === 2) emit({ kind: 'finishing' })
    await context.close()
  }
}
