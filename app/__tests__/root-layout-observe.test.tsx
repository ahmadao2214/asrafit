import { readdirSync, readFileSync } from 'fs'
import { join, relative } from 'path'
import type { ComponentType } from 'react'

// #366: Expo Go and builds from before #360 have no ExpoObserve native module.
// Importing expo-observe there throws at launch, so the root layout must not
// load it unless the binary has it, and must still use it when it does.

let mockNativeModules: Record<string, object | undefined> = {}
let mockPlatformOS = 'ios'
jest.mock('expo', () => {
  const actual = jest.requireActual('expo')
  return {
    ...actual,
    Platform: Object.defineProperty({ ...actual.Platform }, 'OS', { get: () => mockPlatformOS }),
    requireOptionalNativeModule: (name: string) => mockNativeModules[name] ?? null,
  }
})

const mockObservePackageLoads = jest.fn()
const mockConfigure = jest.fn()
const mockSetConsent = jest.fn(() => Promise.resolve())
const mockMarkInteractive = jest.fn()
const mockWrap = jest.fn((Component: ComponentType) => {
  const Wrapped = () => <Component />
  Wrapped.displayName = 'ObserveRoot'
  return Wrapped
})
jest.mock('expo-observe', () => {
  mockObservePackageLoads()
  return {
    Observe: {
      configure: mockConfigure,
      setConsent: mockSetConsent,
      markInteractive: mockMarkInteractive,
    },
    ObserveRoot: { wrap: mockWrap },
  }
})

jest.mock('../../tamagui-web.css', () => ({}))
jest.mock('expo-router', () => ({
  DarkTheme: { colors: {} },
  DefaultTheme: { colors: {} },
  ThemeProvider: ({ children }: { children: React.ReactNode }) => children,
  SplashScreen: { preventAutoHideAsync: jest.fn(), hide: jest.fn() },
  Stack: () => null,
}))
jest.mock('expo-font', () => ({ useFonts: () => [false, null] }))
jest.mock('../../lib/sentry', () => ({ initSentry: jest.fn() }))
jest.mock('../../hooks/useReducedMotion', () => ({
  primeReducedMotion: jest.fn(),
}))
jest.mock('../../components/RootErrorBoundary', () => ({
  RootErrorBoundary: () => null,
}))
jest.mock('../../components/launch/LaunchBoundary', () => {
  const { Text: MockText } = jest.requireActual('react-native')
  return { LaunchBoundary: () => <MockText>launch</MockText> }
})

type Render = typeof import('@testing-library/react-native/pure').render

// A fresh module registry per case, so lib/observeRuntime checks the native
// modules again. The renderer comes from the same registry as the layout's
// React, or its hooks would see a second copy.
function loadRootLayout(): { RootLayout: ComponentType; render: Render } {
  let loaded: { RootLayout: ComponentType; render: Render } | undefined
  jest.isolateModules(() => {
    loaded = {
      RootLayout: require('../_layout').default,
      render: require('@testing-library/react-native/pure').render,
    }
  })
  return loaded!
}

