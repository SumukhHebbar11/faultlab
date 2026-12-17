import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath, pathToFileURL } from 'node:url'

const tokenFields = ['input_tokens', 'cached_input_tokens', 'cache_write_input_tokens',
  'output_tokens', 'reasoning_output_tokens', 'total_tokens']
const reviewedToolNames = new Set(['exec', 'collaboration.spawn_agent', 'collaboration.followup_task',
  'collaboration.list_agents', 'collaboration.send_message', 'collaboration.wait_agent'])
const number = value => Number.isSafeInteger(value) && value >= 0 ? value : null
const utc = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,3})?Z$/.test(value)
  && Number.isFinite(Date.parse(value)) ? value : null
const tokens = value => Object.fromEntries(tokenFields.map(key => [key, number(value?.[key])]))
const projectPath = (root, candidate) =>
  typeof candidate === 'string' && isAbsolute(candidate) && relative(root, candidate) === ''
const toolName = payload => [payload.namespace, payload.name].filter(Boolean).join('.')
const keyOf = id => createHash('sha256').update(id).digest('hex').slice(0, 16)

async function parseFile(file, root) {
  const stream = createReadStream(file, { encoding: 'utf8' })
  const lines = createInterface({ input: stream, crlfDelay: Infinity })
  let first
  try {
    for await (const line of lines) {
      try { first = JSON.parse(line.replace(/^\uFEFF/, '')) } catch { return null }
      break
    }
  } finally {
    stream.destroy()
  }
  if (first?.type !== 'session_meta' || !projectPath(root, first.payload?.cwd)) return null
  const raw = await readFile(file, 'utf8')
  const rows = raw.replace(/^\uFEFF/, '').split(/\r?\n/)
  const records = rows.flatMap((line, index) => {
    if (!line.trim()) return []
    try { return [JSON.parse(line)] } catch {
      if (index === rows.length - 1) return [] // active writer's incomplete tail
      throw new Error('Malformed project rollout record at line ' + (index + 1))
    }
  })
  const metadata = records[0]?.payload
  if (!projectPath(root, metadata?.cwd) ||
      (metadata.runtime_workspace_roots ?? []).some(path => !projectPath(root, path)) ||
      records.some(r => r.type === 'turn_context' && !projectPath(root, r.payload?.cwd)) ||
      typeof metadata.id !== 'string') return null
  return { records, raw, metadata }
}

