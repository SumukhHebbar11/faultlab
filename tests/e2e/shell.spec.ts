import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const routes = [
  ['Dashboard', '/', 'Dashboard'],
  ['Scenario Builder', '/scenarios/new', 'Scenario Builder'],
  ['Scenario Library', '/scenarios', 'Scenario Library'],
  ['Test Runs', '/runs', 'Test Runs'],
  ['Evidence Explorer', '/evidence', 'Evidence Explorer'],
  ['Comparison', '/compare', 'Comparison'],
  ['Demo Playground', '/demo', 'Demo Playground'],
  ['Settings', '/settings', 'Settings'],
] as const

const navigation = (page: Page) => page.getByRole('navigation', { name: 'Primary' })

async function expectRoute(page: Page, heading: string) {
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: heading })).toBeVisible()
  await expect(page).toHaveTitle(`${heading} · FaultLab`)
  await expect(page.getByText('Bundled demo only', { exact: true })).toBeVisible()
  await expect(page.locator('input[type=url], iframe')).toHaveCount(0)
  if (heading === 'Settings') {
    await expect(page.getByRole('definition').getByRole('status')).toHaveText('Installed')
    await expect(page.getByRole('button', { name: 'Save preferences' })).toBeEnabled()
  }
}

function watchBrowser(page: Page, baseURL: string) {
  const problems: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text())
  })
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('requestfailed', (request) => problems.push(request.url() + ' ' + request.failure()?.errorText))
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`)
  })
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== baseURL) problems.push('Unexpected origin: ' + request.url())
  })
  return problems
}

test('every primary route navigates and reloads without console or network failures', async ({ page, baseURL }) => {
  const problems = watchBrowser(page, baseURL!)
  await page.goto('/')
  for (const [name, path, heading] of routes) {
    const link = navigation(page).getByRole('link', { name, exact: true })
    if (path !== '/') await link.click()
    await expect(page).toHaveURL(baseURL + path)
    await expectRoute(page, heading)
    await expect(link).toHaveAttribute('aria-current', 'page')
    await expect(navigation(page).locator('[aria-current=page]')).toHaveCount(1)
    await page.reload()
    await expectRoute(page, heading)
  }
  for (const [path, heading] of [
    ['/scenarios/not-a-uuid/edit', 'Scenario Builder'],
    ['/compare?left=one&right=two', 'Comparison'],
    ['/missing', 'Page Not Found'],
  ] as const) {
    await page.goto(path)
    await expectRoute(page, heading)
  }
  expect(problems).toEqual([])
})

test('keyboard skip link and client navigation give focus to the destination', async ({ page }) => {
  await page.goto('/')
  await expectRoute(page, 'Dashboard')
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to content' })
  await expect(skip).toBeFocused()
  await expect(skip).toHaveCSS('outline-style', 'solid')
  await expect(skip).toHaveCSS('outline-width', '2px')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
  const builder = navigation(page).getByRole('link', { name: 'Scenario Builder' })
  await builder.focus()
  await page.keyboard.press('Enter')
  await expectRoute(page, 'Scenario Builder')
  await expect(page.getByRole('main')).toBeFocused()
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByText('Scenario Builder')).toBeVisible()
  await page.goBack()
  await expectRoute(page, 'Dashboard')
})

test('theme starts from the OS and persists an explicit override', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  await expectRoute(page, 'Dashboard')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'Switch to light theme' }).press('Enter')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.reload()
  await expectRoute(page, 'Dashboard')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('loading and a failed route download leave a recoverable shell', async ({ page }) => {
  const requestSeen = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  await page.route('**/feature-pages-*.js', async (route) => {
    requestSeen.resolve()
    await release.promise
    await route.abort()
  })
  await page.goto('/')
  await navigation(page).getByRole('link', { name: 'Scenario Builder' }).click()
  try {
    await requestSeen.promise
    await expect(page.getByRole('status')).toHaveText('Loading page…')
  } finally {
    release.resolve()
  }
  await expectRoute(page, 'Page Unavailable')
  await expect(navigation(page)).toBeVisible()
  await page.getByRole('main').getByRole('link', { name: 'Back to Dashboard' }).click()
  await expectRoute(page, 'Dashboard')
})

test('compact menu supports keyboard dismissal and every route fits 320 CSS px', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expectRoute(page, 'Dashboard')
  const menu = page.getByRole('button', { name: 'Menu' })
  await expect(navigation(page)).toBeHidden()
  await menu.press('Enter')
  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Tab')
  await expect(navigation(page).getByRole('link', { name: 'Dashboard' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await expect(navigation(page)).toBeHidden()
  for (const [name, , heading] of routes) {
    await menu.press('Enter')
    await navigation(page).getByRole('link', { name, exact: true }).press('Enter')
    await expectRoute(page, heading)
    await expect(navigation(page)).toBeHidden()
    await expect(page.getByRole('main')).toBeFocused()
    expect(await page.locator('html').evaluate((root) => root.scrollWidth)).toBeLessThanOrEqual(320)
  }
  await page.goto('/')
  await expectRoute(page, 'Dashboard')
  await page.screenshot({ path: testInfo.outputPath('dashboard-compact.png'), animations: 'disabled', fullPage: true })
  await page.setViewportSize({ width: 768, height: 900 })
  expect(await page.locator('html').evaluate((root) => root.scrollWidth)).toBeLessThanOrEqual(768)
  await page.setViewportSize({ width: 1280, height: 900 })
  await expect(navigation(page)).toBeVisible()
  expect(await page.locator('html').evaluate((root) => root.scrollWidth)).toBeLessThanOrEqual(1280)
})

test('desktop themes meet automated accessibility checks and produce screenshots', async ({ page }, testInfo) => {
  for (const colorScheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto('/')
    await expectRoute(page, 'Dashboard')
    await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme)
    expect(await page.locator('html').evaluate((root) => root.scrollWidth)).toBeLessThanOrEqual(1440)
    await page.screenshot({ path: testInfo.outputPath(`dashboard-${colorScheme}.png`), animations: 'disabled', fullPage: true })
    for (const [, path, heading] of routes) {
      await page.goto(path)
      await expectRoute(page, heading)
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
      expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })), `${colorScheme} ${path}`).toEqual([])
    }
  }
})
