import { createContext, useContext, useEffect, useSyncExternalStore } from 'react'
import {
  rememberAthleteSport,
  rememberedAthleteSport,
  subscribeRememberedSport,
} from '../lib/loadingMark'

// Loading screens can render outside authentication. Only reuse a sport under
// the same account, including when Clerk switches users without signing out.
export const SportOwner = createContext<string | null>(null)

export function useRememberedSport(owner?: string | null) {
  const current = useContext(SportOwner)
  const read = () => rememberedAthleteSport(owner === undefined ? current : owner)
  return useSyncExternalStore(subscribeRememberedSport, read, read)
}

/**
 * Keeps the loading mark's remembered sport (lib/loadingMark.ts) in step with
 * the program a screen already reads: the athlete's sport once it loads, and
 * nothing once they sign out.
 */
export function useRememberAthleteSport(
  signedIn: boolean,
  program: { sportName?: string | null } | null | undefined
): void {
  const owner = useContext(SportOwner)
  const loaded = program !== undefined
  const sportName = program?.sportName ?? null
  useEffect(() => {
    if (!signedIn) rememberAthleteSport(null)
    else if (loaded) rememberAthleteSport(sportName, owner)
  }, [signedIn, loaded, sportName, owner])
}
