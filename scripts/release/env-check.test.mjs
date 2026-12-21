import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  clerkFrontendApi,
  clerkInstanceKind,
  parseArgs,
  releaseEnvProblems,
  runCheck,
  sharedBackendProblems,
} from './env-check.mjs'
import { updateEnvProblems } from '../ota/publish.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const repoEasJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'eas.json'), 'utf8'))

// Fixture keys made here from made-up hosts: not any real instance's key.
const keyFor = (kind, host) => `pk_${kind}_${Buffer.from(`${host}$`).toString('base64')}`
const DEV_KEY = keyFor('test', 'sample-otter-1.clerk.accounts.dev')
const LIVE_KEY = keyFor('live', 'clerk.example.com')
const PROD_CONVEX = 'https://sample-heron-11.convex.cloud'

const productionEnv = (overrides = {}) => ({
  EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: LIVE_KEY,
  EXPO_PUBLIC_CONVEX_URL: PROD_CONVEX,
  EXPO_PUBLIC_APPLE_SIGN_IN: '1',
  ...overrides,
})

describe('clerkFrontendApi', () => {
  it('reads the host a publishable key points at', () => {
    expect(clerkFrontendApi(DEV_KEY)).toBe('sample-otter-1.clerk.accounts.dev')
    expect(clerkFrontendApi(LIVE_KEY)).toBe('clerk.example.com')
    expect(clerkInstanceKind(LIVE_KEY)).toBe('live')
    expect(clerkInstanceKind(DEV_KEY)).toBe('test')
  })

  it('rejects things that are not publishable keys', () => {
    expect(clerkFrontendApi('')).toBe('')
    expect(clerkFrontendApi(undefined)).toBe('')
    expect(clerkFrontendApi('sk_live_abc')).toBe('')
    expect(
      clerkFrontendApi(`pk_live_${Buffer.from('no-dollar.example.com').toString('base64')}`)
    ).toBe('')
  })
})

describe('releaseEnvProblems', () => {
  it('passes a production env with a live key, an app backend and Apple on', () => {
    expect(releaseEnvProblems(productionEnv(), { profile: 'production' })).toEqual([])
  })

  it('stops production on a development Clerk key', () => {
    const problems = releaseEnvProblems(
      productionEnv({ EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: DEV_KEY }),
      {
        profile: 'production',
      }
    )
    expect(problems).toEqual([
      'EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY is a development key (pk_test_), not production (pk_live_)',
      'EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY points at a Clerk development instance',
    ])
  })

  it('stops production when anything is missing, and names it without its value', () => {
    const problems = releaseEnvProblems({}, { profile: 'production' })
    expect(problems).toEqual([
      'EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY is not set',
      'EXPO_PUBLIC_CONVEX_URL is not set',
      'EXPO_PUBLIC_APPLE_SIGN_IN is not 1, so iPhone would offer no Sign in with Apple',
    ])
  })

  it('never prints the key or the backend address', () => {
    const env = productionEnv({
      EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: DEV_KEY,
      EXPO_PUBLIC_CONVEX_URL: 'https://modest-kudu-493.convex.cloud',
      EXPO_PUBLIC_APPLE_SIGN_IN: undefined,
    })
    const text = releaseEnvProblems(env, { profile: 'production' }).join('\n')
    expect(text.includes(DEV_KEY) || text.includes('modest-kudu-493')).toBe(false)
    expect(text).toContain('verification deployment')
  })

  it.each([
    'http://sample-heron-11.convex.cloud',
    'https://sample-heron-11.convex.cloud/path',
    'https://sample-heron-11.convex.cloud?x=1',
    'https://sample-heron-11.convex.cloud/',
    'https://sample-heron-11.convex.cloud#fragment',
  ])('rejects a backend other than an exact HTTPS deployment origin %s', (url) => {
    expect(
      releaseEnvProblems(productionEnv({ EXPO_PUBLIC_CONVEX_URL: url }), {
        profile: 'production',
      })
    ).toEqual(['EXPO_PUBLIC_CONVEX_URL is not an https://<deployment>.convex.cloud address'])
  })

  it.each([
    'http://clerk.example.com',
    'https://clerk.example.com/wrong',
    'https://clerk.example.com?x=1',
    'https://clerk.example.com/',
  ])('rejects a nonmatching issuer %s', (convexIssuer) => {
    expect(
      releaseEnvProblems(productionEnv(), { profile: 'production', convexIssuer })
    ).toHaveLength(1)
  })

  it("checks the app's Clerk instance against Convex's issuer when given", () => {
    expect(
      releaseEnvProblems(productionEnv(), {
        profile: 'production',
        convexIssuer: 'https://clerk.example.com',
      })
    ).toEqual([])
    expect(
      releaseEnvProblems(productionEnv(), {
        profile: 'production',
        convexIssuer: 'https://sample-otter-1.clerk.accounts.dev',
      })
    ).toEqual(["Convex's CLERK_JWT_ISSUER_DOMAIN is a different Clerk instance from the app's key"])
    expect(
      releaseEnvProblems(productionEnv(), { profile: 'production', convexIssuer: '' })
    ).toEqual(["Convex's CLERK_JWT_ISSUER_DOMAIN is not set or not a URL"])
  })

  it('lets preview keep its development key and leaves Apple optional there', () => {
    const env = { EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: DEV_KEY, EXPO_PUBLIC_CONVEX_URL: PROD_CONVEX }
    expect(releaseEnvProblems(env, { profile: 'preview' })).toEqual([])
  })
})

