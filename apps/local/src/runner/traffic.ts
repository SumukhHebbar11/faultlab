import type { BrowserContext, Page, Request, Response, Route } from 'playwright'
import type { Fault, ScenarioContract } from '../../../../packages/contracts/src/scenario.ts'
import { faultProofSchema, type Evidence, type FaultProof } from '../../../../packages/contracts/src/run.ts'
import type { gateway } from './gateway.ts'
import { permitted } from './gateway.ts'
import { matches } from './matcher.ts'
import type { Reason } from './verdict.ts'
import { fixtureEndpoint } from '../../../../packages/contracts/src/demo.ts'

type Gateway = Awaited<ReturnType<typeof gateway>>
type Row = Evidence['network'][number]
type Terminal = { finished: boolean, at: number }
type Attempt = {
  match: number, at: number, ready: number, released: number,
  response?: Response, responseAt?: number, terminal: ReturnType<typeof Promise.withResolvers<Terminal>>
}
const errorBody = Buffer.from('{"error":"unavailable"}')

export function recordNetwork(evidence: Evidence, row: Row) {
  if (evidence.network.length < 200) evidence.network.push(row)
  else if (!evidence.truncated.network) {
    evidence.truncated.network = true
    evidence.warnings.push('NETWORK_TRUNCATED')
  }
}

// An injection callback is not evidence. Join its success with terminal
// Chromium events for the very same Request and (for holds) gateway ticket.
async function confirm(fault: Fault, request: Request, attempt: Attempt): Promise<FaultProof | undefined> {
  const end = await attempt.terminal.promise
  const { match, at, response, responseAt } = attempt
  if (fault.kind === 'abort') {
    if (end.finished || response || request.failure()?.errorText !== 'net::ERR_FAILED') return
    return { kind: 'abort', match, at, failure: 'aborted', failedAt: end.at }
  }
  if (!end.finished || !response || responseAt === undefined) return
  const status = response.status()
  const common = { match, at, responseAt, finishedAt: end.at }
  if (fault.kind === 'responseDelay') {
    if (!attempt.ready || !attempt.released) return
    return faultProofSchema.parse({ ...common, kind: fault.kind, status, durationMs: fault.ms,
      readyAt: attempt.ready, releasedAt: attempt.released })
  }
  const expected = fault.kind === 'httpError' ? errorBody : Buffer.from(fault.body)
  const type = fault.kind === 'httpError' ? 'application/json' : fault.contentType + '; charset=utf-8'
  if (response.headers()['content-type'] !== type || response.headers()['cache-control'] !== 'no-store' ||
      !(await response.body()).equals(expected)) return
  if (fault.kind === 'httpError') {
    if (status !== fault.status) return
    return { ...common, kind: fault.kind, status: fault.status }
  }
  if (status !== 200) return
  // The wire type includes the verified encoding; the DTO stores the media type only.
  return { ...common, kind: fault.kind, status, contentType: fault.contentType, bytesVerified: true }
}

type Hooks = {
  fail: (reason: Reason) => void, snapshot: () => void,
  holding: (ready: number) => void, released: () => void, applied: (match: number) => void,
  step: () => string | undefined,
}

