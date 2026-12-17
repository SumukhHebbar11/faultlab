import type { Browser } from 'playwright'
import type { fixture } from '../../../../tests/fixtures/site.ts'
import type { gateway } from './gateway.ts'
import type { Observation, Outcome, ScenarioStart } from './protocol.ts'
import type { Reason } from './verdict.ts'
import { executeStep } from './steps.ts'
import { monitor } from './traffic.ts'
import { emptyEvidence, viewport } from './protocol.ts'

export async function executeScenario(browser: Browser, site: Awaited<ReturnType<typeof fixture>>,
  proxy: Awaited<ReturnType<typeof gateway>>, start: ScenarioStart, emit: (event: Observation) => void,
  verify: () => Promise<void>, stop: AbortSignal): Promise<Outcome> {
  const { contract } = start.revision
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false, viewport })
  const page = await context.newPage()
  const evidence = emptyEvidence(start.runId)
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
    fail, snapshot,
    applied: match => emit({ kind: 'activity', data: { kind: 'faultApplied', match } }),
    holding: ready => {
      snapshot()
      emit({ kind: 'holding', hits: site.hits.length, hit: site.hits[0]!, ready })
    },
    released: () => emit({ kind: 'released' })
  })
  try {
    const document = await page.goto(site.origin + '/', { waitUntil: 'domcontentloaded', timeout: 10000 })
    if (document?.status() !== 200 || proxy.forwarded !== 1 || site.requests !== 1) fail('SETUP_FAILED')
    if (!failure) {
      await verify()
      emit({ kind: 'activity', data: { kind: 'browserReady' } })
    }
    let failed = false
    for (const step of contract.steps) {
      if (stop.aborted || !browser.isConnected()) break
      if (failed || failure) {
        evidence.steps.push({ stepId: step.id, outcome: 'notRun', at: performance.now(),
          reason: failed ? 'EARLIER_ASSERTION_FAILED' : 'EXECUTION_STOPPED' })
        continue
      }
      const started = performance.now()
      emit({ kind: 'activity', data: { kind: 'stepStarted', stepId: step.id } })
      const row = await executeStep(page, step, stop).catch(() => ({
        outcome: 'error', stepId: step.id, at: performance.now(),
        reason: stop.aborted ? (stop.reason === 'cancel' ? 'CANCELLED' : 'DEADLINE')
          : browser.isConnected() ? 'ACTION_FAILED' : 'BROWSER_CRASH'
      } as const))
      evidence.steps.push({ ...row, durationMs: row.at - started })
      if (row.outcome === 'error') fail(row.reason)
      failed = row.outcome === 'failed' && row.required
      snapshot()
    }
    await Promise.race([traffic.drain(), disconnected.promise])
    if (site.leaked || site.deniedConnections || proxy.redirects || proxy.forwarded !== site.requests) fail('POLICY_DENIED')
  } catch {
    fail('SETUP_FAILED')
  } finally {
    snapshot()
    emit({ kind: 'finishing' })
    await context.close()
    browser.off('disconnected', crash)
  }
  if (stop.aborted) return { reason: stop.reason }
  if (!browser.isConnected()) return { reason: 'browserCrash' }
  return { reason: 'scenario', ...(failure && { failure }) }
}