describe('root layout and Expo Observe (#366)', () => {
  beforeEach(() => {
    mockObservePackageLoads.mockClear()
    mockConfigure.mockClear()
    mockWrap.mockClear()
    mockSetConsent.mockClear()
    mockMarkInteractive.mockClear()
    mockPlatformOS = 'ios'
  })

  it('never loads expo-observe when the binary has no ExpoObserve module (Expo Go)', () => {
    mockNativeModules = { ExpoAppMetrics: {} }
    const { RootLayout, render } = loadRootLayout()

    expect(mockObservePackageLoads).not.toHaveBeenCalled()
    expect(mockConfigure).not.toHaveBeenCalled()
    expect(mockWrap).not.toHaveBeenCalled()
    expect(RootLayout.displayName).not.toBe('ObserveRoot')
    const screen = render(<RootLayout />)
    expect(screen.getByText('launch')).toBeTruthy()
    screen.unmount()
  })

  it('never loads expo-observe when only ExpoAppMetrics is missing', () => {
    mockNativeModules = { ExpoObserve: {} }
    loadRootLayout()

    expect(mockObservePackageLoads).not.toHaveBeenCalled()
    expect(mockConfigure).not.toHaveBeenCalled()
  })

  it('configures Observe and wraps the root when the native modules exist', () => {
    mockNativeModules = { ExpoObserve: {}, ExpoAppMetrics: {} }
    const { RootLayout, render } = loadRootLayout()

    expect(mockObservePackageLoads).toHaveBeenCalledTimes(1)
    expect(mockConfigure).toHaveBeenCalledTimes(1)
    expect(mockConfigure).toHaveBeenCalledWith(
      expect.objectContaining({
        errorHandlingEnabled: false,
        integrations: {
          'expo-router': {
            filteredParams: expect.arrayContaining(['id', 'notes']),
          },
        },
      })
    )
    expect(mockWrap).toHaveBeenCalledTimes(1)
    expect(RootLayout.displayName).toBe('ObserveRoot')
    const screen = render(<RootLayout />)
    expect(screen.getByText('launch')).toBeTruthy()
    screen.unmount()
  })

  it('makes the consent and interactive calls no-ops without Observe, and forwards them with it', async () => {
    const load = (): typeof import('../../lib/observeRuntime') => {
      let runtime: typeof import('../../lib/observeRuntime') | undefined
      jest.isolateModules(() => {
        runtime = require('../../lib/observeRuntime')
      })
      return runtime!
    }

    mockNativeModules = {}
    const missing = load()
    expect(missing.observeAvailable).toBe(false)
    await expect(missing.setObserveConsent('granted')).resolves.toBeUndefined()
    missing.markObserveInteractive({ params: { entry: 'index' } })
    expect(mockObservePackageLoads).not.toHaveBeenCalled()

    mockNativeModules = { ExpoObserve: {}, ExpoAppMetrics: {} }
    const present = load()
    expect(present.observeAvailable).toBe(true)
    await present.setObserveConsent('not-granted')
    present.markObserveInteractive({ params: { entry: 'index' } })
    expect(mockSetConsent).toHaveBeenCalledWith('not-granted')
    expect(mockMarkInteractive).toHaveBeenCalledWith({
      params: { entry: 'index' },
    })
  })

  it('loads expo-observe on web, which has no native modules', () => {
    mockPlatformOS = 'web'
    mockNativeModules = {}
    loadRootLayout()

    expect(mockObservePackageLoads).toHaveBeenCalledTimes(1)
    expect(mockConfigure).toHaveBeenCalledTimes(1)
    expect(mockWrap).toHaveBeenCalledTimes(1)
  })
})

describe('expo-observe imports (#366)', () => {
  // Jest mocks the package, so a new static import elsewhere would pass every
  // other test and still crash Expo Go at launch. Only lib/observeRuntime.ts
  // may load it; type-only imports are erased and are fine.
  it('loads expo-observe and expo-app-metrics only from lib/observeRuntime.ts', () => {
    const root = join(__dirname, '..', '..')
    const files: string[] = []
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name)
        if (entry.isDirectory()) {
          if (entry.name !== '__tests__' && entry.name !== 'node_modules') walk(path)
        } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
          files.push(path)
        }
      }
    }
    for (const dir of ['app', 'components', 'hooks', 'lib']) walk(join(root, dir))

    const runtimeLoad =
      /(from\s+|require\(\s*|import\(\s*)['"]expo-(observe|app-metrics)(\/[^'"]*)?['"]/
    const offenders = files
      .map((file) => relative(root, file))
      .filter((file) => file !== join('lib', 'observeRuntime.ts'))
      .flatMap((file) =>
        readFileSync(join(root, file), 'utf8')
          .split('\n')
          .map((line, i) => ({ line: line.trim(), at: `${file}:${i + 1}` }))
          .filter(({ line }) => runtimeLoad.test(line) && !/^(import|export)\s+type\b/.test(line))
          .map(({ at, line }) => `${at}: ${line}`)
      )
    expect(offenders).toEqual([])
  })
})
