import fs from 'node:fs'
import path from 'node:path'
import { APP_NAME } from '../appName'

const ROOT = path.resolve(__dirname, '../..')
const SOURCE_DIRS = ['app', 'components', 'hooks', 'lib', 'convex']

/** Old display names athletes must not read again. */
const OLD_NAME = /wander[\s_-]?fit|asra[\s_-]fit/i

/**
 * Technical identities that keep their names on purpose: bundle and package
 * id, Expo slug, URL schemes, placeholder origin, storage keys and the MCP server id.
 * They are removed before the check, so only copy is left to match.
 */
const TECHNICAL_IDS = [
  /com\.offseason\.asrafit/g,
  /asrafit:\/\//g,
  /wanderfit:\/\//g,
  /\basra-fit\b/g,
  /\bwander-fit\b/g,
  /https:\/\/wanderfit-beta\.vercel\.app\b/g,
  /'wanderfit'/g,
  /\bwanderfit\.firstRunDraft\.v1\b/g,
  /\bwanderfit\.ageGateBlocked\.v1\b/g,
  /\bwanderfit\.ageCheckRestriction\.v2\b/g,
  /\bwanderfit\.invalid\b/g,
]

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(full)
    return /\.tsx?$/.test(entry.name) ? [full] : []
  })
}

describe('app display name', () => {
  it('is AsraFit', () => {
    expect(APP_NAME).toBe('AsraFit')
  })

  it('does not bring an old name back into app, component, hook, lib or Convex source', () => {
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
