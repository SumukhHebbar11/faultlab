import { once } from 'node:events'
import { createServer } from 'node:http'
import { chromium, type Browser, type Page, type Request, type Response } from 'playwright'
import { executeStep } from '../local/src/runner/steps.ts'
import { matches } from '../local/src/runner/matcher.ts'
import { permitted } from '../local/src/runner/gateway.ts'
import { type Reason } from '../local/src/runner/verdict.ts'
import { verifyPortableScenario } from '../../packages/contracts/src/portable-scenario.ts'
import { commandSchema, type Event, type Start } from './protocol.ts'
import { mediaTypes, requestsLimit, type LocalResponse } from './preview.ts'
import { chromiumVersion, indexId, redactText, type Progress } from '../../packages/contracts/src/portable-result.ts'

const stop = new AbortController()
const send = (event: Event) => process.send!(event)
const proofWaitMs = 5000
const reads = new Map<number, ReturnType<typeof Promise.withResolvers<LocalResponse | null>>>()
let approval: ReturnType<typeof Promise.withResolvers<void>> | undefined
let started = false

process.on('disconnect', () => process.exit(1))
process.on('message', input => {
  const parsed = commandSchema.safeParse(input)
  if (!parsed.success) process.exit(1)
  const message = parsed.data
  switch (message.kind) {
    case 'start':
      if (started) process.exit(1)
      started = true
      void execute(message)
      break
    case 'proceed':
      if (!approval) process.exit(1)
      approval.resolve()
      break
    case 'response': {
      const read = reads.get(message.id)
      if (!read) {
        if (!stop.signal.aborted) process.exit(1)
        break
      }
      reads.delete(message.id)
      read.resolve(message.response)
      break
    }
    case 'stop':
      stop.abort()
      approval?.resolve()
      for (const read of reads.values()) read.resolve(null)
      reads.clear()
      break
  }
})

async function inspect(browser: Browser) {
  const cdp = await browser.newBrowserCDPSession()
  try {
    const { arguments: args } = await cdp.send('Browser.getBrowserCommandLine')
    if (args.some(arg => /^--(no-sandbox|disable-web-security|disable-gpu-sandbox|single-process)(=|$)/.test(arg))) {
      throw new Error('sandbox flags')
    }
    const { processInfo } = await cdp.send('SystemInfo.getProcessInfo')
    const pid = processInfo.find(process => process.type === 'browser')?.id
    const renderers = processInfo.filter(process => process.type === 'renderer')
    if (!pid || !renderers.length) throw new Error('missing processes')
    for (const renderer of renderers) {
      stop.signal.throwIfAborted()
      approval = Promise.withResolvers<void>()
      send({ kind: 'inspect', browser: pid, renderer: renderer.id, version: chromiumVersion })
      await approval.promise
      approval = undefined
      stop.signal.throwIfAborted()
    }
  } finally {
    await cdp.detach()
  }
}

// No forward proxy or browser dial to a project listener. If an HTTP request
// reaches this proxy instead of being fulfilled from the owned preview, deny it.
async function denyProxy() {
  const server = createServer((_, response) => response.writeHead(403, { connection: 'close' }).end())
  server.on('connect', (_, socket) => socket.destroy())
  server.on('upgrade', (_, socket) => socket.destroy())
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('bind')
  return {
    origin: 'http://127.0.0.1:' + address.port,
    async [Symbol.asyncDispose]() {
      server.closeAllConnections()
      await server[Symbol.asyncDispose]()
    },
  }
}

function belongsToPage(request: Request, page: Page) {
  try { return request.frame() === page.mainFrame() }
  catch { return false }
}

