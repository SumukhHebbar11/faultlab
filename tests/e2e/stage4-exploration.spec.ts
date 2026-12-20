import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { demoTemplates } from '../../packages/contracts/src/demo-templates.ts'

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })
const inspect = (page: Page) => page.getByRole('link', { name: 'Inspect evidence' }).press('Enter')
const evidence = (page: Page) => page.getByRole('region', { name: 'Evidence Explorer' })
const cases = [
  { example: /Product catalogue/, template: 'HTTP 503', mode: 'httpError', proof: /completed HTTP 503/ },
  { example: /Product catalogue/, template: 'Network abort', mode: 'abort', proof: /transport failure with no HTTP response/ },
  { example: /User profile/, template: 'Response override', mode: 'override', proof: /response bytes matched the override/ },
  { example: /Analytics dashboard/, template: 'Response delay', mode: 'responseDelay', proof: /gateway held the ready response/ },
] as const

test('all templates work through the real UI and exported proof matches the observed run', async ({ page, baseURL }, info) => {
  test.setTimeout(120_000)
  const pageErrors: string[] = []
  const unexpected: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') pageErrors.push(message.text()) })
  page.on('request', request => {
    const url = new URL(request.url())
    if (/^https?:$/.test(url.protocol) && url.origin !== baseURL) unexpected.push(url.origin)
  })
  const measurements = []
  for (const sample of cases) {
    await page.goto('/demo')
    const picker = page.getByRole('radio', { name: sample.example })
    await picker.check()
    await page.getByText('Inspect broken implementation', { exact: true }).press('Enter')
    await page.getByText('React fixture source (both variants)', { exact: true }).press('Enter')
    await expect(page.locator('pre')).toContainText('function')
    await page.getByRole('link', { name: 'Load ' + sample.template + ' template' }).press('Enter')
    await expect(page.getByLabel('Fault mode')).toHaveValue(sample.mode)
    await page.getByRole('button', { name: 'Run scenario' }).press('Enter')
    await expect(heading(page, 'FAILED')).toBeVisible({ timeout: 18_000 })
    const revision = await page.getByTestId('revision-id').innerText()
    const digest = await page.getByTestId('revision-digest').innerText()
    for (const variant of ['broken', 'fixed']) {
      if (variant === 'fixed') {
        await page.getByLabel('Replay variant').selectOption('fixed')
        await page.getByRole('button', { name: 'Replay revision' }).press('Enter')
        await expect(heading(page, 'PASSED')).toBeVisible({ timeout: 18_000 })
        await expect(page.getByTestId('revision-id')).toHaveText(revision)
        await expect(page.getByTestId('revision-digest')).toHaveText(digest)
      }
      await inspect(page)
      await expect(evidence(page)).toBeFocused()
      await evidence(page).getByRole('button', { name: 'Faults', exact: true }).press('Enter')
      await expect(evidence(page).getByText(sample.proof)).toBeVisible()
      const download = page.waitForEvent('download')
      await evidence(page).getByRole('button', { name: 'Export run JSON' }).press('Enter')
      const path = await (await download).path()
      expect(path).toBeTruthy()
      const { manifest, evidence: rows, cleanup } = JSON.parse(await readFile(path!, 'utf8'))
      expect(manifest).toMatchObject({ revisionId: revision, revisionDigest: digest, faultCounts: { expected: 1, matched: 1, confirmed: 1 },
        target: { variant }, verdict: { kind: variant === 'broken' ? 'FAILED' : 'PASSED' } })
      expect(cleanup).toBe('verified')
      expect(rows.faults).toHaveLength(1)
      const proof = rows.faults[0]
      const network = rows.network.find((row: { correlation?: { match?: number } }) => row.correlation?.match === proof.match)
      expect(proof.kind).toBe(sample.mode)
      expect(network).toMatchObject(sample.mode === 'abort' ? { outcome: 'transport', failure: 'aborted' } :
        { outcome: 'http', status: sample.mode === 'httpError' ? 503 : 200 })
      if (sample.mode === 'responseDelay') {
        expect(proof.releasedAt - proof.readyAt).toBeGreaterThanOrEqual(1100)
        expect(proof.responseAt).toBeGreaterThanOrEqual(proof.releasedAt)
      }
      if (sample.mode === 'override') expect(proof.bytesVerified).toBe(true)
      expect(rows.steps.some((row: { outcome: string; required?: boolean }) =>
        row.required && row.outcome === (variant === 'broken' ? 'failed' : 'passed'))).toBe(true)
      expect(manifest.buildLabel).toBeUndefined()
      measurements.push({ mode: sample.mode, variant, runId: manifest.runId, revision, digest,
        verdict: manifest.verdict.kind, counts: manifest.faultCounts, cleanup, proof,
        durationMs: Date.parse(manifest.finishedAt) - Date.parse(manifest.acceptedAt) })
    }
    await page.getByRole('link', { name: 'Compare with source run' }).press('Enter')
    await expect(heading(page, 'Fix verified for this scenario')).toBeVisible()
  }
  await writeFile(info.outputPath('template-browser-proof.json'), JSON.stringify(measurements, null, 2) + '\n')
  const broken = measurements.find(run => run.mode === 'httpError' && run.variant === 'broken')!
  const unrelated = measurements.find(run => run.mode === 'override' && run.variant === 'fixed')!
  await page.goto('/runs')
  const runRow = (id: string) => page.getByRole('listitem').filter({ has: page.locator(`a[href="/runs/${id}"]`) })
  await runRow(broken.runId).getByRole('button', { name: 'Use as baseline' }).press('Enter')
  await runRow(unrelated.runId).getByRole('button', { name: 'Use as candidate' }).press('Enter')
  await page.getByRole('link', { name: 'Compare selected runs' }).press('Enter')
  await expect(heading(page, 'Comparison inconclusive')).toBeVisible()
  await expect(page.getByText('The scenario revision IDs or canonical digests differ.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save comparison' })).toHaveCount(0)
  expect(pageErrors).toEqual([])
  expect(unexpected).toEqual([])
})