function summarize(source, review = {}) {
  const { metadata, records } = source
  const turns = new Map()
  let current
  const transcript = []
  function get(id) {
    if (!turns.has(id)) turns.set(id, { first: null, end: null, calls: {}, events: [],
      durationMs: null, tokens: tokens(null), context: null, messages: { user: 0, assistant: 0 } })
    return turns.get(id)
  }

  for (const { type, timestamp, payload: p } of records) {
    if (!p) continue
    const at = utc(timestamp)
    if (type === 'event_msg' && p.type === 'task_started' && typeof p.turn_id === 'string') {
      current = get(p.turn_id)
      current.first = at
    }
    if (type === 'turn_context' && typeof p.turn_id === 'string') {
      get(p.turn_id).context = {
        model: /^gpt-\d+(\.\d+)?(?:-[a-z0-9]+){0,4}$/.test(p.model) ? p.model : null,
        effort: ['none','minimal','low','medium','high','xhigh','max','ultra'].includes(p.effort) ? p.effort : null,
        mode: ['default','plan'].includes(p.collaboration_mode?.mode) ? p.collaboration_mode.mode : null
      }
    }
    if (type === 'token_usage_record' && typeof p.turn_id === 'string') {
      get(p.turn_id).tokens = tokens(p.turn_token_usage)
    }
    if (type === 'event_msg' && p.type === 'task_complete' && typeof p.turn_id === 'string') {
      const done = get(p.turn_id)
      done.end = at
      done.durationMs = number(p.duration_ms)
    }
    if (type === 'response_item') {
      const dialogue = p.type === 'message' && ['user', 'assistant'].includes(p.role)
      const delegation = p.type === 'agent_message'
      const tool = ['function_call', 'custom_tool_call', 'function_call_output', 'custom_tool_call_output'].includes(p.type)
      if (dialogue || tool || delegation) {
        transcript.push({ at, type: p.type, role: p.role ?? null, name: tool ? toolName(p) || null : null,
          callId: tool ? p.call_id ?? null : null,
          content: p.content ?? p.input ?? p.arguments ?? p.output ?? null })
      }
      if (current && dialogue) current.messages[p.role]++
      if (current && tool && p.type.endsWith('_call')) {
        const name = toolName(p)
        const safe = reviewedToolNames.has(name) ? name : 'other'
        current.calls[safe] = (current.calls[safe] ?? 0) + 1
        current.events.push({ at, tool: safe })
      }
    }
    if (type === 'event_msg' && p.type === 'task_complete' && typeof p.last_agent_message === 'string') {
      transcript.push({ at, type: 'final', role: 'assistant', content: p.last_agent_message })
    }
  }

  const completed = [...turns.values()].filter(turn => turn.end)
  const start = utc(metadata.timestamp)
  const lastCompletedAt = completed.at(-1)?.end ?? null
  const publicTurns = completed.map((turn, i) => ({
    ordinal: i + 1, startedAt: turn.first, completedAt: turn.end, durationMs: turn.durationMs,
    runtime: turn.context, tokens: turn.tokens, loggedMessageItems: turn.messages,
    toolCallCounts: turn.calls, toolCalls: turn.events, reviewed: review.turns?.[i] ?? null
  }))
  return {
    private: { sourceId: metadata.id, transcript },
    public: {
      key: keyOf(metadata.id), kind: metadata.parent_thread_id ? 'delegated' : 'primary',
      parentKey: typeof metadata.parent_thread_id === 'string' ? keyOf(metadata.parent_thread_id) : null,
      startedAt: start, lastCompletedAt,
      elapsedThroughLastCompletedTurnMs: start && lastCompletedAt ? Date.parse(lastCompletedAt) - Date.parse(start) : null,
      activeCompletedTurnMs: completed.length && completed.every(turn => turn.durationMs !== null)
        ? completed.reduce((total, turn) => total + turn.durationMs, 0) : null,
      cliVersion: /^\d+\.\d+\.\d+$/.test(metadata.cli_version) ? metadata.cli_version : null,
      lifetimeDurationMs: null,
      turns: publicTurns
    }
  }
}

async function safeDirectory(dir) {
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const stat = await lstat(dir)
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Evidence directory must not be a link')
}

async function writeChanged(file, value) {
  const old = await lstat(file).catch(error => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
  if (old && !old.isFile()) throw new Error('Evidence destination must be an ordinary file')
  if (old && await readFile(file, 'utf8') === value) return
  const temporary = file + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(temporary, value, { mode: 0o600, flag: 'wx' })
    await rename(temporary, file)
  } finally {
    await rm(temporary, { force: true })
  }
}

