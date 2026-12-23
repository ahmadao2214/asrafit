import React from 'react'
import { Platform } from 'react-native'
import { render } from '@testing-library/react-native'
import { AnalyticsService } from '../../lib/analytics'
import { NOOP_TELEMETRY_TRANSPORT } from '../../lib/telemetryTypes'
import { TelemetryLifecycle } from '../TelemetryLifecycle'
import {
  __resetSessionReplayForTests,
  activeSessionReplay,
  registerReplayRecorder,
} from '../../lib/sessionReplay'

let mockAnalytics: AnalyticsService
jest.mock('../../lib/analytics', () => ({
  ...jest.requireActual('../../lib/analytics'),
  useAnalytics: () => mockAnalytics,
}))

const signedOut = {
  isLoading: false,
  isAuthenticated: false,
  needsSetup: false,
  user: null,
  hasCompletedIntake: false,
}
const loading = { ...signedOut, isLoading: true }
function setupAccount(id: string) {
  return { ...signedOut, isAuthenticated: true, needsSetup: true, clerkUser: { id: 'clerk-' + id } }
}
const needsSetup = setupAccount('syntheticB')
function signedIn(
  id: string,
  analyticsOptOut = false,
  sessionReplayOptIn = false,
  sentryReplayOptIn = false
) {
  return {
    ...signedOut,
    isAuthenticated: true,
    clerkUser: { id: 'clerk-' + id },
    user: { _id: id, analyticsOptOut, sessionReplayOptIn, sentryReplayOptIn },
    hasCompletedIntake: true,
  }
}
let mockAuthState: typeof signedOut | ReturnType<typeof signedIn>
let mockSegments: string[]

jest.mock('expo-router', () => ({
  useSegments: () => mockSegments,
}))

jest.mock('expo-constants', () => ({
  expoConfig: { version: '1.0.0' },
}))

jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => mockAuthState,
}))

let mockAgeGroup: string | undefined = '18-35'
let mockProgramError: Error | null = null
const mockQueryArgs: unknown[] = []
jest.mock('convex/react', () => ({
  useQueries: ({ answer }: { answer?: { args: unknown } }) => {
    mockQueryArgs.push(answer ? answer.args : 'skip')
    return answer ? { answer: mockProgramError ?? { ageGroup: mockAgeGroup } } : {}
  },
}))
const mockReport = jest.fn()
jest.mock('../../lib/sentry', () => ({
  captureBoundaryError: (...args: unknown[]) => mockReport(...args),
}))

const mockSetConsent = jest.fn((_consent: string) => Promise.resolve())
jest.mock('../../lib/observeRuntime', () => ({
  setObserveConsent: (consent: string) => mockSetConsent(consent),
}))
let mockObserveEnabled = true
// A defined getter: an object-literal getter beside a spread is read once, at mock time.
jest.mock('../../lib/observe', () =>
  Object.defineProperty({ ...jest.requireActual('../../lib/observe') }, 'OBSERVE_ENABLED', {
    get: () => mockObserveEnabled,
  })
)

