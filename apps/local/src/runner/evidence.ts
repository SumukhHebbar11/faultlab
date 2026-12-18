import { randomUUID } from 'node:crypto'
import type { Page } from 'playwright'
import { maxScreenshotBytes, type Evidence, type Screenshot, type StepObservation } from '../../../../packages/contracts/src/run.ts'
import type { Step } from '../../../../packages/contracts/src/scenario.ts'
import type { DemoEntry } from '../../../../packages/contracts/src/demo.ts'
import { stepLocator } from './steps.ts'

// Only these exact strings originate from reviewed fixture code. Never serialize
// arguments, arbitrary messages, URLs, resource strings, or exception stacks.
const reviewedMessages = new Set([
  'Fixture received an HTTP error.',
  'Fixture diagnostic error.',
  'Fixture diagnostic warning.',
])

export function recordConsole(evidence: Evidence, level: Evidence['console'][number]['level'], text: string, stepId?: string) {
  if (evidence.console.length === 100) {
    if (!evidence.truncated.console) evidence.warnings.push('CONSOLE_TRUNCATED')
    evidence.truncated.console = true
    return
  }
  evidence.console.push({ level, at: performance.now(), message: reviewedMessages.has(text) ? text : '[redacted]',
    ...(stepId && { stepId }) })
}

type Shot = { status: 'unavailable' | 'failed' | 'limit' } |
  { status: 'captured', screenshot: Screenshot, bytes: Buffer }

async function stillObserved(page: Page, row: StepObservation, step: Step) {
  if (row.outcome !== 'failed' && row.outcome !== 'passed') return true
  const locator = stepLocator(page, step)
  const count = await locator.count()
  if (count === 0) return row.observed === 'absent'
  if (count !== 1) return false
  if (!await locator.isVisible()) return row.observed === 'hidden'
  if (step.kind !== 'textEquals') return row.observed === 'visible'
  const texts = await locator.allInnerTexts()
  // A redacted assertion sample cannot establish that the same value is still
  // rendered. Do not attach a potentially misleading image in that case.
  const expected = row.outcome === 'passed' ? step.expected : row.observed
  return (row.outcome === 'passed' || row.observed !== '[redacted]') && texts.length === 1 &&
    texts[0]!.trim().replace(/\s+/g, ' ') === expected
}

export async function captureCheckpoint(page: Page, origin: string, row: StepObservation | undefined,
  step: Step | undefined, acceptedEpoch: number, stop: AbortSignal, entryPath: DemoEntry = '/'): Promise<Shot> {
  const entryUrl = origin + entryPath
  // No capture during a step or cleanup. Leave the original supervisor enough
  // execution budget even if this optional capture consumes its whole timeout.
  if (!row || !step || row.outcome === 'error' || row.outcome === 'notRun' || stop.aborted ||
      page.isClosed() || page.url() !== entryUrl || performance.timeOrigin + performance.now() - acceptedEpoch > 58500) {
    return { status: 'unavailable' }
  }
  let deadline: ReturnType<typeof setTimeout> | undefined
  let expired = false
  const doCapture = async (): Promise<Shot> => {
    if (!await stillObserved(page, row, step) || expired || stop.aborted) return { status: 'unavailable' }
    const startedAt = performance.now()
    const bytes = await page.screenshot({ type: 'png', timeout: 750,
      // The audited fixture renders user data only here. Mask inputs, echoes
      // and the response output (which can contain an override payload).
      mask: [page.locator('input, textarea, #echo, #result')], maskColor: '#374151',
    })
    const finishedAt = performance.now()
    if (expired || stop.aborted || page.url() !== entryUrl || !await stillObserved(page, row, step)) return { status: 'unavailable' }
    if (bytes.length > maxScreenshotBytes) return { status: 'limit' }
    return { status: 'captured', bytes, screenshot: {
      evidenceId: randomUUID(), contentType: 'image/png', bytes: bytes.length,
      stepId: row.stepId, checkpointAt: row.at, startedAt, finishedAt,
      checkpoint: row.outcome === 'failed' && row.required ? 'requiredFailure' : 'lastStep',
    } }
  }
  try {
    return await Promise.race([doCapture(), new Promise<Shot>(resolve => {
      deadline = setTimeout(() => { expired = true; resolve({ status: 'failed' }) }, 850)
    })])
  } catch {
    return { status: stop.aborted ? 'unavailable' : 'failed' }
  } finally {
    clearTimeout(deadline)
  }
}
