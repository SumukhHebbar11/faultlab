import { execFile } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { executionIdentity } from '../../packages/contracts/src/portable-result.ts'

const run = promisify(execFile)

async function exportScenario(page: Page, info: TestInfo, name: string) {
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export scenario JSON' }).press('Enter')
  const download = await downloaded
  const path = info.outputPath(name + '.json')
  await download.saveAs(path)
  return path
}

async function replay(variant: 'broken' | 'fixed', path: string, expectedExit: number) {
  const executed = await run(process.execPath, ['examples/adapter-stock/run.ts', variant, path], { windowsHide: true })
    .then(({ stdout }) => ({ stdout, code: 0 }), error => {
      if (typeof error.code !== 'number' || !error.stdout) throw error
      return { stdout: error.stdout as string, code: error.code }
    })
  expect(executed.code).toBe(expectedExit)
  return executed.stdout
}

async function importJson(page: Page, label: string, wire: string) {
  await page.getByLabel(label, { exact: true }).setInputFiles({
    name: 'report.json', mimeType: 'application/json', buffer: Buffer.from(wire),
  })
}

test('keyboard export, real developer execution and unverified Broken/Fixed comparison', async ({ page }, info) => {
  test.setTimeout(90_000)
  const controllerRequests: string[] = []
  await page.goto('/')
  await page.getByRole('link', { name: 'Local Applications', exact: true }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Local Applications', exact: true })).toBeVisible()
  await expect(page.getByRole('main')).toBeFocused()
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/')) controllerRequests.push(request.method())
  })
  await expect(page.getByText('Not authenticated evidence.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Run scenario' })).toHaveCount(0)
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'adapter instructions' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Basic', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Advanced', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('Project ID')).toBeFocused()
  await page.getByRole('button', { name: 'Add step' }).press('Enter')
  await expect(page.getByText('Step 5', { exact: false }).filter({ hasText: 'Visible' })).toBeFocused()
  await page.getByRole('button', { name: 'Remove step 5' }).press('Enter')
  await expect(page.getByText('Step 4', { exact: false }).filter({ hasText: 'Text equals' })).toBeFocused()
  await page.getByLabel('GET endpoint').fill('https://example.invalid/api')
  await page.getByRole('button', { name: 'Export scenario JSON' }).press('Enter')
  await expect(page.getByRole('alert')).toContainText('canonical rooted path')
  await page.getByLabel('GET endpoint').fill('/api/stock')
  const path = await exportScenario(page, info, 'stock-export')
  const unchanged = await exportScenario(page, info, 'stock-export-again')
  expect(await readFile(unchanged, 'utf8')).toBe(await readFile(path, 'utf8'))
  await page.getByText('Try the stock example', { exact: true }).press('Enter')
  await expect(page.getByText('node examples/adapter-stock/run.ts broken', { exact: false })).toBeVisible()
  const broken = await replay('broken', path, 1)
  const fixed = await replay('fixed', path, 0)
  await writeFile(info.outputPath('broken-result.json'), broken)
  await writeFile(info.outputPath('fixed-result.json'), fixed)

  // Reopen from the original file, without access to state from the export tab.
  await page.reload()
  const chooser = page.waitForEvent('filechooser')
  await page.getByLabel('Open scenario JSON').press('Enter')
  await (await chooser).setFiles(path)
  await expect(page.getByText('Scenario revision opened.')).toBeVisible()
  await importJson(page, 'Import Broken result JSON', broken)
  await importJson(page, 'Import Fixed result JSON', fixed)
  await expect(page.getByRole('heading', { name: 'Reported FAILED → PASSED' })).toBeVisible()
  await expect(page.getByText('1/1 confirmed', { exact: true })).toHaveCount(2)
  await expect(page.getByText('Completed HTTP 503', { exact: false })).toHaveCount(2)
  await expect(page.getByRole('table', { name: 'Step comparison' }).getByRole('row').last()).toContainText('Failed')
  await expect(page.getByRole('table', { name: 'Step comparison' }).getByRole('row').last()).toContainText('Passed')
  const accessibility = await new AxeBuilder({ page }).include('main').analyze()
  expect(accessibility.violations).toEqual([])
  await page.setViewportSize({ width: 320, height: 900 })
  expect(await page.locator('html').evaluate(element => element.scrollWidth)).toBe(320)
  await expect(page.getByRole('region', { name: 'Step comparison table scroll area' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('local-application-comparison.png'), fullPage: true })
  await page.getByLabel('Project ID').fill('unsaved-stock-draft')
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  const tour = page.getByRole('dialog')
  await tour.getByRole('button', { name: 'Detailed Tour' }).click()
  await expect(tour.getByRole('heading')).toHaveText('What FaultLab tests')
  await tour.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page).toHaveURL('/local-applications')
  await expect(page.getByLabel('Project ID')).toHaveValue('unsaved-stock-draft')
  await expect(page.getByRole('heading', { name: 'Reported FAILED → PASSED' })).toBeVisible()
  await page.getByLabel('Project ID').fill('synthetic-stock')
  const report = JSON.parse(fixed)
  report.execution.supporting = ['a'.repeat(64)]
  await importJson(page, 'Import Fixed result JSON', JSON.stringify(report))
  await expect(page.getByRole('alert')).toContainText('execution identity')
  report.executionDigest = await executionIdentity(report.identity.projectId, report.mode, report.execution)
  await importJson(page, 'Import Fixed result JSON', JSON.stringify(report))
  await expect(page.getByText('The execution configurations differ.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Reported FAILED → PASSED' })).toHaveCount(0)
  delete report.execution
  delete report.executionDigest
  report.schemaVersion = 1
  for (const row of report.steps) delete row.sampleAt
  await importJson(page, 'Import Fixed result JSON', JSON.stringify(report))
  await expect(page.getByText('Legacy reports lack execution identity.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Reported FAILED → PASSED' })).toHaveCount(0)
  expect(controllerRequests).toEqual([])
  console.log(JSON.stringify({
    visualReplay: [JSON.parse(broken), JSON.parse(fixed)].map(report => ({
      identity: report.identity, browser: report.browser, buildDigest: report.buildDigest, verdict: report.verdict,
      counts: report.faultCounts, status: report.faults[0]?.status, assertion: report.steps.at(-1)?.outcome, cleanup: report.cleanup,
    })), accessibilityViolations: accessibility.violations.length,
  }))
})

