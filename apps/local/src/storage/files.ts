import { createHash, randomUUID } from 'node:crypto'
import { closeSync, existsSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readdirSync,
  readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'

export const sha256 = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex')
const normalize = (path: string) => process.platform === 'win32' ? path.toLowerCase() : path
const names = /^(?:[a-f0-9-]{36}(?:_[a-f0-9-]{36})?\.(?:json|png)|preferences\.json|\.write-[a-f0-9-]{36}\.tmp)$/
type Bucket = 'scenarios' | 'revisions' | 'runs' | 'artifacts' | 'comparisons' | 'settings'
const buckets: Bucket[] = ['scenarios', 'revisions', 'runs', 'artifacts', 'comparisons', 'settings']
const rootError = 'FaultLab storage contains an unsafe or inaccessible path.'

export function dataDirectory() {
  const directory = process.env.FAULTLAB_DATA_DIR || join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'FaultLab')
  const root = resolve(directory)
  const checkout = normalize(resolve('.'))
  if (normalize(root) === checkout || normalize(root).startsWith(checkout + sep)) {
    throw new Error('FaultLab storage must be outside the source checkout.')
  }
  return root
}

function checkDirectory(path: string) {
  const stat = lstatSync(path)
  if (!stat.isDirectory() || stat.isSymbolicLink() || normalize(realpathSync.native(path)) !== normalize(path)) {
    throw new Error(rootError)
  }
}

function prepareDirectory(path: string) {
  const parent = dirname(path)
  if (parent !== path) prepareDirectory(parent)
  if (!existsSync(path)) {
    try { mkdirSync(path, { mode: 0o700 }) }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error }
  }
  checkDirectory(path)
}

// The OS owns the single-writer lease, so killing the controller cannot leave
// a stale PID or make a second process guess whether a lock can be removed.
async function lease(root: string) {
  const windows = process.platform === 'win32'
  const digest = sha256(normalize(root))
  const server = createServer(socket => socket.destroy())
  const endpoint = windows ? { path: '\\\\.\\pipe\\FaultLab-' + digest, exclusive: true }
    : { host: '127.0.0.1', port: 49152 + Number.parseInt(digest.slice(0, 4), 16) % 16384, exclusive: true }
  await new Promise<void>((done, reject) => {
    server.once('error', reject)
    server.listen(endpoint, () => { server.off('error', reject); done() })
  }).catch(() => { throw new Error('FaultLab could not obtain exclusive ownership of this data directory.') })
  server.unref()
  return () => new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done()))
}

export class DataFiles {
  static async open(directory: string) {
    const root = resolve(directory)
    prepareDirectory(root)
    const release = await lease(root)
    const files = new DataFiles(root, release)
    try {
      for (const bucket of buckets) prepareDirectory(join(root, bucket))
      return files
    } catch {
      await release()
      throw new Error(rootError)
    }
  }

  private readonly root: string
  readonly close: () => Promise<void>

  private constructor(root: string, close: () => Promise<void>) {
    this.root = root
    this.close = close
  }

  private directory(bucket: Bucket) {
    checkDirectory(this.root)
    const path = join(this.root, bucket)
    checkDirectory(path)
    return path
  }

  private path(bucket: Bucket, name: string) {
    if (!names.test(name)) throw new Error(rootError)
    return join(this.directory(bucket), name)
  }

  private stat(path: string) {
    try {
      const stat = lstatSync(path)
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 ||
          normalize(realpathSync.native(path)) !== normalize(path)) throw new Error(rootError)
      return stat
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    }
  }

  list(bucket: Bucket) { return readdirSync(this.directory(bucket)).filter(name => names.test(name)) }

  size(bucket: Bucket, name: string) { return this.stat(this.path(bucket, name))?.size ?? 0 }

  read(bucket: Bucket, name: string, limit: number) {
    const path = this.path(bucket, name)
    const stat = this.stat(path)
    if (!stat) return undefined
    if (stat.size > limit) throw new Error('Oversized storage record.')
    const fd = openSync(path, 'r')
    try {
      const opened = fstatSync(fd)
      if (!opened.isFile() || opened.nlink !== 1 || opened.ino !== stat.ino || opened.dev !== stat.dev || opened.size !== stat.size) {
        throw new Error(rootError)
      }
      const bytes = readFileSync(fd)
      if (bytes.length !== stat.size) throw new Error('Incomplete storage record.')
      return bytes
    } finally { closeSync(fd) }
  }

  write(bucket: Bucket, name: string, content: Buffer | string, replace = false) {
    const path = this.path(bucket, name)
    if (this.stat(path) && !replace) throw new Error('Storage record already exists.')
    const temp = this.path(bucket, '.write-' + randomUUID() + '.tmp')
    const fd = openSync(temp, 'wx', 0o600)
    try {
      try { writeFileSync(fd, content); fsyncSync(fd) }
      finally { closeSync(fd) }
      renameSync(temp, path)
    } finally { this.removeTemp(bucket, temp) }
  }

  private removeTemp(bucket: Bucket, path: string) {
    // Best effort only: never mask a successful replace or delete an unknown file.
    try { this.remove(bucket, basename(path)) } catch { /* preserved for inspection */ }
  }

  remove(bucket: Bucket, name: string) {
    const path = this.path(bucket, name)
    if (this.stat(path)) unlinkSync(path)
  }

  usage() {
    let bytes = 0
    for (const bucket of buckets) {
      for (const name of this.list(bucket)) {
        try { bytes += this.size(bucket, name) } catch { /* do not measure linked records */ }
      }
    }
    return bytes
  }
}
