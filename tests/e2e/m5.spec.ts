import { expect, test } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'

test('inspects actual evidence and compares the exact revision in both directions', async ({ page }, info) => {
  await page.goto('/scenarios/new')
  await page.getByRole('button', { name: 'Run scenario' }).click()
  await expect(page.getByRole('heading', { name: 'FAILED', exact: true })).toBeVisible({ timeout: 18000 })
  const baseline = new URL(page.url()).pathname.split('/').at(-1)!
  await page.getByRole('button', { name: 'View evidence for step 2' }).press('Enter')
  await expect(page.getByRole('region', { name: 'Screenshot checkpoint' })).toBeFocused()
  const screenshot = page.getByRole('img', { name: /Fixture viewport after step 2/ })
  await expect.poll(() => screenshot.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1280)
  // Verify a mask is actually present in Chromium's decoded PNG, not only in metadata.
  const masked = await screenshot.evaluate((img: HTMLImageElement) => {
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const context = canvas.getContext('2d')!
    context.drawImage(img, 0, 0)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
    let count = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] === 55 && pixels[i + 1] === 65 && pixels[i + 2] === 81) count++
    }
    return count
  })
  expect(masked).toBeGreaterThan(500)
  await page.screenshot({ path: info.outputPath('assertion-screenshot.png'), fullPage: true, animations: 'disabled' })
  await page.getByRole('button', { name: 'Back to assertions' }).press('Enter')
  await expect(page.getByRole('button', { name: 'View evidence for step 2' })).toBeFocused()
  await page.getByRole('button', { name: 'Network', exact: true }).press('Enter')
  await expect(page.getByRole('table', { name: 'Network requests' })).toContainText('HTTP 503')
  await page.getByLabel('Search evidence').fill('not a real network record')
  await expect(page.getByText('No records match your filters.')).toBeVisible()
  await page.getByLabel('Search evidence').clear()
  await page.getByRole('button', { name: 'Console', exact: true }).press('Enter')
  await expect(page.getByRole('table', { name: 'Browser console and errors' })).toContainText('Fixture received an HTTP error.')
  await page.getByRole('button', { name: 'Assertions', exact: true }).press('Enter')
  const explorerAudit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  expect(explorerAudit.violations.map(({ id }) => id)).toEqual([])
  await page.getByRole('heading', { name: 'Evidence Explorer' }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('evidence-explorer.png'), fullPage: true, animations: 'disabled' })

  await page.getByLabel('Replay variant').selectOption('fixed')
  await page.getByRole('button', { name: 'Replay revision' }).click()
  await expect(page.getByRole('heading', { name: 'PASSED', exact: true })).toBeVisible({ timeout: 18000 })
  const candidate = new URL(page.url()).pathname.split('/').at(-1)!
  await page.getByRole('link', { name: 'Compare with source run' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Fix verified for this scenario' })).toBeVisible()
  await expect(page.getByRole('table', { name: 'Assertion differences' })).toContainText('Failed → Passed')
  const images = page.getByRole('img', { name: /Fixture viewport after step 2/ })
  await expect.poll(() => images.evaluateAll(imgs => imgs.map(img => (img as HTMLImageElement).naturalWidth))).toEqual([1280, 1280])
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export comparison JSON' }).press('Enter')
  const file = await download
  expect(file.suggestedFilename()).toBe('faultlab-comparison.json')
  const exported = JSON.parse(await readFile(await file.path(), 'utf8'))
  expect(exported.result.outcome).toBe('fixVerified')
  expect(exported.left.manifest.revisionId).toBe(exported.right.manifest.revisionId)
  expect(exported.left.manifest.revisionDigest).toBe(exported.right.manifest.revisionDigest)
  console.log('M5 fixture demonstration', JSON.stringify({
    browser: exported.right.manifest.versions.browser,
    runs: [exported.left, exported.right].map(({ manifest, evidence, cleanup }) => ({
      variant: manifest.target.variant, verdict: manifest.verdict.kind, counts: manifest.faultCounts, cleanup,
      elapsedMs: Date.parse(manifest.finishedAt) - Date.parse(manifest.acceptedAt),
      screenshotBytes: evidence.screenshot.bytes, captureMs: evidence.screenshot.finishedAt - evidence.screenshot.startedAt,
    })),
  }))
  await page.screenshot({ path: info.outputPath('comparison.png'), fullPage: true, animations: 'disabled' })
  for (const colorScheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme })
    const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
    expect(audit.violations.map(({ id }) => id)).toEqual([])
  }
  await page.setViewportSize({ width: 320, height: 800 })
  await expect.poll(() => page.locator('html').evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(320)
  await page.goto(`/compare?left=${candidate}&right=${baseline}`)
  await expect(page.getByRole('heading', { name: 'Regression observed' })).toBeVisible()
})

test('shows actual truncated console evidence without giving a passing verdict', async ({ page }) => {
  await page.goto('/scenarios/new')
  await page.getByLabel('Exact accessible name').fill('Emit warning burst')
  await page.getByRole('button', { name: 'Run scenario' }).click()
  await expect(page.getByRole('heading', { name: 'INCONCLUSIVE', exact: true })).toBeVisible({ timeout: 18000 })
  await page.getByRole('button', { name: 'Console', exact: true }).press('Enter')
  await expect(page.getByText('Console evidence was truncated at 100 records.')).toBeVisible()
  await expect(page.getByRole('table', { name: 'Browser console and errors' }).locator('tbody tr')).toHaveCount(100)
  await page.getByLabel('Filter console').selectOption('pageError')
  await expect(page.getByText('No records match your filters.')).toBeVisible()
})
