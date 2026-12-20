// Validate the reviewed files through the built Local Applications UI.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { chromium, expect } from '@playwright/test'
import { listen } from '../../dist/apps/local/src/api/server.js'

const file = name => fileURLToPath(new URL(name, import.meta.url))
const server = await listen(0, resolve('.faultlab-scratch/ticketdesk-replay-store'))
try {
  const browser = await chromium.launch({ chromiumSandbox: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1050 }, serviceWorkers: 'block',
      storageState: { cookies: [], origins: [{ origin: server.origin, localStorage: [{ name: 'faultlab.tour.v1', value: 'finished' }] }] } })
    await page.goto(server.origin + '/local-applications')
    const open = (label, name) => page.getByLabel(label, { exact: true }).setInputFiles(file(name))
    const calls = []
    page.on('request', request => {
      if (new URL(request.url()).pathname.startsWith('/api/')) calls.push(request.method())
    })
    await open('Open scenario JSON', '../v0.2.0-m5-ticketdesk/td-001-scenario.json')
    await expect(page.getByText('Scenario revision opened.')).toBeVisible()
    await open('Import Broken result JSON', 'broken.json')
    await expect(page.getByRole('heading', { name: 'FAILED', exact: true })).toBeVisible()
    await open('Import Fixed result JSON', 'fixed.json')
    await expect(page.getByRole('heading', { name: 'Reported FAILED → PASSED' })).toBeVisible()
    await expect(page.getByText('Completed HTTP 503', { exact: false })).toHaveCount(2)
    await page.locator('#portable-import').locator('..').screenshot({ path: '.faultlab-scratch/ticketdesk-comparison.png' })
    await open('Open scenario JSON', 'missing-scenario.json')
    await expect(page.getByRole('heading', { name: 'FAILED', exact: true })).toHaveCount(0)
    await open('Import Fixed result JSON', 'missing.json')
    await expect(page.getByRole('heading', { name: 'INCONCLUSIVE' })).toBeVisible()
    await expect(page.getByText('0/1 confirmed', { exact: true })).toBeVisible()
    assert.deepEqual(calls, [])
    console.log(browser.version(), 'FAILED → PASSED, two completed 503s; INCONCLUSIVE 0/1; no API calls during import')
  } finally { await browser.close() }
} finally { await server.close() }