test('populated routes fit both themes at 320–1920 and keep important focus targets', async ({ page }, info) => {
  test.setTimeout(150_000)
  await page.goto('/')
  await expect(heading(page, 'Dashboard')).toBeVisible()
  await page.goto('/scenarios/new?template=catalogue-503')
  const longTitle = 'Test' + 'W'.repeat(106)
  await page.getByLabel('Scenario name').fill(longTitle)
  await page.getByRole('button', { name: 'Save scenario', exact: true }).press('Enter')
  await expect(heading(page, longTitle)).toBeVisible()
  const saved = new URL(page.url()).pathname
  await page.getByRole('button', { name: 'Replay revision' }).press('Enter')
  await expect(heading(page, 'FAILED')).toBeVisible({ timeout: 18_000 })
  const broken = new URL(page.url()).pathname
  const checkpoint = page.getByRole('button', { name: 'View evidence for step 2' })
  await checkpoint.press('Enter')
  await expect(page.getByRole('region', { name: 'Screenshot checkpoint' })).toBeFocused()
  await expect.poll(() => page.getByRole('img', { name: /Fixture viewport/ }).evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(1280)
  await page.getByRole('button', { name: 'Back to assertions' }).press('Enter')
  await expect(checkpoint).toBeFocused()
  await page.getByLabel('Filter assertions').selectOption('passed')
  await expect(page.getByText('No records match your filters.')).toBeVisible()
  await page.getByRole('button', { name: 'Network', exact: true }).press('Enter')
  await page.getByLabel('Filter network').selectOption('http')
  await page.getByRole('searchbox', { name: 'Search evidence' }).fill('/api/catalogue')
  await expect(page.getByRole('table', { name: 'Network requests' })).toContainText('HTTP 503')
  await page.getByRole('button', { name: 'Replay revision' }).press('Enter')
  await expect(heading(page, 'PASSED')).toBeVisible({ timeout: 18_000 })
  const fixed = new URL(page.url()).pathname
  await page.getByRole('link', { name: 'Compare with source run' }).press('Enter')
  await expect(heading(page, 'Fix verified for this scenario')).toBeVisible()
  const comparison = new URL(page.url()).pathname + new URL(page.url()).search
  await page.getByRole('button', { name: 'Save comparison' }).press('Enter')
  await expect(page.getByRole('status').filter({ hasText: 'Comparison saved.' })).toBeVisible()

  const results = []
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
    for (const route of ['/', '/demo', '/scenarios', '/scenarios/new', saved, saved + '/edit', '/runs', broken, '/evidence', comparison, '/settings', '/no-such-page']) {
      await page.goto(route)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
      if (route === comparison) await expect(heading(page, 'Fix verified for this scenario')).toBeVisible()
      if (route === '/runs') await expect(page.getByRole('link', { name: 'Open evidence' }).first()).toBeVisible()
      if (route === '/scenarios') await expect(page.getByRole('link', { name: longTitle }).first()).toBeVisible()
      if (route === broken) await expect(evidence(page).getByRole('button', { name: 'Faults' })).toBeVisible()
      for (const width of [320, 768, 1280, 1920]) {
        await page.setViewportSize({ width, height: 850 })
        const dimensions = await page.locator('html').evaluate(root => ({ actual: root.scrollWidth, motion: getComputedStyle(root).scrollBehavior }))
        results.push({ theme, route: route.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, ':id'), width, ...dimensions })
        if (dimensions.actual > width && theme === 'light' && width === 320) {
          await page.screenshot({ path: info.outputPath('overflow-' + results.length + '.png'), fullPage: true })
        }
      }
      await page.setViewportSize({ width: 320, height: 850 })
      const violations = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      results.push({ theme, route: route.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, ':id'),
        axe: violations.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) })) })
    }
  }
  await page.goto('/settings')
  await page.getByLabel('Maximum runs').fill('1')
  await page.getByRole('button', { name: 'Save preferences' }).press('Enter')
  await expect(page.getByText('Preferences saved.')).toBeVisible()
  await page.goto(broken)
  await evidence(page).getByRole('button', { name: 'Screenshot', exact: true }).press('Enter')
  await expect(page.getByText('Screenshot removed by the retention policy.')).toBeVisible()
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Clear optional diagnostics' }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Clear optional diagnostics?' })
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await dialog.getByRole('button', { name: 'Clear optional diagnostics' }).press('Enter')
  await expect(page.getByText(/Optional diagnostics removed\. Run results/)).toBeVisible()
  await page.goto(fixed)
  await evidence(page).getByRole('button', { name: 'Screenshot', exact: true }).press('Enter')
  await expect(page.getByText('Screenshot removed by local cleanup.')).toBeVisible()
  await page.goto(comparison)
  await expect(heading(page, 'Fix verified for this scenario')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export comparison JSON' }).press('Enter')
  const parsed = JSON.parse(await readFile((await (await download).path())!, 'utf8'))
  expect(parsed.result.outcome).toBe('fixVerified')
  expect(parsed.left.evidence.screenshot).toBeNull()
  expect(parsed.right.evidence.screenshot).toBeNull()
  expect(parsed.left.evidence.faults[0].status).toBe(503)
  expect(parsed.right.evidence.faults[0].status).toBe(503)
  await writeFile(info.outputPath('responsive-axe.json'), JSON.stringify(results, null, 2) + '\n')
  expect(results.filter(row => 'width' in row && (row.actual! > row.width! || row.motion !== 'auto'))).toEqual([])
  expect(results.filter(row => 'axe' in row && row.axe!.length)).toEqual([])
})

