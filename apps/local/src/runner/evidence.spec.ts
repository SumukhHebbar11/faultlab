import { expect, it, vi } from 'vitest'
import type { Page } from 'playwright'
import { maxScreenshotBytes } from '../../../../packages/contracts/src/run.ts'
import { captureCheckpoint, recordConsole } from './evidence.ts'
import { emptyEvidence } from './protocol.ts'

const origin = 'http://127.0.0.1:1234'
const row = { stepId: 'load', at: 0, outcome: 'actionCompleted', action: 'click' } as const
const step = { id: 'load', kind: 'click', locator: { kind: 'testId', value: 'load' } } as const
const epoch = () => performance.timeOrigin + performance.now()

function ownedPage(screenshot: () => Promise<Buffer>, url = origin + '/') {
  return { url: () => url, isClosed: () => false, screenshot, locator: () => ({}) } as unknown as Page
}

it('caps console at 100 rows, preserves category, and redacts unknown text', () => {
  const evidence = emptyEvidence('00000000-0000-4000-8000-000000000001')
  for (let i = 0; i !== 103; i++) recordConsole(evidence, 'pageError', 'synthetic secret'.repeat(1000), 'load')
  expect(evidence.console).toHaveLength(100)
  expect(evidence.console[0]).toMatchObject({ level: 'pageError', message: '[redacted]', stepId: 'load' })
  expect(evidence.truncated.console).toBe(true)
  expect(evidence.warnings).toEqual(['CONSOLE_TRUNCATED'])
})

it('reports capture failure and oversized images without artifacts', async () => {
  const reject = ownedPage(() => Promise.reject(new Error('private path in exception')))
  const tooLarge = ownedPage(() => Promise.resolve(Buffer.alloc(maxScreenshotBytes + 1)))
  const signal = new AbortController().signal
  await expect(captureCheckpoint(reject, origin, row, step, epoch(), signal)).resolves.toEqual({ status: 'failed' })
  await expect(captureCheckpoint(tooLarge, origin, row, step, epoch(), signal)).resolves.toEqual({ status: 'limit' })
})

it('does not take a screenshot after cancellation, deadline budget or navigation away from the fixture', async () => {
  const screenshot = vi.fn(async () => Buffer.alloc(20))
  const signal = new AbortController().signal
  await expect(captureCheckpoint(ownedPage(screenshot), origin, row, step, epoch(), AbortSignal.abort())).resolves.toEqual({ status: 'unavailable' })
  await expect(captureCheckpoint(ownedPage(screenshot), origin, row, step, epoch() - 59000, signal)).resolves.toEqual({ status: 'unavailable' })
  await expect(captureCheckpoint(ownedPage(screenshot, origin + '/other'), origin, row, step, epoch(), signal)).resolves.toEqual({ status: 'unavailable' })
  expect(screenshot).not.toHaveBeenCalled()
})

it('does not attach an image if the failed condition changed during capture', async () => {
  let visible = false
  const screenshot = vi.fn(async () => {
    visible = true
    return Buffer.alloc(20)
  })
  const page = {
    ...ownedPage(screenshot),
    getByTestId: () => ({ count: async () => Number(visible), isVisible: async () => visible }),
  } as unknown as Page
  const observation = { ...row, outcome: 'failed', required: true,
    expectation: { kind: 'visible' }, observed: 'absent' } as const
  const assertion = { ...step, kind: 'visible', required: true, timeoutMs: 100 } as const
  await expect(captureCheckpoint(page, origin, observation, assertion, epoch(), new AbortController().signal))
    .resolves.toEqual({ status: 'unavailable' })
  expect(screenshot).toHaveBeenCalledOnce()
})