// The repo's eas.json with production on another Clerk instance than preview
// and TestFlight, all on the same Convex deployment: the mixed setup a
// single-issuer deployment can't serve.
const mixedRepoEasJson = () => {
  const copy = JSON.parse(JSON.stringify(repoEasJson))
  copy.build.production.env = {
    ...copy.build.production.env,
    EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: LIVE_KEY,
    EXPO_PUBLIC_APPLE_SIGN_IN: '1',
  }
  return copy
}

describe('sharedBackendProblems', () => {
  const mixed = {
    build: {
      preview: {
        env: { EXPO_PUBLIC_CONVEX_URL: PROD_CONVEX, EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: DEV_KEY },
      },
      production: {
        env: { EXPO_PUBLIC_CONVEX_URL: PROD_CONVEX, EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: LIVE_KEY },
      },
    },
  }

  it.each([PROD_CONVEX.toUpperCase(), PROD_CONVEX + ':443', PROD_CONVEX + '/'])(
    'detects a peer pointing at the same origin %s',
    (url) => {
      const easJson = structuredClone(mixed)
      easJson.build.preview.env.EXPO_PUBLIC_CONVEX_URL = url
      const env = productionEnv()
      expect(
        runCheck({
          argv: ['--eas-hook'],
          env: { ...env, EAS_BUILD_PROFILE: 'production' },
          easJson,
        }).lines.join(' ')
      ).toContain('share a Convex deployment')
      expect(updateEnvProblems('production', env, { easJson })).toEqual([
        expect.stringContaining('share a Convex deployment'),
      ])
    }
  )

  it('fails two profiles that share a Convex deployment across Clerk instances', () => {
    const problems = sharedBackendProblems(mixed, { profile: 'production' })
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('preview and production')
    expect(problems[0]).toContain('its own Convex deployment')
  })

  it('passes once preview has its own deployment', () => {
    const separate = JSON.parse(JSON.stringify(mixed))
    separate.build.preview.env.EXPO_PUBLIC_CONVEX_URL = 'https://sample-wren-12.convex.cloud'
    expect(sharedBackendProblems(separate, { profile: 'production' })).toEqual([])
  })

  it('checks the effective build environment supplied to the hook', () => {
    // eas.json still has the dev key for production; the build env has the live one
    const devEverywhere = JSON.parse(JSON.stringify(mixed))
    devEverywhere.build.production.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY = DEV_KEY
    expect(sharedBackendProblems(devEverywhere, { profile: 'production' })).toEqual([])
    expect(
      sharedBackendProblems(devEverywhere, { profile: 'production', env: productionEnv() })
    ).toHaveLength(1)
  })

  it('never prints a key or a backend address', () => {
    const text = sharedBackendProblems(mixed, { profile: 'production' }).join('\n')
    for (const secretish of [
      DEV_KEY,
      LIVE_KEY,
      'sample-heron-11',
      'clerk.example.com',
      'accounts.dev',
    ])
      expect({ secretish, leaked: text.includes(secretish) }).toEqual({ secretish, leaked: false })
  })

  it('is quiet when a shared deployment uses one Clerk instance', () => {
    expect(sharedBackendProblems(repoEasJson, { profile: 'production' })).toEqual([])
  })
})

