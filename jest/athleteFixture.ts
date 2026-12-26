/** An athlete on a two-workout week, and a way to log a whole workout for them. */
import { convexTest } from 'convex-test'
import schema from '../convex/schema'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import type { HomeWeights } from '../convex/homeWeights'
import { EXERCISES } from '../convex/seedData'
import { ALLOWED } from './chatHandsFixture'
import { convexModules } from './convexModules'

const WARMUP = 'dead_bug'
const LIFTS = [
  'bench_press',
  'db_bench_press',
  'goblet_squat',
  'romanian_deadlift',
  'db_shoulder_press',
  'pull_up',
  'reverse_lunge',
]
const gym = { mode: 'gym' as const, gear: [] }

export async function athlete(years = 3) {
  const t = convexTest(schema, convexModules())
  const ids = await t.run(async (ctx) => {
    const now = Date.now()
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const exerciseIds: Record<string, Id<'exercises'>> = {}
    for (const e of EXERCISES) {
      exerciseIds[e.slug] = await ctx.db.insert('exercises', {
        name: e.name,
        slug: e.slug,
        tags: e.tags,
        equipment: e.equipment,
        difficulty: e.difficulty,
      })
    }
    const template = (day: number) =>
      ctx.db.insert('program_templates', {
        gppCategoryId: 2,
        phase: 'GPP',
        skillLevel: 'Moderate',
        week: 1,
        day,
        name: `Day ${day}`,
        estimatedDurationMinutes: 40,
        exercises: [WARMUP, ...LIFTS].map((slug, orderIndex) => ({
          exerciseId: exerciseIds[slug],
          sets: 2,
          reps: '8',
          restSeconds: 60,
          orderIndex,
          section: orderIndex === 0 ? ('warmup' as const) : ('main' as const),
        })),
      })
    const templates = [await template(1), await template(2)]
    const userId = await ctx.db.insert('users', {
      email: 'athlete@example.com',
      name: 'Athlete',
      clerkId: 'clerk_load',
      role: 'client',
      createdAt: now,
      intakeCompletedAt: now,
      assistantAccess: ALLOWED,
    })
    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId,
      sportId,
      yearsOfExperience: years,
      preferredTrainingDaysPerWeek: 2,
      assignedGppCategoryId: 2,
      assignedSkillLevel: 'Moderate',
      ageGroup: '18-35',
      intakeType: 'initial',
      completedAt: now,
    })
    await ctx.db.insert('user_programs', {
      userId,
      intakeResponseId,
      gppCategoryId: 2,
      skillLevel: 'Moderate',
      ageGroup: '18-35',
      currentPhase: 'GPP',
      currentWeek: 1,
      currentDay: 1,
      phaseStartDate: now,
      equipmentSetup: gym,
      createdAt: now,
      updatedAt: now,
    })
    return { userId, exerciseIds, templates }
  })
  const me = t.withIdentity({ subject: 'clerk_load', email: 'athlete@example.com' })
  return { t, ids, me }
}
export type Athlete = Awaited<ReturnType<typeof athlete>>

/**
 * Saves the weights they own, for someone who went back to these exercises
 * whatever the app put in their place for those weights.
 */
export async function ownAndKeep(a: Athlete, homeWeights: HomeWeights, keep: string[]) {
  const saved = await a.me.mutation(api.userPrograms.setHomeWeights, { homeWeights })
  await a.t.run(async (ctx) => {
    const { _id } = (await ctx.db.query('user_programs').first())!
    await ctx.db.patch(_id, { homeWeights: saved ? { ...saved, keep } : undefined })
  })
  return saved
}

/** Each named lift's sets, as [weight, reps]. Null is a skipped one. */
export type Log = Record<string, ([number, number] | null)[]>

/** Start a day, log each named lift's sets, and finish. */
export async function train(a: Athlete, day: number, log: Log) {
  const sessionId = await start(a, day)
  await finish(a, sessionId, log)
  return sessionId
}

export async function start(a: Athlete, day: number) {
  const { sessionId } = await a.me.mutation(api.gppWorkoutSessions.startSession, {
    templateId: a.ids.templates[day],
    skipCascade: true,
  })
  return sessionId
}

export async function finish(a: Athlete, sessionId: Id<'gpp_workout_sessions'>, log: Log = {}) {
  const session = (await a.t.run((ctx) => ctx.db.get(sessionId)))!
  const slugOf = new Map(Object.entries(a.ids.exerciseIds).map(([slug, id]) => [id, slug]))
  await a.me.mutation(api.gppWorkoutSessions.completeSession, {
    sessionId,
    exercises: session.exercises.map((record) => {
      const sets = log[slugOf.get(record.exerciseId)!]
      return sets
        ? {
            ...record,
            completed: true,
            sets: sets.map((set) =>
              set
                ? { weight: set[0], repsCompleted: set[1], completed: true, skipped: false }
                : { completed: false, skipped: true }
            ),
          }
        : record
    }),
  })
}