test('active page reload and repeated submission preserve one real admission', async ({ page, request }, info) => {
  await page.goto('/scenarios/new')
  await page.getByLabel('Scenario name').fill('Stage 4 reload control')
  await page.getByLabel('Fault mode').selectOption('responseDelay')
  await page.getByLabel('Hold duration (ms)').fill('5000')
  await page.getByRole('button', { name: 'Advanced', exact: true }).click()
  await page.getByLabel('Assertion deadline (ms)').fill('7500')
  let admissions = 0
  page.on('request', request => {
    if (request.url().endsWith('/api/v1/runs') && request.method() === 'POST') admissions++
  })
  await page.getByRole('button', { name: 'Run scenario' }).evaluate(node => {
    const button = node as HTMLButtonElement
    button.click()
    button.click()
  })
  await expect(page.getByText('Fault applied · match 1')).toBeVisible({ timeout: 12_000 })
  const original = page.url()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Cancel run' })).toBeVisible()
  await expect(page).toHaveURL(original)
  await page.getByRole('button', { name: 'Cancel run' }).press('Enter')
  await expect(heading(page, 'EXECUTION ERROR')).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'EXECUTION ERROR' })).toBeAttached()
  await expect(heading(page, 'EXECUTION ERROR')).toBeFocused().catch(async error => {
    await page.screenshot({ path: info.outputPath('cancel-focus.png') })
    throw error
  })
  const session = await (await request.get('/api/v1/session', { headers: { 'Sec-Fetch-Site': 'same-origin' } })).json()
  const headers = { 'X-FaultLab-Token': session.token }
  const snapshot = await (await request.get(new URL(original).pathname.replace('/runs/', '/api/v1/runs/'), { headers })).json()
  expect(snapshot.manifest.verdict).toEqual({ kind: 'EXECUTION_ERROR', reason: 'CANCELLED' })
  expect(snapshot.cleanup).toBe('verified')
  expect(admissions).toBe(1)
})

