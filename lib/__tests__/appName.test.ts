import fs from 'node:fs'
import path from 'node:path'
import { APP_NAME } from '../appName'

const ROOT = path.resolve(__dirname, '../..')
const SOURCE_DIRS = ['app', 'components', 'hooks', 'lib']

/** Old display names athletes must not read again. */
const OLD_NAME = /asra[\s_-]?fit|wander[\s-]fit/i

/**
 * Technical identities that keep the old name on purpose (bundle and package
 * id, Expo slug, URL scheme). They are removed before the check, so only copy
 * is left to match.
 */
const TECHNICAL_IDS = [/com\.offseason\.asrafit/g, /asrafit:\/\//g, /\basra-fit\b/g]

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(full)
    return /\.tsx?$/.test(entry.name) ? [full] : []
  })
}

describe('app display name', () => {
  it('is WanderFit', () => {
    expect(APP_NAME).toBe('WanderFit')
  })

  it('does not bring an old name back into app, component, hook or lib source', () => {
    const hits = SOURCE_DIRS.flatMap((dir) => sourceFiles(path.join(ROOT, dir))).flatMap((file) =>
      fs
        .readFileSync(file, 'utf8')
        .split('\n')
        .map((line, i) => ({ line: TECHNICAL_IDS.reduce((l, id) => l.replace(id, ''), line), i }))
        .filter(({ line }) => OLD_NAME.test(line))
        .map(({ i }) => `${path.relative(ROOT, file)}:${i + 1}`)
    )
    expect(hits).toEqual([])
  })
})
