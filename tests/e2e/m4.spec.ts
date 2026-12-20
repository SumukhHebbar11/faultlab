import { test, expect, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { createServer } from 'node:http'

const verdict = (page: Page, label: string) => page.getByRole('heading', { name: label, exact: true })
const timeline = (page: Page) => page.getByRole('region', { name: 'Execution timeline' })
const run = (page: Page) => page.getByRole('button', { name: 'Run scenario' }).click()

async function configureHold(page: Page) {
  await page.goto('/scenarios/new')
  await page.getByRole('button', { name: 'Advanced', exact: true }).click()
  await page.getByLabel('Fault mode').selectOption('responseDelay')
  await page.getByLabel('Hold duration (ms)').fill('5000')
  await page.getByLabel('Expected text').fill('Not rendered by this fixture')
  await page.getByLabel('Assertion deadline (ms)').fill('7500')
}

test('runs the same frozen revision against broken and fixed Chromium fixtures', async ({ page }, testInfo) => {
  await page.goto('/scenarios/new')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.getByRole('heading', { name: 'Scenario Builder' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('scenario-builder.png'), fullPage: true, animations: 'disabled' })
  await run(page)
  await expect(verdict(page, 'FAILED')).toBeVisible({ timeout: 15000 })
  await expect(page.getByTestId('fault-count')).toHaveText('1 / 1')
  const revision = await page.getByTestId('revision-id').innerText()
  const digest = await page.getByTestId('revision-digest').innerText()
  await page.getByLabel('Replay variant').selectOption('fixed')
  await page.getByRole('button', { name: 'Replay revision' }).click()
  await expect(verdict(page, 'PASSED')).toBeVisible({ timeout: 15000 })
  await expect(page.getByTestId('revision-id')).toHaveText(revision)
  await expect(page.getByTestId('revision-digest')).toHaveText(digest)
  await expect(page.getByText('Chromium completed HTTP 503.', { exact: false })).toBeVisible()
  await expect(timeline(page)).toContainText('Endpoint match · 1')
  await expect(timeline(page)).toContainText('Fault applied · match 1')
  await expect(timeline(page)).toContainText('Fault confirmed · 1/1')
  await expect(timeline(page)).toContainText('assertion passed')
  await expect(timeline(page)).toContainText('Final verdict: PASSED')
  await page.screenshot({ path: testInfo.outputPath('completed-result.png'), fullPage: true, animations: 'disabled' })
  const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  expect(audit.violations.map(({ id }) => id)).toEqual([])
})

test('retains invalid input, renders all fault forms, and supports keyboard step editing', async ({ page }) => {
  await page.goto('/scenarios/new')
  await page.getByRole('button', { name: 'Advanced', exact: true }).click()
  const name = page.getByLabel('Scenario name')
  const endpoint = page.getByLabel('Exact GET endpoint')
  await name.fill('Validation example')
  await endpoint.fill('/data?not-a-path')
  await page.getByLabel('Assertion deadline (ms)').fill('9000')
  await run(page)
  await expect(page.getByRole('alert')).toContainText('Exact endpoint')
  await expect(page.getByRole('alert')).toContainText('Assertion deadline')
  await page.getByRole('link', { name: 'Exact endpoint' }).press('Enter')
  await expect(endpoint).toBeFocused()
  await expect(endpoint).toHaveAttribute('aria-invalid', 'true')
  await expect(name).toHaveValue('Validation example')
  await expect(endpoint).toHaveValue('/data?not-a-path')
  await endpoint.fill('/data')
  await page.getByLabel('Assertion deadline (ms)').fill('100')

  const mode = page.getByLabel('Fault mode')
  await expect(page.getByLabel('HTTP status')).toHaveValue('503')
  await mode.selectOption('responseDelay')
  await page.getByLabel('Hold duration (ms)').fill('99')
  await run(page)
  await expect(page.getByLabel('Hold duration (ms)')).toHaveAttribute('aria-invalid', 'true')
  await mode.selectOption('abort')
  await expect(page.getByText('Chromium reports a transport failure', { exact: false })).toBeVisible()
  await mode.selectOption('override')
  await page.getByLabel('Content type').selectOption('text/plain')
  await page.getByLabel('Override body').fill('Exact synthetic text')
  await page.getByText('Scenario configuration preview', { exact: true }).press('Enter')
  await expect(page.locator('pre')).toContainText('Exact synthetic text')
  await expect(page.locator('pre')).toContainText('text/plain')

  await page.getByRole('button', { name: 'Add step' }).press('Enter')
  const added = page.getByRole('group', { name: /^Step 3 / })
  await added.getByLabel('Step type').selectOption('fill')
  await added.getByLabel('Locator type').selectOption('role')
  await expect(added.getByLabel('Role', { exact: true })).toHaveValue('textbox')
  await added.getByLabel('Exact accessible name').fill('Note')
  await added.getByLabel('Synthetic text').fill('Example')
  await page.getByRole('button', { name: 'Move step 3 up' }).press('Enter')
  await expect(page.getByRole('group', { name: 'Step 2 Synthetic fill' })).toBeVisible()
  await expect(page.getByText('Step 2 Synthetic fill', { exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Remove step 2' }).press('Enter')
  await expect(page.getByRole('group', { name: 'Step 2 Text equals' })).toBeVisible()
  await page.getByLabel('Required assertion').uncheck()
  await run(page)
  await expect(page.getByRole('alert')).toContainText('At least one required assertion is needed.')
  await page.getByLabel('Required assertion').check()
  await page.setViewportSize({ width: 320, height: 800 })
  await expect.poll(() => page.locator('html').evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(320)
})

test('a healthy unmatched request stays inconclusive even when the assertion passes', async ({ page }) => {
  await page.goto('/scenarios/new')
  await page.getByRole('button', { name: 'Advanced', exact: true }).click()
  await page.getByLabel('Exact GET endpoint').fill('/not-matched')
  await page.getByRole('group', { name: 'Step 2 Text equals' }).getByLabel('Step type').selectOption('notVisible')
  // Hidden fixture element is a real passing assertion and not a substitute for fault proof.
  await page.getByLabel('Exact test ID').fill('hidden')
  await run(page)
  await expect(verdict(page, 'INCONCLUSIVE')).toBeVisible({ timeout: 12000 })
  await expect(page.getByTestId('fault-count')).toHaveText('0 / 1')
  await expect(timeline(page)).toContainText('assertion passed')
  await expect(verdict(page, 'PASSED')).toHaveCount(0)
})

test('an unmatched action produces EXECUTION ERROR and preserves skipped assertions', async ({ page }) => {
  await page.goto('/scenarios/new')
  await page.getByLabel('Exact accessible name').fill('No such fixture button')
  await run(page)
  await expect(verdict(page, 'EXECUTION ERROR')).toBeVisible({ timeout: 15000 })
  await expect(page.getByText('An action could not complete before its deadline.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Result summary' })).toContainText('Skipped')
  await page.getByRole('button', { name: 'Screenshot', exact: true }).press('Enter')
  await expect(page.getByText('No screenshot is available for this run.')).toBeVisible()
})

for (const mode of ['abort', 'override'] as const) {
  test(`runs ${mode} from the form and reports its own proof`, async ({ page }) => {
    await page.goto('/scenarios/new')
    await page.getByLabel('Fault mode').selectOption(mode)
    await page.getByLabel('Exact test ID').fill('result')
    if (mode === 'override') {
      await page.getByLabel('Content type').selectOption('text/plain')
      await page.getByLabel('Override body').fill('Exact synthetic text')
    }
    await page.getByLabel('Expected text').fill(mode === 'abort' ? 'transport' : '200:Exact synthetic text')
    await run(page)
    await expect(verdict(page, 'PASSED')).toBeVisible({ timeout: 15000 })
    await expect(page.getByText(mode === 'abort' ? 'transport failure with no HTTP response.' : 'response bytes matched the override.', { exact: false })).toBeVisible()
  })
}

test('cancels a live hold, then replays only after cleanup', async ({ page }, testInfo) => {
  await configureHold(page)
  await page.emulateMedia({ colorScheme: 'dark' })
  await run(page)
  await expect(timeline(page)).toContainText('Fault applied · match 1', { timeout: 12000 })
  await expect(page.getByTestId('fault-count')).toHaveText('0 / 1')
  await page.screenshot({ path: testInfo.outputPath('live-monitor.png'), fullPage: true, animations: 'disabled' })
  await page.getByRole('button', { name: 'Cancel run' }).press('Enter')
  await expect(verdict(page, 'EXECUTION ERROR')).toBeVisible()
  await expect(page.getByText('Cancelled before the terminal result was committed.')).toBeVisible()
  await expect(timeline(page)).toContainText('Cancellation requested · cleaning up')
  await page.getByRole('button', { name: 'Replay revision' }).click()
  await expect(verdict(page, 'FAILED')).toBeVisible({ timeout: 15000 })
  await expect(page.getByTestId('fault-count')).toHaveText('1 / 1')
})

test('disconnects SSE, reconnects without re-execution, and reopens an unmounted monitor', async ({ page }) => {
  await page.addInitScript(() => {
    const nativeFetch = window.fetch.bind(window)
    window.fetch = (input, options) => {
      const signal = options?.signal
      if (typeof input !== 'string' || !input.endsWith('/events') || !signal) return nativeFetch(input, options)
      const dropped = new AbortController()
      window.addEventListener('m4-drop-stream', () => dropped.abort(), { once: true, signal })
      signal.addEventListener('abort', () => { document.documentElement.dataset.monitorReleased = 'true' }, { once: true })
      // Abort a real response body; never substitute any engine or stream bytes.
      return nativeFetch(input, { ...options, signal: AbortSignal.any([signal, dropped.signal]) })
    }
  })
  await configureHold(page)
  let starts = 0
  let subscriptions = 0
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().endsWith('/api/v1/runs')) starts++
    if (request.url().endsWith('/events')) subscriptions++
  })
  await page.getByRole('button', { name: 'Run scenario' }).evaluate(node => {
    const button = node as HTMLButtonElement
    button.click()
    button.click()
  })
  await expect(timeline(page)).toContainText('Fault applied · match 1', { timeout: 12000 })
  const original = page.url()
  await page.evaluate(() => window.dispatchEvent(new Event('m4-drop-stream')))
  await expect.poll(() => subscriptions).toBeGreaterThan(1)
  await page.getByRole('link', { name: 'Test Runs', exact: true }).last().click()
  await expect(page.getByRole('heading', { name: 'Test Runs', exact: true })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-monitor-released', 'true')
  await page.locator(`a[href="${new URL(original).pathname}"]`).click()
  await expect(page).toHaveURL(original)
  await expect(verdict(page, 'FAILED')).toBeVisible({ timeout: 15000 })
  await expect(timeline(page).getByText('Run accepted', { exact: true })).toHaveCount(1)
  expect(starts).toBe(1)
})

test('a missing or expired run link offers recovery without showing a verdict', async ({ page }) => {
  await page.goto('/runs/e42fb703-ce91-4c21-9a6a-9d43eac4a845')
  await expect(page.getByRole('heading', { name: 'Run Details' })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('This run was not found in saved history.')
  await expect(verdict(page, 'PASSED')).toHaveCount(0)
  await page.getByRole('link', { name: 'Back to Test Runs' }).click()
  await expect(page.getByRole('heading', { name: 'Test Runs', exact: true })).toBeVisible()
})

test('an unrelated browser origin cannot bootstrap, mutate, or read events', async ({ page, baseURL }) => {
  const foreign = createServer((_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end('<h1>Unrelated local fixture</h1>') })
  await new Promise<void>(resolve => foreign.listen(0, '127.0.0.1', resolve))
  try {
    const address = foreign.address()
    if (!address || typeof address === 'string') throw new Error('Fixture did not bind.')
    await page.goto('http://127.0.0.1:' + address.port)
    const results = await page.evaluate(async origin => {
      const fakeRun = '/api/v1/runs/e42fb703-ce91-4c21-9a6a-9d43eac4a845'
      const attempts = [
        ['/api/v1/session', {}], [fakeRun + '/events', {}],
        ['/api/v1/runs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }],
        [fakeRun + '/cancel', { method: 'POST', body: '{}' }],
      ] as const
      return Promise.all(attempts.map(([path, init]) => fetch(origin + path, init).then(() => 'readable', () => 'blocked')))
    }, baseURL!)
    expect(results).toEqual(['blocked', 'blocked', 'blocked', 'blocked'])
    // Direct HTTP assertions in the API suite verify 403, not just browser CORS failure.
  } finally {
    await new Promise<void>(resolve => { foreign.close(() => resolve()); foreign.closeAllConnections() })
  }
})
