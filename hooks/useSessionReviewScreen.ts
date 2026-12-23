import { useMemo } from 'react'
import { useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import { mainTemplateIndices } from '../lib/executionOrder'
import { orderedMainExercises } from '../lib/workoutExecution'
import {
  workoutReviewData,
  type CompletedExercise,
  type WorkoutReviewData,
} from '../lib/workoutScreens'
import { useAuth } from './useAuth'
import type { SessionExercise } from './useWorkoutExecution'

const NO_EXERCISES: SessionExercise[] = []

/**
 * One finished session's review, by session id: what a History row opens.
 * The workout detail's review shows a template's latest completed session;
 * this one shows the session the athlete tapped, however old.
 *
 * The logged lifts come from the session's own log (the server leaves the
 * warm-up out), so a template regenerated or removed since can't hide or
 * add a lift. Each lift's plan line is the dose the session started with, and
 * is empty when the template is gone.
 */
export function useSessionReviewScreen(sessionId: string | undefined): {
  status: 'signed-out' | 'loading' | 'missing' | 'review'
  data: WorkoutReviewData | null
} {
  const { user } = useAuth()
  const id = sessionId as Id<'gpp_workout_sessions'> | undefined

  const review = useQuery(
    api.gppWorkoutSessions.getCompletedSessionReview,
    user && id ? { sessionId: id } : 'skip'
  )
  const hasTemplate = !!review?.hasTemplate
  // The workout as this session prescribed it, for each lift's plan line:
  // the dose it started with, not the dose a start today would get
  const dosed = useQuery(
    api.gppWorkoutSessions.getById,
    review && hasTemplate && id ? { sessionId: id } : 'skip'
  )

  const templateExercises =
    (dosed?.template?.exercises as SessionExercise[] | undefined) ?? NO_EXERCISES

  const data = useMemo(() => {
    if (!review) return null
    return workoutReviewData({
      name: review.name,
      // Dated like its History row: the day it finished, else the day it started
      startedAt: review.startedAt,
      completedAt: review.completedAt,
      totalDurationSeconds: review.totalDurationSeconds,
      exercises: review.exercises as unknown as CompletedExercise[],
      // In the template's order, like the session's saved records: a repeated
      // exercise then gets its own slot's plan even when the athlete reordered
      plan:
        templateExercises.length > 0
          ? orderedMainExercises(templateExercises, mainTemplateIndices(templateExercises))
          : [],
    })
  }, [review, templateExercises])

  const status = !user
    ? 'signed-out'
    : review === undefined || (review !== null && hasTemplate && dosed === undefined)
      ? 'loading'
      : review === null
        ? 'missing'
        : 'review'

  return { status, data: status === 'review' ? data : null }
}
