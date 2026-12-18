import { expect, test } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

async function productionController() {
  const directory = await mkdtemp(join(tmpdir(), 'faultlab-m6-e2e-'))
  const origin = 'http://127.0.0.1:4177'
  let controller: ChildProcess | undefined
  async function stop() {
    if (!controller || controller.exitCode !== null || controller.signalCode !== null) return
    const closed = once(controller, 'close')
    controller.kill()
    await closed
  }
  async function start() {
    controller = spawn(process.execPath, ['dist/apps/local/src/api/main.js', '4177'], {
      env: { ...process.env, FAULTLAB_DATA_DIR: directory }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    })
    await expect.poll(async () => (await fetch(origin).catch(() => null))?.status).toBe(200)
  }
  return { origin, start, stop, close: async () => { await stop(); await rm(directory, { recursive: true, force: true }) } }
}

test('saves, restarts twice and verifies a fix using the original stored revision', async ({ page }, info) => {
  test.setTimeout(60000)
  const { origin, start, stop, close } = await productionController()
  const screenshot = (name: string) => page.screenshot({ path: info.outputPath(name + '.png'), fullPage: true, animations: 'disabled' })
  const audit = async () => {
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
    expect(result.violations.map(v => v.id)).toEqual([])
  }
  try {
    await start()
    await page.goto(origin + '/scenarios/new')
    await page.getByLabel('Scenario name').fill('Service recovery contract')
    await page.getByRole('button', { name: 'Save scenario', exact: true }).press('Enter')
    await expect(page.getByRole('heading', { name: 'Revision history' })).toBeVisible()
    const scenario = page.url()
    await page.getByRole('button', { name: 'Replay revision' }).press('Enter')
    await expect(page.getByRole('heading', { name: 'FAILED', exact: true })).toBeVisible({ timeout: 18000 })
    const baseline = page.url()
    const revision = await page.getByTestId('revision-id').innerText()
    const digest = await page.getByTestId('revision-digest').innerText()

    await stop()
    await start()
    await page.goto(baseline)
    await expect(page.getByRole('heading', { name: 'FAILED', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'View evidence for step 2' }).press('Enter')
    await expect.poll(async () => page.getByRole('img', { name: /Fixture viewport after step 2/ })
      .evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1280)
    await page.getByRole('button', { name: 'Replay revision' }).press('Enter')
    await expect(page.getByRole('heading', { name: 'PASSED', exact: true })).toBeVisible({ timeout: 18000 })
    expect(await page.getByTestId('revision-id').innerText()).toBe(revision)
    expect(await page.getByTestId('revision-digest').innerText()).toBe(digest)
    const candidate = page.url()
    await page.getByRole('link', { name: 'Compare with source run' }).press('Enter')
    await expect(page.getByRole('heading', { name: 'Fix verified for this scenario' })).toBeVisible()
    await page.getByRole('button', { name: 'Save comparison' }).press('Enter')
    await expect(page.getByText('Comparison saved.')).toBeVisible()

    await stop()
    await start()
    await page.goto(origin + '/')
    await expect(page.getByRole('link', { name: 'Verified fix', exact: false })).toBeVisible()
    await expect(page.getByTestId('saved-scenarios')).toHaveText('1')
    await expect(page.getByTestId('verdict-PASSED')).toHaveText('1')
    await expect(page.getByTestId('verdict-FAILED')).toHaveText('1')
    await audit()
    await screenshot('dashboard')
    await page.getByRole('link', { name: 'Verified fix', exact: false }).press('Enter')
    await expect(page.getByRole('heading', { name: 'Fix verified for this scenario' })).toBeVisible()
    await expect(page.getByRole('table', { name: 'Assertion differences' })).toContainText('Failed → Passed')
    await expect.poll(() => page.getByRole('img', { name: /Fixture viewport after step 2/ })
      .evaluateAll(images => images.map(img => (img as HTMLImageElement).naturalWidth))).toEqual([1280, 1280])
    const measured = await page.evaluate(async () => {
      const { token } = await (await fetch('/api/v1/session')).json()
      return (await fetch('/api/v1/compare/export' + location.search, { headers: { 'X-FaultLab-Token': token } })).json()
    })
    console.log('M6 persisted fix', JSON.stringify({ revision, digest, baseline: new URL(baseline).pathname,
      candidate: new URL(candidate).pathname, browser: measured.left.manifest.versions.browser,
      runs: [measured.left, measured.right].map(({ manifest, evidence, cleanup }) => ({
        verdict: manifest.verdict.kind, confirmed: manifest.faultCounts.confirmed, cleanup,
        durationMs: Date.parse(manifest.finishedAt) - Date.parse(manifest.acceptedAt), pngBytes: evidence.screenshot.bytes,
      })) }))

    await page.goto(scenario)
    await page.getByRole('link', { name: 'Edit scenario' }).press('Enter')
    await page.getByLabel('Scenario name').fill('Service recovery contract v2')
    await page.getByRole('button', { name: 'Save new revision' }).press('Enter')
    await expect(page.getByRole('heading', { name: 'Service recovery contract v2' })).toBeVisible()
    await expect(page.getByLabel('Select revision').getByRole('option')).toHaveCount(2)
    await page.getByLabel('Select revision').selectOption(revision)
    await expect(page.getByTestId('selected-revision')).toHaveText(revision)
    await audit()
    await screenshot('revision-history')
    await page.getByRole('button', { name: 'Archive scenario' }).press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Archive scenario?' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('button', { name: 'Archive scenario' })).toBeFocused()
    await page.goto(origin + '/scenarios')
    await expect(page.getByRole('link', { name: 'Service recovery contract v2' })).toBeVisible()
    await expect(page.getByText(`Latest execution used an earlier revision (${revision.slice(0, 8)}).`)).toBeVisible()
    await audit()
    await screenshot('scenario-library')
    await page.goto(origin + '/runs')
    await expect(page.getByRole('link', { name: 'Open evidence' })).toHaveCount(2)
    await audit()
    await screenshot('run-history')
    await page.getByLabel('Verdict', { exact: true }).selectOption('FAILED')
    await expect(page.getByRole('link', { name: 'Open evidence' })).toHaveCount(1)
    await page.goto(scenario)
    await page.getByLabel('Select revision').selectOption(revision)
    await page.getByRole('button', { name: 'Duplicate selected revision' }).press('Enter')
    await expect(page.getByRole('heading', { name: 'Service recovery contract (copy)' })).toBeVisible()
    await page.goto(scenario)
    await page.getByRole('button', { name: 'Archive scenario' }).press('Enter')
    await page.getByRole('dialog').getByRole('button', { name: 'Archive scenario' }).press('Enter')
    await expect(page.getByText('Archived scenario', { exact: true })).toBeVisible()
    await page.goto(origin + '/scenarios')
    await page.getByLabel('Library view').selectOption('true')
    await expect(page.getByRole('link', { name: 'Service recovery contract v2' })).toBeVisible()
  } finally {
    await close()
  }
})

test('recovers an abruptly interrupted browser run without replaying or verifying a fix', async ({ page, request }) => {
  test.setTimeout(45000)
  const { origin, start, stop, close } = await productionController()
  try {
    await start()
    await page.goto(origin + '/scenarios/new')
    await page.getByLabel('Fault mode').selectOption('responseDelay')
    await page.getByLabel('Hold duration (ms)').fill('5000')
    const admission = page.waitForRequest(req => req.method() === 'POST' && req.url().endsWith('/api/v1/runs'))
    await page.getByRole('button', { name: 'Run scenario' }).press('Enter')
    const input = (await admission).postDataJSON()
    await expect(page.getByRole('region', { name: 'Execution timeline' })).toContainText('Fault applied · match 1', { timeout: 15000 })
    const path = new URL(page.url()).pathname
    await stop()
    await start()
    await page.goto(origin + path)
    await expect(page.getByRole('heading', { name: 'EXECUTION ERROR', exact: true })).toBeVisible()
    await expect(page.getByText('The run was interrupted.')).toBeVisible()
    await expect(page.getByTestId('fault-count')).toHaveText('0 / 1')
    const { token } = await (await request.get(origin + '/api/v1/session', { headers: { 'Sec-Fetch-Site': 'same-origin' } })).json()
    const headers = { 'X-FaultLab-Token': token, Origin: origin }
    const retry = await request.post(origin + '/api/v1/runs', { headers, data: input })
    expect(retry.status()).toBe(202)
    expect(await retry.json()).toEqual({ runId: path.split('/').at(-1) })
    const history = await (await request.get(origin + '/api/v1/runs', { headers })).json()
    expect(history.runs).toHaveLength(1)
    await page.getByRole('button', { name: 'Replay revision' }).press('Enter')
    await expect(page.getByRole('heading', { name: 'FAILED', exact: true })).toBeVisible({ timeout: 18000 })
    await page.getByRole('link', { name: 'Compare with source run' }).press('Enter')
    await expect(page.getByRole('heading', { name: 'Comparison inconclusive' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Save comparison' })).toHaveCount(0)
  } finally {
    await close()
  }
})
