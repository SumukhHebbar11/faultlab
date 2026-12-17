import { listen } from './server.ts'

const port = Number(process.argv[2] ?? 4175)
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Choose a loopback port between 1024 and 65535.')
const app = await listen(port)
console.log(`FaultLab console: ${app.origin}`)
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => { void app.close().catch(() => { process.exitCode = 1 }) })
}
