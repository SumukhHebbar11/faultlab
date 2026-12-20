import { expect, test } from '@playwright/test'
import { productionController } from '../fixtures/controller.ts'

test('a malformed run route cannot display a pass from a valid prefix', async ({ page }) => {
  await page.goto('/scenarios/new')
  await page.getByLabel('Run variant').selectOption('fixed')
  await page.getByRole('button', { name: 'Run scenario' }).click()
  const pass = page.getByRole('heading', { name: 'PASSED', exact: true })
  await expect(pass).toBeVisible({ timeout: 15000 })
  const url = page.url()
  const reads: string[] = []
  page.on('request', request => {
    if (request.url().includes('/api/v1/runs/')) reads.push(request.url())
  })
  for (const suffix of ['%23invalid', '%3F', '%2Fextra']) {
    await page.goto(url + suffix)
    await expect(page.getByRole('alert')).toHaveText('Invalid run ID.')
    await expect(pass).toHaveCount(0)
  }
  expect(reads).toEqual([])
})

test('leaving Scenario Details detaches the duplicate request after the copy commits', async ({ page }) => {
  await page.goto('/scenarios/new')
  await page.getByRole('button', { name: 'Save scenario' }).click()
  const ready = Promise.withResolvers<number>()
  const release = Promise.withResolvers<void>()
  await page.route('**/duplicate', async route => {
    const response = await route.fetch({ maxRedirects: 0 })
    ready.resolve(response.status())
    await release.promise
    await route.fulfill({ response })
  })
  const detached = page.waitForEvent('requestfailed', {
    predicate: request => request.url().endsWith('/duplicate'), timeout: 8000,
  })
  try {
    await page.getByRole('button', { name: 'Duplicate selected revision' }).click()
    expect(await ready.promise).toBe(201)
    await page.getByRole('navigation', { name: 'Primary' }).getByText('Dashboard').click()
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible()
    await detached
  } finally { release.resolve() }
  await expect(page).toHaveURL('/')
})

test('Settings reports shell presence, not launch success, and handles a failed check', async ({ page }, info) => {
  await page.goto('/settings')
  await expect(page.getByRole('definition').getByRole('status')).toHaveText('Installed')
  await expect(page.getByText('Not verified', { exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('settings.png'), fullPage: true })
  await page.route('**/api/v1/capabilities', route => route.abort())
  await page.reload()
  await expect(page.getByText('Installation status unavailable')).toBeVisible()
  await expect(page.getByText('Installed', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Save preferences' })).toBeEnabled()
})

test('an empty controller browser cache cannot silently fall back to a user installation', async ({ page }) => {
  const app = await productionController({ emptyBrowserCache: true })
  try {
    await app.start()
    await page.goto(app.origin + '/scenarios/new')
    await page.getByRole('dialog').getByRole('button', { name: 'Explore independently' }).click()
    await page.getByRole('button', { name: 'Run scenario' }).click()
    await expect(page.getByRole('heading', { name: 'EXECUTION ERROR', exact: true })).toBeVisible({ timeout: 12000 })
    await expect(page.getByText('Chromium or the bundled fixture could not be prepared.')).toBeVisible()
    await expect(page.getByText('Worker and browser cleanup verified.')).toBeVisible()
    await page.goto(app.origin + '/settings')
    await expect(page.getByText('Not installed', { exact: true })).toBeVisible()
  } finally { await app.close() }
})
