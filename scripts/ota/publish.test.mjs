import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import {
  alreadyLive,
  bundleProblems,
  checkoutProblems,
  shouldSkip,
  supersededOnly,
  exportEnv,
  launchBundle,
  parseArgs,
  storedEnvProbe,
  storedFlagProblems,
  updateEnvProblems,
} from './publish.mjs'
import { profileForChannel, runtimeEnv } from '../release/channel-env.mjs'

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
      skipIfSuperseded: false,
    })
    expect(parseArgs(['--message', 'x', '--skip-if-superseded']).skipIfSuperseded).toBe(true)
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

  it('reads TestFlight env from the production EAS environment, outside the production gate', () => {
    const found = profileForChannel(easJson, 'testflight')
    expect(found).toMatchObject({ name: 'testflight', environment: 'production', store: true })
    expect(found.env.EXPO_PUBLIC_CONVEX_URL).toBe(
      easJson.build.production.env.EXPO_PUBLIC_CONVEX_URL
    )
    expect(updateEnvProblems('testflight', found.env)).toEqual([])
  })

  it('treats only internal profiles as non-store channels', () => {
    expect(profileForChannel(easJson, 'production')).toMatchObject({ store: true })
    expect(profileForChannel(easJson, 'preview')).toMatchObject({
      environment: 'preview',
      store: false,
    })
  })

  it("resolves a channel's runtime version with its builds' env, not the shell's", () => {
    const shell = { PATH: '/bin', EXPO_PUBLIC_APPLE_SIGN_IN: '0' }
    for (const channel of ['testflight', 'preview', 'production']) {
      expect(runtimeEnv(easJson, channel, shell)).toEqual({
        PATH: '/bin',
        ...profileForChannel(easJson, channel).env,
        EXPO_NO_DOTENV: '1',
      })
    }
    // The Apple entitlement is part of the native code: 1 keeps it, as in builds 84 and 14
    expect(runtimeEnv(easJson, 'testflight', shell).EXPO_PUBLIC_APPLE_SIGN_IN).toBe('1')
  })

  it('refuses a channel with no builds or no backend address', () => {
    expect(() => profileForChannel(easJson, 'nope')).toThrow('No eas.json build profile')
    expect(() => profileForChannel(easJson, 'development')).toThrow('EXPO_PUBLIC_CONVEX_URL')
  })
})

describe('ota:publish export env', () => {
  const env = { EXPO_PUBLIC_CONVEX_URL: 'https://prod.example' }

  it('adds the public values stored on EAS and lets eas.json win', () => {
    const stored = {
      EXPO_PUBLIC_CONVEX_URL: 'dev',
      EXPO_PUBLIC_POSTHOG_HOST: 'ph',
      CONVEX_CLERK_ISSUER: 'https://clerk.example.com',
      TOKEN: 'secret',
    }
    expect(exportEnv(`Loaded variables\nOTA_ENV:${JSON.stringify(stored)}\n`, env)).toEqual({
      EXPO_PUBLIC_CONVEX_URL: 'https://prod.example',
      EXPO_PUBLIC_POSTHOG_HOST: 'ph',
      CONVEX_CLERK_ISSUER: 'https://clerk.example.com',
      EXPO_NO_DOTENV: '1',
    })
    expect(() => exportEnv('not signed in', env)).toThrow('Could not read')
  })
})

describe('ota:publish stored Apple flag', () => {
  const env = { EXPO_PUBLIC_APPLE_SIGN_IN: '1' }
  const printed = (stored) => `noise\nOTA_ENV:${JSON.stringify(stored)}\n`

  it('stops when a stored value would change the runtime version of the upload', () => {
    expect(storedFlagProblems(printed({ EXPO_PUBLIC_APPLE_SIGN_IN: '0' }), env)).toEqual([
      "the EXPO_PUBLIC_APPLE_SIGN_IN stored on EAS differs from eas.json's",
    ])
  })

  it("does not mistake the shell's own flag for a stored one", () => {
    const shell = { PATH: '/bin', EXPO_PUBLIC_APPLE_SIGN_IN: '0' }
    expect(storedEnvProbe(shell)).toEqual({ PATH: '/bin' })
    expect(storedFlagProblems(printed(storedEnvProbe(shell)), env)).toEqual([])
  })

  it('passes when nothing is stored or it agrees', () => {
    expect(storedFlagProblems(printed({}), env)).toEqual([])
    expect(storedFlagProblems(printed(env), env)).toEqual([])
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

describe('ota:publish launch bundle', () => {
  it('reads the bundle metadata.json names for the platform', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ota-test-'))
    try {
      fs.writeFileSync(path.join(dir, 'a.hbc'), 'ios code')
      const fileMetadata = { ios: { bundle: 'a.hbc' } }
      fs.writeFileSync(path.join(dir, 'metadata.json'), JSON.stringify({ fileMetadata }))
      expect(launchBundle(dir, 'ios').toString()).toBe('ios code')
      expect(() => launchBundle(dir, 'android')).toThrow('no android bundle')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('ota:publish checkout', () => {
  it("ships production only from a clean copy of main's latest commit", () => {
    expect(checkoutProblems({ status: '', head: 'b', main: 'b' })).toEqual([])
    expect(checkoutProblems({ status: '', head: 'a', main: 'b' })).toHaveLength(1)
    // CI skips quietly when only a newer merge is in the way, never over uncommitted changes
    expect(supersededOnly(checkoutProblems({ status: '', head: 'a', main: 'b' }))).toBe(true)
    expect(supersededOnly(checkoutProblems({ status: ' M x', head: 'a', main: 'b' }))).toBe(false)
    expect(supersededOnly(checkoutProblems({ status: ' M x', head: 'b', main: 'b' }))).toBe(false)
    // Android preview (internal) also skips once main moved on, so a re-run can't ship older code
    const stale = checkoutProblems({ status: ' M x', head: 'a', main: 'b' })
    expect(shouldSkip(stale, { store: false })).toBe(true)
    expect(shouldSkip(stale, { store: true })).toBe(false)
    expect(
      shouldSkip(checkoutProblems({ status: '', head: 'b', main: 'b' }), { store: false })
    ).toBe(false)
    expect(checkoutProblems({ status: ' M app.json\n', head: 'b', main: 'b' })).toHaveLength(1)
  })

  it('publishes a commit once: skips when the channel already has it', () => {
    expect(alreadyLive({ gitCommitHash: 'abc' }, 'abc')).toBe(true)
    expect(alreadyLive({ gitCommitHash: 'old' }, 'abc')).toBe(false)
    expect(alreadyLive(null, 'abc')).toBe(false)
    // A rollback to the build's own code is not this commit's update
    expect(alreadyLive({ gitCommitHash: 'abc', isRollBackToEmbedded: true }, 'abc')).toBe(false)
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
    expect(transform(withSentry({ useNativeInit: true }))).not.toBe(
      transform(withSentry({ useNativeInit: false }))
    )
    expect(transform({ plugins: ['a'] })).not.toBe(transform({ plugins: ['a', 'b'] }))
  })
})
