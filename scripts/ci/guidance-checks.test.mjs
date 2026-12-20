import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {
  KEYBOARD_EXEMPT,
  KEYBOARD_HANDLING,
  KNOWN_UNMAPPED_NATIVE_FLOWS,
  SAFE_AREA,
  SAFE_AREA_EXEMPT,
  findKeyboardGaps,
  findMissingDocPaths,
  findOrphanTests,
  findSafeAreaGaps,
  findUnmappedFlows,
  reaches,
  readRepoFile,
  relativeImports,
  root,
} from './guidance-checks.mjs'
import { bunTestFiles, discoverJestTests } from './run-bun-tests.mjs'

// Each rule gets a passing fixture and a failing one. The passing fixtures are
// the real files AGENTS.md points at; the failing ones are the same files with
// the safeguard taken out, so a check that stops seeing the real code fails here.
const tracked = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
  .stdout.split('\0')
  .filter(Boolean)
const uiFiles = tracked.filter(
  (file) => /^(?:app|components)\/.+\.tsx$/.test(file) && !file.includes('/__tests__/')
)

// Apply a fixture edit only to repo paths that match `only`.
function readWithout(pattern, only, replacement = 'removed(') {
  const global = new RegExp(pattern.source, 'g')
  return (file) => {
    const source = readRepoFile(file)
    return source !== null && only.test(file) ? source.replace(global, replacement) : source
  }
}

// A small in-memory tree for the cases the repo has no example of.
function readTree(tree) {
  return (file) => tree[file] ?? null
}

describe('import following', () => {
  it('reads value imports and re-exports, across lines, and skips type imports', () => {
    const source = [
      "import React from 'react'",
      "import { Shell } from './Shell'",
      'import {\n  Sheet,\n  Field,\n} from "../system"',
      "import type { Scheme } from '../lib/sportTokens'",
      "export { Part } from './Part'",
    ].join('\n')
    expect(relativeImports(source)).toEqual(['./Shell', '../system', './Part'])
  })

  it('finds a pattern two imports away and stops on an import cycle', () => {
    const read = readTree({
      'app/a.tsx': "import { B } from '../components/B'",
      'components/B.tsx': "import { C } from './c'\nimport { A } from '../app/a'",
      'components/c/index.ts': "export { C } from './C'",
      'components/c/C.tsx': 'const insets = useSafeAreaInsets()',
    })
    expect(reaches('app/a.tsx', SAFE_AREA, read)).toBe(true)
    expect(reaches('app/a.tsx', KEYBOARD_HANDLING, read)).toBe(false)
  })
})

describe('keyboard avoidance', () => {
  const signIn = 'components/screens/onboarding/SignInScreen.tsx'
  const maxSheet = 'components/screens/record/MaxSheet.tsx'

  it('passes the real sign-in screen and a sheet that inherits it from SystemSheet', () => {
    expect(findKeyboardGaps([signIn, maxSheet], readRepoFile)).toEqual([])
  })

  it('reports sign-in when only its keyboard wrapper is replaced', () => {
    const read = readWithout(/(<\/?)KeyboardAvoidingView\b/, /\/SignInScreen\.tsx$/, '$1View')
    expect(findKeyboardGaps([signIn, maxSheet], read)).toEqual([signIn])
  })

  it('reports MaxSheet when only SystemSheet loses its keyboard handling', () => {
    const read = readWithout(KEYBOARD_HANDLING, /\/SystemSheet\.tsx$/)
    expect(findKeyboardGaps([signIn, maxSheet], read)).toEqual([maxSheet])
  })

  it('follows a rendered alias through named re-exports and skips unused imports', () => {
    const read = readTree({
      'app/form.tsx': [
        "import { Panel as Layout } from '../components'",
        "import Wrapper from '../components/Wrapper'",
        '<Layout><TextInput /></Layout>',
      ].join('\n'),
      'components/index.ts': [
        "export { Shell as Panel } from './shells'",
        "export { default as Wrapper } from './Wrapper'",
      ].join('\n'),
      'components/shells/index.ts': "export { default as Shell } from '../Shell'",
      'components/Shell.tsx': 'export default function Shell() { return <KeyboardAvoidingView /> }',
      'components/Wrapper.tsx':
        'export default function Wrapper() { return <KeyboardAvoidingView /> }',
    })
    const files = ['app/form.tsx']
    expect(findKeyboardGaps(files, read)).toEqual([])
    const withoutShell = (file) =>
      file === 'components/Shell.tsx'
        ? 'export default function Shell() { return <View /> }'
        : read(file)
    expect(findKeyboardGaps(files, withoutShell)).toEqual(files)
  })

  it('ignores files without a text input, and honours a stated exemption', () => {
    const read = readTree({
      'components/Form.tsx': '<TextInput value={value} />',
      'components/Label.tsx': '<Text>Name</Text>',
    })
    const files = ['components/Form.tsx', 'components/Label.tsx']
    expect(findKeyboardGaps(files, read)).toEqual(['components/Form.tsx'])
    expect(findKeyboardGaps(files, read, { 'components/Form.tsx': 'web only' })).toEqual([])
  })

  it('finds no input in the app without keyboard handling in reach', () => {
    expect(findKeyboardGaps(uiFiles, readRepoFile, KEYBOARD_EXEMPT)).toEqual([])
  })
})

