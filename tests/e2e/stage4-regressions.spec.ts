import { expect, test, type Page } from '@playwright/test'

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })
const scenarioName = (page: Page) => page.getByLabel('Scenario name')

test('busy admission keeps the saved contract when the run variant changes', async ({ page, context }, info) => {
  test.setTimeout(45_000)
  const active = await context.newPage()
  await active.goto('/scenarios/new')
  await scenarioName(active).fill('Stage 4 busy holder')
  await active.getByLabel('Fault mode').selectOption('responseDelay')
  await active.getByLabel('Hold duration (ms)').fill('5000')
  await active.getByRole('button', { name: 'Advanced', exact: true }).click()
  await active.getByLabel('Assertion deadline (ms)').fill('8000')
  await active.getByLabel('Expected text').fill('Not rendered by the fixture')

  await page.goto('/scenarios/new')
  await scenarioName(page).fill('Stage 4 immutable retry v1')
  await page.getByRole('button', { name: 'Save scenario', exact: true }).click()
  await expect(heading(page, 'Stage 4 immutable retry v1')).toBeVisible()
  const scenario = page.url()
  await page.getByRole('link', { name: 'Edit scenario' }).click()
  await scenarioName(page).fill('Stage 4 immutable retry v2')

  await active.getByRole('button', { name: 'Run scenario' }).click()
  await expect(active.getByRole('button', { name: 'Cancel run' })).toBeVisible()
  await page.getByRole('button', { name: 'Run scenario' }).click()
  await expect(page.getByRole('alert')).toContainText(/active|progress|busy/i)
  const details = await context.newPage()
  await details.goto(scenario)
  await expect(heading(details, 'Stage 4 immutable retry v2')).toBeVisible()
  await expect(details.getByLabel('Select revision').getByRole('option')).toHaveCount(2)
  const saved = await details.getByTestId('selected-revision').innerText()
  await active.getByRole('button', { name: 'Cancel run' }).click()
  await expect(heading(active, 'EXECUTION ERROR')).toBeVisible()

  await page.getByLabel('Run variant').selectOption('fixed')
  await page.getByRole('button', { name: 'Run scenario' }).click()
  await expect(heading(page, 'PASSED')).toBeVisible({ timeout: 15_000 }).catch(async error => {
    await page.screenshot({ path: info.outputPath('busy-admission-variant.png'), fullPage: true })
    throw error
  })
  await expect(page.getByTestId('revision-id')).toHaveText(saved)
  await details.reload()
  await expect(details.getByLabel('Select revision').getByRole('option')).toHaveCount(2)
})

test('keyboard comparison moves focus to its submitted result', async ({ page }, info) => {
  await page.goto('/scenarios/new')
  await scenarioName(page).fill('Stage 4 comparison focus')
  await page.getByRole('button', { name: 'Run scenario' }).press('Enter')
  await expect(heading(page, 'FAILED')).toBeVisible({ timeout: 15_000 })
  await page.getByRole('link', { name: 'Compare this run' }).press('Enter')
  const baseline = page.getByLabel('Baseline run')
  await expect(baseline).toBeVisible()
  await page.getByLabel('Candidate run').selectOption(await baseline.inputValue())
  await page.getByRole('button', { name: 'Compare runs' }).press('Enter')
  const result = heading(page, 'Comparison inconclusive')
  await expect(result).toBeVisible()
  await expect(page.getByText('Select two distinct runs.')).toBeVisible()
  await expect(result).toBeFocused().catch(async error => {
    await page.screenshot({ path: info.outputPath('comparison-focus.png'), fullPage: true })
    throw error
  })
})

test('comparison explains malformed deep links without labeling partial valid selections invalid', async ({ page }) => {
  await page.goto('/compare?left=not-a-run-id')
  await expect(page.getByRole('alert')).toContainText('Select valid run IDs to compare.')
  const validId = 'e42fb703-ce91-4c21-9a6a-9d43eac4a845'
  await page.goto('/compare?right=' + validId)
  await expect(heading(page, 'Select completed runs')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.goto('/compare?left=' + validId + '&right=bad-id')
  await expect(page.getByRole('alert')).toContainText('Select valid run IDs to compare.')
})
