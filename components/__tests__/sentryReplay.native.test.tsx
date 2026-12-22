import React from 'react'
import { AppState, Platform, Text, TurboModuleRegistry, UIManager } from 'react-native'
import { render } from '@testing-library/react-native'
import { resolveSentryConfig } from '../../lib/sentryPii'
import { __resetSessionReplayForTests, syncSessionReplay } from '../../lib/sessionReplay'

const mockNative = {
  initNativeSdk: jest.fn(async (_options: Record<string, unknown>) => true),
  closeNativeSdk: jest.fn(async () => {}),
  startReplay: jest.fn(async () => {}),
  startReplayBuffering: jest.fn(async () => {}),
  stopReplay: jest.fn(async () => {}),
  getCurrentReplayId: jest.fn((): string | null => null),
}
jest.mock('@sentry/react-native/dist/js/wrapper', () => ({ NATIVE: mockNative }))

const mockReplayIntegration = jest.fn((options: object) => ({ name: 'MobileReplay', options }))
const mockInit = jest.fn((_options: { integrations: { name: string }[] }) => {})
/** The client's listeners, called in the order they were added, as Sentry does. */
let mockListeners: ((context: { replay_id?: string }) => void)[] = []
const mockCapture = jest.fn((_error: Error) => 'evt-1')
const mockOn = (hook: string, listener: never) => {
  if (hook === 'createDsc') mockListeners.push(listener)
}
jest.mock('@sentry/react-native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native')
  return {
    init: (options: never) => mockInit(options),
    expoRouterIntegration: () => ({ name: 'ExpoRouter' }),
    mobileReplayIntegration: (options: object) => mockReplayIntegration(options),
    captureException: (error: Error) => mockCapture(error),
    withScope: (run: (scope: object) => void) =>
      run({ setTag: jest.fn(), setContext: jest.fn(), setLevel: jest.fn() }),
    getClient: () => ({
      getOptions: () => ({ enabled: true }),
      getTransport: () => ({}),
      on: mockOn,
    }),
    Mask: (props: object) => <View testID="replay-mask" {...props} />,
  }
})

// The installed integration, which keeps the last replay ID it saw. Loaded here: a cold
// load inside a test can outlast its five seconds.
const { mobileReplayIntegration } = jest.requireActual<
  typeof import('@sentry/react-native/dist/js/replay/mobilereplay')
>('@sentry/react-native/dist/js/replay/mobilereplay')

type NativeReplayModule = typeof import('../../lib/sentryReplay.native')
type SentryModule = typeof import('../../lib/sentry')

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const FLAG = 'EXPO_PUBLIC_SENTRY_MOBILE_REPLAY'
// Restored key by key: Expo's env module keeps the first process.env object
const ENV_KEYS = [FLAG, 'EXPO_PUBLIC_SENTRY_DSN', 'EXPO_PUBLIC_SENTRY_ENABLE_IN_DEV']

function config(environment = 'preview') {
  return resolveSentryConfig(
    {
      EXPO_PUBLIC_SENTRY_DSN: 'https://public@o1.ingest.sentry.io/2',
      EXPO_PUBLIC_SENTRY_ENVIRONMENT: environment,
    },
    false
  )
}

/** A fresh module each time: the recorder registers once per app start. */
function load() {
  let module!: NativeReplayModule
  let controller!: { syncSessionReplay: typeof syncSessionReplay }
  jest.isolateModules(() => {
    module = require('../../lib/sentryReplay.native')
    controller = require('../../lib/sessionReplay')
  })
  return { ...module, sync: controller.syncSessionReplay }
}

let canMask: jest.SpyInstance
let controls: Record<string, unknown>
let appState: (state: string) => void

beforeEach(() => {
  jest.clearAllMocks()
  mockListeners = []
  delete process.env[FLAG]
  controls = {
    initNativeSdk: () => {},
    startReplay: () => {},
    startReplayBuffering: () => {},
    stopReplay: () => {},
  }
  jest
    .spyOn(TurboModuleRegistry, 'get')
    .mockImplementation((name) => (name === 'RNSentry' ? controls : null) as never)
  canMask = jest.spyOn(UIManager, 'hasViewManagerConfig').mockReturnValue(true)
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appState = listener as never
    return { remove: jest.fn() } as never
  })
})

