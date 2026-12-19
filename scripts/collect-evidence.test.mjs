import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { collect } from './collect-evidence.mjs'

test('exact workspace only; stable snapshots; append replaces, not duplicates; no public raw data', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'faultlab-evidence-test-'))
  try {
    const project = join(temp, 'FaultLab')
    const home = join(temp, 'codex')
    const sessions = join(home, 'sessions')
    await mkdir(project)
    await mkdir(sessions, { recursive: true })
    const timestamp = '2026-12-17T12:00:00.000Z'
    const row = (type, payload, at = timestamp) => JSON.stringify({ timestamp: at, type, payload })
    const meta = (id, cwd) => row('session_meta', { cwd, id, runtime_workspace_roots: [cwd] })
    const turn = id => [
      row('event_msg', { type: 'task_started', turn_id: id }),
      row('turn_context', { cwd: project, turn_id: id, model: 'gpt-6.2-sol', effort: 'high' }),
      row('response_item', { type: 'message', role: 'user', content: [{ text: 'private@example.invalid' }] }),
      row('response_item', { type: 'custom_tool_call', name: 'exec', input: 'example credential' }),
      row('token_usage_record', { turn_id: id, turn_token_usage: { total_tokens: 12 } }),
      row('event_msg', { type: 'task_complete', turn_id: id, duration_ms: 123 })
    ]
    const log = join(sessions, 'a.jsonl')
    const original = [meta('a', project), ...turn('1')].join('\n') + '\n'
    await writeFile(log, original)
    await writeFile(join(sessions, 'duplicate.jsonl'), original)
    await writeFile(join(sessions, 'foreign.jsonl'), [meta('b', project + '-other'), ...turn('1')].join('\n'))
    await writeFile(join(sessions, 'mixed.jsonl'), [meta('c', project),
      row('turn_context', { cwd: project + '-other' })].join('\n'))
    const first = await collect(project, home, {})
    assert.equal(first.sessions.length, 1)
    assert.equal(first.sessions[0].turns[0].tokens.total_tokens, 12)
    const key = first.sessions[0].key
    const privateFile = join(project, '.codex-evidence-private', key + '.json')
    assert.match(await readFile(privateFile, 'utf8'), /private@example.invalid|example credential/)
    assert.doesNotMatch(JSON.stringify(first), /private@example.invalid|example credential|faultlab-evidence-test-/)
    assert.deepEqual(await collect(project, home, {}), first)
    await writeFile(log, original + turn('2').join('\n') + '\n{"incomplete"')
    const grown = await collect(project, home, {})
    assert.equal(grown.sessions.length, 1)
    assert.equal(grown.sessions[0].turns.length, 2)
    assert.equal(grown.sessions[0].turns[1].durationMs, 123)
    assert.equal(grown.sessions[0].turns[1].tokens.input_tokens, null)
    const cutoff = '2026-12-17T12:00:01.000Z'
    const after = '2026-12-17T12:00:02.000Z'
    const tail = [
      row('event_msg', { type: 'task_started', turn_id: '3' }, cutoff),
      row('event_msg', { type: 'task_complete', turn_id: '3' }, after),
      row('token_usage_record', { turn_id: '1', turn_token_usage: { total_tokens: 99 } }, after)
    ]
    await writeFile(log, original + turn('2').join('\n') + '\n' + tail.join('\n'))
    const frozen = await collect(project, home, {}, cutoff)
    assert.equal(frozen.cutoffUtc, cutoff)
    assert.deepEqual(frozen.sessions, grown.sessions)
    assert.deepEqual(frozen.inProgressAtCutoff, [{ sessionKey: key, startedAt: cutoff }])
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})
