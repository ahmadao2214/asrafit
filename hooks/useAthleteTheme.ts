import { useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import { athleteForGender, type Athlete } from '../lib/exerciseFigure/athlete'
import { resolveSportSlug, type Scheme, type SportSlug } from '../lib/sportTokens'
import { useAuth } from './useAuth'
import { useRememberAthleteSport } from './useRememberAthleteSport'
import { useSportScheme } from './useSportScheme'

/**
 * The athlete's sport and the device scheme, for the redesigned screens.
 * The sport comes from the program; before there is one it is the default.
 * Also returns the program state, which Convex shares with any other screen
 * that asks for it, and the athlete the exercise figure draws, which follows
 * the optional gender on Profile (`athleteForGender`). That value reveals
 * gender: pass it only to the figure, never to analytics, Sentry or logs.
 */
export function useAthleteTheme() {
  const { user } = useAuth()
  const program = useQuery(api.userPrograms.getCurrentProgramState, user ? {} : 'skip')
  useRememberAthleteSport(Boolean(user), program)
  const scheme: Scheme = useSportScheme()
  const sport: SportSlug = resolveSportSlug(program?.sportName)
  const athlete: Athlete = athleteForGender(user?.gender)
  return { sport, scheme, program, athlete }
}
