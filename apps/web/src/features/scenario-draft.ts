import { scenarioContractSchema, type Fault, type Locator, type Step } from '../../../../packages/contracts/src/scenario.ts'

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
    target: 'demo', variant: 'broken' as Variant, pathname: '/data', count: '1',
    mode: 'httpError' as Fault['kind'], status: '503', hold: '750', contentType: 'application/json', body: '{"synthetic":true}',
    steps: [
      { ...newStep('click'), locatorKind: 'role', name: 'Load' },
      { ...newStep('textEquals'), testId: 'recovery', expected: 'Try again', deadline: '1500' },
    ] satisfies DraftStep[],
  }
}
export type Draft = ReturnType<typeof initialDraft>

export function validateDraft(draft: Draft) {
  const faults = {
    httpError: { status: Number(draft.status) }, responseDelay: { ms: Number(draft.hold) }, abort: {},
    override: { contentType: draft.contentType, body: draft.body },
  }
  return scenarioContractSchema.safeParse({
    title: draft.title, ...(draft.description.trim() && { description: draft.description }),
    target: { kind: draft.target }, entryPath: '/',
    rule: { method: 'GET', pathname: draft.pathname, expectedMatches: Number(draft.count) },
    fault: { kind: draft.mode, ...faults[draft.mode] },
    steps: draft.steps.map(({ id, kind, locatorKind, role, name, testId, value, expected, deadline, required }) => {
      const locator = locatorKind === 'role' ? { kind: locatorKind, role, name } : { kind: locatorKind, value: testId }
      const fields = { id, kind, locator }
      if (kind === 'click') return fields
      if (kind === 'fill') return { ...fields, value }
      return { ...fields, required, timeoutMs: Number(deadline), ...(kind === 'textEquals' && { expected }) }
    }),
  })
}