afterEach(() => {
  jest.restoreAllMocks()
  __resetSessionReplayForTests()
  for (const key of ENV_KEYS) delete process.env[key]
})

describe('Sentry replay on iOS', () => {
  it('adds nothing and records nothing in a build without the switch', async () => {
    const { registerSentryReplay, sentryReplayIntegrations, sync } = load()
    expect(sentryReplayIntegrations()).toEqual([])
    registerSentryReplay(config())
    sync('sentry', 'user_a')
    await settle()
    expect(mockReplayIntegration).not.toHaveBeenCalled()
    expect(mockNative.initNativeSdk).not.toHaveBeenCalled()
    expect(AppState.addEventListener).not.toHaveBeenCalled()
  })

  it('does not start the native SDK just because the switch is on', async () => {
    process.env[FLAG] = '1'
    const { registerSentryReplay, sync } = load()
    registerSentryReplay(config())
    sync(null, 'user_a')
    await settle()
    expect(mockNative.initNativeSdk).not.toHaveBeenCalled()
  })

  it('keeps only the last minute, for errors, once the gate says yes', async () => {
    process.env[FLAG] = '1'
    const { registerSentryReplay, sync } = load()
    registerSentryReplay(config())
    sync('sentry', 'user_a')
    await settle()
    expect(mockNative.initNativeSdk).toHaveBeenCalledTimes(1)
    expect(mockNative.initNativeSdk.mock.calls[0][0]).toMatchObject({
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 1,
      sendDefaultPii: false,
    })
    // The account that started it is nowhere in what native code gets
    expect(JSON.stringify(mockNative.initNativeSdk.mock.calls)).not.toContain('user_a')
    expect(mockNative.startReplayBuffering).toHaveBeenCalledTimes(1)
    expect(mockNative.startReplay).not.toHaveBeenCalled()

    appState('background')
    expect(mockNative.stopReplay).toHaveBeenCalledTimes(2)
  })

  it('does nothing on Android, whatever calls it', async () => {
    jest.replaceProperty(Platform, 'OS', 'android')
    process.env[FLAG] = '1'
    const { registerSentryReplay, sentryReplayIntegrations, sync } = load()
    expect(sentryReplayIntegrations()).toEqual([])
    registerSentryReplay(config())
    sync('sentry', 'user_a')
    await settle()
    expect(mockNative.initNativeSdk).not.toHaveBeenCalled()
  })

  it('records whole sessions only in the test environment', async () => {
    process.env[FLAG] = '1'
    const { registerSentryReplay, sync } = load()
    registerSentryReplay(config('replay-test'))
    sync('sentry', 'user_a')
    await settle()
    expect(mockNative.startReplay).toHaveBeenCalledTimes(1)
    expect(mockNative.startReplayBuffering).not.toHaveBeenCalled()
  })

  it('refuses to record in a build that cannot hide the excluded screens', async () => {
    process.env[FLAG] = '1'
    canMask.mockReturnValue(false)
    const { registerSentryReplay, sync } = load()
    registerSentryReplay(config())
    sync('sentry', 'user_a')
    await settle()
    expect(mockNative.initNativeSdk).not.toHaveBeenCalled()
  })

  it.each(['startReplay', 'startReplayBuffering', 'stopReplay'])(
    'refuses to record in a build without %s, which the SDK would report as done',
    async (control) => {
      process.env[FLAG] = '1'
      delete controls[control]
      const { registerSentryReplay, sync } = load()
      registerSentryReplay(config())
      sync('sentry', 'user_a')
      await settle()
      expect(mockNative.initNativeSdk).not.toHaveBeenCalled()
    }
  )

  it('never puts one athlete’s replay ID on the next athlete’s errors', async () => {
    process.env[FLAG] = '1'
    mobileReplayIntegration({}).setup?.({
      on: mockOn,
      getOptions: () => ({}),
    } as never)
    const { registerSentryReplay, sync } = load()
    registerSentryReplay(config())
    const header = () => {
      const context: { replay_id?: string } = {}
      for (const listener of mockListeners) listener(context)
      return context
    }
    expect(mockListeners).toHaveLength(2)

    mockNative.getCurrentReplayId.mockReturnValue('replay-of-a')
    sync('sentry', 'user_a')
    await settle()
    expect(header()).toEqual({ replay_id: 'replay-of-a' })

    // Signed out: the integration alone still answers with A's ID
    sync(null, null)
    mockNative.getCurrentReplayId.mockReturnValue(null)
    const alone: { replay_id?: string } = {}
    mockListeners[0](alone)
    expect(alone.replay_id).toBe('replay-of-a')
    expect(header()).toEqual({})
    await settle()
    expect(header()).toEqual({})

    mockNative.getCurrentReplayId.mockReturnValue('replay-of-b')
    sync('sentry', 'user_b')
    await settle()
    expect(header()).toEqual({ replay_id: 'replay-of-b' })
  })

  it('never registers without a DSN', async () => {
    process.env[FLAG] = '1'
    const { registerSentryReplay, sync } = load()
    registerSentryReplay(resolveSentryConfig({}, false))
    sync('sentry', 'user_a')
    await settle()
    expect(mockNative.initNativeSdk).not.toHaveBeenCalled()
  })

  it('links an error to a replay only while one is recording', async () => {
    process.env[FLAG] = '1'
    const { registerSentryReplay, sentryReplayIntegrations, sync } = load()
    sentryReplayIntegrations()
    registerSentryReplay(config())
    const options = mockReplayIntegration.mock.calls[0][0] as {
      beforeErrorSampling: () => boolean
      maskAllText: boolean
    }
    expect(options.maskAllText).toBe(true)
    expect(options.beforeErrorSampling()).toBe(false)
    sync('sentry', 'user_a')
    await settle()
    expect(options.beforeErrorSampling()).toBe(true)
    sync(null, 'user_a')
    expect(options.beforeErrorSampling()).toBe(false)
  })
})

