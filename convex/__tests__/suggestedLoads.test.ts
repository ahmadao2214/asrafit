/**
 * Suggested weights end to end (docs/RELATED_LIFT_WEIGHTS.md): the preview,
 * Today, the started session and the connector, from an athlete's maxes and
 * the sets they logged.
 */
import { convexTest } from 'convex-test'
import schema from '../schema'
import { api, internal } from '../_generated/api'
import type { Id } from '../_generated/dataModel'
import { convexModules } from '../../jest/convexModules'
import { getExerciseDose } from '../intensityScaling'
import { convertLoad, type LoadDose } from '../relatedLoads'
import { EXERCISES } from '../seedData'
import * as suggestedLoads from '../suggestedLoads'
import { ALLOWED } from '../../jest/chatHandsFixture'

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

async function athlete(years = 3) {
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
type Athlete = Awaited<ReturnType<typeof athlete>>

const setMax = ({ me }: Athlete, exerciseSlug: string, oneRepMax: number) =>
  me.mutation(api.userMaxes.setMaxBySlug, { exerciseSlug, oneRepMax, source: 'user_input' })

type Row = {
  exercise?: { slug: string }
  scaledReps?: string
  targetWeight?: number
  loadSource?: string
  estimatedFrom?: { slug: string; oneRepMax: number }
  maxNeeded?: { slug: string; name: string }
  eachHand?: boolean
}
const bySlug = (rows: readonly unknown[]) =>
  Object.fromEntries((rows as Row[]).map((row) => [row.exercise!.slug, row]))

const preview = async ({ me, ids }: Athlete, day = 0, equipmentSetup?: object) =>
  bySlug(
    (await me.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: ids.templates[day],
      ...(equipmentSetup && { equipmentSetup: equipmentSetup as never }),
    }))!.exercises
  )

/** Start a day, log each named lift's sets as [weight, reps], and finish. */
async function train(a: Athlete, day: number, log: Record<string, [number, number][]>) {
  const { sessionId } = await a.me.mutation(api.gppWorkoutSessions.startSession, {
    templateId: a.ids.templates[day],
    skipCascade: true,
  })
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
            sets: sets.map(([weight, repsCompleted]) => ({
              weight,
              repsCompleted,
              completed: true,
              skipped: false,
            })),
          }
        : record
    }),
  })
  return sessionId
}

