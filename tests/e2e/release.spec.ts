import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { reactFixture } from '../../apps/local/src/runner/demo-fixture.ts'
import { bundledExamples } from '../../packages/contracts/src/demo.ts'
import { demoTemplates } from '../../packages/contracts/src/demo-templates.ts'
import {
  createdScenarioSchema, runReportSchema, runSnapshotSchema, sessionSchema, startedRunSchema,
} from '../../packages/contracts/src/api.ts'
import { executionDuration } from '../../packages/contracts/src/run.ts'
import type { ScenarioContract } from '../../packages/contracts/src/scenario.ts'

async function releaseApi(request: APIRequestContext, origin: string) {
  const session = await request.get('/api/v1/session', { headers: { 'Sec-Fetch-Site': 'same-origin' } })
  expect(session.ok()).toBe(true)
  const headers = { 'X-FaultLab-Token': sessionSchema.parse(await session.json()).token, Origin: origin }
  return {
    async save(contract: ScenarioContract) {
      const created = await request.post('/api/v1/scenarios', { headers, data: { contract } })
      expect(created.status()).toBe(201)
      return createdScenarioSchema.parse(await created.json()).revision
    },
    async run(revisionId: string, variant: 'broken' | 'fixed') {
      const admission = await request.post('/api/v1/runs', {
        headers, data: { revisionId, variant, buildLabel: variant, clientRequestId: randomUUID() },
      })
      expect(admission.status()).toBe(202)
      const { runId } = startedRunSchema.parse(await admission.json())
      const url = '/api/v1/runs/' + runId
      // Observe the original admission; never retry a run.
      await expect.poll(async () => {
        const snapshot = await request.get(url, { headers })
        return runSnapshotSchema.parse(await snapshot.json()).manifest.phase
      }, { timeout: 18000, intervals: [200, 350, 500] }).toBe('finished')
      const report = runReportSchema.parse(await (await request.get(url + '/evidence', { headers })).json())
      const { manifest, cleanup } = report.run
      if (manifest.phase !== 'finished') throw new Error('Expected terminal report')
      expect(manifest).toMatchObject({ runId, revisionId, target: { kind: 'demo', variant },
        versions: { browser: '160.0.8195.19' } })
      return { report, measurement: {
        runId: manifest.runId, variant: manifest.target.variant, verdict: manifest.verdict.kind,
        reason: 'reason' in manifest.verdict ? manifest.verdict.reason : null,
        counts: manifest.faultCounts, durationMs: executionDuration(manifest), cleanup,
      } }
    },
  }
}

test('all six healthy React variants render the same audited content without a run verdict', async ({ page }) => {
  test.setTimeout(45000)
  const problems: string[] = []
  page.on('pageerror', error => problems.push(error.message))
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()) })
  const expected = {
    '/catalogue': ['Field notebook', 'Canvas tote', 'Desk lamp'], '/profile': ['Avery Finch', 'Northstar Design'],
    '/analytics': ['Last 7 days', '1,248', '6.9%'],
  } as const
  for (const variant of ['broken', 'fixed'] as const) {
    for (const path of ['/catalogue', '/profile', '/analytics'] as const) {
      const { action, endpoint, name } = bundledExamples[path]
      await using fixture = await reactFixture(path, variant)
      await page.setViewportSize({ width: variant === 'broken' ? 320 : 1280, height: 800 })
      await page.goto(fixture.origin + path)
      await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
      const response = page.waitForResponse(fixture.origin + endpoint)
      await page.getByRole('button', { name: action }).press('Enter')
      expect((await response).status()).toBe(200)
      for (const text of expected[path]) await expect(page.getByText(text, { exact: true })).toBeVisible()
      expect(fixture.hits).toHaveLength(1)
      expect(await page.locator('html').evaluate(root => root.scrollWidth)).toBeLessThanOrEqual(variant === 'broken' ? 320 : 1280)
      const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      expect(audit.violations.map(({ id }) => id), path + ' ' + variant).toEqual([])
    }
  }
  expect(problems).toEqual([])
})

test('a keyboard user can retry a transient catalogue failure without losing focus', async ({ page }) => {
  await using fixture = await reactFixture('/catalogue', 'fixed')
  await page.route(fixture.origin + '/api/catalogue', route => route.fulfill({
    status: 503, contentType: 'application/json', body: '{}',
  }), { times: 1 })
  await page.goto(fixture.origin + '/catalogue')
  await page.getByRole('button', { name: 'Load products' }).press('Enter')
  const retry = page.getByRole('button', { name: 'Try again' })
  await expect(retry).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Field notebook', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Load products' })).toBeFocused()
  expect(fixture.hits).toHaveLength(1)
})

test('bundled fixture HTTP server only serves its own document and GET data', async ({ request }) => {
  await using fixture = await reactFixture('/profile', 'fixed')
  for (const path of ['/', '/catalogue', '/api/catalogue', '/fixture.js']) {
    expect((await request.get(fixture.origin + path)).status()).toBe(404)
  }
  expect((await request.head(fixture.origin + '/api/profile')).status()).toBe(404)
  expect(fixture.hits).toHaveLength(0)
  expect((await request.get(fixture.origin + '/profile')).status()).toBe(200)
  expect((await request.get(fixture.origin + '/api/profile')).status()).toBe(200)
  expect(fixture.hits).toHaveLength(1)
})