export async function collect(root, home, review) {
  const sources = new Map()
  for (const folder of ['sessions', 'archived_sessions']) {
    const dir = join(home, folder)
    const names = await readdir(dir, { recursive: true, withFileTypes: true }).catch(error => {
      if (error.code !== 'ENOENT') throw error
      return []
    })
    for (const entry of names) {
      if (!entry.isFile() || !entry.name.endsWith('.jsonl')) continue
      const source = await parseFile(join(entry.parentPath, entry.name), root)
      if (!source) continue
      const prior = sources.get(source.metadata.id)
      if (!prior || source.raw.startsWith(prior.raw)) sources.set(source.metadata.id, source)
      else if (!prior.raw.startsWith(source.raw)) throw new Error('Conflicting copies of a project rollout')
    }
  }
  if (!sources.size) throw new Error('No exact-workspace Codex session logs found')
  const privateDir = join(root, '.codex-evidence-private')
  await safeDirectory(privateDir)
  const sessions = []
  for (const source of sources.values()) {
    const key = keyOf(source.metadata.id)
    const snapshot = summarize(source, review[key])
    // Store only project dialogue/tool records, not system prompts, account state or hidden reasoning.
    await writeChanged(join(privateDir, key + '.json'), JSON.stringify(snapshot.private, null, 2) + '\n')
    if (snapshot.public.turns.length) sessions.push(snapshot.public)
  }
  sessions.sort((a, b) => (a.startedAt ?? '').localeCompare(b.startedAt ?? '') || a.key.localeCompare(b.key))
  return { schemaVersion: 1, project: 'FaultLab', sessions,
    unavailable: {
      trueSessionLifetime: 'No reliable session-close event. Reported span ends at the last completed turn.',
      humanConfirmation: 'Logged model, effort and mode are runtime telemetry, not human confirmation.',
      tokens: 'Latest completed-turn counters; null means not logged. Cached and reasoning tokens are subsets.',
      review: 'Null means no reviewed stage attribution, excerpts, commands, tests, skills or commit linkage yet.',
      liveTurns: 'Incomplete turns are omitted from public rollups; their recorded dialogue may be retained privately.',
      sourceScope: 'Only project-root rollouts available on this machine; omitted or non-retained events cannot be recovered.'
    }
  }
}

function markdown(manifest) {
  const lines = ['# FaultLab — recovered Codex evidence', '',
    'Generated from completed turns in exact-workspace local Codex logs. Full recorded dialogue and tool payloads are private. See [collection guide](../collection.md) and [manifest](./manifest.json).', '']
  for (const session of manifest.sessions) {
    lines.push('## ' + session.kind + ' session ' + session.key, '',
      'Started ' + (session.startedAt ?? 'unavailable') + '; last completed turn ' +
      (session.lastCompletedAt ?? 'unavailable') + '. Elapsed: ' +
      (session.elapsedThroughLastCompletedTurnMs ?? 'unavailable') + ' ms; completed turn time: ' +
      (session.activeCompletedTurnMs ?? 'unavailable') + ' ms.', '')
    for (const turn of session.turns) {
      const notes = turn.reviewed
      lines.push('### Turn ' + turn.ordinal + ' — ' + (notes?.stage ?? 'Unreviewed'), '',
        (turn.runtime?.model ?? 'Unavailable model') + ' / effort ' +
        (turn.runtime?.effort ?? 'unavailable') + ' / mode ' + (turn.runtime?.mode ?? 'unavailable') +
        '; ' + (turn.durationMs ?? 'unavailable') + ' ms, ' + (turn.tokens.total_tokens ?? 'unavailable') +
        ' total tokens, ' + turn.toolCalls.length + ' logged tool calls.', '')
      if (!notes) continue
      for (const [label, value] of Object.entries(notes)) {
        if (label === 'stage') continue
        lines.push('- **' + label + ':** ' + (Array.isArray(value) ? value.join('; ') || 'none' : value ?? 'unavailable'))
      }
      lines.push('')
    }
  }
  lines.push('## Unavailable or withheld', '', ...Object.values(manifest.unavailable).map(note => '- ' + note), '')
  return lines.join('\n')
}

async function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const home = resolve(process.env.CODEX_HOME || join(homedir(), '.codex'))
  const review = JSON.parse(await readFile(join(root, 'evidence', 'reviewed-turns.json'), 'utf8'))
  const manifest = await collect(root, home, review)
  const out = join(root, 'evidence', 'submission')
  await safeDirectory(out)
  const available = new Set(manifest.sessions.map(session => session.key))
  if (Object.keys(review).some(key => !available.has(key))) {
    throw new Error('Reviewed historical rollout missing; existing public pack left intact')
  }
  await writeChanged(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  await writeChanged(join(out, 'README.md'), markdown(manifest))
  console.log('Collected ' + manifest.sessions.length + ' sessions with completed turns.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    // Do not print filesystem paths or raw log fragments.
    console.error('Evidence collection failed:', error.code ?? (/^(Malformed project|No exact-workspace|Reviewed historical|Conflicting copies)/.test(error.message)
      ? error.message : 'check project log availability, format and output permissions'))
    process.exitCode = 1
  })
}
