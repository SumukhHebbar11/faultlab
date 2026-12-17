import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Windows x64 required')
mkdirSync('dist', { recursive: true })
execFileSync(join(process.env.SystemRoot!, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'), [
  '/nologo', '/platform:x64', '/out:' + join('dist', 'Job.exe'), join('apps/local/src/runner/Job.cs')
], { stdio: 'inherit', windowsHide: true })