test('React rule-count negative controls retain proof without a false pass', async ({ request, baseURL }, info) => {
  test.setTimeout(45_000)
  const { token } = await (await request.get('/api/v1/session', { headers: { 'Sec-Fetch-Site': 'same-origin' } })).json()
  const headers = { 'X-FaultLab-Token': token, Origin: baseURL! }
  const contract = demoTemplates['catalogue-503']
  const results = []
  for (const expected of [1, 2]) {
    const retry = { id: 'retry-button', kind: 'click', locator: { kind: 'role', role: 'button', name: 'Try again' } }
    const originalAssertion = contract.steps[1]!
    const steps = expected === 1 ? [...contract.steps, retry, { ...originalAssertion, id: 'second-assertion' }] : contract.steps
    const stored = await request.post('/api/v1/scenarios', { headers, data: {
      contract: { ...contract, rule: { ...contract.rule, expectedMatches: expected }, steps },
    } })
    expect(stored.status()).toBe(201)
    const { revision } = await stored.json()
    const admission = await request.post('/api/v1/runs', { headers, data: {
      revisionId: revision.revisionId, variant: 'fixed', buildLabel: 'Stage 4 fault-count control', clientRequestId: randomUUID(),
    } })
    expect(admission.status()).toBe(202)
    const { runId } = await admission.json()
    const path = '/api/v1/runs/' + runId
    await expect.poll(async () => {
      const snapshot = await (await request.get(path, { headers })).json()
      return snapshot.manifest.phase
    }, { timeout: 15_000 }).toBe('finished')
    const { run, evidence } = await (await request.get(path + '/evidence', { headers })).json()
    results.push({ runId, counts: run.manifest.faultCounts, verdict: run.manifest.verdict, faults: evidence.faults, steps: evidence.steps, cleanup: run.cleanup })
    expect(run.manifest.faultCounts).toEqual({ expected, matched: expected === 1 ? 2 : 1, confirmed: 1 })
    expect(run.manifest.verdict).toEqual(expected === 1 ? { kind: 'EXECUTION_ERROR', reason: 'EXTRA_MATCHES' } :
      { kind: 'INCONCLUSIVE', reason: 'MISSING_FAULT' })
    expect(evidence.steps[1].outcome).toBe('passed')
    expect(evidence.faults).toHaveLength(1)
    expect(run.cleanup).toBe('verified')
  }
  await writeFile(info.outputPath('react-count-controls.json'), JSON.stringify(results, null, 2) + '\n')
})



test('renders stored author text literally and restores an archived scenario', async ({ page }) => {
  const literal = '<b>Stage 4 fixture text</b>'
  await page.goto('/scenarios/new')
  await page.getByLabel('Scenario name').fill(literal)
  await page.getByRole('button', { name: 'Save scenario', exact: true }).press('Enter')
  const title = heading(page, literal)
  await expect(title).toHaveText(literal)
  await expect(title.locator('b')).toHaveCount(0)
  await page.reload()
  await expect(title).toHaveText(literal)
  const revision = await page.getByTestId('selected-revision').innerText()
  const scenario = page.url()
  await page.getByRole('button', { name: 'Archive scenario' }).press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: 'Archive scenario' }).press('Enter')
  await expect(page.getByText('Archived scenario', { exact: true })).toBeVisible()
  await page.goto('/scenarios')
  await expect(page.getByRole('link', { name: literal, exact: true })).toHaveCount(0)
  await page.getByLabel('Library view').selectOption('true')
  await page.getByRole('link', { name: literal, exact: true }).press('Enter')
  await expect(page).toHaveURL(scenario)
  await page.getByRole('button', { name: 'Restore scenario' }).press('Enter')
  await expect(page.getByRole('link', { name: 'Edit scenario' })).toBeVisible()
  await expect(page.getByTestId('selected-revision')).toHaveText(revision)
})
