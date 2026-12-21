import { defineConfig } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const baseURL = 'http://127.0.0.1:4174'

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  retries: 0,
  use: {
    baseURL,
    // Existing workflow specs start after onboarding; onboarding.spec starts fresh.
    storageState: { cookies: [], origins: [{ origin: baseURL, localStorage: [{ name: 'faultlab.tour.v1', value: 'finished' }] }] },
    browserName: 'chromium',
    launchOptions: { chromiumSandbox: true },
    viewport: { width: 1440, height: 960 },
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run start -- 4174',
    url: baseURL,
    env: { FAULTLAB_DATA_DIR: join(tmpdir(), 'faultlab-e2e-' + randomUUID()) },
    reuseExistingServer: false,
  },
})
