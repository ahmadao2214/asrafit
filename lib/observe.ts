/**
 * Expo Observe: startup and navigation timings from release builds, sent to
 * EAS (https://docs.expo.dev/eas/observe/).
 *
 * The native build ships with Observe off (`consent: 'not-granted'` in
 * app.json), so it records and sends nothing until the app grants consent.
 * The app grants it only when `OBSERVE_ENABLED` is on and the athlete shares
 * usage analytics (the same `analyticsOptOut` switch PostHog follows), and
 * revokes it when they turn sharing off. A revoke also deletes what Observe
 * stored on the device. Web has no Observe.
 *
 * `OBSERVE_ENABLED` stays false until the privacy policy names Expo as a
 * provider: the published policy says it changes before a provider is added.
 */
export const OBSERVE_ENABLED = false

export type ObserveConsentValue = 'granted' | 'not-granted'

/**
 * The consent Observe should hold, or null while it is unknown: before auth
 * and the stored opt-out resolve, and on web.
 */
export function observeConsent({
  enabled,
  platform,
  resolved,
  optedOut,
}: {
  enabled: boolean
  platform: string
  resolved: boolean
  optedOut: boolean
}): ObserveConsentValue | null {
  if (platform !== 'ios' && platform !== 'android') return null
  if (!enabled) return 'not-granted'
  if (!resolved) return null
  return optedOut ? 'not-granted' : 'granted'
}

/**
 * Route params Observe must not export. Workout ids are raw record ids; the
 * route pattern (`/(athlete)/workout/[id]`) is still sent. PostHog keeps the
 * same rule (lib/analyticsRoutes.ts).
 */
export const OBSERVE_FILTERED_PARAMS = ['id']
