import { statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { chromium } from 'playwright'

// Resolve once in the controller. Relative and hermetic Playwright cache
// settings must resolve identically in the worker's narrowed environment.
const chromiumDir = dirname(dirname(chromium.executablePath()))
export const browserCache = dirname(chromiumDir)

export function headlessChromiumInstalled() {
  // The pinned Windows release shares a revision between Chromium and its
  // headless shell. File presence alone does not certify successful launch.
  const revision = /^chromium-(\d+)$/.exec(basename(chromiumDir))?.[1]
  if (process.platform !== 'win32' || process.arch !== 'x64' || !revision) return false
  const shell = join(browserCache, `chromium_headless_shell-${revision}`,
    'chrome-headless-shell-win64', 'chrome-headless-shell.exe')
  return statSync(shell, { throwIfNoEntry: false })?.isFile() ?? false
}