describe('safe areas', () => {
  const routes = ['app/(auth)/sign-in.tsx', 'app/(athlete)/workout/execute/[id].tsx']

  it('passes real route files whose screen component applies the insets', () => {
    expect(findSafeAreaGaps(routes, readRepoFile)).toEqual([])
  })

  it('fails those same routes once the insets are removed from components/', () => {
    expect(findSafeAreaGaps(routes, readWithout(SAFE_AREA, /^components\//))).toEqual(routes)
  })

  it('checks route screens only: not layouts, +html, tests or components', () => {
    const read = readTree({})
    const files = [
      'app/(athlete)/new.tsx',
      'app/(athlete)/_layout.tsx',
      'app/+html.tsx',
      'app/__tests__/new.test.tsx',
      'components/Card.tsx',
    ]
    expect(findSafeAreaGaps(files, read)).toEqual(['app/(athlete)/new.tsx'])
  })

  it('finds no route screen in the app without safe-area handling in reach', () => {
    expect(findSafeAreaGaps(tracked, readRepoFile, SAFE_AREA_EXEMPT)).toEqual([])
  })

  it('keeps only the exemptions that are still needed', () => {
    const stillFailing = findSafeAreaGaps(tracked, readRepoFile)
    expect(Object.keys(SAFE_AREA_EXEMPT).sort()).toEqual(stillFailing.sort())
    expect(Object.keys(KEYBOARD_EXEMPT)).toEqual(findKeyboardGaps(uiFiles, readRepoFile))
  })
})

describe('orphan tests', () => {
  const owned = [...bunTestFiles(), ...discoverJestTests()]

  it('finds a runner for every tracked test file', () => {
    expect(findOrphanTests(tracked, owned)).toEqual([])
  })

  it('reports a test where neither runner looks', () => {
    const misplaced = [
      // Next to the component instead of in __tests__/: Jest's react-native project skips it.
      'components/workout/SetRow.test.tsx',
      // A .tsx test in a bun test root, which only collects .test.ts there.
      'lib/__tests__/format.test.tsx',
      // A directory neither runner knows.
      'utils/__tests__/math.test.ts',
    ]
    expect(findOrphanTests([...tracked, ...misplaced], owned)).toEqual(misplaced)
    expect(findOrphanTests(['lib/format.ts', 'docs/test.md'], owned)).toEqual([])
  })
})

describe('journeys without a feature-map entry', () => {
  const featuresDir = path.join(root, '.claude/skills/verify-wander-fit/features')
  const featureDocs = Object.fromEntries(
    fs
      .readdirSync(featuresDir)
      .filter((name) => name.endsWith('.md'))
      .map((name) => [name, fs.readFileSync(path.join(featuresDir, name), 'utf8')])
  )
  // Web flows are already held to this by scripts/verify/feature-map.test.mjs.
  const nativeFlows = tracked.filter((file) => /^\.maestro\/native\/[^/]+\.ya?ml$/.test(file))

  it('accepts a flow with a feature file of its name, or one a feature file names', () => {
    const docs = {
      'sign-in.md': '# Sign in',
      'workout-reorder.md': 'Run `.maestro/native/workout-queue-reorder.yaml`.',
    }
    expect(
      findUnmappedFlows(
        ['.maestro/native/sign-in.yaml', '.maestro/native/workout-queue-reorder.yaml'],
        docs
      )
    ).toEqual([])
  })

  it('reports a new flow that nothing in the feature map mentions', () => {
    expect(findUnmappedFlows(['.maestro/native/brand-new-journey.yaml'], featureDocs)).toEqual([
      '.maestro/native/brand-new-journey.yaml',
    ])
  })

  it('has no unmapped native flow beyond the recorded baseline', () => {
    expect(nativeFlows.length).toBeGreaterThan(0)
    expect(findUnmappedFlows(nativeFlows, featureDocs)).toEqual(KNOWN_UNMAPPED_NATIVE_FLOWS)
  })
})

describe('paths named in AGENTS.md', () => {
  const exists = (file) => fs.existsSync(path.join(root, file))

  it('reports a path that does not exist and skips placeholders', () => {
    const text = [
      'Reference: `/components/workout/SetEditSheet.tsx` and `lib/__tests__/calculations.test.ts`.',
      'Put it in `components/<area>/__tests__/<ComponentName>.test.tsx` or `app/**/__tests__/`.',
    ].join('\n')
    expect(findMissingDocPaths(text, exists)).toEqual(['components/workout/SetEditSheet.tsx'])
  })

  it('finds every file AGENTS.md names', () => {
    expect(findMissingDocPaths(readRepoFile('AGENTS.md'), exists)).toEqual([])
  })
})
