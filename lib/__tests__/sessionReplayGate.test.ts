import {
  activeReplayProvider,
  canShowSessionReplayOptIn,
  replayBuildEnabled,
  replayProviderFor,
  shouldRecordSessionReplay,
  type SessionReplayGateState,
} from '../sessionReplayGate'

const ADULT_WEB: SessionReplayGateState = {
  platform: 'web',
  envEnabled: true,
  isAuthenticated: true,
  hasCompletedIntake: true,
  ageGroup: '18-35',
  analyticsOptOut: false,
  consents: { sentry: false, posthog: true },
  normalizedRoute: '/(athlete)/program',
}

const ADULT_IOS: SessionReplayGateState = {
  ...ADULT_WEB,
  platform: 'ios',
  consents: { sentry: true, posthog: false },
}

const SHOW_INPUT = {
  platform: 'web' as const,
  envEnabled: true,
  isAuthenticated: true,
  hasCompletedIntake: true,
  ageGroup: '18-35' as const,
  analyticsOptOut: false,
}

describe('sessionReplayGate', () => {
  it('gives each platform one recorder: Sentry on iOS and Android, PostHog on web', () => {
    expect(replayProviderFor('ios')).toBe('sentry')
    expect(replayProviderFor('android')).toBe('sentry')
    expect(replayProviderFor('web')).toBe('posthog')
  })

  it('records with the platform’s provider only when every condition holds', () => {
    expect(activeReplayProvider(ADULT_WEB)).toBe('posthog')
    expect(activeReplayProvider({ ...ADULT_WEB, ageGroup: '36+' })).toBe('posthog')
    expect(activeReplayProvider(ADULT_IOS)).toBe('sentry')
    expect(shouldRecordSessionReplay(ADULT_WEB)).toBe(true)
  })

  it('never records on Android, or offers it there, until a build can do it safely', () => {
    expect(activeReplayProvider({ ...ADULT_IOS, platform: 'android' })).toBe(null)
    expect(canShowSessionReplayOptIn({ ...SHOW_INPUT, platform: 'android' })).toBe(false)
  })

  it('never lets a yes to one provider start the other', () => {
    // A PostHog yes on a phone, or a Sentry yes on web, records nothing
    expect(activeReplayProvider({ ...ADULT_WEB, consents: { sentry: true, posthog: false } })).toBe(
      null
    )
    expect(activeReplayProvider({ ...ADULT_IOS, consents: { sentry: false, posthog: true } })).toBe(
      null
    )
  })

  it('NEVER records for 14-17 or an unknown age group', () => {
    for (const state of [ADULT_WEB, ADULT_IOS]) {
      expect(activeReplayProvider({ ...state, ageGroup: '14-17' })).toBe(null)
      expect(activeReplayProvider({ ...state, ageGroup: undefined })).toBe(null)
    }
  })

  it('blocks recording when the build switch, sign-in, intake or analytics fails', () => {
    for (const state of [ADULT_WEB, ADULT_IOS]) {
      expect(activeReplayProvider({ ...state, envEnabled: false })).toBe(null)
      expect(activeReplayProvider({ ...state, isAuthenticated: false })).toBe(null)
      expect(activeReplayProvider({ ...state, hasCompletedIntake: false })).toBe(null)
      expect(activeReplayProvider({ ...state, analyticsOptOut: true })).toBe(null)
      expect(activeReplayProvider({ ...state, consents: { sentry: false, posthog: false } })).toBe(
        null
      )
    }
  })

  it('stops on excluded routes even when every consent is on', () => {
    const excludedRoutes = [
      '/',
      '/(auth)/sign-in',
      '/(first-run)/about',
      '/(reassessment)/index',
      '/(athlete)/profile',
      '/(athlete)/settings',
      '/(athlete)/workout/[id]',
      '/(athlete)/workout/review/[id]',
    ]
    const both = { sentry: true, posthog: true }
    const recorded = excludedRoutes.filter(
      (normalizedRoute) =>
        activeReplayProvider({ ...ADULT_WEB, consents: both, normalizedRoute }) !== null ||
        activeReplayProvider({ ...ADULT_IOS, consents: both, normalizedRoute }) !== null
    )
    expect(recorded).toEqual([])
  })

  it('offers the Settings switch only to adults with intake done, analytics on, in a build with replay on', () => {
    expect(canShowSessionReplayOptIn(SHOW_INPUT)).toBe(true)
    expect(canShowSessionReplayOptIn({ ...SHOW_INPUT, platform: 'ios' })).toBe(true)
    expect(canShowSessionReplayOptIn({ ...SHOW_INPUT, ageGroup: '14-17' })).toBe(false)
    expect(canShowSessionReplayOptIn({ ...SHOW_INPUT, ageGroup: undefined })).toBe(false)
    expect(canShowSessionReplayOptIn({ ...SHOW_INPUT, envEnabled: false })).toBe(false)
    expect(canShowSessionReplayOptIn({ ...SHOW_INPUT, hasCompletedIntake: false })).toBe(false)
    expect(canShowSessionReplayOptIn({ ...SHOW_INPUT, isAuthenticated: false })).toBe(false)
    expect(canShowSessionReplayOptIn({ ...SHOW_INPUT, analyticsOptOut: true })).toBe(false)
  })

  describe('build switches', () => {
    const saved = { ...process.env }
    afterEach(() => {
      for (const key of [
        'EXPO_PUBLIC_POSTHOG_WEB_REPLAY',
        'EXPO_PUBLIC_SENTRY_MOBILE_REPLAY',
        'EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED',
      ]) {
        if (saved[key] === undefined) delete process.env[key]
        else process.env[key] = saved[key]
      }
    })

    it('are off unless set to 1, and each turns on only its own provider', () => {
      delete process.env.EXPO_PUBLIC_POSTHOG_WEB_REPLAY
      delete process.env.EXPO_PUBLIC_SENTRY_MOBILE_REPLAY
      expect(replayBuildEnabled('posthog')).toBe(false)
      expect(replayBuildEnabled('sentry')).toBe(false)

      process.env.EXPO_PUBLIC_SENTRY_MOBILE_REPLAY = '1'
      expect(replayBuildEnabled('sentry')).toBe(true)
      expect(replayBuildEnabled('posthog')).toBe(false)

      process.env.EXPO_PUBLIC_POSTHOG_WEB_REPLAY = 'true'
      expect(replayBuildEnabled('posthog')).toBe(false)
    })

    it('ignore the retired EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED', () => {
      delete process.env.EXPO_PUBLIC_POSTHOG_WEB_REPLAY
      process.env.EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED = '1'
      expect(replayBuildEnabled('posthog')).toBe(false)
    })
  })
})

describe('release builds', () => {
  // This covers eas.json only. EAS dashboard variables override it, and the web
  // deploy has its own env, so neither is checked here: keep both flags out of
  // the dashboard and the web project until the privacy page names replay (#309).
  it('never switch replay on in the TestFlight or production profiles', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const eas = require('../../eas.json') as {
      build: Record<string, { env?: Record<string, string> }>
    }
    const flags = ['EXPO_PUBLIC_POSTHOG_WEB_REPLAY', 'EXPO_PUBLIC_SENTRY_MOBILE_REPLAY']
    const set = ['testflight', 'production'].flatMap((profile) =>
      flags
        .filter((flag) => eas.build[profile]?.env?.[flag] !== undefined)
        .map((flag) => `${profile}: ${flag}`)
    )
    expect(set).toEqual([])
  })
})
