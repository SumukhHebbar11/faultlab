import assert from 'node:assert/strict'
import { request } from 'node:http'
import { test } from 'node:test'
import { fixture } from '../../../../tests/fixtures/site.ts'
import { canonical, gateway, permitted } from './gateway.ts'

test('only exact numeric HTTP loopback origins with an explicit non-reserved port', () => {
  const origin = 'http://127.0.0.1:3210'
  assert.ok(canonical(origin, [4000, 5000]))
  for (const target of ['https://127.0.0.1:3210', 'http://localhost:3210', 'http://[::1]:3210',
    'http://127.1:3210','http://2130706433:3210','http://192.0.2.1:3210','file:///x',
    'http://u@127.0.0.1:3210','http://127.0.0.1','http://127.0.0.1:03210',
    ...[0, 80, 4000, 5000, 65536].map(port => 'http://127.0.0.1:' + port),
    origin + '/', origin + '?', origin + '#', origin + '\n']) {
    assert.equal(canonical(target, [4000, 5000]), false)
  }
  assert.ok(permitted(origin, 'GET', origin + '/data?x=1'))
  assert.ok(permitted(origin, 'HEAD', origin + '/'))
  for (const url of [origin + '0/', origin + '@192.0.2.1/', origin + '/#x',
    origin + '//192.0.2.1/', origin + '/..', origin + '/\\x', 'http://127.1:3210/']) {
    assert.equal(permitted(origin, 'GET', url), false)
  }
  assert.equal(permitted(origin, 'POST', origin + '/'), false)
})

test('positive control: a direct request to an owned sink is observable', async () => {
  await using site = await fixture()
  await (await fetch(site.sink, { redirect: 'error' })).text()
  assert.equal(site.deniedConnections, 1)
})

test('fixture restarts at the same seed independently of browser state', async () => {
  for (let run = 0; run < 2; run++) {
    await using site = await fixture()
    assert.ok(site)
    for (const count of [1, 2]) {
      const response = await fetch(site.origin + '/data', { redirect: 'error' })
      assert.deepEqual(await response.json(), { count })
    }
    assert.equal(site.hits.length, 2)
  }
})

test('hold starts at response headers, never delays dispatch or releases early', async () => {
  await using site = await fixture()
  await using proxy = await gateway(site.origin)
  assert.ok(proxy)
  const url = site.origin + '/data'
  const times = { ready: 0, released: 0 }
  const start = performance.now()
  const marker = proxy.issue('GET', url, { ms: 750, times })
  assert.equal((await send(proxy.origin, url, new URL(url).host, marker)).status, 200)
  assert.equal(site.hits.length, 1)
  assert.ok(site.hits[0]! - start < 375)
  assert.ok(site.hits[0]! <= times.ready && times.released - times.ready >= 750)
})

// Send absolute-form bytes only to our listener. Even the TEST-NET address
// is just input to a parser, never a socket destination.
function send(proxy: string, path: string, host: string, ticket = '', method = 'GET', upgrade = false) {
  return new Promise<{status: number, unsafe: boolean}>((resolve, reject) => {
    const req = request(proxy, { path, method, agent: false, headers: {
      host, 'x-faultlab': ticket, cookie: 'probe=1', authorization: 'synthetic',
      ...(upgrade ? { upgrade: 'websocket', connection: 'Upgrade' } : {})
    } })
    req.setTimeout(2000, () => req.destroy(new Error('stalled gateway')))
    req.on('error', reject)
    req.on('response', res => {
      res.resume()
      res.on('end', () => resolve({ status: res.statusCode!, unsafe: Boolean(
        res.headers['set-cookie'] || res.headers.location || res.headers['x-faultlab']) }))
    })
    req.on('connect', (res, socket) => {
      socket.destroy()
      resolve({ status: res.statusCode!, unsafe: false })
    })
    req.end()
  })
}

test('fixed destination, exact Host, single-use marker, GET/HEAD and header filtering', async () => {
  await using site = await fixture()
  await using proxy = await gateway(site.origin)
  assert.ok(proxy)
  const host = new URL(site.origin).host
  const url = site.origin + '/data'
  const marker = proxy.issue('GET', url)
  for (const [path, authority, method, upgrade] of [
    ['http://192.0.2.1:8080/', '192.0.2.1:8080', 'GET', false],
    [site.sink + '/', new URL(site.sink).host, 'GET', false],
    [url, 'localhost', 'GET', false], [url, host, 'POST', false],
    ['/data', host, 'GET', false], [url, host, 'GET', true],
    [new URL(site.sink).host, host, 'CONNECT', false]
  ] as const) {
    assert.equal((await send(proxy.origin, path, authority, marker, method, upgrade)).status, 403)
  }
  assert.equal((await send(proxy.origin, url, host)).status, 403)
  assert.equal(site.requests, 0)
  assert.deepEqual(await send(proxy.origin, url, host, marker), { status: 200, unsafe: false })
  assert.equal((await send(proxy.origin, url, host, marker)).status, 403)
  assert.equal((await send(proxy.origin, url, host, proxy.issue('HEAD', url), 'HEAD')).status, 200)
  assert.equal(site.requests, 2)
  assert.equal(site.leaked, false)
  assert.equal(site.deniedConnections, 0)
})

test('no redirect is relayed or followed, even within the approved origin', async () => {
  await using site = await fixture()
  await using proxy = await gateway(site.origin)
  assert.ok(proxy)
  for (const path of ['/redirect', '/same']) {
    const url = site.origin + path
    assert.deepEqual(await send(proxy.origin, url, new URL(url).host, proxy.issue('GET', url)),
      { status: 403, unsafe: false })
  }
  assert.equal(site.requests, 2)
  assert.equal(site.hits.length, 0)
  assert.equal(site.deniedConnections, 0)
})
