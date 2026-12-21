import { expect, test, type Page } from '@playwright/test'

function controls(page: Page) {
  const dialog = page.getByRole('dialog')
  const button = (name: string) => dialog.getByRole('button', { name, exact: true })
  const help = page.getByRole('button', { name: 'Help', exact: true })
  const chapter = dialog.getByRole('combobox', { name: 'Chapter', exact: true })
  const writes: string[] = []
  page.on('request', request => {
    if (request.method() !== 'GET' && new URL(request.url()).pathname.startsWith('/api/')) writes.push(request.method())
  })
  return {
    button, chapter, help,
    async detailed() {
      await help.press('Enter')
      await button('Detailed Tour').press('Enter')
      await expect(chapter).toHaveValue('0')
    },
    async returned() {
      await expect(dialog).toBeHidden()
      await expect(help).toBeFocused()
      expect(writes).toEqual([])
    },
  }
}

test('audit: full Detailed tour returns to the unsaved Advanced local draft', async ({ page }) => {
  await page.goto('/local-applications')
  const tour = controls(page)
  await page.getByLabel('Project ID').fill('audit-unsaved')
  await page.getByRole('button', { name: 'Advanced', exact: true }).click()
  await page.getByLabel('Expected fault count').fill('4')
  await tour.detailed()
  for (let i = 1; i < 13; i++) await tour.button('Next').click()
  await tour.button('Finish').click()
  await tour.returned()
  await expect(page.getByLabel('Project ID')).toHaveValue('audit-unsaved')
  await expect(page.getByLabel('Expected fault count')).toHaveValue('4')
  await tour.detailed()
  await tour.chapter.selectOption('11')
  await page.keyboard.press('Escape')
  await tour.returned()
  await expect(page.getByLabel('Expected fault count')).toHaveValue('4')
  await tour.help.click()
  await tour.button('Explore independently').click()
  await tour.returned()
  await expect(page.getByLabel('Project ID')).toHaveValue('audit-unsaved')
})

test('audit: same-template return after chapter jump, Skip, Back and Escape', async ({ page }) => {
  await page.goto('/scenarios/new?template=catalogue-503')
  const tour = controls(page)
  await page.getByLabel('Scenario name').fill('Keep this catalogue draft')
  for (const exit of ['Skip', 'Escape', 'Back']) {
    await tour.detailed()
    await tour.chapter.selectOption('1')
    await expect(page).toHaveURL('/scenarios/new?template=catalogue-503')
    if (exit === 'Skip') await tour.button('Skip').click()
    if (exit === 'Escape') await page.keyboard.press('Escape')
    if (exit === 'Back') await page.goBack()
    await tour.returned()
    await expect(page.getByLabel('Scenario name')).toHaveValue('Keep this catalogue draft')
    await expect(page.getByRole('button', { name: 'Basic', exact: true })).toHaveAttribute('aria-pressed', 'true')
  }
})

test('audit: TicketDesk imports, comparison and draft survive local exits and restart on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/local-applications')
  const tour = controls(page)
  await page.getByLabel('Open scenario JSON').setInputFiles('evidence/v0.2.0-m5-ticketdesk/td-001-scenario.json')
  await expect(page.getByText('Scenario revision opened.')).toBeVisible()
  for (const variant of ['broken', 'fixed']) {
    await page.getByLabel('Import ' + variant + ' result JSON').setInputFiles('evidence/v0.2.0-ticketdesk-replay/' + variant + '.json')
    await expect(page.locator('#' + variant + '-portable-report')).toBeVisible()
  }
  const table = page.getByRole('table', { name: 'Step comparison' })
  const before = await table.innerText()
  await expect(page.getByText(/Historical reports cannot verify/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Reported FAILED → PASSED' })).toHaveCount(0)
  const check = async () => {
    await tour.returned()
    await expect(table).toBeVisible()
    expect(await table.innerText()).toEqual(before)
    await expect(page.getByText('1/1 confirmed', { exact: true })).toHaveCount(2)
    await expect(page.getByLabel('Project ID')).toHaveValue('audit-unsaved')
  }
  await page.getByLabel('Project ID').fill('audit-unsaved')
  await tour.help.click()
  await page.goBack()
  await check()
  await tour.detailed()
  await tour.chapter.selectOption('12')
  await tour.button('Finish').press('Enter')
  await check()
  await tour.detailed()
  await tour.chapter.selectOption('11')
  await tour.button('Back').click()
  await tour.button('Restart').click()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Escape')
  await check()
  for (const local of [true, false]) {
    await tour.help.click()
    await tour.button('Quick Tour').click()
    if (local) await page.getByRole('radio', { name: /trusted local application/ }).check()
    await tour.button('Start').click()
    for (let i = 1; i < 6; i++) await tour.button('Next').click()
    await tour.button('Finish').click()
    await check()
  }
})

test('audit: precondition warning, inconclusive evidence and unsent comparison choices', async ({ page }) => {
  await page.goto('/scenarios/new?template=catalogue-503')
  await page.getByRole('button', { name: 'Remove step 3' }).click()
  await page.getByLabel('Step type').nth(1).selectOption('notVisible')
  await page.getByLabel('Exact test ID').fill('nonexistent-spinner')
  await page.getByRole('button', { name: 'Move step 2 up' }).click()
  await expect(page.getByText('Check the result after the action.')).toBeVisible()
  await page.getByRole('button', { name: 'Run scenario' }).click()
  await expect(page.getByRole('heading', { name: 'INCONCLUSIVE' })).toBeVisible({ timeout: 18000 })
  await expect(page.getByText(/Fault confirmed, but no required/)).toBeVisible()
  await expect(page.getByRole('table', { name: 'Assertion outcomes' })).toContainText('Precondition')
  const id = new URL(page.url()).pathname.split('/').at(-1)!
  await page.goto('/compare')
  await page.getByLabel('Candidate run').selectOption(id)
  const tour = controls(page)
  await tour.detailed()
  await tour.chapter.selectOption('7')
  await tour.button('Skip').click()
  await tour.returned()
  await expect(page.getByLabel('Candidate run')).toHaveValue(id)
  await page.goto('/runs')
  await page.getByRole('button', { name: 'Use as baseline' }).first().click()
  await tour.detailed()
  await page.keyboard.press('Escape')
  await tour.returned()
  await expect(page.getByRole('button', { name: 'Use as baseline' }).first()).toHaveAttribute('aria-pressed', 'true')
})
