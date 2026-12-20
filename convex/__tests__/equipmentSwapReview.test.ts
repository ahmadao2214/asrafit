/**
 * A workout done with swapped equipment (#276) reads back as the exercises the
 * athlete did: the post-workout review (the workout's latest session), the
 * History list, and the review History opens all list the swapped lifts, not
 * the Gym originals. The completion is built the way Execute builds it, from
 * the session's own dosed template.
 */
import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import { convexModules } from '../../jest/convexModules'
import type { Id } from '../_generated/dataModel'
import { generateTemplate } from '../generateTemplates'
import { EXERCISES } from '../seedData'
import { BODYWEIGHT_SETUP } from '../../lib/trainingEquipment'
import { mainTemplateIndices } from '../../lib/executionOrder'
import {
  logSet,
  orderedMainExercises,
  startExecution,
  withWarmupRecords,
  type ExecutionExercise,
  type ExerciseCompletion,
} from '../../lib/workoutExecution'
import { setEditData, workoutReviewData, type CompletedExercise } from '../../lib/workoutScreens'

const WARMUP = 'dead_bug'
const LIFTS = ['back_squat', 'bench_press', 'trap_bar_deadlift', 'plank']
const NAME = new Map(EXERCISES.map((e) => [e.slug, e.name]))

/** One athlete on the real swap table (not the E2E fixture's), with every seed exercise. */
async function athleteWithLowerBody() {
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
        ...(e.progressions ? { progressions: e.progressions } : {}),
      })
    }
    const templateId = await ctx.db.insert('program_templates', {
      gppCategoryId: 2,
      phase: 'GPP',
      skillLevel: 'Novice',
      week: 1,
      day: 1,
      name: 'Lower Body Foundation',
      estimatedDurationMinutes: 40,
      exercises: [WARMUP, ...LIFTS].map((slug, orderIndex) => ({
        exerciseId: exerciseIds[slug],
        sets: 2,
        reps: orderIndex === 0 ? '30s each side' : '8',
        restSeconds: orderIndex === 0 ? 0 : 60,
        orderIndex,
        section: orderIndex === 0 ? ('warmup' as const) : ('main' as const),
      })),
    })
    const userId = await ctx.db.insert('users', {
      email: 'athlete@example.com',
      name: 'Athlete',
      clerkId: 'clerk_swap',
      role: 'client',
      createdAt: now,
      intakeCompletedAt: now,
    })
    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId,
      sportId,
      yearsOfExperience: 0,
      preferredTrainingDaysPerWeek: 3,
      assignedGppCategoryId: 2,
      assignedSkillLevel: 'Novice',
      intakeType: 'initial',
      completedAt: now,
    })
    const userProgramId = await ctx.db.insert('user_programs', {
      userId,
      intakeResponseId,
      gppCategoryId: 2,
      skillLevel: 'Novice',
      ageGroup: '18-35',
      currentPhase: 'GPP',
      currentWeek: 1,
      currentDay: 1,
      phaseStartDate: now,
      // A Gym default: today's Bodyweight is for this workout only
      equipmentSetup: { mode: 'gym', gear: [] },
      createdAt: now,
      updatedAt: now,
    })
    return { templateId, userProgramId, exerciseIds }
  })
  return { t, ids, asMe: t.withIdentity({ subject: 'clerk_swap', email: 'athlete@example.com' }) }
}

type Ids = Awaited<ReturnType<typeof athleteWithLowerBody>>['ids']
type Me = Awaited<ReturnType<typeof athleteWithLowerBody>>['asMe']

/**
 * Preview at Bodyweight with the bench press restored, start, log every set of
 * every lift as Execute does, finish. Returns the preview and the session.
 */
async function doWorkoutAtBodyweight(
  asMe: Me,
  ids: Ids,
  restoreIndices = [1 + LIFTS.indexOf('bench_press')]
) {
  const preview = await asMe.query(api.programTemplates.getWorkoutWithScaling, {
    templateId: ids.templateId,
    equipmentSetup: BODYWEIGHT_SETUP,
    restoreIndices,
  })
  const { sessionId } = await asMe.mutation(api.gppWorkoutSessions.startSession, {
    templateId: ids.templateId,
    equipmentSetup: BODYWEIGHT_SETUP,
    restoreIndices,
    previewExerciseIds: preview!.exercises.map((row) => row.exerciseId),
    skipCascade: true,
  })

  // Execute: the session's own template, its saved records, every set logged
  const execute = await asMe.query(api.gppWorkoutSessions.getById, { sessionId })
  const templateExercises = execute!.template!.exercises as unknown as ExecutionExercise[]
  const start = startExecution(
    templateExercises,
    execute!.exercises as never,
    execute!.exerciseOrder,
    false
  )
  let completions: readonly ExerciseCompletion[] = start.completions
  const main = orderedMainExercises(
    execute!.template!.exercises,
    mainTemplateIndices(templateExercises)
  )
  completions.forEach((completion, slot) => {
    completion.sets.forEach((_, setIndex) => {
      completions = logSet(completions, slot, setIndex, {
        completed: true,
        skipped: false,
        repsCompleted: setEditData({ exercise: main[slot], sets: completion.sets, setIndex }).reps,
      })
    })
  })
  const exercises = withWarmupRecords(
    templateExercises,
    start.warmup && { ...start.warmup, done: true },
    completions
  )
  await asMe.mutation(api.gppWorkoutSessions.completeSession, {
    sessionId,
    exercises: exercises as never,
  })
  return { preview: preview!, sessionId }
}

