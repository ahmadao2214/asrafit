import { normalizeRouteSegments } from './analyticsRoutes'
import {
  isCanonicalAnalyticsEvent,
  sanitizeEventProperties,
  type AuthMethod,
  type CanonicalAnalyticsEvent,
  type FeedbackKind,
  type FeedbackSubmittedProps,
  type FirstRunCompletedProps,
  type FirstRunSaveSheetOpenedProps,
  type FirstRunStepAdvancedProps,
  type FirstRunStepName,
  type FirstRunStepViewedProps,
  type ScreenViewedProps,
  type WorkoutAbandonedProps,
  type WorkoutCompletedProps,
  type WorkoutOpenedProps,
  type WorkoutPausedProps,
  type WorkoutStartedProps,
  type WorkoutStartTrigger,
} from './analyticsSanitizer'
import type { TelemetryPlatform } from './sessionReplayGate'
import { createTelemetryTransport } from './telemetryTransport'
import {
  NOOP_TELEMETRY_TRANSPORT,
  type TelemetryTransport,
  type TelemetryTransportConfig,
} from './telemetryTypes'

export type {
  AuthMethod,
  CanonicalAnalyticsEvent,
  FeedbackKind,
  FeedbackSubmittedProps,
  FirstRunCompletedProps,
  FirstRunSaveSheetOpenedProps,
  FirstRunStepAdvancedProps,
  FirstRunStepName,
  FirstRunStepViewedProps,
  ScreenViewedProps,
  TelemetryPlatform,
  WorkoutAbandonedProps,
  WorkoutCompletedProps,
  WorkoutOpenedProps,
  WorkoutPausedProps,
  WorkoutStartedProps,
  WorkoutStartTrigger,
}

export const DEFAULT_POSTHOG_HOST = 'https://us.i.posthog.com'

export const FIRST_RUN_STEP_INDEX: Record<FirstRunStepName, number> = {
  promise: 0,
  sport: 1,
  season: 2,
  days: 3,
  equipment: 4,
  about: 5,
  reveal: 6,
}

export interface TelemetryRuntimeContext {
  platform?: TelemetryPlatform
  app_version?: string
}

export interface AnalyticsServiceOptions {
  transportFactory?: (config: TelemetryTransportConfig) => TelemetryTransport
  getApiKey?: () => string | undefined
  getHost?: () => string | undefined
}

/**
 * Youth-safe, zero-PII PostHog analytics facade (ADR 0005).
 *
 * - Missing EXPO_PUBLIC_POSTHOG_API_KEY keeps the SDK completely off (no-op).
 * - Every event passes through `sanitizeEventProperties` (strict allowlist + PII denylist).
 * - `identify(athleteId)` sends ONLY the opaque Convex `users._id` with zero traits.
 * - `reset({ keepOptOut })` immediately re-applies opt-out because PostHog's
 *   `reset()` clears local opt-out state.
 * - Exposes `getSessionId()` and `trackFeedbackSubmitted()` for Thread B3.
 */
export class AnalyticsService {
  private transport: TelemetryTransport = NOOP_TELEMETRY_TRANSPORT
  private initialized = false
  private captureReady = true
  private optedOut = false
  // Local comparison only. Never pass the Clerk ID to a transport.
  private lastAccountId: string | null = null
  private lastIdentifiedId: string | null = null
  // Only compare locally. Async workout saves must not attribute an event
  // to a different athlete or to a later opt-in.
  private period = Symbol()
  get capturePeriod() {
    return this.captureReady && !this.optedOut ? this.period : null
  }

  /**
   * Like `capturePeriod`, but still readable while capture waits for a new
   * sign-in to load the account's consent. A First Run sign-up keeps its
   * anonymous period through that wait; opt-out, sign-out and account
   * switches end it.
   */
  get consentPeriod() {
    return this.optedOut ? null : this.period
  }

  private pendingOptOut: {
    accountId: string
    athleteId: string
    requests: number
    latestOptOut: boolean
  } | null = null
  private lastScreenName: string | null = null
  private runtimeContext: TelemetryRuntimeContext = {}
  private readonly captureReadyListeners = new Set<() => void>()

  private readonly transportFactory: (config: TelemetryTransportConfig) => TelemetryTransport
  private readonly getApiKey: () => string | undefined
  private readonly getHost: () => string | undefined

