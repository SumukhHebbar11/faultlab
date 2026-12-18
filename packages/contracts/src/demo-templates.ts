import { bundledExamples, demoFeedback, type DemoPath } from './demo.ts'
import { scenarioContractSchema, type Fault } from './scenario.ts'

function template(entryPath: DemoPath, title: string, description: string, fault: Fault, feedback: string) {
  const example = bundledExamples[entryPath]
  return scenarioContractSchema.parse({
    title, description, target: { kind: 'demo' }, entryPath,
    rule: { method: 'GET', pathname: example.endpoint, expectedMatches: 1 }, fault,
    steps: [
      { id: 'load', kind: 'click', locator: { kind: 'role', role: 'button', name: example.action } },
      { id: 'feedback', kind: 'textEquals', locator: { kind: 'testId', value: 'request-feedback' },
        expected: feedback, required: true, timeoutMs: 1600 },
      { id: 'recovery', kind: 'visible', required: true, timeoutMs: 2000, locator: entryPath === '/analytics'
        ? { kind: 'role', role: 'heading', name: 'Last 7 days' }
        : { kind: 'role', role: 'button', name: 'Try again' } },
    ],
  })
}

export const demoTemplates = {
  'catalogue-503': template('/catalogue', 'Catalogue service unavailable',
    'Check that an HTTP 503 replaces the loading state with honest feedback and a retry action.',
    { kind: 'httpError', status: 503 }, demoFeedback.catalogueUnavailable),
  'catalogue-abort': template('/catalogue', 'Catalogue connection interrupted',
    'Check that a transport failure is not mistaken for an empty catalogue.',
    { kind: 'abort' }, demoFeedback.transport),
  'profile-override': template('/profile', 'Profile response has the wrong shape',
    'Check that a successful HTTP status with invalid data is not mistaken for a missing profile.',
    { kind: 'override', contentType: 'application/json', body: '{"profile":null}' },
    demoFeedback.invalidProfile),
  'analytics-delay': template('/analytics', 'Analytics response is slow',
    'Check for useful progress feedback while the response is held, then verify the report renders.',
    { kind: 'responseDelay', ms: 1100 }, demoFeedback.slow),
} as const

export function findDemoTemplate(key: string | null) {
  return key && Object.hasOwn(demoTemplates, key) ? demoTemplates[key as keyof typeof demoTemplates] : undefined
}
