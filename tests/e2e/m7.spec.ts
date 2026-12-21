import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { productionController } from '../fixtures/controller.ts'
import { runReportSchema, sessionSchema } from '../../packages/contracts/src/api.ts'
import { executionDuration } from '../../packages/contracts/src/run.ts'

async function evidence(page: Page) {
  const raw = await page.evaluate(async () => {
    const session = await fetch('/api/v1/session')
    return session.json()
  })
  const { token } = sessionSchema.parse(raw)
  const { origin, pathname } = new URL(page.url())
  const result = await page.request.get(origin + '/api/v1' + pathname + '/evidence', {
    headers: { 'X-FaultLab-Token': token },
  })
  expect(result.ok()).toBe(true)
  return runReportSchema.parse(await result.json())
}

test('keyboard-guided broken-to-fixed workflow and evidence survive restart', async ({ page }, info) => {
  test.setTimeout(90000)
  const { origin, start, stop, close } = await productionController()
  const screenshot = (name: string) => page.screenshot({ path: info.outputPath(name + '.png'), fullPage: true, animations: 'disabled' })
  const audit = async () => {
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([])
  }
  try {
    await start()
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto(origin)
    await page.getByRole('dialog').getByRole('button', { name: 'Explore independently' }).press('Enter')
    await expect(page.getByTestId('saved-scenarios')).toHaveText('0')
    await screenshot('dashboard')
    await page.getByRole('link', { name: 'Start guided demo' }).press('Enter')
    await expect(page.getByRole('heading', { name: 'Demo Playground' })).toBeVisible()
    await page.setViewportSize({ width: 320, height: 800 })
    await page.getByRole('radio', { name: /Product catalogue/ }).press('ArrowRight')
    await expect(page.getByRole('radio', { name: /User profile/ })).toBeChecked()
    await expect(page.getByRole('link', { name: 'Load Response override template' })).toBeVisible()
    await page.getByRole('radio', { name: /User profile/ }).press('ArrowRight')
    await expect(page.getByRole('link', { name: 'Load Response delay template' })).toBeVisible()
    await page.getByRole('radio', { name: /Analytics dashboard/ }).press('ArrowRight')
    await expect(page.getByRole('radio', { name: /Product catalogue/ })).toBeChecked()
    await page.getByText('Inspect broken implementation', { exact: true }).press('Enter')
    await expect(page.getByText('The loading state never clears after a 503.', { exact: true })).toBeVisible()
    await expect.poll(() => page.locator('html').evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(320)
    await audit()
    await page.setViewportSize({ width: 1440, height: 960 })
    await screenshot('demo-playground')
    await page.getByRole('link', { name: 'Load HTTP 503 template' }).press('Enter')
    await expect(page.getByLabel('Bundled example')).toHaveValue('/catalogue')
    await page.getByRole('button', { name: 'Advanced', exact: true }).click()
    await expect(page.getByLabel('Exact GET endpoint')).toHaveValue('/api/catalogue')
    await page.getByRole('button', { name: 'Basic', exact: true }).click()
    await expect(page.getByLabel('Run variant')).toHaveValue('broken')
    await audit()
    await screenshot('scenario-builder')
    await page.getByRole('button', { name: 'Run scenario' }).press('Enter')
    await expect(page.getByRole('heading', { name: 'FAILED', exact: true })).toBeVisible({ timeout: 18000 })
    await expect(page.getByTestId('fault-count')).toHaveText('1 / 1')
    const baseline = page.url()
    await page.getByRole('link', { name: 'Inspect evidence' }).press('Enter')
    await expect(page.getByRole('table', { name: 'Assertion outcomes' })).toContainText('Loading…')
    await page.getByRole('button', { name: 'Network', exact: true }).press('Enter')
    await expect(page.getByRole('table', { name: 'Network requests' })).toContainText('HTTP 503')
    await page.getByRole('button', { name: 'Assertions', exact: true }).press('Enter')
    await page.getByRole('button', { name: 'View evidence for step 2' }).press('Enter')
    const image = page.getByRole('img', { name: /Fixture viewport after step 2/ })
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1280)
    await audit()
    await page.getByRole('region', { name: 'Evidence Explorer', exact: true }).screenshot({ path: info.outputPath('evidence-explorer.png') })
    const broken = await evidence(page)
    expect(broken.run.manifest.versions.runner).toBe('m7-temporal')
    expect(broken.evidence.faults[0]).toMatchObject({ kind: 'httpError', status: 503 })

    await stop()
    await start()
    await page.goto(baseline)
    await expect(page.getByRole('heading', { name: 'FAILED', exact: true })).toBeVisible()
    expect((await evidence(page)).evidence.screenshot).toEqual(broken.evidence.screenshot)
    await expect(page.getByLabel('Replay variant')).toHaveValue('fixed')
    await page.getByRole('button', { name: 'Replay revision' }).press('Enter')
    await expect(page.getByRole('heading', { name: 'PASSED', exact: true })).toBeVisible({ timeout: 18000 })
    await expect(page.getByTestId('fault-count')).toHaveText('1 / 1')
    const fixed = await evidence(page)
    const { revisionId, revisionDigest } = broken.run.manifest
    expect(fixed.run.manifest).toMatchObject({ revisionId, revisionDigest })
    expect(fixed.evidence.faults[0]).toMatchObject({ kind: 'httpError', status: 503 })
    await page.getByRole('link', { name: 'Compare with source run' }).press('Enter')
    await expect(page.getByRole('heading', { name: 'Fix verified for this scenario' })).toBeVisible()
    await expect(page.getByRole('table', { name: 'Assertion differences' })).toContainText('Failed → Passed')
    const images = page.getByRole('img', { name: /Fixture viewport after step/ })
    await expect.poll(() => images.evaluateAll(nodes => nodes.map(node => (node as HTMLImageElement).naturalWidth))).toEqual([1280, 1280])
    await page.getByRole('button', { name: 'Save comparison' }).press('Enter')
    await expect(page.getByText('Comparison saved.')).toBeVisible()
    await page.getByRole('button', { name: 'Help', exact: true }).click()
    const tour = page.getByRole('dialog')
    await tour.getByRole('button', { name: 'Detailed Tour' }).click()
    await tour.getByLabel('Chapter', { exact: true }).selectOption('7')
    await tour.getByRole('button', { name: 'Skip' }).click()
    await expect(page.getByText('Comparison saved.')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Fix verified for this scenario' })).toBeVisible()
    await audit()
    await screenshot('comparison')
    const comparison = page.url()
    await stop()
    await start()
    await page.goto(comparison)
    await expect(page.getByRole('heading', { name: 'Fix verified for this scenario' })).toBeVisible()
    await expect.poll(() => images.evaluateAll(nodes => nodes.map(node => (node as HTMLImageElement).naturalWidth))).toEqual([1280, 1280])
    await page.goto(origin)
    await expect(page.getByTestId('saved-scenarios')).toHaveText('1')
    await expect(page.getByRole('link', { name: /Verified fix/ })).toBeVisible()
    await writeFile(info.outputPath('guided-results.json'), JSON.stringify({ revisionId, revisionDigest,
      browser: fixed.run.manifest.versions.browser, runs: [broken, fixed].map(({ run, evidence }) => ({
        id: run.manifest.runId, variant: run.manifest.target.variant, counts: run.manifest.faultCounts,
        verdict: run.manifest.phase === 'finished' && run.manifest.verdict.kind, durationMs: executionDuration(run.manifest),
        cleanup: run.cleanup, screenshot: evidence.screenshot?.bytes,
      })) }, null, 2))
  } finally {
    await close()
  }
})