export async function monitor(context: BrowserContext, page: Page, origin: string, proxy: Gateway,
  contract: ScenarioContract, evidence: Evidence, hooks: Hooks) {
  const { entryPath, rule, fault } = contract
  const allowedApi = fixtureEndpoint(entryPath)
  const attempts = new Map<Request, Attempt>()
  const chronology = new WeakMap<Request, NonNullable<Row['correlation']>>()
  const statuses = new WeakMap<Request, number>()
  const denied = new WeakSet<Request>()
  const pending: Promise<void>[] = []
  let collecting = true
  let initial = true
  let matched = 0
  let requestCount = 0
  let inFlight = 0
  let lastTerminal = -1

  context.on('request', request => {
    inFlight++
    const stepId = hooks.step()
    chronology.set(request, { request: ++requestCount, startedAt: performance.now(), ...(stepId && { stepId }) })
  })

  context.on('response', response => {
    const at = performance.now()
    statuses.set(response.request(), response.status())
    const row = chronology.get(response.request())
    if (row) row.responseAt = at
    const attempt = attempts.get(response.request())
    if (attempt) {
      attempt.response = response
      attempt.responseAt = at
    }
  })
  function terminal(request: Request, finished: boolean) {
    if (chronology.has(request)) inFlight--
    const at = performance.now()
    const attempt = attempts.get(request)
    if (attempt) lastTerminal = at
    attempt?.terminal.resolve({ at, finished })
    if (!finished && !attempt && !denied.has(request) && collecting) hooks.fail('SETUP_FAILED')
    const resource = request.resourceType()
    const method = request.method()
    const chronologyRow = chronology.get(request)
    const correlation = chronologyRow && { ...chronologyRow, ...(attempt && { match: attempt.match }) }
    let role: Row['role'] = 'subresource'
    try { if (request.frame() === page.mainFrame()) role = 'topFrame' } catch { /* No frame was reported. */ }
    const base: Omit<Row, 'outcome'> = {
      role, at,
      method: method === 'GET' || method === 'HEAD' ? method : 'OTHER',
      resourceType: resource === 'fetch' || resource === 'xhr' || resource === 'document' ? resource : 'other',
      path: attempt ? { kind: 'matched', pathname: rule.pathname } : { kind: 'masked' },
      ...(correlation && { correlation }),
    }
    if (denied.has(request)) recordNetwork(evidence, { ...base, outcome: 'denied' })
    else if (!finished) recordNetwork(evidence, { ...base, outcome: 'transport',
      failure: attempt && fault.kind === 'abort' && request.failure()?.errorText === 'net::ERR_FAILED' ? 'aborted' : 'other' })
    else {
      const status = statuses.get(request)
      if (status === undefined) hooks.fail('CRITICAL_EVIDENCE_FAILED')
      else recordNetwork(evidence, { ...base, outcome: 'http', status })
    }
  }
  context.on('requestfinished', request => terminal(request, true))
  context.on('requestfailed', request => terminal(request, false))
  context.on('page', popup => { hooks.fail('POLICY_DENIED'); void popup.close().catch(() => {}) })
  page.on('download', item => { hooks.fail('POLICY_DENIED'); void item.cancel().catch(() => {}) })
  await context.routeWebSocket('**/*', socket => { hooks.fail('POLICY_DENIED'); void socket.close().catch(() => {}) })

  async function forward(route: Route, attempt?: Attempt) {
    const request = route.request()
    const hold = attempt && fault.kind === 'responseDelay' ? {
      ms: fault.ms, times: attempt, onReady: () => {
        hooks.applied(attempt.match)
        hooks.holding(attempt.ready)
      }, onRelease: hooks.released
    } : undefined
    const marker = proxy.issue(request.method(), request.url(), hold)
    await route.continue({ headers: { ...request.headers(), 'x-faultlab': marker } })
  }

  async function inject(route: Route, attempt: Attempt) {
    if (fault.kind === 'abort') await route.abort('failed')
    else if (fault.kind === 'responseDelay') await forward(route, attempt)
    else await route.fulfill({
      status: fault.kind === 'httpError' ? fault.status : 200,
      contentType: fault.kind === 'httpError' ? 'application/json' : fault.contentType + '; charset=utf-8',
      headers: { 'cache-control': 'no-store' },
      body: fault.kind === 'httpError' ? errorBody : Buffer.from(fault.body)
    })
    if (fault.kind !== 'responseDelay') hooks.applied(attempt.match)
    const proof = await confirm(fault, route.request(), attempt)
    if (!proof) return hooks.fail('FAULT_PROOF_FAILED')
    evidence.faults.push(proof)
    evidence.faults.sort((a, b) => a.match - b.match)
    hooks.snapshot()
  }

  await context.route('**/*', async route => {
    const request = route.request()
    const url = request.url()
    const method = request.method()
    const resourceType = request.resourceType()
    const navigation = initial && request.isNavigationRequest() && url === origin + entryPath
    const api = (resourceType === 'fetch' || resourceType === 'xhr') && new URL(url).pathname === allowedApi &&
      (method === 'GET' || entryPath === '/')
    if (!permitted(origin, method, url) || !(navigation || api) || request.frame() !== page.mainFrame()) {
      denied.add(request)
      hooks.fail('POLICY_DENIED')
      return route.abort('blockedbyclient')
    }
    initial = false
    if (!collecting) return route.abort('blockedbyclient')
    if (!matches(rule, origin, { url, method, resourceType, mainFrame: true })) {
      return forward(route).catch(() => hooks.fail('SETUP_FAILED'))
    }
    matched++
    if (matched <= rule.expectedMatches + 1) hooks.snapshot()
    if (matched > rule.expectedMatches) {
      denied.add(request)
      hooks.fail('EXTRA_MATCHES')
      return route.abort('blockedbyclient')
    }
    const attempt = { match: matched, at: performance.now(), ready: 0, released: 0,
      terminal: Promise.withResolvers<Terminal>() }
    attempts.set(request, attempt)
    // Do not block the router on a response; concurrent matches must be
    // admitted independently and drained within the supervisor deadline.
    pending.push(inject(route, attempt).catch(() => hooks.fail('FAULT_PROOF_FAILED')))
  })
  return {
    get matched() { return matched },
    lastTerminal: () => lastTerminal,
    get inFlight() { return inFlight },
    async drain() {
      collecting = false
      await Promise.all(pending)
    }
  }
}
