import { useEffect } from 'react'
import { rememberAthleteSport } from '../lib/loadingMark'

/**
 * Keeps the loading mark's remembered sport (lib/loadingMark.ts) in step with
 * the program a screen already reads: the athlete's sport once it loads, and
 * nothing once they sign out.
 */
export function useRememberAthleteSport(
  signedIn: boolean,
  program: { sportName?: string | null } | null | undefined
): void {
  const loaded = program !== undefined
  const sportName = program?.sportName ?? null
  useEffect(() => {
    if (!signedIn) rememberAthleteSport(null)
    else if (loaded) rememberAthleteSport(sportName)
  }, [signedIn, loaded, sportName])
}