describe('a workout done with swapped equipment', () => {
  it('previews the swaps the review is checked against', async () => {
    const { ids, asMe } = await athleteWithLowerBody()
    const { preview } = await doWorkoutAtBodyweight(asMe, ids)
    const changes = preview.exercises.slice(1).map((row) => row.equipmentChange ?? null)
    expect(changes.map((change) => change && [change.sourceSlug, change.restored])).toEqual([
      ['back_squat', false],
      ['bench_press', true],
      ['trap_bar_deadlift', false],
      null,
    ])
    // The squat and the deadlift are swapped; the restored bench press is not.
    // The plank needs no gear: a novice gets its regression, not a swap
    expect(preview.exercises.slice(1).map((row) => row.exercise?.slug)).toEqual([
      'bodyweight_squat',
      'bench_press',
      'single_leg_glute_bridge',
      'knee_plank',
    ])
  })

  it("lists the swapped lifts in the workout's review, not the Gym originals", async () => {
    const { ids, asMe } = await athleteWithLowerBody()
    const { preview, sessionId } = await doWorkoutAtBodyweight(asMe, ids)
    const done = preview.exercises.slice(1).map((row) => row.exercise!.name)

    const latest = await asMe.query(api.gppWorkoutSessions.getLastCompletedSessionForTemplate, {
      templateId: ids.templateId,
    })
    expect(latest?._id).toBe(sessionId)
    expect(latest?.exercises.map((lift) => lift.exerciseName)).toEqual(done)
    expect(latest?.exercises.map((lift) => lift.exerciseId)).toEqual(
      preview.exercises.slice(1).map((row) => row.exerciseId)
    )
    const names = latest!.exercises.map((lift) => lift.exerciseName)
    expect(names).not.toContain(NAME.get('back_squat'))
    expect(names).not.toContain(NAME.get('trap_bar_deadlift'))
    expect(names).toContain(NAME.get('bench_press'))
  })

  it('reads the same in History and the review History opens', async () => {
    const { ids, asMe } = await athleteWithLowerBody()
    const { preview, sessionId } = await doWorkoutAtBodyweight(asMe, ids)

    const history = await asMe.query(api.gppWorkoutSessions.getHistory, {})
    expect(history).toHaveLength(1)
    expect(history[0]).toMatchObject({
      _id: sessionId,
      status: 'completed',
      templateName: 'Lower Body Foundation',
      equipmentSetup: BODYWEIGHT_SETUP,
    })

    const review = await asMe.query(api.gppWorkoutSessions.getCompletedSessionReview, {
      sessionId,
    })
    const latest = await asMe.query(api.gppWorkoutSessions.getLastCompletedSessionForTemplate, {
      templateId: ids.templateId,
    })
    expect(review?.exercises).toEqual(latest?.exercises)
    expect(review?.exercises.map((lift) => lift.exerciseName)).toEqual(
      preview.exercises.slice(1).map((row) => row.exercise!.name)
    )
  })

  it("gives every swapped lift its own plan line and reads it Done, as the screen's rows do", async () => {
    const { ids, asMe } = await athleteWithLowerBody()
    const { preview, sessionId } = await doWorkoutAtBodyweight(asMe, ids)

    // What useSessionReviewScreen does: the log, with the session's own dosed template as the plan
    const review = await asMe.query(api.gppWorkoutSessions.getCompletedSessionReview, {
      sessionId,
    })
    const dosed = await asMe.query(api.gppWorkoutSessions.getById, { sessionId })
    const templateExercises = dosed!.template!.exercises
    const data = workoutReviewData({
      name: review!.name,
      startedAt: review!.startedAt,
      completedAt: review!.completedAt,
      totalDurationSeconds: review!.totalDurationSeconds,
      exercises: review!.exercises as unknown as CompletedExercise[],
      plan: orderedMainExercises(templateExercises, mainTemplateIndices(templateExercises)),
    })

    const lifts = data.lifts.map((lift) => ({ name: lift.name, status: lift.status }))
    expect(lifts).toEqual(
      preview.exercises.slice(1).map((row) => ({ name: row.exercise!.name, status: 'Done' }))
    )
    // A plan line on each: the swapped lift's own prescription matched it by exercise
    const missingPlan = data.lifts.filter((lift) => !lift.plan).map((lift) => lift.name)
    expect(missingPlan).toEqual([])
  })
})

describe('timed conditioning at Bodyweight', () => {
  it('keeps the selected interval and logged seconds from preview through History', async () => {
    const { t, ids, asMe } = await athleteWithLowerBody()
    const day = generateTemplate(2, 'GPP', 'Novice', 1, 3)
    await t.run((ctx) =>
      ctx.db.patch(ids.templateId, {
        name: day.name,
        day: day.day,
        exercises: day.exercises.map(({ exerciseSlug, ...row }) => ({
          ...row,
          exerciseId: ids.exerciseIds[exerciseSlug],
        })),
      })
    )
    const { preview, sessionId } = await doWorkoutAtBodyweight(asMe, ids, [])
    expect(preview.exercises.at(-2)).toMatchObject({
      equipmentChange: { sourceSlug: 'air_bike' },
      exerciseId: ids.exerciseIds.high_knees,
      scaledReps: '30s',
      scaledSets: 2,
    })
    const session = await asMe.query(api.gppWorkoutSessions.getById, { sessionId })
    const review = await asMe.query(api.gppWorkoutSessions.getCompletedSessionReview, { sessionId })
    const rows = session!.template!.exercises
    expect(rows.at(-2)?.exerciseId).toBe(ids.exerciseIds.high_knees)
    const data = workoutReviewData({
      name: review!.name,
      exercises: review!.exercises as unknown as CompletedExercise[],
      plan: orderedMainExercises(rows, mainTemplateIndices(rows)),
    })
    expect(data.lifts.at(-2)).toMatchObject({
      name: 'High Knees',
      status: 'Done',
      logged: '30s, 30s',
    })
  })
})
