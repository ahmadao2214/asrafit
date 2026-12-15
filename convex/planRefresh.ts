import { internalQuery } from './_generated/server'
import type { Id } from './_generated/dataModel'
import { generateTemplate, type GppCategoryId } from './generateTemplates'
import { isLoggedSet } from './gppWorkoutSessions'
import { ADVANCED_MIN_TRAINING_YEARS } from './programShape'
import { userTrainingYears } from './userPrograms'

/**
 * What to look at before `generateTemplates:regenerateCategoryTemplates` runs
 * on production. Read only.
 *
 * - `openWorkoutsAtRisk`: unfinished workouts with sets logged on an exercise
 *   the new plan drops. Saved sets are matched to the plan by exercise, so a
 *   refresh would hide them. Refresh when this is empty.
 * - `advancedBelowMinimum`: programs already on the Advanced plan without
 *   ADVANCED_MIN_TRAINING_YEARS. They moved up under the old rule, and a
 *   refresh alone doesn't move them back.
 *
 *   npx convex run planRefresh:preflight
 */
export const preflight = internalQuery({
  args: {},
  handler: async (ctx) => {
    const exercises = await ctx.db.query('exercises').collect()
    const slugOf = new Map(exercises.map((exercise) => [exercise._id, exercise.slug]))

    const openSessions = await ctx.db
      .query('gpp_workout_sessions')
      .filter((q) => q.eq(q.field('status'), 'in_progress'))
      .collect()
    const openWorkoutsAtRisk: { sessionId: Id<'gpp_workout_sessions'>; dropped: string[] }[] = []
    for (const session of openSessions) {
      const template = await ctx.db.get(session.templateId)
      if (!template) continue
      const next = new Set(
        generateTemplate(
          template.gppCategoryId as GppCategoryId,
          template.phase,
          template.skillLevel,
          template.week,
          template.day
        ).exercises.map((exercise) => exercise.exerciseSlug)
      )
      const dropped = session.exercises
        .filter((record) => record.sets.some(isLoggedSet))
        .map((record) => slugOf.get(record.exerciseId) ?? String(record.exerciseId))
        .filter((slug) => !next.has(slug))
      if (dropped.length > 0) openWorkoutsAtRisk.push({ sessionId: session._id, dropped })
    }

    const programs = await ctx.db.query('user_programs').collect()
    const advancedBelowMinimum: { programId: Id<'user_programs'>; trainingYears: number }[] = []
    for (const program of programs) {
      if (program.skillLevel !== 'Advanced') continue
      const years = await userTrainingYears(ctx, program.userId)
      if (years < ADVANCED_MIN_TRAINING_YEARS) {
        advancedBelowMinimum.push({ programId: program._id, trainingYears: years })
      }
    }

    return { openWorkoutsAtRisk, advancedBelowMinimum }
  },
})