describe('crash reporting beside replay', () => {
  function initWith(flag: string | undefined) {
    if (flag) process.env[FLAG] = flag
    else delete process.env[FLAG]
    process.env.EXPO_PUBLIC_SENTRY_DSN = 'https://public@o1.ingest.sentry.io/2'
    process.env.EXPO_PUBLIC_SENTRY_ENABLE_IN_DEV = 'true'
    let sentry!: SentryModule
    let sync!: typeof syncSessionReplay
    jest.isolateModules(() => {
      // Jest resolves the web file here; use the one phones get
      jest.doMock('../../lib/sentryReplay', () =>
        jest.requireActual('../../lib/sentryReplay.native')
      )
      sentry = require('../../lib/sentry')
      sync = require('../../lib/sessionReplay').syncSessionReplay
    })
    sentry.initSentry()
    const { integrations, ...options } = mockInit.mock.calls.at(-1)![0]
    return { sentry, sync, options, integrations: integrations.map(({ name }) => name) }
  }

  it('gets the same Sentry.init options with the switch off, and only a link to replay with it on', () => {
    const off = initWith(undefined)
    const on = initWith('1')
    expect(off.integrations).toEqual(['ExpoRouter'])
    expect(on.integrations).toEqual(['ExpoRouter', 'MobileReplay'])
    expect(JSON.stringify(on.options)).toBe(JSON.stringify(off.options))
    expect(on.options).toMatchObject({
      enableNative: false,
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 0,
    })
  })

  it('still reports errors when replay fails to start', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {})
    mockNative.initNativeSdk.mockRejectedValueOnce(new Error('native init failed'))
    const { sentry, sync } = initWith('1')
    sync('sentry', 'user_a')
    await settle()
    const error = new Error('render failed')
    expect(sentry.captureBoundaryError(error, { boundary: 'root' })).toBe('evt-1')
    expect(mockCapture).toHaveBeenCalledWith(error)
  })
})

describe('what a replay cannot see on a phone', () => {
  const { ReplayExcludedSurface } =
    require('../ReplayExcludedSurface') as typeof import('../ReplayExcludedSurface')

  it('covers an excluded screen with Sentry’s mask in a build with the switch', () => {
    process.env[FLAG] = '1'
    const { getByTestId, getByText } = render(
      <ReplayExcludedSurface>
        <Text>Profile</Text>
      </ReplayExcludedSurface>
    )
    expect(getByTestId('replay-mask')).toContainElement(getByText('Profile'))
  })

  it('adds no view in every other build', () => {
    const { queryByTestId, toJSON } = render(
      <ReplayExcludedSurface>
        <Text>Profile</Text>
      </ReplayExcludedSurface>
    )
    expect(queryByTestId('replay-mask')).toBeNull()
    expect(toJSON()).toMatchObject({ type: 'Text' })
  })
})
