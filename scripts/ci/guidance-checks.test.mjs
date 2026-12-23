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
  findSpinners,
  findUnmappedFlows,
  readRepoFile,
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

  it('ignores unused local wrappers and sibling exports even in the same file', () => {
    const files = ['app/form.tsx']
    const read = readTree({
      'app/form.tsx': [
        'const Unused = () => <KeyboardAvoidingView />',
        'export const Other = () => <KeyboardAvoidingView />',
        'export default function Form() { return <TextInput /> }',
      ].join('\n'),
    })
    expect(findKeyboardGaps(files, read)).toEqual(files)
  })

  it('checks local named exports and flags an input with no traceable root', () => {
    const files = ['components/Form.tsx', 'components/Other.tsx']
    const read = readTree({
      'components/Form.tsx':
        'const Form = () => <KeyboardAvoidingView><TextInput /></KeyboardAvoidingView>; export { Form as DefaultForm }',
      'components/Other.tsx': 'const Other = () => <TextInput />',
    })
    expect(findKeyboardGaps(files, read)).toEqual(['components/Other.tsx'])
  })

  it('ignores commented wrappers and a shadowed top-level component', () => {
    const files = ['app/home.tsx']
    for (const body of [
      'return <>{/* <SafeAreaView><KeyboardAvoidingView> */}<TextInput /></>',
      'const Frame = View; return <Frame><TextInput /></Frame>',
    ]) {
      const read = readTree({
        'app/home.tsx':
          'export const Frame = () => <SafeAreaView><KeyboardAvoidingView /></SafeAreaView>\n' +
          'export default function Home() {' +
          body +
          '}',
      })
      expect(findKeyboardGaps(files, read)).toEqual(files)
      expect(findSafeAreaGaps(files, read)).toEqual(files)
    }
  })

  const home = ['app/home.tsx']
  function withFrame(component) {
    return readTree({
      'app/home.tsx':
        'const Frame = () => <SafeAreaView><KeyboardAvoidingView /></SafeAreaView>\n' +
        'export default ' +
        component,
    })
  }

  it('takes either inset hook as safe-area handling, and no other', () => {
    const read = (hook) =>
      readTree({
        'app/home.tsx': `export default function Home() { const insets = ${hook}(); return <View pt={insets.top} /> }`,
      })
    expect(findSafeAreaGaps(home, read('useSafeAreaInsets'))).toEqual([])
    expect(findSafeAreaGaps(home, read('useWindowInsets'))).toEqual([])
    expect(findSafeAreaGaps(home, read('useKeyboardInsets'))).toEqual(home)
  })

  it('ignores unused JSX even when the value is logged', () => {
    const read = withFrame(
      'function Home() { const unused = <Frame />; console.log(unused); return <TextInput /> }'
    )
    expect(findKeyboardGaps(home, read)).toEqual(home)
    expect(findSafeAreaGaps(home, read)).toEqual(home)
  })

  it('ignores a top-level frame shadowed by a destructured prop or local', () => {
    for (const component of [
      'function Home({ Frame }) { return <Frame><TextInput /></Frame> }',
      '({ layout: Frame }) => <Frame><TextInput /></Frame>',
      'function Home(props) { const { Frame } = props; return <Frame><TextInput /></Frame> }',
    ]) {
      const read = withFrame(component)
      expect(findKeyboardGaps(home, read)).toEqual(home)
      expect(findSafeAreaGaps(home, read)).toEqual(home)
    }
  })

  it('follows JSX values used by the returned layout', () => {
    const read = withFrame(
      'function Home() { const panel = <Frame><TextInput /></Frame>; const content = panel; return <View>{content}</View> }'
    )
    expect(findKeyboardGaps(home, read)).toEqual([])
    expect(findSafeAreaGaps(home, read)).toEqual([])
  })

  it('follows a component in a parenthesized or memoized default export', () => {
    const files = ['app/home.tsx']
    for (const value of ['(Form)', 'memo(Form)', 'React.memo((Form))']) {
      const read = readTree({
        'app/home.tsx':
          'const Form = () => <SafeAreaView><KeyboardAvoidingView><TextInput /></KeyboardAvoidingView></SafeAreaView>\n' +
          'export default ' +
          value,
      })
      expect(findKeyboardGaps(files, read)).toEqual([])
      expect(findSafeAreaGaps(files, read)).toEqual([])
    }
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

  it('reports sign-in when only SignInScreen loses its insets', () => {
    const read = readWithout(SAFE_AREA, /\/SignInScreen\.tsx$/)
    expect(findSafeAreaGaps(routes, read)).toEqual(['app/(auth)/sign-in.tsx'])
  })

  it('follows a rendered re-export through an import cycle', () => {
    const files = ['app/screen.tsx']
    const tree = {
      'app/screen.tsx': "import { Layout } from '../components'\nexport default () => <Layout />",
      'components/index.ts': "export { default as Layout } from './Layout'",
      'components/Layout.tsx':
        "import Route from '../app/screen'\n" +
        "import { SafeAreaView } from 'react-native-safe-area-context'\n" +
        'export default () => <><Route /><SafeAreaView /></>',
    }
    expect(findSafeAreaGaps(files, readTree(tree))).toEqual([])
    tree['components/Layout.tsx'] = tree['components/Layout.tsx'].replace('<SafeAreaView />', '')
    expect(findSafeAreaGaps(files, readTree(tree))).toEqual(files)
  })

  it('only credits the imported export and the local components it renders', () => {
    const files = ['app/home.tsx']
    const tree = {
      'app/home.tsx': "import { Screen } from '../Screen'\nexport default () => <Screen />",
      'Screen.tsx': [
        'export const Padded = () => <SafeAreaView />',
        'export function Screen() { return <View /> }',
      ].join('\n'),
    }
    expect(findSafeAreaGaps(files, readTree(tree))).toEqual(files)
    tree['Screen.tsx'] = tree['Screen.tsx'].replace('<View />', '<Padded />')
    expect(findSafeAreaGaps(files, readTree(tree))).toEqual([])
  })

  it('gives a screen no credit for the insets of its loading screen', () => {
    const files = ['app/home.tsx']
    const tree = {
      'app/home.tsx':
        "import { LoadingScreen } from '../LoadingScreen'\n" +
        'export default () => (ready ? <View /> : <LoadingScreen />)',
      'LoadingScreen.tsx': 'export const LoadingScreen = () => <SafeAreaView />',
    }
    expect(findSafeAreaGaps(files, readTree(tree))).toEqual(files)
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

describe('no spinners', () => {
  it('reports a spinner however it is imported, and ignores comments and copy', () => {
    const tree = {
      'components/Tamagui.tsx': "import { Spinner, Text } from 'tamagui'",
      'components/Renamed.tsx': "import { Spinner as Wait } from 'tamagui'",
      'app/native.tsx': "import { ActivityIndicator } from 'react-native'",
      'app/namespace.tsx':
        "import * as RN from 'react-native'\nexport default () => <RN.ActivityIndicator />",
      'hooks/useWait.ts': "const { ActivityIndicator } = require('react-native')",
      'components/Mark.tsx': "// not a Spinner\nexport const Mark = () => <Text>{'Spinner'}</Text>",
    }
    expect(findSpinners(Object.keys(tree), readTree(tree))).toEqual(Object.keys(tree).slice(0, -1))
  })

  it('finds none in the app: every wait uses components/loading', () => {
    const files = tracked.filter(
      (file) => /^(?:app|components|hooks)\/.+\.tsx?$/.test(file) && !file.includes('/__tests__/')
    )
    expect(files.length).toBeGreaterThan(100)
    expect(findSpinners(files, readRepoFile)).toEqual([])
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