async function exercise(browser: Browser, origin: string, start: Start, data: Progress, now: () => number) {
  const { contract } = start.scenario
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false,
    viewport: { width: 1280, height: 720 } })
  try {
    const page = await context.newPage()
    await inspect(browser)
    const assets = new Map(start.preview.assets.map(asset => [asset.pathname, asset]))
    const handlers = new Map([start.preview.endpoint, ...start.preview.supporting].map((path, index) => [path, index]))
    const errorBody = Buffer.from(start.preview.errorBody === 'json' ? '{"error":"unavailable"}' : '')
    const errorType = start.preview.errorBody === 'json' ? 'application/json' : 'application/octet-stream'
    const pending = new Set<Promise<void>>()
    const attempts = new Map<Request, {
      terminal: ReturnType<typeof Promise.withResolvers<boolean>>, response?: Response, responseAt?: number, finishedAt?: number,
    }>()
    let open = true
    let initial = true
    let requestNumber = 0
    const publish = () => send({ kind: 'progress', data })
    const fail = (reason: Reason) => { data.failure ??= reason }
    context.on('response', response => {
      const attempt = attempts.get(response.request())
      if (attempt) {
        attempt.response = response
        attempt.responseAt = now()
      }
    })
    let lastTerminal = -1
    context.on('requestfinished', request => {
      const attempt = attempts.get(request)
      if (!attempt) return
      attempt.finishedAt = now()
      lastTerminal = attempt.finishedAt
      attempt.terminal.resolve(true)
    })
    context.on('requestfailed', request => {
      const attempt = attempts.get(request)
      attempt?.terminal.resolve(false)
    })
    context.on('page', popup => { fail('POLICY_DENIED'); void popup.close().catch(() => {}) })
    page.on('download', item => { fail('POLICY_DENIED'); void item.cancel().catch(() => {}) })
    await context.routeWebSocket('**/*', async socket => {
      fail('POLICY_DENIED')
      await socket.close().catch(() => {})
    })
    await context.route('**/*', async route => {
      if (!open || stop.signal.aborted) return route.abort('blockedbyclient').catch(() => {})
      const request = route.request(), url = request.url(), method = request.method()
      const resourceType = request.resourceType()
      const number = ++requestNumber
      const path = new URL(url).pathname
      const asset = assets.get(path)
      const navigation = initial && request.isNavigationRequest() && url === origin + contract.entryPath
      const subresource = !request.isNavigationRequest() && asset && resourceType !== 'document' &&
        url === origin + path && resourceType === mediaTypes[asset.contentType]
      const handler = handlers.get(path)
      const api = !request.isNavigationRequest() && handler !== undefined && (handler === 0 || url === origin + path) &&
        (resourceType === 'fetch' || resourceType === 'xhr')
      const mainFrame = belongsToPage(request, page)
      if (number > requestsLimit || method !== 'GET' || !permitted(origin, method, url) ||
          !mainFrame || !(navigation || subresource || api)) {
        fail('POLICY_DENIED')
        return route.abort('blockedbyclient').catch(() => {})
      }
      if (navigation) initial = false
      const headers = { 'cache-control': 'no-store' }
      let injecting = false
      const work = async () => {
        if (api && handler === 0 && start.mode === 'fault' && matches(contract.rule, origin, { url, method, mainFrame, resourceType })) {
          data.matched = Math.min(data.matched + 1, contract.rule.expectedMatches + 1)
          if (data.matched > contract.rule.expectedMatches) {
            fail('EXTRA_MATCHES')
            publish()
            return route.abort('blockedbyclient')
          }
          injecting = true
          const match = data.matched, at = now()
          const attempt: NonNullable<ReturnType<typeof attempts.get>> = { terminal: Promise.withResolvers<boolean>() }
          attempts.set(request, attempt)
          publish()
          const aborted = () => attempt.terminal.resolve(false)
          const limit = setTimeout(aborted, proofWaitMs)
          stop.signal.addEventListener('abort', aborted, { once: true })
          let finished: boolean
          try {
            await route.fulfill({ status: contract.fault.status, headers, contentType: errorType, body: errorBody })
            finished = await attempt.terminal.promise
          } finally {
            clearTimeout(limit)
            stop.signal.removeEventListener('abort', aborted)
          }
          const { response, responseAt, finishedAt } = attempt
          if (!finished || !response || responseAt === undefined || finishedAt === undefined ||
              response.status() !== contract.fault.status || response.headers()['content-type'] !== errorType ||
              response.headers()['cache-control'] !== 'no-store' || !(await response.body()).equals(errorBody)) {
            fail('FAULT_PROOF_FAILED')
            return
          }
          data.faults.push({ kind: 'httpError', match, at, responseAt, finishedAt, status: contract.fault.status })
          data.faults.sort((a, b) => a.match - b.match)
          publish()
        } else if (api) {
          const read = Promise.withResolvers<LocalResponse | null>()
          reads.set(number, read)
          send({ kind: 'read', id: number, handler })
          const response = await read.promise
          if (!response || stop.signal.aborted) {
            fail('SETUP_FAILED')
            await route.abort('failed')
          } else await route.fulfill({ ...response, headers, contentType: 'application/json' })
        } else if (asset) {
          await route.fulfill({ status: 200, headers, contentType: asset.contentType, body: asset.body })
        } else {
          fail('POLICY_DENIED')
          await route.abort('blockedbyclient')
        }
      }
      const task = work().catch(async () => {
        fail(injecting ? 'FAULT_PROOF_FAILED' : 'SETUP_FAILED')
        await route.abort('failed').catch(() => {})
      })
      pending.add(task)
      void task.then(() => pending.delete(task))
    })
    const document = await page.goto(origin + contract.entryPath, { waitUntil: 'domcontentloaded', timeout: 10000 })
    if (document?.status() !== 200) throw new Error('navigation')
    await inspect(browser)
    let failed = false
    for (const [index, step] of contract.steps.entries()) {
      if (data.failure || stop.signal.aborted) break
      const stepId = indexId(index)
      if (failed) data.steps.push({ stepId, at: now(), outcome: 'notRun', reason: 'EARLIER_ASSERTION_FAILED' })
      else {
        try {
          const row = await executeStep(page, { ...step, id: stepId }, stop.signal, () => lastTerminal, redactText, now)
          data.steps.push(row)
          if (row.outcome === 'error') fail(row.reason)
          failed = row.outcome === 'failed' && row.required
        } catch {
          fail(browser.isConnected() ? 'ACTION_FAILED' : 'BROWSER_CRASH')
        }
      }
      publish()
    }
    open = false
    await Promise.all(pending)
  } finally {
    await context.close()
  }
}

