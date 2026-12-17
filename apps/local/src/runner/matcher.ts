import type { EndpointRule } from '../../../../packages/contracts/src/scenario.ts'
import { permitted } from './gateway.ts'

type Candidate = { url: string, method: string, mainFrame: boolean, resourceType: string }

export function matches(rule: EndpointRule, origin: string, request: Candidate) {
  return permitted(origin, request.method, request.url) && request.mainFrame &&
    (request.resourceType === 'fetch' || request.resourceType === 'xhr') &&
    request.method === rule.method && new URL(request.url).pathname === rule.pathname
}
