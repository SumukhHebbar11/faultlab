import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect } from '@playwright/test'

export async function productionController(options: { emptyBrowserCache?: boolean } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'faultlab-restart-e2e-'))
  const origin = 'http://127.0.0.1:4177'
  let controller: ChildProcess | undefined
  async function stop() {
    if (!controller || controller.exitCode !== null || controller.signalCode !== null) return
    const closed = once(controller, 'close')
    controller.kill()
    await closed
  }
  async function start() {
    // Never mistake a controller on the same port for the child we spawned.
    const occupied = await fetch(origin, { signal: AbortSignal.timeout(1000) }).catch(() => null)
    if (occupied) throw new Error('Restart test port is already in use.')
    const child = spawn(process.execPath, ['dist/apps/local/src/api/main.js', '4177'], {
      env: { ...process.env, FAULTLAB_DATA_DIR: directory,
        ...(options.emptyBrowserCache && { PLAYWRIGHT_BROWSERS_PATH: join(directory, 'empty-cache') }) },
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    })
    controller = child
    let ready = false
    child.stdout.on('data', () => { ready = true })
    child.stderr.resume()
    await expect.poll(async () => ready && child.exitCode === null && (await fetch(origin).catch(() => null))?.status).toBe(200)
  }
  return { origin, start, stop, close: async () => { await stop(); await rm(directory, { recursive: true, force: true }) } }
}