async function execute(start: Start) {
  const data: Progress = { matched: 0, faults: [], steps: [] }
  const began = performance.now()
  const now = () => performance.now() - began
  try {
    await verifyPortableScenario(start.scenario)
    if (start.scenario.contract.projectId !== start.preview.id) throw new Error('project identity')
    stop.signal.throwIfAborted()
    await using proxy = await denyProxy()
    const browser = await chromium.launch({ headless: true, chromiumSandbox: true, timeout: 10000,
      args: ['--enable-automation'], proxy: { server: proxy.origin, bypass: '<-loopback>' } })
    const abort = () => { void browser.close().catch(() => {}) }
    stop.signal.addEventListener('abort', abort, { once: true })
    try {
      stop.signal.throwIfAborted()
      if (browser.version() !== chromiumVersion) throw new Error('browser version')
      await exercise(browser, proxy.origin, start, data, now)
    } catch {
      data.failure ??= browser.isConnected() ? 'SETUP_FAILED' : 'BROWSER_CRASH'
    } finally {
      stop.signal.removeEventListener('abort', abort)
      await browser.close()
    }
  } catch {
    data.failure ??= 'SETUP_FAILED'
  }
  process.send!({ kind: 'done', data }, error => {
    if (error) process.exit(1)
    process.removeAllListeners('disconnect')
    process.disconnect()
  })
}
