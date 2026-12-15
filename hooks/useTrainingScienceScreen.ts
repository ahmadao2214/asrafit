import { useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import { currentPhaseWord, trainingCategory } from '../lib/trainingScience'
import { useAthleteTheme } from './useAthleteTheme'
import { useAuth } from './useAuth'

/**
 * Training Science's adapter: the athlete's phase and sport category, and
 * their back squat 1RM for the worked example in Understanding your numbers.
 */
export function useTrainingScienceScreen() {
  const { user, isLoading: authLoading } = useAuth()
  const { sport, scheme, program } = useAthleteTheme()
  const coreLifts = useQuery(api.userMaxes.getCoreLiftExercises, user ? {} : 'skip')

  const loading = authLoading || !user || program === undefined
  const category = trainingCategory(program?.gppCategoryId)
  const squat = coreLifts?.find((lift) => lift.slug === 'back_squat')
  const backSquatMax = squat?.currentMax && squat.currentMax > 0 ? squat.currentMax : null

  return {
    sport,
    scheme,
    loading,
    currentPhase: currentPhaseWord(program?.phase),
    category,
    backSquatMax,
  }
}
