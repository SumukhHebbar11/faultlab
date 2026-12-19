import { spawn } from 'node:child_process'

// Fixed test fixture only. Unlike Chromium, this child stays alive on pipe
// loss. The timer bounds its lifetime even if job containment regresses.
if (process.argv[2] === 'descendant') {
  setTimeout(() => process.exit(1), 30_000)
  process.stdout.write('alive')
} else {
  process.once('message', message => {
    if (message !== 'start') process.exit(1)
    // Avoid libuv's additional parent-lifetime job. Windows still inherits
    // the guardian's no-breakaway job; the test requires its accounting.
    const child = spawn(process.execPath, [import.meta.filename, 'descendant'], {
      detached: true, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore']
    })
    child.stdout.once('data', () => process.send!('alive'))
  })
}
