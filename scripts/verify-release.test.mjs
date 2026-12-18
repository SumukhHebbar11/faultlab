import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

test('release verification checks the checksum and exact source bytes before extraction', async () => {
  const root = await mkdtemp(join(tmpdir(), 'faultlab-package-test-'))
  try {
    const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
    git('init', '--quiet')
    git('config', 'core.autocrlf', 'false')
    await mkdir(join(root, 'nested'))
    await writeFile(join(root, 'nested', 'source.txt'), 'original\n')
    git('add', 'nested/source.txt')
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'Original')
    const commit = git('rev-parse', 'HEAD')
    const zip = join(root, 'source.zip')
    const sums = join(root, 'SHA256SUMS.txt')
    const destination = join(root, 'verified')
    const script = fileURLToPath(new URL('./verify-release.ps1', import.meta.url))
    const run = () => spawnSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-File', script,
      '-Archive', zip, '-Checksums', sums, '-Commit', commit, '-Destination', destination,
      '-ArchiveRoot', 'faultlab-fixture',
    ], { cwd: root, encoding: 'utf8' })
    const archive = (revision, prefix = 'faultlab-fixture/') =>
      git('archive', '--format=zip', '--prefix=' + prefix, '-o', zip, revision)
    const writeChecksum = async () => {
      const digest = createHash('sha256').update(await readFile(zip)).digest('hex')
      await writeFile(sums, digest + '  source.zip\n')
    }

    archive(commit)
    await writeFile(sums, '0'.repeat(64) + '  source.zip\n')
    let result = run()
    assert.equal(result.status, 1)
    assert.match(result.stderr, /Archive SHA-256 mismatch/)
    await assert.rejects(readFile(join(destination, 'nested', 'source.txt')), { code: 'ENOENT' })

    archive(commit, 'wrong-root/')
    await writeChecksum()
    result = run()
    assert.equal(result.status, 1)
    assert.match(result.stderr, /Archive entry is outside the expected root/)

    await writeFile(join(root, 'nested', 'source.txt'), 'modified\n')
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qam', 'Changed')
    archive('HEAD')
    await writeChecksum()
    result = run()
    assert.equal(result.status, 1)
    assert.match(result.stderr, /Archive content differs from the commit/)
    await assert.rejects(readFile(join(destination, 'nested', 'source.txt')), { code: 'ENOENT' })

    archive(commit)
    await writeChecksum()
    result = run()
    assert.equal(result.status, 0, result.stderr)
    assert.equal(await readFile(join(destination, 'nested', 'source.txt'), 'utf8'), 'original\n')
    result = run()
    assert.equal(result.status, 1)
    assert.match(result.stderr, /Destination already exists/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
