export const bundledExamples = {
  '/catalogue': { name: 'Product catalogue', endpoint: '/api/catalogue', action: 'Load products' },
  '/profile': { name: 'User profile', endpoint: '/api/profile', action: 'Load profile' },
  '/analytics': { name: 'Analytics dashboard', endpoint: '/api/analytics', action: 'Load analytics' },
} as const

export type DemoPath = keyof typeof bundledExamples
export const demoEntryPaths = ['/', '/catalogue', '/profile', '/analytics'] as const
export type DemoEntry = typeof demoEntryPaths[number]

export const demoFeedback = {
  loading: 'Loading…', slow: 'Still loading analytics…', emptyCatalogue: 'No products found.',
  emptyProfile: 'No profile found.', emptyAnalytics: 'No report found.',
  catalogueUnavailable: 'Products are temporarily unavailable.', serviceUnavailable: 'The service is temporarily unavailable.',
  transport: 'The connection was interrupted.', invalidProfile: 'The profile response could not be read.',
  invalidResponse: 'The response could not be read.',
} as const

export function fixtureEndpoint(path: DemoEntry) {
  return path === '/' ? '/data' : bundledExamples[path].endpoint
}
