// From FaultLab with a separately built sibling TicketDesk; no live application server.
import assert from 'node:assert/strict'
import { hash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createTicketApiMiddleware } from '../../../TicketDesk/server/apiHandler.ts'
import { SYNTHETIC_TICKETS } from '../../../TicketDesk/server/data.ts'
import { createPortableScenario, parsePortableResult, parsePortableScenario, runPortableScenario } from '../../apps/adapter/index.ts'

const variant = process.argv[2]
assert.ok(variant === 'broken' || variant === 'fixed')
const out = resolve('.faultlab-scratch/ticketdesk-replay')
await mkdir(out, { recursive: true })
const write = (name, value) => writeFile(join(out, name + '.json'), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
const original = await readFile('evidence/v0.2.0-m5-ticketdesk/td-001-scenario.json')
const originalHash = '737f08ea86dbfd878745ea43ed82653d62786829f12b7b7d31f416f8fe8174f8'
assert.equal(hash('sha256', original), originalHash)
const { contract } = await parsePortableScenario(original)
const assets = [{ pathname: '/', contentType: 'text/html', body: await readFile('../TicketDesk/dist/index.html') }]
for (const name of await readdir('../TicketDesk/dist/assets')) {
  assert.match(name, /\.(css|js)$/)
  assets.push({ pathname: '/assets/' + name, contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css',
    body: await readFile(join('../TicketDesk/dist/assets', name)) })
}
const fixtureDigest = hash('sha256', JSON.stringify(await Promise.all(['apiHandler.ts', 'data.ts', 'types.ts'].map(async file =>
  [file, hash('sha256', await readFile(join('../TicketDesk/server', file)))]))))
const middleware = createTicketApiMiddleware()
const hits = []
function register(pathname) {
  return { pathname, read(signal) {
    signal.throwIfAborted()
    let result
    const response = {
      statusCode: 0, setHeader() {},
      end(body) {
        assert.equal(response.statusCode, 200)
        hits.push(pathname)
        result = { status: response.statusCode, body }
      },
    }
    middleware({ method: 'GET', url: pathname }, response, () => assert.fail('unhandled GET'))
    assert.ok(result)
    return result
  } }
}
const stats = '/api/stats'
const list = '/api/tickets'
const details = SYNTHETIC_TICKETS.map(ticket => register(list + '/' + encodeURIComponent(ticket.id)))
assert.equal(details.length, 15)
const project = { id: 'ticketdesk', assets, fixtureDigest, errorBody: 'empty',
  endpoint: register(list), supporting: [register(stats), ...details] }
const visible = (value, index) => ({ id: 'step-' + index, kind: 'visible', required: true,
  locator: { kind: 'testId', value }, timeoutMs: 3000 })
const healthy = ['ticket-list', 'stats-overview', 'detail-ticket-id'].map(visible)
healthy.push({ ...visible('stat-value-total', 3), kind: 'textEquals', expected: '15' })
const startup = [stats, list, details[0].pathname]
async function control(name, steps, pathname = list) {
  const scenario = await createPortableScenario({ ...contract, steps, rule: { ...contract.rule, pathname } })
  await write(name + '-scenario', scenario)
  return JSON.stringify(scenario)
}
async function check(name, wire, expected, config = project, mode = 'fault', pin) {
  hits.length = 0
  const result = await runPortableScenario(wire, config, { mode })
  await parsePortableResult(JSON.stringify(result), wire, pin)
  await write(name, result)
  console.log(name, result.verdict ?? result.baseline, result.faultCounts, result.cleanup, 'normal GETs', hits)
  assert.equal(result.cleanup, 'verified')
  assert.equal(result.verdict?.reason ?? result.verdict?.kind ?? result.baseline, expected)
  if (['PASSED', 'ASSERTION_FAILED'].includes(expected)) {
    assert.deepEqual(result.faultCounts, { expected: 1, matched: 1, confirmed: 1 })
    assert.equal(result.faults[0].status, 503)
    assert.deepEqual(hits, [stats])
  }
  if (['healthy', 'MISSING_FAULT'].includes(expected)) {
    assert.deepEqual(hits.toSorted(), startup.toSorted())
    assert.ok(result.steps.every(step => step.outcome === 'passed'))
    assert.deepEqual(result.faultCounts, { expected: 1, matched: 0, confirmed: 0 })
  }
  return result
}
if (variant === 'broken') {
  const baseline = await control('healthy', healthy)
  await check('healthy', baseline, 'healthy', project, 'baseline')
  await check('denied-stats', baseline, 'POLICY_DENIED', { ...project, supporting: details }, 'baseline')
  await check('denied-detail', baseline, 'POLICY_DENIED', { ...project, supporting: [register(stats)] }, 'baseline')
  await check('unread-json', original, 'FAULT_PROOF_FAILED', { ...project, errorBody: 'json' })
  const broken = await check('broken', original, 'ASSERTION_FAILED')
  assert.equal(broken.steps[0].observed, 'absent')
  assert.equal(broken.steps[1].reason, 'EARLIER_ASSERTION_FAILED')
  const empty = await control('empty-state', [visible('ticket-list-empty', 0),
    ...contract.steps.map(step => ({ ...step, kind: 'notVisible' }))])
  await check('empty-state', empty, 'PASSED', project, 'fault', broken.executionDigest)
} else {
  const broken = await parsePortableResult(await readFile(join(out, 'broken.json')), original)
  assert.equal(broken.verdict.kind, 'FAILED')
  const fixed = await check('fixed', original, 'PASSED', project, 'fault', broken.executionDigest)
  assert.deepEqual(broken.identity, fixed.identity)
  assert.notEqual(broken.buildDigest, fixed.buildDigest)
  await check('healthy-fixed', await readFile(join(out, 'healthy-scenario.json')), 'healthy', project, 'baseline')
  const missing = await control('missing', healthy, '/api/not-requested')
  await check('missing', missing, 'MISSING_FAULT', project, 'fault', broken.executionDigest)
}
assert.deepEqual(await readFile('evidence/v0.2.0-m5-ticketdesk/td-001-scenario.json'), original)
