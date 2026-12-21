import { expect, test } from '@playwright/test'

test('bounded run lists point to paged history and a first comparison has a starting point', async ({ page }) => {
  for (const path of ['/evidence', '/compare']) {
    await page.goto(path)
    const note = page.getByText(/latest 1,000/)
    await expect(note.getByRole('link')).toHaveAttribute('href', '/runs')
  }
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Quick Tour' }).click()
  await dialog.getByRole('button', { name: 'Start', exact: true }).click()
  for (let i = 1; i < 6; i++) await dialog.getByRole('button', { name: 'Next' }).click()
  await expect(dialog).toContainText('Load HTTP 503 template')
})

test('Basic example switches offer compatible starters without discarding edits silently', async ({ page }) => {
  await page.goto('/scenarios/new')
  const example = page.getByLabel('Bundled example')
  const action = page.getByLabel('Exact accessible name').first()
  const run = page.getByRole('button', { name: 'Run scenario' })
  await action.fill('Custom button')
  for (const [path, name, mode] of [
    ['/catalogue', 'Load products', 'httpError'],
    ['/profile', 'Load profile', 'override'],
    ['/analytics', 'Load analytics', 'responseDelay'],
    ['/', 'Load', 'httpError'],
  ] as const) {
    await example.selectOption(path)
    await expect(run).toBeDisabled()
    if (path === '/catalogue') await expect(action).toHaveValue('Custom button')
    await page.getByRole('button', { name: 'Load starter' }).click()
    await expect(action).toHaveValue(name)
    await expect(page.getByLabel('Fault mode')).toHaveValue(mode)
    await expect(run).toBeEnabled()
  }
  await action.fill('Custom button')
  await example.selectOption('/profile')
  await page.getByRole('button', { name: 'Keep my settings' }).click()
  await expect(action).toHaveValue('Custom button')
  await expect(page.getByLabel('Fault mode')).toHaveValue('httpError')
  await expect(page.getByLabel('Review and run')).toContainText('GET /api/profile')
})

test('hold and project ID errors explain how to repair the input', async ({ page }) => {
  await page.goto('/scenarios/new?template=analytics-delay')
  await page.getByLabel('Hold duration').fill('99')
  await page.getByRole('button', { name: 'Run scenario' }).click()
  await expect(page.getByLabel('Hold duration')).toHaveAccessibleDescription(/100 to 5,000/)
  await page.goto('/local-applications')
  await page.getByLabel('Project ID').fill('Bad ID')
  await page.getByRole('button', { name: 'Export scenario JSON' }).click()
  await expect(page.getByLabel('Project ID')).toHaveAccessibleDescription(/synthetic-stock/)
})