describe('runCheck as the EAS build hook', () => {
  it('leaves development, preview, TestFlight and E2E builds alone', () => {
    for (const profile of [undefined, 'development', 'preview', 'testflight']) {
      const result = runCheck({
        argv: ['--eas-hook'],
        env: { EAS_BUILD_PROFILE: profile },
        easJson: {},
      })
      expect({ profile, code: result.code }).toEqual({ profile, code: 0 })
    }
  })

  it('fails a production build that has no production sign-in, naming only variables', () => {
    const env = {
      ...productionEnv({ EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: DEV_KEY }),
      EAS_BUILD_PROFILE: 'production',
    }
    const result = runCheck({ argv: ['--eas-hook'], env, easJson: {} })
    expect(result.code).toBe(1)
    expect(result.lines.join('\n').includes(DEV_KEY)).toBe(false)
  })

  it('passes a correctly configured production build', () => {
    const env = { ...productionEnv(), EAS_BUILD_PROFILE: 'production' }
    expect(runCheck({ argv: ['--eas-hook'], env, easJson: {} }).code).toBe(0)
  })

  it("blocks a production build with a production key on preview's shared deployment", () => {
    // Every profile shares one Convex deployment. An EAS variable gives
    // production another instance's key; preview keeps the one in eas.json.
    const env = {
      ...productionEnv({
        EXPO_PUBLIC_CONVEX_URL: repoEasJson.build.production.env.EXPO_PUBLIC_CONVEX_URL,
      }),
      EAS_BUILD_PROFILE: 'production',
      CONVEX_CLERK_ISSUER: 'https://clerk.example.com',
    }
    const result = runCheck({ argv: ['--eas-hook'], env, easJson: repoEasJson })
    expect(result.code).toBe(1)
    const text = result.lines.join('\n')
    expect(text).toContain('share a Convex deployment')
    expect(text.includes(LIVE_KEY) || text.includes(env.EXPO_PUBLIC_CONVEX_URL)).toBe(false)
  })
})

describe('runCheck against eas.json', () => {
  it('reads the named profile', () => {
    const easJson = { build: { production: { env: productionEnv() } } }
    expect(runCheck({ argv: [], env: {}, easJson }).code).toBe(0)
    expect(runCheck({ argv: ['--profile', 'missing'], env: {}, easJson }).code).toBe(1)
  })

  it('blocks the production release when preview still shares its deployment on the dev instance', () => {
    const result = runCheck({
      argv: [],
      env: { CONVEX_CLERK_ISSUER: 'https://clerk.example.com' },
      easJson: mixedRepoEasJson(),
    })
    expect(result.code).toBe(1)
    expect(result.lines[0]).toBe('Release env: eas.json profile "production" is not ready.')
    const text = result.lines.join('\n')
    expect(text).toContain(
      'profiles preview and testflight and production share a Convex deployment'
    )
    expect(text.includes(LIVE_KEY) || text.includes('convex.cloud')).toBe(false)
  })

  it('rejects unknown options', () => {
    expect(() => parseArgs(['--profile'])).toThrow('--profile needs a value')
    expect(() => parseArgs(['--force'])).toThrow('Unknown option --force')
  })
})

describe("the repo's eas.json", () => {
  // Convex trusts only the production instance since the cutover, so a profile
  // left on the dev key would ship an app nobody can sign in to
  it.each(['preview', 'testflight', 'production'])(
    'signs %s in with the production instance, with Apple on',
    (profile) => {
      const { env } = repoEasJson.build[profile]
      expect(clerkInstanceKind(env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY)).toBe('live')
      expect(releaseEnvProblems(env, { profile: 'production' })).toEqual([])
      expect(sharedBackendProblems(repoEasJson, { profile })).toEqual([])
    }
  )
})

describe('updateEnvProblems (ota:publish)', () => {
  it('rejects a supplied issuer mismatch before a production update', () => {
    const env = productionEnv({ CONVEX_CLERK_ISSUER: 'https://other.example.com' })
    expect(updateEnvProblems('production', env)).toEqual([
      expect.stringContaining('different Clerk instance'),
    ])
    expect(
      updateEnvProblems(
        'production',
        productionEnv({ CONVEX_CLERK_ISSUER: 'https://clerk.example.com' })
      )
    ).toEqual([])
  })

  it('reports local issuer errors through the same production validation path', () => {
    const localIssuer = 'https://wrong.example.com'
    expect(updateEnvProblems('production', productionEnv(), { localIssuer })).toEqual([
      expect.stringContaining('different Clerk instance'),
    ])
    const env = productionEnv({ CONVEX_CLERK_ISSUER: 'https://clerk.example.com' })
    expect(updateEnvProblems('production', env, { localIssuer })).toEqual([
      'Local and EAS CONVEX_CLERK_ISSUER values disagree',
    ])
    expect(updateEnvProblems('preview', env, { localIssuer })).toEqual([])
  })

  it('gates only the production channel', () => {
    const devEnv = productionEnv({ EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: DEV_KEY })
    expect(updateEnvProblems('preview', devEnv)).toEqual([])
    expect(updateEnvProblems('production', devEnv).length).toBeGreaterThan(0)
    expect(updateEnvProblems('production', productionEnv())).toEqual([])
  })

  it('refuses a production update with the live key while preview shares the deployment', () => {
    const easJson = mixedRepoEasJson()
    const env = easJson.build.production.env
    expect(updateEnvProblems('production', env, { easJson, profile: 'production' })).toEqual([
      expect.stringContaining('share a Convex deployment'),
    ])
    expect(updateEnvProblems('preview', env, { easJson, profile: 'preview' })).toEqual([])
  })
})
