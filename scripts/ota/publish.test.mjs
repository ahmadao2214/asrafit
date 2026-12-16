import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { bundleProblems, checkoutProblems, parseArgs, profileForChannel } from './publish.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
const fingerprintConfig = createRequire(import.meta.url)('../../fingerprint.config.js')

describe('ota:publish options', () => {
  it('defaults to production iOS and needs a message', () => {
    expect(parseArgs(['--message', 'Fix rest timer'])).toEqual({
      message: 'Fix rest timer',
      channel: 'production',
      platform: 'ios',
      dryRun: false,
    })
    expect(() => parseArgs([])).toThrow('--message')
    expect(() => parseArgs(['--message', '--dry-run'])).toThrow('needs a value')
    expect(() => parseArgs(['--message', 'x', '--platform', 'web'])).toThrow('--platform')
    expect(() => parseArgs(['--message', 'x', '--dryrun'])).toThrow('Unknown option')
  })
})

describe('ota:publish env', () => {
  const easJson = readJson('eas.json')

  it('uses the env of the profile that listens on the channel', () => {
    const { name, env } = profileForChannel(easJson, 'production')
    expect(name).toBe('production')
    expect(env).toEqual(easJson.build.production.env)
  })

  it('refuses a channel with no builds or no backend address', () => {
    expect(() => profileForChannel(easJson, 'nope')).toThrow('No eas.json build profile')
    expect(() => profileForChannel(easJson, 'development')).toThrow('EXPO_PUBLIC_CONVEX_URL')
  })
})

describe('ota:publish bundle check', () => {
  const env = {
    EXPO_PUBLIC_CONVEX_URL: 'https://fleet-mallard-22.convex.cloud',
    EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_abc',
  }
  const bundle = (...parts) => Buffer.from(['\x00\xff', ...parts, '\x00'].join('\x01'), 'latin1')

  it('passes a bundle with the production values', () => {
    expect(
      bundleProblems(bundle(...Object.values(env), 'https://happy-otter-123.convex.cloud'), env)
    ).toEqual([])
  })

  it('stops a bundle that lost its env or points at another backend', () => {
    expect(bundleProblems(bundle(), env)).toHaveLength(2)
    expect(
      bundleProblems(
        bundle(...Object.values(env), 'https://accomplished-tapir-54.convex.cloud'),
        env
      )
    ).toEqual(['it names another backend, accomplished-tapir-54.convex.cloud'])
  })
})

describe('ota:publish checkout', () => {
  it('ships production only from a clean commit on main', () => {
    expect(checkoutProblems({ status: '', headOnMain: true })).toEqual([])
    expect(checkoutProblems({ status: ' M app.json\n', headOnMain: false })).toHaveLength(2)
  })
})

describe('update compatibility', () => {
  const transform = (config) =>
    fingerprintConfig.fileHookTransform(
      { type: 'contents', id: 'expoConfig' },
      JSON.stringify(config),
      true,
      'utf8'
    )

  it('only offers an update to builds with the same native code', () => {
    const { expo } = readJson('app.json')
    expect(expo.runtimeVersion).toEqual({ policy: 'fingerprint' })
    expect(expo.updates.url).toBe(`https://u.expo.dev/${expo.extra.eas.projectId}`)
  })

  it('gives a laptop and an EAS build the same fingerprint', () => {
    const withSentry = (options) => ({ plugins: ['a', ['@sentry/react-native/expo', options]] })
    expect(transform(withSentry({ disableAutoUpload: true }))).toBe(
      transform(withSentry({ disableAutoUpload: false, organization: 'o', project: 'p' }))
    )
    expect(transform({ plugins: ['a'] })).not.toBe(transform({ plugins: ['a', 'b'] }))
  })
})