describe('a suggested weight', () => {
  it('names the missing max and guesses nothing without it', async () => {
    const rows = await preview(await athlete())
    expect(rows.db_bench_press).toMatchObject({
      maxNeeded: { slug: 'bench_press', name: 'Bench Press' },
      eachHand: true,
    })
    expect(rows.bench_press.maxNeeded?.slug).toBe('bench_press')
    expect(rows.goblet_squat.maxNeeded?.slug).toBe('back_squat')
    expect(rows.romanian_deadlift.maxNeeded?.slug).toBe('trap_bar_deadlift')
    expect(Object.values(rows).filter((row) => row.targetWeight !== undefined)).toEqual([])
  })

  it('comes from the matching max only, on the workout, Today and the connector alike', async () => {
    const a = await athlete()
    await setMax(a, 'bench_press', 180)
    const rows = await preview(a)
    expect(rows.db_bench_press).toMatchObject({
      loadSource: 'estimate',
      estimatedFrom: { slug: 'bench_press', oneRepMax: 180 },
      eachHand: true,
    })
    const weight = rows.db_bench_press.targetWeight!
    expect(weight).toBeGreaterThan(0)
    // The main lift is a share of its own max, as it always was: no estimate
    expect(rows.bench_press.loadSource).toBeUndefined()
    expect(rows.bench_press.targetWeight).toBe(115)
    // Other families still wait for their own max; lifts in none get no weight at all
    expect(rows.goblet_squat).not.toHaveProperty('targetWeight')
    expect(rows.db_shoulder_press.targetWeight).toBeUndefined()
    expect(rows.db_shoulder_press.maxNeeded).toBeUndefined()

    const today = await a.me.query(api.scheduleOverrides.getTodayWorkout, {})
    expect(bySlug(today!.exercises).db_bench_press.targetWeight).toBe(weight)
    // The assistant is told it is a guess, and whose hand it is for
    const tool = await a.t.query(internal.chatHands.readToday, { clerkId: 'clerk_load' })
    const said = Object.fromEntries(
      tool.main.map((row) => [
        row.name,
        [row.targetWeightLb, row.targetWeightIsEstimate, row.weightIsEachHand],
      ])
    )
    expect(said).toMatchObject({
      'Dumbbell Bench Press': [weight, true, true],
      'Bench Press': [115, false, false],
      'Goblet Squat': [null, false, false],
    })
  })

  it('is not worked out by assistant tools that show none: each one reads back through History', async () => {
    const a = await athlete()
    const clerkId = 'clerk_load'
    const search = jest.spyOn(suggestedLoads, 'suggestLoads')
    try {
      const { workouts } = await a.t.query(internal.chatPlan.readSchedule, { clerkId })
      expect(workouts.length).toBeGreaterThan(0)
      const home = { setup: 'home' as const, gear: ['dumbbell'] }
      const change = await a.t.query(internal.chatChanges.previewEquipment, { clerkId, ...home })
      expect(change.reason).toBe('ok')
      expect(search).not.toHaveBeenCalled()
      await a.t.query(internal.chatHands.readToday, { clerkId })
      expect(search).toHaveBeenCalled()
    } finally {
      search.mockRestore()
    }
  })

  it('stays as the workout showed it once started, whatever happens to the max', async () => {
    const a = await athlete()
    await setMax(a, 'bench_press', 180)
    const before = await preview(a)
    const { sessionId } = await a.me.mutation(api.gppWorkoutSessions.startSession, {
      templateId: a.ids.templates[0],
      skipCascade: true,
    })
    await setMax(a, 'bench_press', 260)
    await setMax(a, 'back_squat', 300)
    const open = await a.me.query(api.gppWorkoutSessions.getById, { sessionId })
    const rows = bySlug(open!.template!.exercises)
    expect(rows.db_bench_press).toMatchObject({
      targetWeight: before.db_bench_press.targetWeight,
      loadSource: 'estimate',
      estimatedFrom: { oneRepMax: 180 },
      eachHand: true,
    })
    expect(rows.goblet_squat.targetWeight).toBeUndefined()
  })

  it('gives way to what the athlete lifted, which a newer max does not change', async () => {
    const a = await athlete()
    await setMax(a, 'bench_press', 180)
    await train(a, 0, {
      db_bench_press: [
        [65, 20],
        [70, 20],
      ],
    })
    await setMax(a, 'bench_press', 300)
    const row = (await preview(a, 1)).db_bench_press
    expect(row).toMatchObject({ targetWeight: 70, loadSource: 'logged', eachHand: true })
    expect(row.estimatedFrom).toBeUndefined()
  })

  it('carries the heaviest weight where every set got the reps asked for', async () => {
    const a = await athlete()
    const reps = Number((await preview(a)).goblet_squat.scaledReps)
    await train(a, 0, {
      goblet_squat: [
        [40, reps],
        [45, reps],
        [50, reps - 1],
      ],
    })
    expect((await preview(a, 1)).goblet_squat.targetWeight).toBe(45)
  })

  it('converts a weight from the phase it was lifted in to this one', async () => {
    const a = await athlete()
    const sessionId = await train(a, 0, { goblet_squat: [[60, 20]] })
    await a.t.run(async (ctx) => {
      const session = (await ctx.db.get(sessionId))!
      await ctx.db.patch(sessionId, {
        scalingSnapshot: { ...session.scalingSnapshot!, phase: 'SSP' },
      })
    })
    const exercise = EXERCISES.find((e) => e.slug === 'goblet_squat')!
    const doseIn = (phase: 'GPP' | 'SSP'): LoadDose =>
      getExerciseDose({
        categoryId: 2,
        phase,
        ageGroup: '18-35',
        yearsOfExperience: 3,
        exercise,
      })
    const weight = (await preview(a, 1)).goblet_squat.targetWeight
    expect(weight).toBe(convertLoad(60, doseIn('SSP'), doseIn('GPP')))
    expect(weight).toBeLessThan(60)
  })

  it('never puts less than the empty bar on a barbell lift', async () => {
    const a = await athlete()
    await setMax(a, 'trap_bar_deadlift', 400)
    await train(a, 0, { romanian_deadlift: [[45, 2]] })
    const row = (await preview(a, 1)).romanian_deadlift
    expect(row.targetWeight).toBeUndefined()
    expect(row.maxNeeded).toBeUndefined()
  })

  it('looks back 60 finished workouts and no further', async () => {
    const a = await athlete()
    const sessionId = await train(a, 0, { goblet_squat: [[40, 20]] })
    const later = (count: number) =>
      a.t.run(async (ctx) => {
        const { _id, _creationTime, ...session } = (await ctx.db.get(sessionId))!
        for (let i = 1; i <= count; i++)
          await ctx.db.insert('gpp_workout_sessions', {
            ...session,
            exercises: [],
            completedAt: session.completedAt! + i,
          })
      })
    await later(suggestedLoads.WORKOUTS_SEARCHED - 1)
    expect((await preview(a, 1)).goblet_squat.targetWeight).toBe(40)
    await later(1)
    expect((await preview(a, 1)).goblet_squat.targetWeight).toBeUndefined()
  })

  it('needs no max once the lift has been logged', async () => {
    const a = await athlete()
    await train(a, 0, { goblet_squat: [[40, 20]] })
    const row = (await preview(a, 1)).goblet_squat
    expect(row).toMatchObject({ targetWeight: 40, loadSource: 'logged' })
    expect(row.maxNeeded).toBeUndefined()
  })

  it('steps down after a miss, and goes back to effort when there is nothing lighter', async () => {
    const a = await athlete()
    await setMax(a, 'back_squat', 400)
    await setMax(a, 'bench_press', 180)
    await train(a, 0, { db_bench_press: [[60, 2]], goblet_squat: [[5, 1]] })
    const rows = await preview(a, 1)
    expect(rows.db_bench_press.targetWeight).toBe(55)
    // Never the estimate: it is far heavier than the 5 lb they missed
    expect(rows.goblet_squat.targetWeight).toBeUndefined()
    expect(rows.goblet_squat.maxNeeded).toBeUndefined()
  })

  it('is never saved as a max, and logging it is no new one', async () => {
    const a = await athlete()
    await setMax(a, 'bench_press', 180)
    const weight = (await preview(a)).db_bench_press.targetWeight!
    await train(a, 0, { db_bench_press: [[weight, 20]] })
    const maxes = await a.t.run((ctx) => ctx.db.query('user_maxes').collect())
    expect(maxes.map((max) => [max.exerciseId, max.oneRepMax])).toEqual([
      [a.ids.exerciseIds.bench_press, 180],
    ])
  })

  it("doesn't trust a dumbbell weight from before the app said each hand", async () => {
    const a = await athlete()
    await setMax(a, 'bench_press', 180)
    const estimate = (await preview(a)).db_bench_press.targetWeight
    const sessionId = await train(a, 0, {
      db_bench_press: [[110, 20]],
      goblet_squat: [[45, 20]],
    })
    // As an installed build from before this saved it
    await a.t.run(async (ctx) => {
      const session = (await ctx.db.get(sessionId))!
      const snapshot = session.scalingSnapshot!
      await ctx.db.patch(sessionId, {
        scalingSnapshot: {
          ...snapshot,
          prescriptions: snapshot.prescriptions!.map(
            ({ eachHand: _eachHand, suggested: _suggested, ...row }) => row
          ),
        },
      })
    })
    const rows = await preview(a, 1)
    expect(rows.db_bench_press).toMatchObject({ targetWeight: estimate, loadSource: 'estimate' })
    // One dumbbell was never ambiguous
    expect(rows.goblet_squat).toMatchObject({ targetWeight: 45, loadSource: 'logged' })
  })

  it('uses a home Romanian deadlift only once the app said what its weight was', async () => {
    const a = await athlete()
    const sessionId = await train(a, 0, { romanian_deadlift: [[95, 20]] })
    const change = (home: boolean, eachHand: boolean | undefined) =>
      a.t.run(async (ctx) => {
        const snapshot = (await ctx.db.get(sessionId))!.scalingSnapshot!
        await ctx.db.patch(sessionId, {
          scalingSnapshot: {
            ...snapshot,
            warmupPrescriptions: home ? [] : undefined,
            prescriptions: snapshot.prescriptions!.map((row) => ({ ...row, eachHand })),
          },
        })
      })
    // What a workout started now saves
    const saved = (await a.t.run((ctx) => ctx.db.get(sessionId)))!.scalingSnapshot!.prescriptions!
    const savedFor = (slug: string) =>
      saved.find((row) => row.exerciseId === a.ids.exerciseIds[slug])?.eachHand
    expect([savedFor('romanian_deadlift'), savedFor('db_bench_press')]).toEqual([false, true])
    const carried = async () => (await preview(a, 1)).romanian_deadlift.targetWeight
    // Before this shipped: at a gym it was the bar, at home it could be dumbbells
    await change(false, undefined)
    expect(await carried()).toBe(95)
    await change(true, undefined)
    expect(await carried()).toBeUndefined()
    // Since: a home workout that had a bar says so
    await change(true, false)
    expect(await carried()).toBe(95)
  })

  it("never reads another athlete's sets, or a workout that was not finished", async () => {
    const a = await athlete()
    const sessionId = await train(a, 0, { goblet_squat: [[40, 20]] })
    await a.t.run((ctx) => ctx.db.patch(sessionId, { status: 'abandoned' }))
    expect((await preview(a, 1)).goblet_squat.targetWeight).toBeUndefined()
    await a.t.run(async (ctx) => {
      const other = await ctx.db.insert('users', {
        email: 'other@example.com',
        name: 'Other',
        clerkId: 'clerk_other',
        role: 'client',
        createdAt: Date.now(),
      })
      await ctx.db.patch(sessionId, { status: 'completed', userId: other })
    })
    expect((await preview(a, 1)).goblet_squat.targetWeight).toBeUndefined()
  })

  it('is one dumbbell of two for a bar lift at home with dumbbells', async () => {
    const a = await athlete()
    await setMax(a, 'trap_bar_deadlift', 400)
    const bar = (await preview(a)).romanian_deadlift
    const home = (await preview(a, 0, { mode: 'home', gear: ['dumbbell'] })).romanian_deadlift
    expect(bar.eachHand).toBeUndefined()
    expect(home.eachHand).toBe(true)
    expect(Math.abs(home.targetWeight! - bar.targetWeight! / 2)).toBeLessThanOrEqual(5)
  })

  it('gives no weight to a lunge done at home with nothing to hold', async () => {
    const a = await athlete()
    await setMax(a, 'back_squat', 300)
    expect((await preview(a)).reverse_lunge).toMatchObject({
      loadSource: 'estimate',
      eachHand: true,
    })
    const home = await preview(a, 0, { mode: 'home', gear: [] })
    const said = Object.values(home).filter((row) => row.targetWeight || row.maxNeeded)
    expect(said.map((row) => row.exercise!.slug)).toEqual([])
    expect(home.reverse_lunge?.eachHand).toBeUndefined()
  })
})
