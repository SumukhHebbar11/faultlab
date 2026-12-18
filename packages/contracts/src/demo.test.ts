import { expect, test } from 'vitest'
import { bundledExamples } from './demo.ts'
import { demoTemplates, findDemoTemplate } from './demo-templates.ts'
import { createScenarioSchema } from './api.ts'
import { revisionDigest } from './scenario.ts'

test('starter contracts admit only a bundled fixture and bind each fault to its request', async () => {
  const contracts = Object.values(demoTemplates)
  expect(contracts.map(contract => contract.fault.kind).sort()).toEqual(['abort', 'httpError', 'override', 'responseDelay'])
  for (const contract of contracts) {
    expect(createScenarioSchema.parse({ contract }).contract).toEqual(contract)
    expect(contract.entryPath).not.toBe('/')
    if (contract.entryPath === '/') throw new Error('Expected a React fixture')
    expect(contract.rule.pathname).toBe(bundledExamples[contract.entryPath].endpoint)
    expect(createScenarioSchema.safeParse({ contract: { ...contract, entryPath: '/unknown' } }).success).toBe(false)
  }
  const first = findDemoTemplate('catalogue-503')
  expect(await revisionDigest(first)).toBe(await revisionDigest(findDemoTemplate('catalogue-503')))
  expect(findDemoTemplate('__proto__')).toBeUndefined()
})
