import { command, type Observation } from './protocol.ts'
import { execute } from './browser.ts'

const proceed = Promise.withResolvers<void>()
const stop = new AbortController()
let started = false

function emit(message: Observation) {
  process.send!(message)
}

process.on('disconnect', onDisconnect)
process.on('message', async data => {
  const message = command.parse(data)
  if (message.kind === 'proceed') return proceed.resolve()
  if (message.kind !== 'start') return stop.abort(message.kind)
  if (started) process.exit(1)
  started = true
  try {
    const outcome = await execute(message.probe, emit, proceed.promise, stop.signal)
    emit({ kind: 'done', outcome })
  } catch (error) {
    // Only emit a bounded diagnostic category; no URL, raw page data or stack.
    const line = error instanceof Error && error.stack?.match(/browser\.(?:ts|js):\d+/)?.[0]
    console.error('worker execution error:', line || 'setup or shutdown')
    emit({ kind: 'done', outcome: { reason: 'executionError' } })
  }
  process.off('disconnect', onDisconnect)
  process.disconnect()
})

function onDisconnect() { process.exit(1) }