  constructor(options?: AnalyticsServiceOptions) {
    this.transportFactory = options?.transportFactory ?? createTelemetryTransport
    this.getApiKey = options?.getApiKey ?? (() => process.env.EXPO_PUBLIC_POSTHOG_API_KEY?.trim())
    this.getHost = options?.getHost ?? (() => process.env.EXPO_PUBLIC_POSTHOG_HOST?.trim())
  }

  init(): void {
    if (this.initialized || this.optedOut) return
    this.initialized = true

    const apiKey = this.getApiKey()
    if (!apiKey) {
      this.transport = NOOP_TELEMETRY_TRANSPORT
      return
    }

    const host = this.getHost() || DEFAULT_POSTHOG_HOST
    this.transport = this.transportFactory({
      apiKey,
      host,
      defaultOptOut: this.optedOut,
    })
  }

  setRuntimeContext(context: TelemetryRuntimeContext): void {
    this.runtimeContext = { ...this.runtimeContext, ...context }
  }

  isActive(): boolean {
    return this.transport.isActive
  }

  isOptedOut(): boolean {
    return this.optedOut
  }

  /**
   * Holds capture until auth and persisted opt-out preferences finish loading
   * on cold launch, preventing opted-out Athletes from emitting early events.
   */
  setCaptureReady(ready: boolean): void {
    const changed = this.captureReady !== ready
    this.captureReady = ready
    if (changed) {
      for (const listener of this.captureReadyListeners) listener()
    }
  }

  /** For `useSyncExternalStore`: notifies when capture readiness changes. */
  subscribeCaptureReady = (listener: () => void): (() => void) => {
    this.captureReadyListeners.add(listener)
    return () => {
      this.captureReadyListeners.delete(listener)
    }
  }

  isCaptureReady(): boolean {
    return this.captureReady
  }

  /** Pause at the tap. A late completion cannot change another account’s consent. */
  pauseForOptOut(): (result: 'saved' | 'superseded' | 'failed') => void {
    if (!this.pendingOptOut) {
      const accountId = this.lastAccountId
      const athleteId = this.lastIdentifiedId
      this.setOptOut(true)
      if (!accountId || !athleteId) return () => {}
      this.pendingOptOut = { accountId, athleteId, requests: 0, latestOptOut: false }
    }
    const pause = this.pendingOptOut
    pause.requests++
    return (result) => {
      if (this.pendingOptOut !== pause) return
      if (result !== 'failed') pause.latestOptOut = result === 'saved'
      if (--pause.requests > 0) return
      this.pendingOptOut = null
      if (!pause.latestOptOut && this.captureReady)
        this.syncIdentity(pause.athleteId, false, pause.accountId)
    }
  }

  setOptOut(optedOut: boolean): void {
    if (this.optedOut === optedOut) return
    this.period = Symbol()
    this.optedOut = optedOut
    if (!this.transport.isActive) return

    if (optedOut) {
      // Discard even an anonymous First Run identity so a later account
      // cannot merge it into its own profile when consent is restored.
      this.reset({ keepOptOut: true })
    } else {
      this.transport.optIn()
    }
  }

  /**
   * Called only after auth resolves. Keep the identity boundary on the same
   * long-lived service as the SDK so a loading state or remount cannot lose it.
   * A new account with no row starts anonymous. Its first identify must retain
   * that anonymous session, while a direct account switch needs a fresh one.
   */
  syncIdentity(athleteId: string | null, optedOut: boolean, accountId: string | null): void {
    // Keep capture paused until all requests settle, but remember changes
    // from another device even if the final local save fails.
    const pause = this.pendingOptOut
    if (pause && pause.accountId === accountId && pause.athleteId === athleteId) {
      pause.latestOptOut = optedOut
      this.setCaptureReady(true)
      return
    }
    this.pendingOptOut = null
    this.setOptOut(optedOut)
    if (!optedOut) {
      this.init()
      // A setup account already owns its anonymous session, even without a
      // Convex ID. Rotate on sign-out or switch, never on first sign-in.
      if (this.lastAccountId !== null && this.lastAccountId !== accountId) this.reset()
      this.applyIdentity(athleteId?.trim() || null)
      this.lastAccountId = accountId
    }
    // Readiness subscribers can capture synchronously.
    this.setCaptureReady(true)
  }

  /**
   * Identify a signed-in Athlete strictly by opaque Convex `users._id`.
   * Zero person traits or PII are ever attached.
   */
  identify(athleteId: string): void {
    const cleanId = athleteId.trim()
    if (!cleanId || !this.captureReady || this.optedOut) return
    this.applyIdentity(cleanId)
  }

