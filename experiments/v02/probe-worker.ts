import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer, get, type IncomingMessage, type Server } from 'node:http'
import { chromium, type Browser, type Request } from 'playwright'
import { z } from 'zod'
import { canonical, gateway, permitted } from '../../apps/local/src/runner/gateway.ts'
import { matches } from '../../apps/local/src/runner/matcher.ts'
import { listen, preview } from './preview.ts'

// Intentionally tiny, data-only export analogue. Not a production revision or importer.
const format = z.strictObject({
  format: z.literal('preview-probe/1'), project: z.literal('synthetic-stock'), revision: z.literal('stock-1'),
  rule: z.strictObject({ method: z.literal('GET'), pathname: z.literal('/api/stock'), expectedMatches: z.literal(1) }),
  status: z.literal(503), click: z.literal('Check stock'),
  assert: z.strictObject({ testId: z.literal('stock'), text: z.literal('Unavailable. Try again.') })
}).readonly()

// A live server reference, not a port grant. Synchronous close invalidates it.
function bind(server: Server) {
  const address = server.address()
  assert.ok(address && typeof address !== 'string' && address.address === '127.0.0.1')
  const origin = 'http://127.0.0.1:' + address.port
  let revoked = false
  server.once('close', () => { revoked = true })
  return () => {
    assert.ok(!revoked && server.listening, 'preview disconnected')
    return origin
  }
}

async function inspect(browser: Browser) {
  const cdp = await browser.newBrowserCDPSession()
  const { arguments: args } = await cdp.send('Browser.getBrowserCommandLine')
  assert.ok(!args.some(arg => /^--(no-sandbox|disable-web-security|disable-gpu-sandbox|single-process)(=|$)/.test(arg)))
  const { processInfo } = await cdp.send('SystemInfo.getProcessInfo')
  const pid = processInfo.find(p => p.type === 'browser')?.id
  const renderers = processInfo.filter(p => p.type === 'renderer')
  assert.ok(pid && renderers.length)
  for (const renderer of renderers) {
    const reply = once(process, 'message')
    process.send!({ browser: pid, renderer: renderer.id })
    assert.equal((await reply)[0], 'verified')
  }
  await cdp.detach()
}

// Only the local proxy receives these request lines. No DNS or dial to a test destination.
async function deniedAuthorities(proxy: Awaited<ReturnType<typeof gateway>>) {
  for (const host of ['192.0.2.1', '[2001:db8::1]', 'localhost', '127.1', '2130706433']) {
    const authority = host + ':5173'
    const url = 'http://' + authority + '/api/stock'
    assert.equal(canonical('http://' + authority, []), false)
    assert.throws(() => proxy.issue('GET', url), /policy denial/)
    const req = get({ hostname: '127.0.0.1', port: new URL(proxy.origin).port, path: url,
      headers: { host: authority }, agent: false, signal: AbortSignal.timeout(2500) })
    const [response] = await once(req, 'response') as [IncomingMessage]
    assert.equal(response.statusCode, 403)
    response.resume()
  }
  assert.equal(proxy.forwarded, 0)
}

type Mode = 'healthy' | 'broken' | 'fixed' | 'missing' | 'boundary'
const body = Buffer.from('{"error":"unavailable"}')