test('all four fault modes have terminal Chromium proof on both React variants', async ({ request, baseURL }, info) => {
  test.setTimeout(90000)
  const api = await releaseApi(request, baseURL!)
  const results = []
  for (const contract of Object.values(demoTemplates)) {
    const revision = await api.save(contract)
    for (const variant of ['broken', 'fixed'] as const) {
      const { report, measurement } = await api.run(revision.revisionId, variant)
      const { evidence } = report
      results.push({ fault: contract.fault.kind, ...measurement, proof: evidence.faults[0] })
      expect.soft(measurement).toMatchObject({ verdict: variant === 'broken' ? 'FAILED' : 'PASSED', cleanup: 'verified',
        counts: { matched: 1, confirmed: 1, expected: 1 } })
      expect.soft(evidence.faults).toHaveLength(1)
      expect.soft(evidence.faults[0]?.kind).toBe(contract.fault.kind)
      const requestRows = evidence.network.filter(row => row.path.kind === 'matched')
      expect.soft(requestRows).toHaveLength(1)
      expect.soft(requestRows[0]).toMatchObject(contract.fault.kind === 'abort'
        ? { outcome: 'transport', failure: 'aborted' }
        : { outcome: 'http', status: contract.fault.kind === 'httpError' ? 503 : 200 })
      const proof = evidence.faults[0]
      if (proof?.kind === 'responseDelay') expect.soft(proof.releasedAt - proof.readyAt).toBeGreaterThanOrEqual(1100)
      if (proof?.kind === 'override') expect.soft(proof.bytesVerified).toBe(true)
    }
  }
  await writeFile(info.outputPath('fault-matrix.json'), JSON.stringify(results, null, 2))
})

test('a healthy report with every assertion passing cannot pass without the intended fault', async ({ request, baseURL }, info) => {
  test.setTimeout(60000)
  const api = await releaseApi(request, baseURL!)
  const template = demoTemplates['analytics-delay']
  const revision = await api.save({
    ...template, title: 'Missing-fault control', rule: { ...template.rule, pathname: '/never-requested' },
    steps: template.steps.filter(step => step.id !== 'feedback'),
  })
  const results = []
  for (let i = 0; i < 3; i++) {
    const { report, measurement } = await api.run(revision.revisionId, 'fixed')
    const steps = report.evidence.steps.map(({ stepId, outcome }) => ({ stepId, outcome }))
    expect.soft(steps).toEqual([
      { stepId: 'load', outcome: 'actionCompleted' },
      { stepId: 'recovery', outcome: 'passed' },
    ])
    expect.soft(measurement).toMatchObject({ verdict: 'INCONCLUSIVE', reason: 'MISSING_FAULT', cleanup: 'verified',
      counts: { matched: 0, confirmed: 0, expected: 1 } })
    results.push({ ...measurement, steps })
  }
  await writeFile(info.outputPath('missing-fault.json'), JSON.stringify(results, null, 2))
})

test('one immutable catalogue revision yields ten failures and ten passes without retries', async ({ request, baseURL }, info) => {
  test.setTimeout(180000)
  const api = await releaseApi(request, baseURL!)
  const revision = await api.save(demoTemplates['catalogue-503'])
  const results = []
  let browser: string | null = null
  const output = info.outputPath('repeat-gate.json')
  for (let pair = 1; pair <= 10; pair++) {
    for (const variant of ['broken', 'fixed'] as const) {
      const { report, measurement } = await api.run(revision.revisionId, variant)
      const { manifest } = report.run
      browser = manifest.versions.browser
      const steps = report.evidence.steps.map(({ stepId, outcome }) => ({ stepId, outcome }))
      results.push({ pair, ...measurement, revisionId: manifest.revisionId, digest: manifest.revisionDigest,
        browser, proof: report.evidence.faults[0], steps })
      await writeFile(output, JSON.stringify({ revisionId: revision.revisionId, digest: revision.digest, browser, results }, null, 2))
      expect.soft(report.run.manifest).toMatchObject({ revisionId: revision.revisionId, revisionDigest: revision.digest })
      expect.soft(measurement).toMatchObject({ verdict: variant === 'broken' ? 'FAILED' : 'PASSED', cleanup: 'verified',
        reason: variant === 'broken' ? 'ASSERTION_FAILED' : null, counts: { matched: 1, confirmed: 1, expected: 1 } })
      expect.soft(report.evidence.faults[0]).toMatchObject({ kind: 'httpError', status: 503 })
      expect.soft(steps).toEqual([
        { stepId: 'load', outcome: 'actionCompleted' },
        { stepId: 'feedback', outcome: variant === 'broken' ? 'failed' : 'passed' },
        { stepId: 'recovery', outcome: variant === 'broken' ? 'notRun' : 'passed' },
      ])
      expect.soft(report.run.steps.filter(step => step.required).map(step => step.id)).toEqual(['feedback', 'recovery'])
      expect.soft(measurement.durationMs).toBeGreaterThan(0)
    }
  }
  expect(new Set(results.map(run => run.runId)).size).toBe(20)
})
