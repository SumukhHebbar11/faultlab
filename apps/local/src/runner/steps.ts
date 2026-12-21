import { setTimeout as wait } from 'node:timers/promises'
import type { Page } from 'playwright'
import type { Step } from '../../../../packages/contracts/src/scenario.ts'
import type { StepObservation } from '../../../../packages/contracts/src/run.ts'
import { safeText, type Reason } from './verdict.ts'

export const actionMs = 3000
const normalize = (text: string) => text.trim().replace(/\s+/g, ' ')

export function stepLocator(page: Page, step: Step) {
  const spec = step.locator
  return spec.kind === 'testId' ? page.getByTestId(spec.value)
    : page.getByRole(spec.role, { name: spec.name, exact: true })
}

export async function executeStep(page: Page, step: Step, stop: AbortSignal,
  lastTerminal: () => number, redactText = safeText, now = () => performance.now()): Promise<StepObservation> {
  const stepId = step.id
  const error = (reason: Reason): StepObservation => ({ stepId, at: now(), outcome: 'error', reason })
  const locator = stepLocator(page, step)
  const deadline = performance.now() + ('timeoutMs' in step ? step.timeoutMs : actionMs)
  const remaining = () => Math.max(1, Math.ceil(deadline - performance.now()))
  let observed = 'absent'
  let ambiguous = false
  let passed = false
  let sampleAt: number | undefined

  // Retry the condition, not the action. Multiple matches must settle to a
  // unique element; never use first(), force, a frame or a caller's selector.
  while (performance.now() < deadline) {
    stop.throwIfAborted()
    const started = now()
    const count = await locator.count()
    ambiguous = count > 1
    if (performance.now() >= deadline) break
    if (!ambiguous && (step.kind === 'click' || step.kind === 'fill')) {
      if (count === 1) {
        if (step.kind === 'click') {
          await locator.click({ timeout: remaining() })
        } else {
          // Intersect again at dispatch, so a replacement field cannot inherit
          // approval. Only audited synthetic fields on the bundled page qualify.
          const plain = page.locator('input[type="text"][data-synthetic]:not([autocomplete]), textarea[data-synthetic]:not([autocomplete])')
          const field = locator.and(plain)
          if (await field.count() !== 1) return error('POLICY_DENIED')
          await field.fill(step.value, { timeout: remaining() })
        }
        return { stepId, at: now(), outcome: 'actionCompleted', action: step.kind }
      }
    } else if (!ambiguous && 'required' in step) {
      sampleAt = started
      const visible = count === 1 && await locator.isVisible()
      observed = count === 0 ? 'absent' : visible ? 'visible' : 'hidden'
      passed = step.kind === 'notVisible' ? !visible : visible
      if (step.kind === 'textEquals' && visible) {
        // Immediate sample: an element disappearing during a retry is not
        // a Playwright action timeout, and cannot satisfy an empty string.
        const texts = await locator.allInnerTexts()
        ambiguous = texts.length > 1
        const actual = texts.length === 1 ? normalize(texts[0]!) : undefined
        passed = actual === step.expected
        observed = actual === undefined ? 'absent' : redactText(actual)
      }
      if (performance.now() > deadline) passed = false
      if (passed) {
        // A terminal event raced the DOM reads. Take a fresh sample within
        // the original deadline; never relabel the overlapping observation.
        if (started <= lastTerminal() && performance.now() < deadline) {
          passed = false
          continue
        }
        break
      }
    }
    if (performance.now() >= deadline) break
    await wait(Math.min(40, remaining()), undefined, { signal: stop })
  }
  if (ambiguous) return error('SELECTOR_AMBIGUOUS')
  if ('required' in step && sampleAt === undefined) return error('CRITICAL_EVIDENCE_FAILED')
  if ('required' in step) return { stepId, at: now(), sampleAt, outcome: passed ? 'passed' : 'failed', required: step.required,
    observed, expectation: step.kind === 'textEquals' ? { kind: step.kind, text: redactText(step.expected) } : { kind: step.kind } }
  return error('ACTION_FAILED')
}
