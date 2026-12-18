import React from 'react'
import { Platform } from 'react-native'
import { render } from '@testing-library/react-native'
import { AnalyticsService } from '../../lib/analytics'
import { NOOP_TELEMETRY_TRANSPORT } from '../../lib/telemetryTypes'
import { TelemetryLifecycle } from '../TelemetryLifecycle'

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
function signedIn(id: string, analyticsOptOut = false, sessionReplayOptIn = false) {
  return {
    ...signedOut,
    isAuthenticated: true,
    clerkUser: { id: 'clerk-' + id },
    user: { _id: id, analyticsOptOut, sessionReplayOptIn },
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

const mockSetConsent = jest.fn((_consent: string) => Promise.resolve())
jest.mock('expo-observe', () => ({
  Observe: { setConsent: (consent: string) => mockSetConsent(consent) },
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

  it('applies consent before readiness and ignores replay opt-in even with the flag enabled', () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'web')
    const originalFlag = process.env.EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED
    process.env.EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED = '1'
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
      if (originalFlag === undefined) delete process.env.EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED
      else process.env.EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED = originalFlag
    }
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
