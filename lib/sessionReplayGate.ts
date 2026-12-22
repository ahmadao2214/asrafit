import { isReplayExcludedRoute } from './analyticsRoutes'

export type TelemetryPlatform = 'ios' | 'android' | 'web'
export type AthleteAgeGroup = '14-17' | '18-35' | '36+'

/**
 * Each platform has exactly one session recorder, so two providers never
 * record the same session (#288, #289): Sentry on iOS and Android, to see
 * what led to an error, and PostHog on web, for usability research.
 */
export type ReplayProvider = 'sentry' | 'posthog'

export function replayProviderFor(platform: TelemetryPlatform): ReplayProvider {
  return platform === 'web' ? 'posthog' : 'sentry'
}

/**
 * Android waits for a native build (docs/SESSION_REPLAY.md). There, Sentry's
 * native side also sends reports of past app hangs, which could be another
 * athlete's, and only the app's native manifest can turn that off.
 */
export function replaySupportedOn(platform: TelemetryPlatform): boolean {
  return platform !== 'android'
}

/**
 * The athlete's saved consent, one per provider (Convex `users`): a yes to one
 * never turns on the other.
 */
export interface ReplayConsents {
  /** `users.sentryReplayOptIn`. */
  sentry: boolean
  /** `users.sessionReplayOptIn`. */
  posthog: boolean
}

/**
 * The build switch for a provider's recording, off unless the build sets it
 * to '1'. Only internal test builds set them, until the privacy policy names
 * replay (#309). New names, so a value left over from the retired
 * `EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED` turns nothing on. Read as literal
 * `process.env.EXPO_PUBLIC_*` so Expo inlines them.
 */
export const REPLAY_BUILD_FLAGS = {
  posthog: 'EXPO_PUBLIC_POSTHOG_WEB_REPLAY',
  sentry: 'EXPO_PUBLIC_SENTRY_MOBILE_REPLAY',
} as const satisfies Record<ReplayProvider, string>

export function replayBuildEnabled(provider: ReplayProvider): boolean {
  return provider === 'posthog'
    ? process.env.EXPO_PUBLIC_POSTHOG_WEB_REPLAY === '1'
    : process.env.EXPO_PUBLIC_SENTRY_MOBILE_REPLAY === '1'
}

export interface SessionReplayGateState {
  platform: TelemetryPlatform
  /** The build switch for this platform's provider (`replayBuildEnabled`). */
  envEnabled: boolean
  isAuthenticated: boolean
  hasCompletedIntake: boolean
  ageGroup: AthleteAgeGroup | undefined
  analyticsOptOut: boolean
  consents: ReplayConsents
  /** Route pattern from normalizeRouteSegments(segments). */
  normalizedRoute: string
}

export function isAdultAgeGroup(ageGroup: AthleteAgeGroup | undefined): boolean {
  return ageGroup === '18-35' || ageGroup === '36+'
}

/**
 * True only when Settings may offer this platform's replay switch: the build
 * switch is on, and a signed-in adult has finished intake and shares usage
 * analytics. Replay needs analytics, so the switch is hidden while it is off.
 */
export function canShowSessionReplayOptIn(input: {
  platform: TelemetryPlatform
  envEnabled: boolean
  isAuthenticated: boolean
  hasCompletedIntake: boolean
  ageGroup: AthleteAgeGroup | undefined
  analyticsOptOut: boolean
}): boolean {
  return (
    replaySupportedOn(input.platform) &&
    input.envEnabled &&
    input.isAuthenticated &&
    input.hasCompletedIntake &&
    isAdultAgeGroup(input.ageGroup) &&
    !input.analyticsOptOut
  )
}

/**
 * The recorder that may run right now, or null when none may.
 *
 * A recorder runs only when every condition holds:
 * 1. The platform can record safely, and the build switch for its provider is on.
 * 2. The athlete is signed in and has finished intake.
 * 3. Their age group is a verified adult one ('14-17' and unknown never record).
 * 4. They share usage analytics and said yes to this provider's replay.
 * 5. The current route is not excluded (lib/analyticsRoutes.ts).
 */
export function activeReplayProvider(state: SessionReplayGateState): ReplayProvider | null {
  const provider = replayProviderFor(state.platform)
  if (!replaySupportedOn(state.platform)) return null
  if (!state.envEnabled) return null
  if (!state.isAuthenticated) return null
  if (!state.hasCompletedIntake) return null
  if (!isAdultAgeGroup(state.ageGroup)) return null
  if (state.analyticsOptOut) return null
  if (!state.consents[provider]) return null
  if (isReplayExcludedRoute(state.normalizedRoute)) return null
  return provider
}

export function shouldRecordSessionReplay(state: SessionReplayGateState): boolean {
  return activeReplayProvider(state) !== null
}
