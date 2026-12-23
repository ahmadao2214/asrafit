import { DEFAULT_SPORT, resolveSportSlug, type SportSlug } from './sportTokens'

/**
 * The athlete's sport while their program is still loading: the sport the
 * last screen that read the program saw (lib/loadingMark.ts), or nothing.
 * Pure, so tests can check every case.
 */
export function athleteSportFor(
  signedIn: boolean,
  program: { sportName?: string | null } | null | undefined,
  remembered: SportSlug | null
): { sport: SportSlug; sportPending: boolean } {
  // Loaded (null is "no program yet"): the program's sport, or the default
  if (program !== undefined)
    return { sport: resolveSportSlug(program?.sportName), sportPending: false }
  // Signed out, the program is never asked for: the default is the answer
  if (!signedIn) return { sport: DEFAULT_SPORT, sportPending: false }
  // Loading: the remembered sport stands in; without one the sport is unknown
  if (remembered) return { sport: remembered, sportPending: false }
  return { sport: DEFAULT_SPORT, sportPending: true }
}
