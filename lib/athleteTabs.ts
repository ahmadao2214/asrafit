/**
 * The four athlete tabs and where each one goes. Today and Program draw the
 * system tab bar on their own ground; the athlete layout draws it for the rest.
 */
export const ATHLETE_TAB_IDS = ['today', 'program', 'history', 'profile'] as const
export type AthleteTabId = (typeof ATHLETE_TAB_IDS)[number]

/** Tab → the athlete route it opens. */
export const ATHLETE_TAB_ROUTES = {
  today: '/(athlete)',
  program: '/(athlete)/program',
  history: '/(athlete)/history',
  profile: '/(athlete)/profile',
} as const satisfies Record<AthleteTabId, string>

/**
 * The tab a workout was opened from, read from the workout route's `from`
 * param. Back from the workout goes to that tab and nowhere else; a missing
 * or unknown value means Today, where workouts open by default.
 */
export function workoutOriginTab(from: string | string[] | undefined): AthleteTabId {
  const value = Array.isArray(from) ? from[0] : from
  return (ATHLETE_TAB_IDS as readonly string[]).includes(value ?? '')
    ? (value as AthleteTabId)
    : 'today'
}

/** Tab → the route name inside `app/(athlete)/_layout.tsx`. */
export const ATHLETE_TAB_ROUTE_NAMES: Record<AthleteTabId, string> = {
  today: 'index',
  program: 'program',
  history: 'history',
  profile: 'profile',
}

/** Routes whose screen draws its own tab bar on its own ground. */
export const SCREENS_WITH_OWN_TAB_BAR: readonly string[] = ['index', 'program']

/**
 * Top-level tab routes that rely on the layout's `AthleteTabBar`.
 * Non-tab routes (`workout`, `training-science`, `settings`, `whats-new`) never show a tab bar.
 */
export const ROUTES_WITH_LAYOUT_TAB_BAR: readonly string[] = ['history', 'profile']

/**
 * The tab a route belongs to: Training Science, settings and What's new are Profile's, and
 * anything unknown, a workout included, is Today's.
 */
export function tabForRoute(routeName: string): AthleteTabId {
  if (routeName === 'program') return 'program'
  if (routeName === 'history') return 'history'
  if (['profile', 'training-science', 'settings', 'whats-new'].includes(routeName)) return 'profile'
  return 'today'
}