async function exercise(mode: Mode, wire: string, live: () => string, sink: string, hits: string[]) {
  const spec = format.parse(JSON.parse(wire))
  const origin = live()
  const rule = mode === 'missing' ? { ...spec.rule, pathname: '/absent' } : spec.rule
  const inject = mode !== 'healthy' && mode !== 'boundary'
  const expected = inject && mode !== 'missing' ? spec.assert.text : 'In stock'
  await using proxy = await gateway(origin)
  assert.ok(canonical(origin, [sink, proxy.origin].map(url => Number(new URL(url).port))))
  if (mode === 'boundary') await deniedAuthorities(proxy)
  const browser = await chromium.launch({ chromiumSandbox: true, headless: true, timeout: 10000,
    args: ['--enable-automation'], proxy: { server: proxy.origin, bypass: '<-loopback>' } })
  try {
    assert.equal(browser.version(), '160.0.8195.19')
    const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false })
    context.setDefaultTimeout(4000)
    const page = await context.newPage()
    await inspect(browser)
    let initial = true, ws = 0, failed = false
    const denied: string[] = [], matched: Request[] = []
    const finished = new Set<Request>()
    context.on('requestfinished', req => finished.add(req))
    context.on('page', popup => { failed = true; void popup.close() })
    page.on('download', d => { failed = true; void d.cancel() })
    await context.routeWebSocket('**/*', socket => { ws++; return socket.close() })
    await context.route('**/*', async route => {
      const request = route.request()
      const url = request.url(), method = request.method(), resourceType = request.resourceType()
      const path = new URL(url).pathname
      const navigation = initial && request.isNavigationRequest() && path === '/'
      const asset = resourceType === 'script' && path === '/stock.js'
      const api = resourceType === 'fetch' && ['/api/stock', '/same', '/away', '/offhost'].includes(path)
      if (!permitted(live(), method, url) || method !== 'GET' || url !== origin + path ||
          !(navigation || asset || api) || request.frame() !== page.mainFrame()) {
        denied.push(url === sink + '/api/stock' ? 'cross' : method === 'POST' ? 'post' : 'other')
        return route.abort('blockedbyclient')
      }
      initial = false
      if (inject && matches(rule, origin, { method, url, resourceType, mainFrame: true })) {
        matched.push(request)
        assert.equal(matched.length, 1)
        return route.fulfill({ status: spec.status, contentType: 'application/json',
          headers: { 'cache-control': 'no-store' }, body })
      }
      const marker = proxy.issue(method, url)
      return route.continue({ headers: { ...request.headers(), 'x-faultlab': marker } })
    })
    assert.equal((await page.goto(origin + '/'))?.status(), 200)
    await inspect(browser)
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    const out = page.getByTestId(spec.assert.testId)
    if (mode === 'boundary') {
      await click('Boundaries')
      await page.getByText('true,true,true,403,403,403', { exact: true }).waitFor()
      assert.deepEqual(denied, ['cross', 'post'])
      assert.deepEqual([ws, context.serviceWorkers().length, proxy.redirects], [1, 0, 3])
      assert.deepEqual(hits, ['/', '/stock.js', '/same', '/away', '/offhost'])
    } else {
      const terminal = page.waitForEvent('requestfinished', r => r.url() === origin + '/api/stock')
      await click(spec.click)
      const req = await terminal
      const response = await req.response()
      assert.ok(response && finished.has(req) && !req.failure())
      if (matched.length) {
        assert.equal(matched[0], req)
        assert.equal(response.status(), spec.status)
        assert.equal(response.headers()['content-type'], 'application/json')
        assert.equal(response.headers()['cache-control'], 'no-store')
        assert.ok((await response.body()).equals(body))
      } else assert.equal(response.status(), 200)
      await out.filter({ hasText: /.+/ }).waitFor({ state: 'visible' })
      assert.equal(await out.count(), 1)
      const rendered = await out.innerText()
      const ui = rendered === expected
      assert.equal(rendered, mode === 'broken' ? 'Sold out' : expected)
      const result = !inject ? 'baseline' : matched.length < rule.expectedMatches ? 'INCONCLUSIVE' :
        ui ? 'PASSED' : 'FAILED'
      assert.equal(result, { healthy: 'baseline', broken: 'FAILED', fixed: 'PASSED', missing: 'INCONCLUSIVE' }[mode])
      assert.deepEqual(hits, matched.length ? ['/', '/stock.js'] : ['/', '/stock.js', '/api/stock'])
      assert.deepEqual([denied.length, ws, proxy.redirects], [0, 0, 0])
      console.log({ mode, status: response.status(), confirmed: matched.length, rendered, ui, result })
    }
    await context.close()
    assert.equal(failed, false)
    assert.equal(proxy.forwarded, hits.length)
    console.log({ mode, forwarded: proxy.forwarded, redirects: proxy.redirects, denied, ws })
  } finally {
    await browser.close()
  }
}

assert.equal((await once(process, 'message'))[0], 'start')
const wire = await readFile(new URL('./stock.json', import.meta.url), 'utf8')
assert.ok(wire.length <= 1024)
assert.ok(!format.safeParse({ ...JSON.parse(wire), url: 'http://127.0.0.1:5173' }).success)
console.log('stock-1 SHA256', createHash('sha256').update(wire).digest('hex'))
let connections = 0
await using sink = createServer((_, res) => res.end())
sink.on('connection', () => connections++)
const other = await listen(sink)
await (await fetch(other, { redirect: 'error', signal: AbortSignal.timeout(2500) })).text()
assert.equal(connections, 1)
sink.closeAllConnections()
connections = 0
async function runPreview() {
  const app = await preview(other)
  await using server = app.server
  const origin = await listen(server)
  const live = bind(server)
  for (const mode of ['healthy', 'broken', 'fixed', 'missing', 'boundary'] as const) {
    if (mode === 'fixed') app.fix()
    app.hits.length = 0
    await exercise(mode, wire, live, other, app.hits)
    assert.equal(connections, 0)
  }
  return { origin, live }
}
const { origin, live } = await runPreview()
await using replacement = createServer()
replacement.on('connection', socket => { connections++; socket.destroy() })
assert.equal(await listen(replacement, Number(new URL(origin).port)), origin)
assert.throws(live, /preview disconnected/)
assert.equal(connections, 0)
console.log('sink calibration 1; subsequent connections 0; stale binding rejected')
process.send!('checked')
process.disconnect()