test('rejects malformed, oversized, mismatched and tampered files; missing fault stays inconclusive', async ({ page }, info) => {
  test.setTimeout(75_000)
  await page.goto('/local-applications')
  await importJson(page, 'Open scenario JSON', '{')
  await expect(page.getByRole('alert')).toContainText('expected bounded UTF-8 JSON')
  const initial = await exportScenario(page, info, 'first-revision')
  const fixed = await replay('fixed', initial, 0)
  await importJson(page, 'Import Fixed result JSON', ' '.repeat(65537))
  await expect(page.getByRole('alert')).toContainText('64 KiB')
  const report = JSON.parse(fixed)
  await importJson(page, 'Import Fixed result JSON', JSON.stringify({ ...report, html: '<script>bad()</script>' }))
  await expect(page.getByRole('alert')).toContainText('unsupported version or schema')
  await importJson(page, 'Import Fixed result JSON', JSON.stringify({
    ...report, faultCounts: { ...report.faultCounts, confirmed: 0 },
  }))
  await expect(page.getByRole('alert')).toContainText('observations and outcome do not agree')
  await expect(page.getByRole('heading', { name: 'PASSED', exact: true })).toHaveCount(0)
  await importJson(page, 'Import Fixed result JSON', fixed)
  await expect(page.getByRole('heading', { name: 'PASSED', exact: true })).toBeVisible()

  await page.getByLabel('GET endpoint').fill('/not-requested')
  await page.getByLabel('Expected text', { exact: true }).fill('In stock')
  const changed = await exportScenario(page, info, 'missing-fault-revision')
  expect(JSON.parse(await readFile(changed, 'utf8')).revisionId).not.toBe(report.identity.revisionId)
  expect(JSON.parse(await readFile(changed, 'utf8')).scenarioId).toBe(report.identity.scenarioId)
  await expect(page.getByRole('heading', { name: 'PASSED', exact: true })).toHaveCount(0)
  await importJson(page, 'Import Broken result JSON', fixed)
  await expect(page.getByRole('alert')).toContainText('identity does not match')
  const missing = await replay('fixed', changed, 2)
  await importJson(page, 'Import Fixed result JSON', missing)
  await expect(page.getByRole('heading', { name: 'INCONCLUSIVE', exact: true })).toBeVisible()
  await expect(page.getByText('0/1 confirmed', { exact: true })).toBeVisible()
  await expect(page.getByRole('table', { name: 'Step comparison' }).getByRole('row').last()).toContainText('Passed')
  await expect(page.getByRole('heading', { name: 'Reported FAILED → PASSED' })).toHaveCount(0)
  const missingReport = JSON.parse(missing)
  console.log(JSON.stringify({ visualMissing: {
    revision: missingReport.identity.revisionId, verdict: missingReport.verdict, counts: missingReport.faultCounts,
    assertion: missingReport.steps.at(-1)?.outcome, cleanup: missingReport.cleanup,
  } }))
})