describe('TelemetryLifecycle (S3, S17, S19)', () => {
  let identity: string
  const capture = jest.fn((event: string) => ({ event, identity }))
  const identify = jest.fn((id: string) => {
    identity = id
  })
  const reset = jest.fn(() => {
    identity = 'anonymous'
  })
  const startSessionRecording = jest.fn()
  const init = jest.fn(() => ({
    ...NOOP_TELEMETRY_TRANSPORT,
    isActive: true,
    supportsSessionReplay: true,
    startSessionRecording,
    capture,
    identify,
    reset,
  }))

  beforeEach(() => {
    jest.clearAllMocks()
    mockObserveEnabled = true
    identity = 'anonymous'
    mockAnalytics = new AnalyticsService({
      transportFactory: init,
      getApiKey: () => 'phc_test',
    })
    mockSegments = ['(athlete)', 'program']
    mockAgeGroup = '18-35'
    mockProgramError = null
  })

  it('keeps the SDK off during cold launch, persisted opt-out and subsequent sign-out', () => {
    mockAuthState = loading
    const { rerender } = render(<TelemetryLifecycle />)
    expect(mockAnalytics.isCaptureReady()).toBe(false)
    mockAuthState = signedIn('syntheticA', true)
    rerender(<TelemetryLifecycle />)
    mockAuthState = signedOut
    rerender(<TelemetryLifecycle />)
    expect(mockAnalytics.isOptedOut()).toBe(true)
    expect(init).not.toHaveBeenCalled()
    expect(identify).not.toHaveBeenCalled()
    expect(capture).not.toHaveBeenCalled()
  })

  it('captures anonymously for signed-out First Run and through setup until the user row arrives', () => {
    mockSegments = ['(first-run)', 'sport']
    mockAuthState = signedOut
    const { rerender } = render(<TelemetryLifecycle />)
    expect(mockAnalytics.isCaptureReady()).toBe(true)
    expect(capture).toHaveReturnedWith({ event: '$screen', identity: 'anonymous' })

    mockAuthState = needsSetup
    rerender(<TelemetryLifecycle />)
    mockAnalytics.trackFirstRunStepViewed({ step: 'sport', step_index: 1 })
    expect(capture).toHaveLastReturnedWith({
      event: 'first_run_step_viewed',
      identity: 'anonymous',
    })
    expect(identify).not.toHaveBeenCalled()

    mockAuthState = signedIn('syntheticB')
    rerender(<TelemetryLifecycle />)
    expect(identify).toHaveBeenCalledWith('syntheticB')
    expect(reset).not.toHaveBeenCalled()
  })

  it('resets anonymous setup on sign-out, including across remounts', () => {
    mockAuthState = setupAccount('syntheticA')
    const { unmount } = render(<TelemetryLifecycle />)
    mockAnalytics.trackFirstRunStepAdvanced({ step: 'about', step_index: 4, age_group: '14-17' })
    unmount()
    mockAuthState = signedOut
    const { rerender } = render(<TelemetryLifecycle />)
    expect(reset).toHaveBeenCalledTimes(1)
    mockAuthState = needsSetup
    rerender(<TelemetryLifecycle />)
    mockAuthState = signedIn('syntheticB')
    rerender(<TelemetryLifecycle />)
    expect(reset).toHaveBeenCalledTimes(1)
    expect(identify.mock.calls).toEqual([['syntheticB']])
    expect(JSON.stringify(capture.mock.calls)).not.toContain('clerk-')
  })

  it('rotates on a direct setup account switch even on the same screen', () => {
    mockAuthState = setupAccount('syntheticA')
    const { rerender } = render(<TelemetryLifecycle />)
    mockAuthState = needsSetup
    rerender(<TelemetryLifecycle />)
    expect(reset).toHaveBeenCalledTimes(1)
    expect(capture).toHaveBeenCalledTimes(2)
    expect(identify).not.toHaveBeenCalled()
    mockAuthState = signedIn('syntheticB')
    rerender(<TelemetryLifecycle />)
    expect(reset).toHaveBeenCalledTimes(1)
    expect(identify.mock.calls).toEqual([['syntheticB']])
  })

  it('resets A before anonymous capture resumes for a new account without a row, then identifies B', () => {
    mockAuthState = signedIn('syntheticA')
    const { rerender } = render(<TelemetryLifecycle />)
    expect(mockAnalytics.isCaptureReady()).toBe(true)
    expect(capture).toHaveReturnedWith({ event: '$screen', identity: 'syntheticA' })
    capture.mockClear()
    mockAnalytics.subscribeCaptureReady(() => {
      if (mockAnalytics.isCaptureReady()) mockAnalytics.track('first_run_step_viewed')
    })
    mockAuthState = loading
    rerender(<TelemetryLifecycle />)
    mockAnalytics.track('workout_opened')
    expect(capture).not.toHaveBeenCalled()

    mockAuthState = needsSetup
    mockSegments = ['(first-run)', 'reveal']
    rerender(<TelemetryLifecycle />)
    expect(reset).toHaveBeenCalledTimes(1)
    expect(capture).toHaveReturnedWith({ event: 'first_run_step_viewed', identity: 'anonymous' })
    expect(capture).toHaveLastReturnedWith({ event: '$screen', identity: 'anonymous' })
    expect(identify).toHaveBeenCalledTimes(1)

    mockAuthState = signedIn('syntheticB')
    rerender(<TelemetryLifecycle />)
    mockAnalytics.track('first_run_completed')
    expect(capture).toHaveLastReturnedWith({ event: 'first_run_completed', identity: 'syntheticB' })
    expect(reset).toHaveBeenCalledTimes(1)
  })

  it('preserves a same-user session through loading and resets on a direct account switch', () => {
    mockAuthState = signedIn('syntheticA')
    const { rerender } = render(<TelemetryLifecycle />)
    mockAuthState = loading
    rerender(<TelemetryLifecycle />)
    mockAuthState = signedIn('syntheticA')
    rerender(<TelemetryLifecycle />)
    expect(reset).not.toHaveBeenCalled()
    expect(identify).toHaveBeenCalledTimes(1)
    mockAuthState = signedIn('syntheticB')
    rerender(<TelemetryLifecycle />)
    expect(reset).toHaveBeenCalledTimes(1)
    expect(capture).toHaveLastReturnedWith({ event: '$screen', identity: 'syntheticB' })
  })

  it('clears the identified session on sign-out even if the bridge remounts first', () => {
    mockAuthState = signedIn('syntheticA')
    const { unmount } = render(<TelemetryLifecycle />)
    unmount()
    mockAuthState = signedOut
    mockSegments = ['(first-run)', 'sport']
    render(<TelemetryLifecycle />)
    expect(reset).toHaveBeenCalledTimes(1)
    expect(capture).toHaveLastReturnedWith({ event: '$screen', identity: 'anonymous' })
  })

  it('resets on opt-out and preserves the preference through a remount and sign-out', () => {
    mockAuthState = signedIn('syntheticA')
    const { rerender, unmount } = render(<TelemetryLifecycle />)
    capture.mockClear()
    mockAuthState = signedIn('syntheticA', true)
    rerender(<TelemetryLifecycle />)
    unmount()
    mockAuthState = signedOut
    render(<TelemetryLifecycle />)
    expect(reset).toHaveBeenCalledTimes(1)
    expect(mockAnalytics.isOptedOut()).toBe(true)
    expect(capture).not.toHaveBeenCalled()
  })

  it('does not carry a previous account opt-out onto a new account with no user row', () => {
    mockAuthState = signedIn('syntheticA', true)
    const { rerender } = render(<TelemetryLifecycle />)
    mockAuthState = needsSetup
    mockSegments = ['(first-run)', 'sport']
    rerender(<TelemetryLifecycle />)
    expect(mockAnalytics.isOptedOut()).toBe(false)
    expect(capture).toHaveReturnedWith({ event: '$screen', identity: 'anonymous' })
    expect(identify).not.toHaveBeenCalled()
  })

  it('applies consent before readiness, and leaves PostHog’s own recording untouched', () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'web')
    try {
      mockAuthState = signedIn('syntheticA', true)
      const { rerender } = render(<TelemetryLifecycle />)
      const consent = jest.spyOn(mockAnalytics, 'setOptOut')
      const ready = jest.spyOn(mockAnalytics, 'setCaptureReady')
      mockAuthState = signedIn('syntheticA', false, true)
      rerender(<TelemetryLifecycle />)

      expect(consent).toHaveBeenCalledWith(false)
      expect(ready).toHaveBeenCalledWith(true)
      expect(consent.mock.invocationCallOrder[0]).toBeLessThan(init.mock.invocationCallOrder[0])
      expect(init.mock.invocationCallOrder[0]).toBeLessThan(ready.mock.invocationCallOrder[0])
      expect(startSessionRecording).not.toHaveBeenCalled()
    } finally {
      platform.restore()
    }
  })

  describe('session replay', () => {
    const FLAGS = ['EXPO_PUBLIC_POSTHOG_WEB_REPLAY', 'EXPO_PUBLIC_SENTRY_MOBILE_REPLAY'] as const
    const savedFlags = FLAGS.map((flag) => process.env[flag])
    const events: string[] = []
    beforeEach(() => {
      events.length = 0
      for (const provider of ['sentry', 'posthog'] as const) {
        registerReplayRecorder(provider, {
          start: () => {
            events.push(`${provider}:start`)
          },
          stop: () => {
            events.push(`${provider}:stop`)
          },
        })
      }
      for (const flag of FLAGS) process.env[flag] = '1'
    })
    afterEach(() => {
      jest.restoreAllMocks()
      __resetSessionReplayForTests()
      FLAGS.forEach((flag, i) => {
        if (savedFlags[i] === undefined) delete process.env[flag]
        else process.env[flag] = savedFlags[i]
      })
    })

    it('asks for nothing new in a build without a replay flag', () => {
      jest.replaceProperty(Platform, 'OS', 'ios')
      for (const flag of FLAGS) delete process.env[flag]
      mockQueryArgs.length = 0
      mockAuthState = signedIn('syntheticA', false, true, true)
      render(<TelemetryLifecycle />)
      expect(mockQueryArgs.length > 0 && mockQueryArgs.every((args) => args === 'skip')).toBe(true)
      expect(events).toEqual([])
    })

    it('records with Sentry on a phone, only after a Sentry yes', () => {
      jest.replaceProperty(Platform, 'OS', 'ios')
      // A PostHog yes alone records nothing on a phone
      mockAuthState = signedIn('syntheticA', false, true, false)
      const { rerender } = render(<TelemetryLifecycle />)
      expect(events).toEqual([])

      mockAuthState = signedIn('syntheticA', false, true, true)
      rerender(<TelemetryLifecycle />)
      expect(events).toEqual(['sentry:start'])
      expect(activeSessionReplay()).toBe('sentry')
    })

    it('records with PostHog on web, only after a PostHog yes', () => {
      jest.replaceProperty(Platform, 'OS', 'web')
      mockAuthState = signedIn('syntheticA', false, false, true)
      const { rerender } = render(<TelemetryLifecycle />)
      expect(events).toEqual([])

      mockAuthState = signedIn('syntheticA', false, true, true)
      rerender(<TelemetryLifecycle />)
      expect(events).toEqual(['posthog:start'])
    })

    it('never records for 14-17 or an unknown age, or before auth resolves', () => {
      jest.replaceProperty(Platform, 'OS', 'ios')
      mockAuthState = loading
      const { rerender } = render(<TelemetryLifecycle />)
      mockAgeGroup = '14-17'
      mockAuthState = signedIn('syntheticA', false, false, true)
      rerender(<TelemetryLifecycle />)
      mockAgeGroup = undefined
      rerender(<TelemetryLifecycle />)
      expect(events).toEqual([])
    })

    it('stops recording when the program fails to load, and keeps the rest going', () => {
      jest.replaceProperty(Platform, 'OS', 'ios')
      mockAuthState = signedIn('syntheticA', false, false, true)
      const { rerender } = render(<TelemetryLifecycle />)
      mockProgramError = new Error('Server Error')
      rerender(<TelemetryLifecycle />)
      expect(events).toEqual(['sentry:start', 'sentry:stop'])
      expect(mockReport).toHaveBeenCalledTimes(1)
      expect(mockReport).toHaveBeenCalledWith(mockProgramError, { boundary: 'telemetry' })
      // It let go of the query, so a screen's "Try again" can run it
      expect(mockQueryArgs.at(-1)).toBe('skip')

      capture.mockClear()
      mockSegments = ['(athlete)', 'history']
      rerender(<TelemetryLifecycle />)
      expect(capture).toHaveLastReturnedWith({ event: '$screen', identity: 'syntheticA' })
    })

    it('stops on an excluded route, on opt-out, on sign-out and on unmount', () => {
      jest.replaceProperty(Platform, 'OS', 'ios')
      mockAuthState = signedIn('syntheticA', false, false, true)
      const { rerender, unmount } = render(<TelemetryLifecycle />)
      mockSegments = ['(athlete)', 'settings']
      rerender(<TelemetryLifecycle />)
      mockSegments = ['(athlete)', 'program']
      rerender(<TelemetryLifecycle />)
      mockAuthState = signedIn('syntheticA', true, false, true)
      rerender(<TelemetryLifecycle />)
      mockAuthState = signedIn('syntheticA', false, false, true)
      rerender(<TelemetryLifecycle />)
      mockAuthState = signedOut
      rerender(<TelemetryLifecycle />)
      mockAuthState = signedIn('syntheticA', false, false, true)
      rerender(<TelemetryLifecycle />)
      unmount()
      expect(events).toEqual([
        'sentry:start',
        'sentry:stop', // Settings is never recorded
        'sentry:start',
        'sentry:stop', // analytics off
        'sentry:start',
        'sentry:stop', // signed out
        'sentry:start',
        'sentry:stop', // unmounted
      ])
    })

    it('starts a fresh recording for a different account', () => {
      jest.replaceProperty(Platform, 'OS', 'ios')
      mockAuthState = signedIn('syntheticA', false, false, true)
      const { rerender } = render(<TelemetryLifecycle />)
      mockAuthState = signedIn('syntheticB', false, false, true)
      rerender(<TelemetryLifecycle />)
      expect(events).toEqual(['sentry:start', 'sentry:stop', 'sentry:start'])
    })

    it('records nothing when the build switch is off', () => {
      jest.replaceProperty(Platform, 'OS', 'ios')
      delete process.env.EXPO_PUBLIC_SENTRY_MOBILE_REPLAY
      mockAuthState = signedIn('syntheticA', false, true, true)
      render(<TelemetryLifecycle />)
      expect(events).toEqual([])
    })
  })

  describe('Expo Observe consent', () => {
    it('waits for the stored opt-out, then follows the analytics switch', () => {
      mockAuthState = loading
      const { rerender } = render(<TelemetryLifecycle />)
      expect(mockSetConsent).not.toHaveBeenCalled()

      mockAuthState = signedIn('syntheticA')
      rerender(<TelemetryLifecycle />)
      expect(mockSetConsent).toHaveBeenLastCalledWith('granted')

      mockAuthState = signedIn('syntheticA', true)
      rerender(<TelemetryLifecycle />)
      expect(mockSetConsent).toHaveBeenLastCalledWith('not-granted')
      expect(mockSetConsent).toHaveBeenCalledTimes(2)
    })

    it('never grants an athlete who opted out', () => {
      mockAuthState = loading
      const { rerender } = render(<TelemetryLifecycle />)
      mockAuthState = signedIn('syntheticA', true)
      rerender(<TelemetryLifecycle />)
      mockAuthState = signedOut
      rerender(<TelemetryLifecycle />)
      expect(mockSetConsent.mock.calls).toEqual([['not-granted']])
    })

    it('keeps Observe off until it is enabled', () => {
      mockObserveEnabled = false
      mockAuthState = signedIn('syntheticA')
      render(<TelemetryLifecycle />)
      expect(mockSetConsent.mock.calls).toEqual([['not-granted']])
    })

    it('leaves web alone', () => {
      const platform = jest.replaceProperty(Platform, 'OS', 'web')
      try {
        mockAuthState = signedIn('syntheticA')
        render(<TelemetryLifecycle />)
        expect(mockSetConsent).not.toHaveBeenCalled()
      } finally {
        platform.restore()
      }
    })
  })
})
