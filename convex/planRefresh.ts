import { internalQuery } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { alignCompletionsToTemplate, mainTemplateIndices } from '../lib/executionOrder'
import { openWorkoutsChangedBy, planCategoryRefresh } from './generateTemplates'
import { CATEGORY_IDS } from './intensityScaling'
import { savedPrescriptions } from './doses'
import { isLoggedSet } from './gppWorkoutSessions'
import { ADVANCED_MIN_TRAINING_YEARS } from './programShape'
import { userTrainingYears } from './userPrograms'

type SavedRecord = Doc<'gpp_workout_sessions'>['exercises'][number]

/** The saved records the workout screen shows for a template, with sets logged. */
function loggedRecordsShown(
  exercises: Doc<'program_templates'>['exercises'],
  session: Doc<'gpp_workout_sessions'>
): SavedRecord[] {
  const prescriptions = savedPrescriptions(session.scalingSnapshot, exercises)
  const prescribed =
    session.rows ??
    exercises.map((row, index) => {
      const saved = prescriptions[index]
      return saved ? { ...row, exerciseId: saved.exerciseId } : row
    })
  const aligned = alignCompletionsToTemplate(prescribed, session.exercises)
  return mainTemplateIndices(prescribed)
    .map((index) => aligned[index])
    .filter((record) => record !== undefined)
    .filter((record) => record.sets.some(isLoggedSet))
}

/**
 * What to look at before `generateTemplates:regenerateCategoryTemplates` runs
 * on production. Read only.
 *
 * - `openWorkoutsAtRisk`: unfinished workouts the refresh would change under
 *   the athlete. The workout itself is deleted (`workoutDeleted`), or its
 *   exercises change; sets logged on the exercises in `hiddenExercises` would stop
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
    const openWorkoutsAtRisk: {
      sessionId: Id<'gpp_workout_sessions'>
      workoutDeleted: boolean
      hiddenExercises: string[]
    }[] = []

    const open: Awaited<ReturnType<typeof openWorkoutsChangedBy>> = []
    for (const categoryId of CATEGORY_IDS) {
      open.push(...(await openWorkoutsChangedBy(ctx, await planCategoryRefresh(ctx, categoryId))))
    }
    for (const { session, template, next } of open) {
      const shownAfter = new Set(next ? loggedRecordsShown(next.exercises, session) : [])
      const hidden = loggedRecordsShown(template.exercises, session).filter(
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
