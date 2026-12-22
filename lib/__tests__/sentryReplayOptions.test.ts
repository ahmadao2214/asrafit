import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  nativeReplayOptions,
  REPLAY_TEST_ENVIRONMENT,
  SENTRY_REPLAY_PRIVACY,
  sentryReplayRates,
} from '../sentryReplayOptions'

const root = join(__dirname, '../..')
const DSN = 'https://public@o1.ingest.sentry.io/2'

describe('Sentry replay rates', () => {
  it('are zero in every environment while the build switch is off', () => {
    const environments = ['development', 'preview', 'testflight', 'production', 'replay-test', '']
    expect(environments.map((environment) => sentryReplayRates(false, environment))).toEqual(
      environments.map(() => ({ session: 0, onError: 0 }))
    )
  })

  it('record on error only wherever real people are, even with the switch on', () => {
    const environments = ['preview', 'testflight', 'production', 'development', '', 'Replay-Test']
    expect(environments.map((environment) => sentryReplayRates(true, environment))).toEqual(
      environments.map(() => ({ session: 0, onError: 1 }))
    )
  })

  it('record every session only in the isolated test environment', () => {
    expect(sentryReplayRates(true, REPLAY_TEST_ENVIRONMENT)).toEqual({ session: 1, onError: 1 })
  })
})

describe('native options', () => {
  const options = nativeReplayOptions({
    dsn: DSN,
    environment: 'preview',
    rates: { session: 0, onError: 1 },
  })

  it('carry no athlete data: the DSN and environment are the only text', () => {
    const text = Object.entries(options).filter(([, value]) => typeof value === 'string')
    expect(text).toEqual([
      ['dsn', DSN],
      ['environment', 'preview'],
    ])
    // Nor any place to put some: a user, a scope, tags or a release name
    const holders = ['user', 'initialScope', 'tags', 'contexts', 'release', 'dist']
    expect(holders.filter((key) => key in options)).toEqual([])
  })

  it('turn every native collector off, so replay is all the native side does', () => {
    // Everything on: the native SDK itself. Everything else must stay off.
    const on = Object.entries(options)
      .filter(([, value]) => value === true)
      .map(([key]) => key)
    expect(on).toEqual(['enableNative', 'autoInitializeNativeSdk'])
    expect(options.sendDefaultPii).toBe(false)
    expect(options.attachScreenshot).toBe(false)
    expect(options.attachViewHierarchy).toBe(false)
    expect(options.enableNativeCrashHandling).toBe(false)
    expect(options.enableAutoSessionTracking).toBe(false)
    expect(options.enableSwizzling).toBe(false)
    expect(options.maxBreadcrumbs).toBe(0)
    expect(options.tracesSampleRate).toBe(0)
  })

  it('mask all text, images and vectors, and never read a request', () => {
    expect(options.mobileReplayOptions).toBe(SENTRY_REPLAY_PRIVACY)
    expect(SENTRY_REPLAY_PRIVACY).toEqual({
      maskAllText: true,
      maskAllImages: true,
      maskAllVectors: true,
      captureSurfaceViews: false,
      networkDetailAllowUrls: [],
      networkCaptureBodies: false,
    })
  })
})

describe('what ships', () => {
  it('no eas.json profile or workflow turns replay on or uses the test environment', () => {
    const workflows = join(root, '.github/workflows')
    const files = [
      join(root, 'eas.json'),
      ...readdirSync(workflows).map((name) => join(workflows, name)),
    ]
    const hits = files.filter((file) => /_REPLAY|replay-test/.test(readFileSync(file, 'utf8')))
    expect(hits).toEqual([])
  })
})

/** The recorder uses the SDK's own wrapper, which it doesn't export. An upgrade must keep it. */
describe('the installed Sentry SDK', () => {
  const sdk = join(root, 'node_modules/@sentry/react-native')
  const read = (path: string) => readFileSync(join(sdk, path), 'utf8')

  it('still has every wrapper method the recorder calls', () => {
    const wrapper = read('dist/js/wrapper.d.ts')
    const missing = [
      'initNativeSdk',
      'closeNativeSdk',
      'startReplay',
      'startReplayBuffering',
      'stopReplay',
      'getCurrentReplayId',
    ].filter((method) => !wrapper.includes(`${method}(`))
    expect(missing).toEqual([])
  })

  it('still names the mask view the recorder looks for', () => {
    expect(read('dist/js/replay/CustomMask.js')).toContain("'RNSentryReplayMask'")
  })
})
