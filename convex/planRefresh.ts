import { internalQuery } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { alignCompletionsToTemplate, mainTemplateIndices } from '../lib/executionOrder'
import {
  openWorkoutsChangedBy,
  planCategoryRefresh,
  type CategoryRefresh,
  type GppCategoryId,
} from './generateTemplates'
import { isLoggedSet } from './gppWorkoutSessions'
import { ADVANCED_MIN_TRAINING_YEARS } from './programShape'
import { userTrainingYears } from './userPrograms'

type SavedRecord = Doc<'gpp_workout_sessions'>['exercises'][number]

/** The saved records the workout screen shows for a template, with sets logged. */
function loggedRecordsShown(
  exercises: Doc<'program_templates'>['exercises'],
  saved: readonly SavedRecord[]
): SavedRecord[] {
  const aligned = alignCompletionsToTemplate(exercises, saved)
  return mainTemplateIndices(exercises)
    .map((index) => aligned[index])
    .filter((record) => record !== undefined)
    .filter((record) => record.sets.some(isLoggedSet))
}

/**
 * What to look at before `generateTemplates:regenerateCategoryTemplates` runs
 * on production. Read only.
 *
 * - `openWorkoutsAtRisk`: unfinished workouts the refresh would change under
 *   the athlete. The workout itself is deleted (`workoutDeleted`), or its main
 *   lifts change; sets logged on the exercises in `hiddenExercises` would stop
 *   showing. The refresh refuses to run until this is empty for its category.
 * - `advancedBelowMinimum`: programs already on the Advanced plan without
 *   ADVANCED_MIN_TRAINING_YEARS. They moved up under the old rule, and a
 *   refresh alone doesn't move them back.
 *
 *   npx convex run planRefresh:preflight
 */
export const preflight = internalQuery({
  args: {},
  handler: async (ctx) => {
    // One category's refresh, worked out once and only if a workout needs it
    const refreshes = new Map<number, CategoryRefresh>()
    const refreshOf = async (categoryId: number) => {
      const known = refreshes.get(categoryId)
      if (known) return known
      const refresh = await planCategoryRefresh(ctx, categoryId as GppCategoryId)
      refreshes.set(categoryId, refresh)
      return refresh
    }

    const openWorkoutsAtRisk: {
      sessionId: Id<'gpp_workout_sessions'>
      workoutDeleted: boolean
      hiddenExercises: string[]
    }[] = []

    for (const { session, template, next } of await openWorkoutsChangedBy(ctx, refreshOf)) {
      const shownAfter = new Set(next ? loggedRecordsShown(next.exercises, session.exercises) : [])
      const hidden = loggedRecordsShown(template.exercises, session.exercises).filter(
        (record) => !shownAfter.has(record)
      )
      const hiddenExercises = await Promise.all(
        hidden.map(async ({ exerciseId }) => {
          const exercise = await ctx.db.get(exerciseId)
          return exercise?.slug ?? String(exerciseId)
        })
      )
      openWorkoutsAtRisk.push({ sessionId: session._id, workoutDeleted: !next, hiddenExercises })
    }

    const advancedBelowMinimum: { programId: Id<'user_programs'>; trainingYears: number }[] = []
    for (const program of await ctx.db.query('user_programs').collect()) {
      if (program.skillLevel === 'Advanced') {
        const years = await userTrainingYears(ctx, program.userId)
        if (years < ADVANCED_MIN_TRAINING_YEARS) {
          advancedBelowMinimum.push({ programId: program._id, trainingYears: years })
        }
      }
    }

    return { openWorkoutsAtRisk, advancedBelowMinimum }
  },
})
