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
 * The device keeps the last consent across launches. So after a grant, a cold
 * launch collects from the start, before auth resolves; an opt-out made on
 * another device takes effect once the user row loads, and the revoke deletes
 * what was collected meanwhile.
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
 * Route params Observe may export as they are: fixed navigation tokens and
 * labels the app writes itself. `view`, `sport`, `position`, `scheme` and
 * `wait` are settings of the dev-only previews (app/dev/loading-mark.tsx,
 * app/dev/history-toys.tsx).
 */
export const OBSERVE_SAFE_PARAMS = [
  'edit',
  'entry',
  'from',
  'kept',
  'next',
  'sheet',
  'welcome',
  'view',
  'sport',
  'position',
  'scheme',
  'wait',
]

/**
 * Route params Observe must not export. Observe sends every param it is not
 * told to filter, so each key the app reads or pushes is in one of the two
 * lists (lib/__tests__/observe.test.ts checks). Filtering any key also drops
 * the resolved `url`; the route pattern is still sent.
 *
 * - `id`: raw record ids. PostHog keeps the same rule (lib/analyticsRoutes.ts).
 * - `slot`: where the athlete's workout sits in their program (lib/workoutSlot.ts).
 * - `week`: the date of the week History opens on, so when the athlete trained.
 * - The reassessment check-in answers, including the athlete's own notes
 *   (lib/reassessmentFlow.ts). Athlete text is never published (ADR 0003).
 * - Sign-in callback and deep-link keys that can carry a code, token or email.
 */
export const OBSERVE_FILTERED_PARAMS = [
  'id',
  'slot',
  'week',
  'section',
  'difficulty',
  'energy',
  'notes',
  'maxesUpdated',
  'code',
  'state',
  'token',
  'ticket',
  'email',
  'redirect_url',
  '__clerk_ticket',
  '__clerk_status',
  '__clerk_created_session',
  'rotating_token_nonce',
]
