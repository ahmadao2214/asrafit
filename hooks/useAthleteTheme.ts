import { useSyncExternalStore } from 'react'
import { useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import { athleteForGender, type Athlete } from '../lib/exerciseFigure/athlete'
import { rememberedAthleteSport, subscribeRememberedSport } from '../lib/loadingMark'
import { athleteSportFor } from '../lib/athleteSport'
import type { Scheme } from '../lib/sportTokens'
import { useAuth } from './useAuth'
import { useRememberAthleteSport } from './useRememberAthleteSport'
import { useSportScheme } from './useSportScheme'

/**
 * The athlete's sport and the device scheme, for the redesigned screens.
 * The sport comes from the program and follows it live (a sport changed in
 * Settings repaints every screen without a restart); before there is a
 * program it is the default. While the program loads, the sport the athlete
 * last had stands in, and with none `sportPending` is true: the sport is not
 * known yet, so a screen shows its loading state instead of the default
 * sport's colour (#264).
 * Also returns the program state, which Convex shares with any other screen
 * that asks for it, and the athlete the exercise figure draws, which follows
 * the optional gender on Profile (`athleteForGender`). That value reveals
 * gender: pass it only to the figure, never to analytics, Sentry or logs.
 */
export function useAthleteTheme() {
  const { user } = useAuth()
  const program = useQuery(api.userPrograms.getCurrentProgramState, user ? {} : 'skip')
  useRememberAthleteSport(Boolean(user), program)
  const remembered = useSyncExternalStore(
    subscribeRememberedSport,
    rememberedAthleteSport,
    rememberedAthleteSport
  )
  const scheme: Scheme = useSportScheme()
  const { sport, sportPending } = athleteSportFor(Boolean(user), program, remembered)
  const athlete: Athlete = athleteForGender(user?.gender)
  return { sport, scheme, program, athlete, sportPending }
}
