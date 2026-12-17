import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4174'

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  retries: 0,
  use: {
    baseURL,
    browserName: 'chromium',
    launchOptions: { chromiumSandbox: true },
    viewport: { width: 1440, height: 960 },
    serviceWorkers: 'block',
  },
  webServer: {
    command: 'npm run preview -w @faultlab/web -- --port 4174',
    url: baseURL,
    reuseExistingServer: false,
  },
})
