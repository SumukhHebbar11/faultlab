import type { Browser, ConsoleMessage } from 'playwright'
import type { fixture } from '../../../../tests/fixtures/site.ts'
import type { gateway } from './gateway.ts'
import type { Observation, Outcome, ScenarioStart } from './protocol.ts'
import type { Reason } from './verdict.ts'
import { executeStep } from './steps.ts'
import { monitor } from './traffic.ts'
import { emptyEvidence } from './protocol.ts'
import { captureCheckpoint, recordConsole } from './evidence.ts'

export async function executeScenario(browser: Browser, site: Omit<Awaited<ReturnType<typeof fixture>>, 'sink'>,
  proxy: Awaited<ReturnType<typeof gateway>>, start: ScenarioStart, emit: (event: Observation) => void,
  verify: () => Promise<void>, stop: AbortSignal): Promise<Outcome> {
  const { contract } = start.revision
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false, viewport: start.viewport })
  const page = await context.newPage()
  const evidence = emptyEvidence(start.runId)
  const { captureStatus } = evidence
  let stepId: string | undefined
  const onConsole = (msg: ConsoleMessage) => {
    const level = msg.type()
    if (level === 'warning' || level === 'error') recordConsole(evidence, level, msg.text(), stepId)
  }
  const onError = (error: Error) => recordConsole(evidence, 'pageError', error.message, stepId)
  if (start.capture.console) {
    page.on('console', onConsole)
    page.on('pageerror', onError)
    captureStatus.console = 'partial'
  }
  let failure: Reason | undefined
  const fail = (reason: Reason) => { failure ??= reason }
  const disconnected = Promise.withResolvers<void>()
  function crash() {
    failure = 'BROWSER_CRASH'
    disconnected.resolve()
  }
  browser.once('disconnected', crash)
  page.once('crash', crash)
  const snapshot = () => emit({ kind: 'snapshot', data: {
    evidence, matched: traffic.matched, hits: site.hits.length, firstHit: site.hits[0] ?? 0,
    forwarded: proxy.forwarded, deniedConnections: site.deniedConnections
  } })
  const traffic = await monitor(context, page, site.origin, proxy, contract, evidence, {
    fail, snapshot, step: () => stepId,
    applied: match => emit({ kind: 'activity', data: { kind: 'faultApplied', match } }),
    holding: ready => {
      snapshot()
      emit({ kind: 'holding', hits: site.hits.length, hit: site.hits[0]!, ready })
    },
    released: () => emit({ kind: 'released' })
  })
  try {
    const entryUrl = site.origin + contract.entryPath
    const document = await page.goto(entryUrl, { waitUntil: 'domcontentloaded', timeout: 10000 })
    if (document?.status() !== 200 || proxy.forwarded !== 1 || site.requests !== 1) fail('SETUP_FAILED')
    if (!failure) {
      await verify()
      emit({ kind: 'activity', data: { kind: 'browserReady' } })
    }
    let failed = false
    let checkpoint: typeof evidence.steps[number] | undefined
    for (const step of contract.steps) {
      if (stop.aborted || !browser.isConnected()) break
      if (failed || failure) {
        evidence.steps.push({ stepId: step.id, outcome: 'notRun', at: performance.now(),
          reason: failed ? 'EARLIER_ASSERTION_FAILED' : 'EXECUTION_STOPPED' })
        continue
      }
      const started = performance.now()
      stepId = step.id
      emit({ kind: 'activity', data: { kind: 'stepStarted', stepId: step.id } })
      const row = await executeStep(page, step, stop, traffic.lastTerminal).catch(() => ({
        outcome: 'error', stepId: step.id, at: performance.now(),
        reason: stop.aborted ? (stop.reason === 'cancel' ? 'CANCELLED' : 'DEADLINE')
          : browser.isConnected() ? 'ACTION_FAILED' : 'BROWSER_CRASH'
      } as const))
      evidence.steps.push({ ...row, durationMs: row.at - started })
      checkpoint = row
      if (row.outcome === 'error') fail(row.reason)
      failed = row.outcome === 'failed' && row.required
      snapshot()
    }
    // Close fault admission at exactly the existing boundary. While existing
    // proof drains, capture the checkpoint without inserting waits between steps.
    const drain = traffic.drain()
    const step = contract.steps.find(step => step.id === checkpoint?.stepId)
    const shot = !start.capture.screenshot || failure || traffic.inFlight ? undefined
      : captureCheckpoint(page, site.origin, checkpoint, step, start.acceptedEpoch, stop, contract.entryPath)
    await Promise.race([drain, disconnected.promise])
    if (site.leaked || site.deniedConnections || proxy.redirects || proxy.forwarded !== site.requests) fail('POLICY_DENIED')
    const captured = await shot
    if (captured?.status === 'captured' && !failure && !stop.aborted) {
      evidence.screenshot = captured.screenshot
      captureStatus.screenshot = 'captured'
      emit({ kind: 'artifact', runId: start.runId, evidenceId: captured.screenshot.evidenceId, bytes: captured.bytes })
    } else if (captured?.status === 'failed' || captured?.status === 'limit') {
      captureStatus.screenshot = captured.status
      evidence.warnings.push(captured.status === 'limit' ? 'EVIDENCE_BUDGET_REACHED' : 'SCREENSHOT_UNAVAILABLE')
    }
    if (start.capture.console && !failure && !stop.aborted) captureStatus.console = 'complete'
  } catch {
    fail('SETUP_FAILED')
  } finally {
    page.off('console', onConsole)
    page.off('pageerror', onError)
    snapshot()
    emit({ kind: 'finishing' })
    await context.close()
    browser.off('disconnected', crash)
  }
  if (stop.aborted) return { reason: stop.reason }
  if (!browser.isConnected()) return { reason: 'browserCrash' }
  return { reason: 'scenario', ...(failure && { failure }) }
}
