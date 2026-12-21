import { scenarioContractSchema, type Fault, type Locator, type ScenarioContract, type Step } from '../../../../packages/contracts/src/scenario.ts'
import type { DemoEntry } from '../../../../packages/contracts/src/demo.ts'

export const faultLabels = { httpError: 'HTTP error', responseDelay: 'Response hold', abort: 'Transport abort', override: 'Response override' }
export const stepLabels = { click: 'Click', fill: 'Synthetic fill', visible: 'Visible', notVisible: 'Not visible', textEquals: 'Text equals' }
export type Variant = 'broken' | 'fixed'

export type DraftStep = {
  id: string, kind: Step['kind'], locatorKind: Locator['kind'], role: Extract<Locator, { kind: 'role' }>['role'],
  name: string, testId: string, value: string, expected: string, deadline: string, required: boolean,
}

export function newStep(kind: Step['kind'] = 'visible'): DraftStep {
  return { id: crypto.randomUUID(), kind, locatorKind: 'testId', role: 'button', name: '', testId: '',
    value: '', expected: '', deadline: '3000', required: true }
}

export function initialDraft() {
  return {
    title: 'Service unavailable recovery', description: 'Show a recovery message when the service returns HTTP 503.',
    target: 'demo', entryPath: '/' as DemoEntry, variant: 'broken' as Variant, pathname: '/data', count: '1',
    mode: 'httpError' as Fault['kind'], status: '503', hold: '750', contentType: 'application/json', body: '{"synthetic":true}',
    steps: [
      { ...newStep('click'), locatorKind: 'role', name: 'Load' },
      { ...newStep('textEquals'), testId: 'recovery', expected: 'Try again', deadline: '1500' },
    ] satisfies DraftStep[],
  }
}
export type Draft = ReturnType<typeof initialDraft>

export function draftFromContract(contract: ScenarioContract): Draft {
  const { title, description, rule, fault, steps } = contract
  return {
    title, description: description ?? '', target: 'demo', entryPath: contract.entryPath, variant: 'broken', pathname: rule.pathname,
    count: String(rule.expectedMatches), mode: fault.kind, status: fault.kind === 'httpError' ? String(fault.status) : '503',
    hold: fault.kind === 'responseDelay' ? String(fault.ms) : '750',
    contentType: fault.kind === 'override' ? fault.contentType : 'application/json',
    body: fault.kind === 'override' ? fault.body : '{"synthetic":true}',
    steps: stepDrafts(steps),
  }
}

export function stepDrafts(steps: readonly Step[]): DraftStep[] {
  return steps.map(step => ({
    id: step.id, kind: step.kind, locatorKind: step.locator.kind,
    role: step.locator.kind === 'role' ? step.locator.role : 'button',
    name: step.locator.kind === 'role' ? step.locator.name : '',
    testId: step.locator.kind === 'testId' ? step.locator.value : '',
    value: step.kind === 'fill' ? step.value : '', expected: step.kind === 'textEquals' ? step.expected : '',
    deadline: 'timeoutMs' in step ? String(step.timeoutMs) : '3000', required: 'required' in step && step.required,
  }))
}

export function stepInputs(steps: DraftStep[]) {
  return steps.map(({ id, kind, locatorKind, role, name, testId, value, expected, deadline, required }) => {
    const locator = locatorKind === 'role' ? { kind: locatorKind, role, name } : { kind: locatorKind, value: testId }
    const fields = { id, kind, locator }
    if (kind === 'click') return fields
    if (kind === 'fill') return { ...fields, value }
    return { ...fields, required, timeoutMs: Number(deadline), ...(kind === 'textEquals' && { expected }) }
  })
}

export function validateDraft(draft: Draft) {
  const faults = {
    httpError: { status: Number(draft.status) }, responseDelay: { ms: Number(draft.hold) }, abort: {},
    override: { contentType: draft.contentType, body: draft.body },
  }
  return scenarioContractSchema.safeParse({
    title: draft.title, ...(draft.description.trim() && { description: draft.description }),
    target: { kind: draft.target }, entryPath: draft.entryPath,
    rule: { method: 'GET', pathname: draft.pathname, expectedMatches: Number(draft.count) },
    fault: { kind: draft.mode, ...faults[draft.mode] },
    steps: stepInputs(draft.steps),
  })
}
