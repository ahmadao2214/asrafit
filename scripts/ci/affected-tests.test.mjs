import { affectedTests, buildGraph, isShared, parseOptions, readLinks } from './affected-tests.mjs'

const pick = (sources, changed, deleted = []) => {
  const graph = buildGraph([...Object.keys(sources), ...deleted], (file) => sources[file] ?? '')
  const tests = Object.keys(sources).filter((file) => file.includes('.test.'))
  return [...affectedTests({ graph, tests, changed }).keys()].sort()
}

describe('which tests a change can break', () => {
  it('follows imports through other files, and leaves the rest alone', () => {
    const sources = {
      'lib/a.ts': `import { b } from './b'`,
      'lib/b.ts': `export { c } from './c'`,
      'lib/c.ts': `export const c = 1`,
      'lib/__tests__/a.test.ts': `import { a } from '../a'`,
      'lib/__tests__/other.test.ts': `import { d } from '../d'`,
    }
    expect(pick(sources, ['lib/c.ts'])).toEqual(['lib/__tests__/a.test.ts'])
    expect(pick(sources, ['lib/__tests__/other.test.ts'])).toEqual(['lib/__tests__/other.test.ts'])
  })

  it('sees require, import(), jest.mock and requireActual', () => {
    const { imports } = readLinks(`
      const a = require('../a')
      const b = await import('./b')
      jest.mock('../c', () => ({}))
      const d = jest.requireActual<typeof import('../d')>('../d')
      import './e'
    `)
    expect(imports.sort()).toEqual(['../a', '../c', '../d', './b', './e'])
  })

  it('ignores imports that are only types, but not a mixed one', () => {
    const { imports } = readLinks(`
      import type { A } from './types'
      export type { B } from './more-types'
      import { type C, real } from './mixed'
    `)
    expect(imports).toEqual(['./mixed'])
    // A type of our own above a re-export must not swallow the re-export.
    expect(readLinks("export type Mode = number\n\nexport { bump } from './bump'").imports).toEqual(
      ['./bump']
    )
  })

  it('counts every platform version of an import', () => {
    const sources = {
      'components/Dial.tsx': '',
      'components/Dial.web.tsx': '',
      'components/__tests__/Dial.test.tsx': `import { Dial } from '../Dial'`,
    }
    expect(pick(sources, ['components/Dial.web.tsx'])).toEqual([
      'components/__tests__/Dial.test.tsx',
    ])
  })

  // CI run 51551636915: a move left another file importing the old path.
  it('runs the tests above an import whose file was deleted', () => {
    const sources = {
      'lib/ink.ts': `import { bump } from './bump'`,
      'lib/__tests__/ink.test.ts': `import { ink } from '../ink'`,
    }
    expect(pick(sources, ['lib/bump.ts'], ['lib/bump.ts'])).toEqual(['lib/__tests__/ink.test.ts'])
  })

  it('counts a file or a folder that a test names in order to read it', () => {
    const sources = {
      'lib/__tests__/doc.test.ts': `readFileSync(join(ROOT, 'DESIGN.md'))`,
      'lib/__tests__/clip.test.ts':
        'readFileSync(join(__dirname, `../fixtures/clips/${name}.json`))',
      'lib/__tests__/words.test.ts': `expect(title).toBe('DESIGN.md')`,
      'lib/fixtures/clips/squat.json': '',
      'DESIGN.md': '',
    }
    expect(pick(sources, ['DESIGN.md'])).toEqual(['lib/__tests__/doc.test.ts'])
    expect(pick(sources, ['lib/fixtures/clips/squat.json'])).toEqual(['lib/__tests__/clip.test.ts'])
  })

  it('always runs a test that lists a folder, itself or through a helper', () => {
    const sources = {
      'scripts/flows.mjs': `export const all = () => fs.readdirSync(dir)`,
      'scripts/flows.test.mjs': `import { all } from './flows.mjs'`,
      'scripts/plain.test.mjs': '',
      'app/new.tsx': '',
    }
    expect(pick(sources, ['app/new.tsx'])).toEqual(['scripts/flows.test.mjs'])
    expect(pick(sources, [])).toEqual([])
  })

  it('gives a convex-test suite the whole backend, but no other test', () => {
    const sources = {
      'jest/convexModules.ts': `fs.readdirSync(convexDir)`,
      'convex/plans.ts': '',
      'convex/__tests__/guards.test.ts': `import { convexModules } from '../../jest/convexModules'`,
      'convex/__tests__/math.test.ts': `import { add } from '../math'`,
    }
    expect(pick(sources, ['convex/plans.ts'])).toEqual(['convex/__tests__/guards.test.ts'])
    expect(pick({ ...sources, 'app/x.tsx': '' }, ['app/x.tsx'])).toEqual([])
  })

  it('reads its options, and refuses one it does not know', () => {
    expect(parseOptions([])).toEqual({ list: false, base: 'origin/main', workers: '2' })
    expect(parseOptions(['--list', '--base=HEAD~1', '--workers', '1'])).toEqual({
      list: true,
      base: 'HEAD~1',
      workers: '1',
    })
    for (const typo of [['--lst'], ['lib/a.ts'], ['--base']])
      expect(() => parseOptions(typo)).toThrow('Unknown option')
  })

  it('knows the files that reach every test', () => {
    const files = [
      'bun.lock',
      'jest.config.js',
      'jest/skiaMock.tsx',
      'patches/x.patch',
      'scripts/ci/node-test-split.cjs',
    ]
    expect([...files, 'lib/a.ts'].filter(isShared)).toEqual(files)
  })
})