  private applyIdentity(athleteId: string | null): void {
    if (!this.transport.isActive || this.lastIdentifiedId === athleteId) return
    if (this.lastIdentifiedId) this.reset()
    if (athleteId) {
      this.transport.identify(athleteId)
      this.lastIdentifiedId = athleteId
    }
  }

  /** Restore the consent preference after PostHog clears its local identity. */
  reset(options?: { keepOptOut?: boolean }): void {
    const keepOptOut = options?.keepOptOut ?? this.optedOut
    this.period = Symbol()
    this.pendingOptOut = null
    this.lastAccountId = null
    this.lastIdentifiedId = null
    this.lastScreenName = null

    this.optedOut = keepOptOut
    if (!this.transport.isActive) return
    this.transport.reset()
    if (keepOptOut) this.transport.optOut()
    else this.transport.optIn()
  }

  /**
   * After the athlete's account is deleted: drop every unsent event, the
   * queued `$identify` included, then forget the identity. A plain reset does
   * not promise that on every platform, and a late identification would
   * recreate the deleted person.
   */
  forgetDeletedAccount(): void {
    if (this.transport.isActive) this.transport.discardPending()
    this.reset()
  }

  /**
   * Returns the current PostHog session ID when active and not opted out.
   */
  getSessionId(): string | undefined {
    if (!this.captureReady || !this.transport.isActive || this.optedOut) return undefined
    const sessionId = this.transport.getSessionId()
    return sessionId && sessionId.length > 0 ? sessionId : undefined
  }

  track(event: CanonicalAnalyticsEvent, properties?: Record<string, unknown>): void {
    if (!isCanonicalAnalyticsEvent(event)) return
    if (!this.captureReady || this.optedOut || !this.transport.isActive) return

    const sanitized = sanitizeEventProperties(
      event,
      properties,
      this.runtimeContext as Record<string, unknown>
    )
    this.transport.capture(event, sanitized)
  }

  trackScreen(segments: readonly string[]): void {
    if (!this.captureReady || this.optedOut || !this.transport.isActive) return
    const screenName = normalizeRouteSegments(segments)
    if (screenName === this.lastScreenName) return
    this.lastScreenName = screenName
    this.track('$screen', { screen_name: screenName })
  }

  trackFirstRunStepViewed(props: FirstRunStepViewedProps): void {
    this.track('first_run_step_viewed', { ...props })
  }

  trackFirstRunStepAdvanced(props: FirstRunStepAdvancedProps): void {
    this.track('first_run_step_advanced', { ...props })
  }

  trackFirstRunSaveSheetOpened(props: FirstRunSaveSheetOpenedProps): void {
    this.track('first_run_save_sheet_opened', { ...props })
  }

  /**
   * Sends once capture is ready, if `period` (from `consentPeriod`) is still
   * current. A new sign-up's save starts while capture waits for the account
   * to load, so a capture-ready check alone would drop it. It goes on the
   * same anonymous First Run ID, which the account's `$identify` merges.
   */
  trackFirstRunCompleted(props: FirstRunCompletedProps, period: symbol | null): void {
    if (period === null) return
    const send = () => {
      if (this.period === period && !this.optedOut) this.track('first_run_completed', { ...props })
    }
    if (this.captureReady) {
      send()
      return
    }
    const unsubscribe = this.subscribeCaptureReady(() => {
      if (this.period !== period || this.optedOut) {
        unsubscribe()
        return
      }
      if (!this.captureReady) return
      unsubscribe()
      send()
    })
  }

  trackWorkoutOpened(props: WorkoutOpenedProps): void {
    this.track('workout_opened', { ...props })
  }

  trackWorkoutStarted(props: WorkoutStartedProps): void {
    this.track('workout_started', { ...props })
  }

  trackWorkoutCompleted(props: WorkoutCompletedProps): void {
    this.track('workout_completed', { ...props })
  }

  trackWorkoutPaused(props: WorkoutPausedProps): void {
    this.track('workout_paused', { ...props })
  }

  trackWorkoutAbandoned(props: WorkoutAbandonedProps = {}): void {
    this.track('workout_abandoned', { ...props })
  }

  trackFeedbackSubmitted(props: FeedbackSubmittedProps): void {
    this.track('feedback_submitted', { ...props })
  }
}

export const analytics = new AnalyticsService()

export function useAnalytics(): AnalyticsService {
  return analytics
}
