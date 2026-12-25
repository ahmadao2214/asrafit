import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { filesToCheck, localChangedFiles } from './check-format.mjs'

describe('the files format:check looks at on your machine', () => {
  let dir
  const git = (...args) => {
    const result = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
      cwd: dir,
      encoding: 'utf8',
    })
    if (result.status !== 0) throw new Error(result.stderr)
  }
  const write = (name, text = 'x') => fs.writeFileSync(path.join(dir, name), text)

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-format-'))
    git('init', '-q', '-b', 'main')
    write('.gitignore', 'ignored.ts')
    write('old.ts')
    git('add', '.')
    git('commit', '-qm', 'main')
  })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  // Five of nine formatting failures in CI sat in an older commit, which the local check skipped.
  it('covers every commit on the branch, edits, and new files, but not ignored ones', () => {
    git('checkout', '-qb', 'work')
    write('first.ts')
    git('add', '.')
    git('commit', '-qm', 'one')
    write('second.ts')
    git('add', '.')
    git('commit', '-qm', 'two')
    write('old.ts', 'edited')
    write('new.ts')
    write('ignored.ts')
    expect(localChangedFiles({ base: 'main', cwd: dir }).sort()).toEqual([
      'first.ts',
      'new.ts',
      'old.ts',
      'second.ts',
    ])
  })

  it('leaves out what main changed after the branch left it', () => {
    git('checkout', '-qb', 'work')
    git('checkout', '-q', 'main')
    write('main-only.ts')
    git('add', '.')
    git('commit', '-qm', 'later on main')
    git('checkout', '-q', 'work')
    expect(localChangedFiles({ base: 'main', cwd: dir })).toEqual([])
  })

  it('uses the whole branch here, and the event in CI', () => {
    const from = { local: () => 'branch', ci: (event, before) => [event, before] }
    expect(filesToCheck({}, from)).toBe('branch')
    expect(filesToCheck({ CI: 'true' }, from)).toEqual(['', ''])
    expect(filesToCheck({ GITHUB_EVENT_NAME: 'push', GITHUB_PUSH_BEFORE: 'abc' }, from)).toEqual([
      'push',
      'abc',
    ])
  })

  it('says so when it cannot find the base, instead of passing', () => {
    expect(localChangedFiles({ base: 'origin/nowhere', cwd: dir })).toBeNull()
  })
})
