import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import type { Id } from '../_generated/dataModel'
import { convexModules } from '../../jest/convexModules'
import { startExecution, withWarmupRecords } from '../../lib/workoutExecution'

const modules = convexModules()

const set = (completed: boolean) => ({
  completed,
  skipped: false,
  repsCompleted: completed ? 12 : undefined,
})

/** A user with a program, a template built from `shape`, and a saved in-progress session. */
type ExerciseIds = { goblet: Id<'exercises'>; rdl: Id<'exercises'>; deadBug: Id<'exercises'> }
type SessionShape = {
  templateExercises: (
    ids: ExerciseIds
  ) => { exerciseId: Id<'exercises'>; sets: number; section?: 'warmup' | 'main' }[]
  saved: (ids: ExerciseIds) => {
    exerciseId: Id<'exercises'>
    completed: boolean
    skipped: boolean
    sets: ReturnType<typeof set>[]
  }[]
  exerciseOrder?: number[]
}

async function setupSession(shape: SessionShape) {
  const t = convexTest(schema, modules)
  const ids = await t.run(async (ctx) => {
    const now = Date.now()
    const userId = await ctx.db.insert('users', {
      email: 'athlete@example.com',
      name: 'Athlete',
      clerkId: 'clerk_athlete',
      role: 'client',
      createdAt: now,
    })
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId,
      sportId,
      yearsOfExperience: 2,
      preferredTrainingDaysPerWeek: 3,
      assignedGppCategoryId: 2,
      assignedSkillLevel: 'Moderate',
      intakeType: 'initial',
      completedAt: now,
    })
    const userProgramId = await ctx.db.insert('user_programs', {
      userId,
      intakeResponseId,
      gppCategoryId: 2,
      skillLevel: 'Moderate',
      currentPhase: 'GPP',
      currentWeek: 1,
      currentDay: 1,
      phaseStartDate: now,
      createdAt: now,
      updatedAt: now,
    })
    const goblet = await ctx.db.insert('exercises', {
      name: 'Goblet Squat',
      slug: 'goblet_squat',
      tags: ['squat'],
    })
    const rdl = await ctx.db.insert('exercises', {
      name: 'Romanian Deadlift',
      slug: 'romanian_deadlift',
      tags: ['hinge'],
    })
    const deadBug = await ctx.db.insert('exercises', {
      name: 'Dead Bug',
      slug: 'dead_bug',
      tags: ['core'],
    })
    const exerciseIds = { goblet, rdl, deadBug }
    const templateId = await ctx.db.insert('program_templates', {
      gppCategoryId: 2,
      phase: 'GPP',
      skillLevel: 'Moderate',
      week: 1,
      day: 1,
      name: 'Lower Body Foundation',
      estimatedDurationMinutes: 40,
      exercises: shape.templateExercises(exerciseIds).map((ex, orderIndex) => ({
        ...ex,
        reps: '10',
        restSeconds: 60,
        orderIndex,
      })),
    })
    const sessionId = await ctx.db.insert('gpp_workout_sessions', {
      userId,
      templateId,
      userProgramId,
      startedAt: now,
      status: 'in_progress',
      exerciseOrder: shape.exerciseOrder,
      exercises: shape.saved(exerciseIds),
    })
    return { ...exerciseIds, sessionId }
  })
  return {
    t,
    ids,
    asAthlete: t.withIdentity({ subject: 'clerk_athlete', email: 'athlete@example.com' }),
  }
}

/**
 * A session saved by builds that reordered completions: Romanian Deadlift's
 * slot holds Goblet Squat's six sets, with sets 4-6 logged.
 */
function setupScrambledSession() {
  return setupSession({
    templateExercises: ({ goblet, rdl }) => [
      { exerciseId: goblet, sets: 6 },
      { exerciseId: rdl, sets: 3 },
    ],
    exerciseOrder: [1, 0],
    saved: ({ goblet, rdl }) => [
      // Goblet Squat's slot holds Romanian Deadlift's sets
      {
        exerciseId: rdl,
        completed: false,
        skipped: false,
        sets: [set(false), set(false), set(false)],
      },
      // Romanian Deadlift's slot holds Goblet Squat's six sets, 4-6 logged
      {
        exerciseId: goblet,
        completed: false,
        skipped: false,
        sets: [set(false), set(false), set(false), set(true), set(true), set(true)],
      },
    ],
  })
}

describe('gppWorkoutSessions.getById set normalization', () => {
  it('keeps a confirmed trailing set even if an updated client omits it at Finish', async () => {
    const { asAthlete, ids } = await setupSession({
      templateExercises: ({ goblet }) => [{ exerciseId: goblet, sets: 3 }],
      saved: ({ goblet }) => [
        {
          exerciseId: goblet,
          completed: true,
          skipped: false,
          sets: [set(true), set(true), set(true)],
        },
      ],
    })
    const args = { sessionId: ids.sessionId }
    const before = (await asAthlete.query(api.gppWorkoutSessions.getById, args))!.exercises
    await asAthlete.mutation(api.gppWorkoutSessions.completeSession, {
      ...args,
      baseExercises: before,
      exercises: [{ ...before[0], sets: before[0].sets.slice(0, 2) }],
    })
    const review = await asAthlete.query(api.gppWorkoutSessions.getCompletedSessionReview, args)
    expect(review?.exercises[0].sets[2]).toMatchObject({ completed: true, repsCompleted: 12 })
  })

  it('removes an explicitly cleared extra from autosave and Finish and rejects stale restores', async () => {
    const { asAthlete, ids } = await setupSession({
      templateExercises: ({ goblet }) => [{ exerciseId: goblet, sets: 2 }],
      saved: ({ goblet }) => [
        {
          exerciseId: goblet,
          completed: true,
          skipped: false,
          sets: [set(true), set(true), set(true)],
        },
      ],
    })
    const args = { sessionId: ids.sessionId }
    const { getById, updateProgress, completeSession, getCompletedSessionReview } =
      api.gppWorkoutSessions
    const before = (await asAthlete.query(getById, args))!.exercises
    const clear = [{ ...before[0], sets: [set(true), set(true), set(false)] }]
    await asAthlete.mutation(updateProgress, { ...args, baseExercises: before, exercises: clear })
    const saved = (await asAthlete.query(getById, args))!.exercises
    expect(saved[0]).toMatchObject({ completed: true, sets: [set(true), set(true)] })
    await expect(
      asAthlete.mutation(updateProgress, { ...args, exercises: before })
    ).rejects.toThrow('WORKOUT_SET_CONFLICT')
    const finish = await asAthlete.mutation(completeSession, {
      ...args,
      baseExercises: clear,
      exercises: clear,
    })
    expect(finish.exercises[0]).toMatchObject({ completed: true, sets: [set(true), set(true)] })
    const review = await asAthlete.query(getCompletedSessionReview, args)
    expect(review?.exercises[0]).toMatchObject({ completed: true, sets: [set(true), set(true)] })
  })

  it.each([2, 3])(
    'merges separate clears of identical extras, starting with index %i',
    async (first) => {
      const { asAthlete, ids } = await setupSession({
        templateExercises: ({ goblet }) => [{ exerciseId: goblet, sets: 2 }],
        saved: ({ goblet }) => [
          {
            exerciseId: goblet,
            completed: true,
            skipped: false,
            sets: [set(true), set(true), set(true), set(true)],
          },
        ],
      })
      const args = { sessionId: ids.sessionId }
      const { getById, updateProgress, completeSession, getCompletedSessionReview } =
        api.gppWorkoutSessions
      const baseExercises = (await asAthlete.query(getById, args))!.exercises
      const clear = (index: number) => ({
        ...args,
        baseExercises,
        exercises: [
          {
            ...baseExercises[0],
            sets: baseExercises[0].sets.map((entry, i) => (i === index ? set(false) : entry)),
          },
        ],
      })
      await asAthlete.mutation(updateProgress, clear(first))
      const resumed = (await asAthlete.query(getById, args))!.exercises[0]
      expect(resumed.completed).toBe(true)
      expect(resumed.sets[5 - first]?.completed).toBe(true)
      const saved = await asAthlete.mutation(completeSession, clear(5 - first))
      expect(saved.exercises[0].sets).toEqual([set(true), set(true)])
      const review = await asAthlete.query(getCompletedSessionReview, args)
      expect(review?.exercises[0]).toMatchObject({ completed: true, sets: [set(true), set(true)] })
    }
  )

  it('keeps cleared positions on the substitute the athlete actually performed', async () => {
    const { t, ids, asAthlete } = await setupSession({
      templateExercises: ({ goblet }) => [{ exerciseId: goblet, sets: 2 }],
      saved: ({ rdl }) => [
        { exerciseId: rdl, completed: true, skipped: false, sets: [set(true), set(true)] },
      ],
    })
    await t.run((ctx) =>
      ctx.db.patch(ids.sessionId, {
        setLogProtectedSets: [[4]],
        scalingSnapshot: {
          categoryId: 2,
          phase: 'GPP',
          ageGroup: '18-35',
          yearsOfExperience: 2,
          prescriptions: [{ sourceId: ids.goblet, exerciseId: ids.rdl }],
        },
      })
    )
    const reopened = await asAthlete.query(api.gppWorkoutSessions.getById, {
      sessionId: ids.sessionId,
    })
    expect(reopened).toMatchObject({ reservedSetCounts: [5], exercises: [{ exerciseId: ids.rdl }] })
  })

  it('accepts an unchanged legacy log with both a skipped and a cleared extra', async () => {
    const skipped = { ...set(false), skipped: true }
    const { t, asAthlete, ids } = await setupSession({
      templateExercises: ({ goblet }) => [{ exerciseId: goblet, sets: 2 }],
      saved: ({ goblet }) => [
        {
          exerciseId: goblet,
          completed: true,
          skipped: false,
          sets: [set(true), set(true), skipped, set(false), set(true)],
        },
      ],
    })
    await t.run((ctx) => ctx.db.patch(ids.sessionId, { setLogProtectedSets: [[3]] }))
    const saved = await asAthlete.mutation(api.gppWorkoutSessions.completeSession, {
      sessionId: ids.sessionId,
      exercises: [
        {
          exerciseId: ids.goblet,
          completed: true,
          skipped: false,
          sets: [set(true), set(true), set(true)],
        },
      ],
    })
    expect(saved.exercises[0].sets).toEqual([set(true), set(true), skipped, set(true)])
  })

  it('lets a legacy client finish the exact compact log after a middle clear', async () => {
    const { asAthlete, ids } = await setupSession({
      templateExercises: ({ goblet }) => [{ exerciseId: goblet, sets: 2 }],
      saved: ({ goblet }) => [
        {
          exerciseId: goblet,
          completed: true,
          skipped: false,
          sets: [set(true), set(true), set(true), set(true)],
        },
      ],
    })
    const args = { sessionId: ids.sessionId }
    const { getById, updateProgress, completeSession } = api.gppWorkoutSessions
    const baseExercises = (await asAthlete.query(getById, args))!.exercises
    await asAthlete.mutation(updateProgress, {
      ...args,
      baseExercises,
      exercises: [{ ...baseExercises[0], sets: [set(true), set(true), set(false), set(true)] }],
    })
    const legacy = [{ ...baseExercises[0], sets: [set(true), set(true), set(true)] }]
    await expect(
      asAthlete.mutation(updateProgress, {
        ...args,
        exercises: [
          { ...legacy[0], sets: [set(true), set(true), { ...set(true), repsCompleted: 13 }] },
        ],
      })
    ).rejects.toThrow('WORKOUT_SET_CONFLICT')
    const finish = await asAthlete.mutation(completeSession, { ...args, exercises: legacy })
    expect(finish.exercises[0].sets).toEqual(legacy[0].sets)
  })

  for (const prescribed of [2, 3]) {
    const scenario = prescribed === 2 ? 'protects a hidden extra' : 'allows a prescribed retry'
    it(`${scenario} when a legacy plan includes a trailing weight`, async () => {
      const { asAthlete, ids } = await setupSession({
        templateExercises: ({ goblet }) => [{ exerciseId: goblet, sets: prescribed }],
        saved: ({ goblet }) => [
          { exerciseId: goblet, completed: true, skipped: false, sets: [set(true), set(true)] },
        ],
      })
      const args = { sessionId: ids.sessionId }
      const { getById, updateProgress, completeSession, getCompletedSessionReview } =
        api.gppWorkoutSessions
      const plan = { ...set(false), weight: 30 }
      const row = { exerciseId: ids.goblet, completed: true, skipped: false }
      await asAthlete.mutation(updateProgress, {
        ...args,
        exercises: [{ ...row, sets: [set(true), set(true), plan] }],
      })
      const baseExercises = (await asAthlete.query(getById, args))!.exercises
      expect(baseExercises[0].sets[2]).toEqual(plan)
      const logged = { ...set(true), repsCompleted: 17 }
      const exercises = [{ ...row, sets: [set(true), set(true), logged] }]
      const add = { ...args, baseExercises, exercises }
      await asAthlete.mutation(updateProgress, add)
      if (prescribed === 2) {
        await expect(asAthlete.mutation(updateProgress, add)).rejects.toThrow(
          'WORKOUT_SET_CONFLICT'
        )
        await expect(asAthlete.mutation(completeSession, add)).rejects.toThrow(
          'WORKOUT_SET_CONFLICT'
        )
        const undo = [{ ...row, sets: [set(true), set(true), set(false)] }]
        await expect(
          asAthlete.mutation(completeSession, { ...add, exercises: undo })
        ).rejects.toThrow('WORKOUT_SET_CONFLICT')
        const fresh = (await asAthlete.query(getById, args))!.exercises
        expect(fresh[0].sets[2]).toEqual(logged)
        await asAthlete.mutation(completeSession, {
          ...args,
          baseExercises: fresh,
          exercises: fresh,
        })
      } else {
        await asAthlete.mutation(updateProgress, add)
        await asAthlete.mutation(completeSession, add)
      }
      const history = await asAthlete.query(getCompletedSessionReview, args)
      expect(history?.exercises[0].sets[2]).toMatchObject(logged)
    })
  }

  for (const afterClear of [false, true]) {
    const scenario = afterClear ? 'after reopening a cleared log' : 'on the first extra'
    it(`rejects a second identical add from the same snapshot ${scenario}`, async () => {
      const { asAthlete, ids } = await setupSession({
        templateExercises: ({ goblet }) => [{ exerciseId: goblet, sets: 2 }],
        saved: ({ goblet }) => [
          {
            exerciseId: goblet,
            completed: true,
            skipped: false,
            sets: afterClear ? [set(true), set(true), set(true)] : [set(true), set(true)],
          },
        ],
      })
      const args = { sessionId: ids.sessionId }
      const { getById, updateProgress, completeSession } = api.gppWorkoutSessions
      if (afterClear) {
        const original = (await asAthlete.query(getById, args))!.exercises
        await asAthlete.mutation(updateProgress, {
          ...args,
          baseExercises: original,
          exercises: [{ ...original[0], sets: [set(true), set(true), set(false)] }],
        })
      }
      const baseExercises = (await asAthlete.query(getById, args))!.exercises
      const prefix = afterClear ? [set(true), set(true), set(false)] : [set(true), set(true)]
      const exercises = [{ ...baseExercises[0], sets: [...prefix, set(true)] }]
      const add = { ...args, baseExercises, exercises }
      await asAthlete.mutation(updateProgress, add)
      // The first screen can save again after its own write was acknowledged.
      await asAthlete.mutation(updateProgress, { ...add, baseExercises: exercises })
      await expect(asAthlete.mutation(updateProgress, add)).rejects.toThrow('WORKOUT_SET_CONFLICT')
      await expect(asAthlete.mutation(completeSession, add)).rejects.toThrow('WORKOUT_SET_CONFLICT')
      // The rejected screen retains its earlier baseline. Undo cannot clear the other log.
      const saved = await asAthlete.mutation(completeSession, {
        ...args,
        baseExercises,
        exercises: [{ ...exercises[0], sets: [...prefix, set(false)] }],
      })
      expect(saved.exercises[0].sets).toEqual([set(true), set(true), set(true)])
    })
  }

  it('reserves a cleared slot through reopen so a stale clear cannot erase an identical replacement', async () => {
    const { asAthlete, ids } = await setupSession({
      templateExercises: ({ goblet }) => [{ exerciseId: goblet, sets: 2 }],
      saved: ({ goblet }) => [
        {
          exerciseId: goblet,
          completed: true,
          skipped: false,
          sets: [set(true), set(true), set(true)],
        },
      ],
    })
    const args = { sessionId: ids.sessionId }
    const { getById, updateProgress, completeSession } = api.gppWorkoutSessions
    const before = (await asAthlete.query(getById, args))!.exercises
    const clear = [{ ...before[0], sets: [set(true), set(true), set(false)] }]
    await asAthlete.mutation(updateProgress, { ...args, baseExercises: before, exercises: clear })
    const resumed = (await asAthlete.query(getById, args))!
    expect('reservedSetCounts' in resumed && resumed.reservedSetCounts).toEqual([3])
    // A client opened before set 3 was ever logged is still using the old slot.
    await expect(
      asAthlete.mutation(updateProgress, {
        ...args,
        baseExercises: [{ ...before[0], sets: [set(true), set(true)] }],
        exercises: before,
      })
    ).rejects.toThrow('WORKOUT_SET_CONFLICT')
    const replacement = [{ ...before[0], sets: [set(true), set(true), set(false), set(true)] }]
    await asAthlete.mutation(updateProgress, {
      ...args,
      baseExercises: resumed.exercises,
      exercises: replacement,
    })
    // A stale add must not adopt the other device's replacement as its own.
    await expect(
      asAthlete.mutation(updateProgress, {
        ...args,
        baseExercises: before,
        exercises: [{ ...before[0], sets: [...before[0].sets, set(true)] }],
      })
    ).rejects.toThrow('WORKOUT_SET_CONFLICT')
    const saved = await asAthlete.mutation(completeSession, {
      ...args,
      baseExercises: before,
      exercises: clear,
    })
    expect(saved.exercises[0].sets).toEqual(before[0].sets)
  })

  it('trims old placeholders by exercise after a legacy reorder', async () => {
    const { asAthlete, ids } = await setupSession({
      templateExercises: ({ goblet, rdl }) => [
        { exerciseId: goblet, sets: 2 },
        { exerciseId: rdl, sets: 3 },
      ],
      saved: ({ goblet, rdl }) =>
        [rdl, goblet].map((exerciseId) => ({
          exerciseId,
          completed: false,
          skipped: false,
          sets: [set(false), set(false), set(false)],
        })),
    })
    const args = { sessionId: ids.sessionId }
    const before = (await asAthlete.query(api.gppWorkoutSessions.getById, args))!.exercises
    await asAthlete.mutation(api.gppWorkoutSessions.completeSession, {
      ...args,
      baseExercises: before,
      exercises: before.map((row) => ({
        ...row,
        completed: true,
        sets: row.sets.map(() => set(true)),
      })),
    })
    const review = await asAthlete.query(api.gppWorkoutSessions.getCompletedSessionReview, args)
    expect(review?.exercises[0]).toMatchObject({ completed: true, prescribedSets: 2 })
  })

  it.each([true, false])(
    'retains the unlogged final prescribed set on a short save, baseline %s',
    async (modern) => {
      const { asAthlete, ids } = await setupSession({
        templateExercises: ({ goblet }) => [{ exerciseId: goblet, sets: 3 }],
        saved: ({ goblet }) => [
          {
            exerciseId: goblet,
            completed: false,
            skipped: false,
            sets: [set(false), set(false), set(false)],
          },
        ],
      })
      const args = { sessionId: ids.sessionId }
      const before = (await asAthlete.query(api.gppWorkoutSessions.getById, args))!.exercises
      await asAthlete.mutation(api.gppWorkoutSessions.completeSession, {
        ...args,
        ...(modern ? { baseExercises: before } : {}),
        exercises: [{ ...before[0], completed: true, sets: [set(true), set(true)] }],
      })
      const review = await asAthlete.query(api.gppWorkoutSessions.getCompletedSessionReview, args)
      expect(review?.exercises[0]).toMatchObject({ completed: false, prescribedSets: 3 })
    }
  )

  it.each([
    { label: 'drops an empty third placeholder', extraLogged: false, expectedSets: 2 },
    { label: 'keeps a third set logged by another device', extraLogged: true, expectedSets: 3 },
  ])('finishes the two prescribed sets and $label', async ({ extraLogged, expectedSets }) => {
    const { asAthlete, ids } = await setupSession({
      templateExercises: ({ goblet }) => [{ exerciseId: goblet, sets: 2 }],
      saved: ({ goblet }) => [
        {
          exerciseId: goblet,
          completed: false,
          skipped: false,
          sets: [set(false), set(false), set(false)],
        },
      ],
    })
    const args = { sessionId: ids.sessionId }
    const before = (await asAthlete.query(api.gppWorkoutSessions.getById, args))!.exercises
    expect(before[0].sets).toHaveLength(2)
    if (extraLogged) {
      await asAthlete.mutation(api.gppWorkoutSessions.updateProgress, {
        ...args,
        exercises: [{ ...before[0], sets: [set(false), set(false), set(true)] }],
      })
    }
    await asAthlete.mutation(api.gppWorkoutSessions.completeSession, {
      ...args,
      baseExercises: before,
      exercises: [{ ...before[0], completed: true, sets: [set(true), set(true)] }],
    })
    const review = await asAthlete.query(api.gppWorkoutSessions.getCompletedSessionReview, args)
    expect(review?.exercises[0]).toMatchObject({ completed: true, prescribedSets: expectedSets })
    expect(review?.exercises[0].sets).toHaveLength(expectedSets)
  })

  it('keeps a missing legacy warm-up out of History after finishing a main-only log', async () => {
    const { asAthlete, ids } = await setupSession({
      templateExercises: ({ goblet }) => [
        { exerciseId: goblet, sets: 1, section: 'warmup' },
        { exerciseId: goblet, sets: 2, section: 'main' },
      ],
      saved: ({ goblet }) => [
        { exerciseId: goblet, completed: true, skipped: false, sets: [set(true), set(true)] },
      ],
    })
    const args = { sessionId: ids.sessionId }
    const before = (await asAthlete.query(api.gppWorkoutSessions.getById, args))!.exercises
    expect(before[0]).toMatchObject({ completed: true, skipped: true })
    await asAthlete.mutation(api.gppWorkoutSessions.completeSession, {
      ...args,
      baseExercises: before,
      exercises: before,
    })
    const review = await asAthlete.query(api.gppWorkoutSessions.getCompletedSessionReview, args)
    expect(review?.exercises).toHaveLength(1)
    expect(review?.exercises[0]).toMatchObject({ exerciseId: ids.goblet, completed: true })
  })

  it('keeps a legacy main-only log separate from a warm-up with the same exercise ID', async () => {
    const { asAthlete, ids } = await setupSession({
      templateExercises: ({ goblet }) => [
        { exerciseId: goblet, sets: 1, section: 'warmup' },
        { exerciseId: goblet, sets: 2, section: 'main' },
      ],
      saved: ({ goblet }) => [
        { exerciseId: goblet, completed: false, skipped: false, sets: [set(true), set(false)] },
      ],
    })
    const args = { sessionId: ids.sessionId }
    const before = (await asAthlete.query(api.gppWorkoutSessions.getById, args))!.exercises
    await asAthlete.mutation(api.gppWorkoutSessions.updateProgress, {
      ...args,
      baseExercises: before,
      exercises: [
        before[0],
        { ...before[1], sets: [{ ...set(true), repsCompleted: 15 }, set(false)] },
      ],
    })
    const after = (await asAthlete.query(api.gppWorkoutSessions.getById, args))!.exercises
    expect(after[0].sets.some((entry) => entry.completed && !entry.skipped)).toBe(false)
    expect(after[1].sets[0].repsCompleted).toBe(15)
  })

  it('preserves Skip across a pause and leaves the start marker for the first logged set', async () => {
    const { asAthlete, ids } = await setupSession({
      templateExercises: ({ deadBug, goblet }) => [
        { exerciseId: deadBug, sets: 1, section: 'warmup' },
        { exerciseId: goblet, sets: 2, section: 'main' },
      ],
      saved: ({ deadBug, goblet }) => [
        { exerciseId: deadBug, completed: false, skipped: false, sets: [set(false)] },
        { exerciseId: goblet, completed: false, skipped: false, sets: [set(false), set(false)] },
      ],
    })
    const args = { sessionId: ids.sessionId }
    const session = await asAthlete.query(api.gppWorkoutSessions.getById, args)
    const template = session!.template!.exercises
    const start = startExecution(template, session!.exercises, undefined)
    const exercises = withWarmupRecords(
      template,
      { ...start.warmup!, done: true, skipped: true },
      start.completions
    )
    await asAthlete.mutation(api.gppWorkoutSessions.pauseSession, { ...args, exercises })
    await asAthlete.mutation(api.gppWorkoutSessions.resumeSession, args)
    const resumed = await asAthlete.query(api.gppWorkoutSessions.getById, args)
    expect(resumed!.workoutStartedAt).toBeUndefined()
    expect(startExecution(template, resumed!.exercises, undefined).warmupDone).toBe(true)
    exercises[1].sets[0] = set(true)
    const progress = { ...args, exercises }
    const saved = await asAthlete.mutation(api.gppWorkoutSessions.updateProgress, progress)
    expect(saved.claimedStart).toBe(true)
    const after = await asAthlete.query(api.gppWorkoutSessions.getById, args)
    expect(after!.workoutStartedAt).toBeDefined()
    expect(after!.exercises[1].sets[0].completed).toBe(true)
    const retry = await asAthlete.mutation(api.gppWorkoutSessions.updateProgress, progress)
    expect(retry.claimedStart).toBeUndefined()
    expect((await asAthlete.mutation(api.gppWorkoutSessions.markWorkoutStarted, args)).marked).toBe(
      false
    )
  })

  for (const save of ['pauseSession', 'completeSession'] as const) {
    it(`${save} claims the marker if it saves the first set before autosave`, async () => {
      const { asAthlete, ids } = await setupSession({
        templateExercises: ({ goblet }) => [{ exerciseId: goblet, sets: 2 }],
        saved: ({ goblet }) => [
          { exerciseId: goblet, completed: false, skipped: false, sets: [set(false), set(false)] },
        ],
      })
      const args = { sessionId: ids.sessionId }
      const exercises = [
        {
          exerciseId: ids.goblet,
          completed: false,
          skipped: false,
          sets: [{ completed: true, skipped: true }, set(false)],
        },
      ]
      const skipped = await asAthlete.mutation(api.gppWorkoutSessions.updateProgress, {
        ...args,
        exercises,
      })
      expect(skipped.claimedStart).toBeUndefined()
      expect(
        (await asAthlete.query(api.gppWorkoutSessions.getById, args))!.workoutStartedAt
      ).toBeUndefined()

      exercises[0].sets[1] = set(true)
      const saved = await asAthlete.mutation(api.gppWorkoutSessions[save], { ...args, exercises })
      expect(saved.claimedStart).toBe(true)
      const after = await asAthlete.query(api.gppWorkoutSessions.getById, args)
      expect(after!.workoutStartedAt).toBeDefined()
      expect(after!.exercises[0].sets[1].completed).toBe(true)
    })
  }

  it('does not claim a new start when restoring legacy logged sets without a marker', async () => {
    const { asAthlete, ids } = await setupScrambledSession()
    const args = { sessionId: ids.sessionId }
    const session = await asAthlete.query(api.gppWorkoutSessions.getById, args)
    const saved = await asAthlete.mutation(api.gppWorkoutSessions.updateProgress, {
      ...args,
      exercises: session!.exercises,
    })
    expect(saved.claimedStart).toBeUndefined()
  })

  it("returns each record in its own exercise's slot, sized to that exercise", async () => {
    const { asAthlete, ids } = await setupScrambledSession()
    const session = await asAthlete.query(api.gppWorkoutSessions.getById, {
      sessionId: ids.sessionId,
    })
    expect(session!.exercises.map((e) => [e.exerciseId, e.sets.length])).toEqual([
      [ids.goblet, 6],
      [ids.rdl, 3],
    ])
    expect(session!.exercises[0].sets.map((s) => s.completed)).toEqual([
      false,
      false,
      false,
      true,
      true,
      true,
    ])
  })

  it('keeps a main-only save on the main exercise when a warmup shares its exerciseId', async () => {
    const { asAthlete, ids } = await setupSession({
      templateExercises: ({ goblet, deadBug }) => [
        { exerciseId: deadBug, sets: 1, section: 'warmup' },
        { exerciseId: goblet, sets: 3, section: 'main' },
        { exerciseId: deadBug, sets: 2, section: 'main' },
      ],
      saved: ({ goblet, deadBug }) => [
        {
          exerciseId: goblet,
          completed: false,
          skipped: false,
          sets: [set(true), set(false), set(false)],
        },
        { exerciseId: deadBug, completed: true, skipped: false, sets: [set(true), set(true)] },
      ],
    })
    const session = await asAthlete.query(api.gppWorkoutSessions.getById, {
      sessionId: ids.sessionId,
    })
    const [warmup, goblet, mainDeadBug] = session!.exercises
    expect(warmup).toMatchObject({ exerciseId: ids.deadBug, completed: true, skipped: true })
    expect(goblet.sets.map((s) => s.completed)).toEqual([true, false, false])
    expect(mainDeadBug).toMatchObject({ exerciseId: ids.deadBug, completed: true })
    expect(mainDeadBug.sets.map((s) => s.completed)).toEqual([true, true])
  })

  it('keeps logged sets that sit past the prescription of the slot they were saved in', async () => {
    const { asAthlete, ids } = await setupScrambledSession()
    const session = await asAthlete.query(api.gppWorkoutSessions.getById, {
      sessionId: ids.sessionId,
    })
    const goblet = session!.exercises.find((e) => e.exerciseId === ids.goblet)!
    expect(goblet.sets.filter((s) => s.completed)).toHaveLength(3)
  })
})

describe('gppWorkoutSessions mixed-client set writes', () => {
  function setupLift(sets: number) {
    return setupSession({
      templateExercises: ({ goblet }) => [{ exerciseId: goblet, sets }],
      saved: ({ goblet }) => [
        {
          exerciseId: goblet,
          completed: false,
          skipped: false,
          sets: Array.from({ length: sets }, () => set(false)),
        },
      ],
    })
  }

  it('lets a legacy client finish a separate set after another device saves', async () => {
    const { asAthlete, ids } = await setupLift(2)
    const { getById, updateProgress, completeSession } = api.gppWorkoutSessions
    const args = { sessionId: ids.sessionId }
    const before = (await asAthlete.query(getById, args))!.exercises
    await asAthlete.mutation(updateProgress, {
      ...args,
      baseExercises: before,
      exercises: [{ ...before[0], sets: [set(true), set(false)] }],
    })
    const finished = await asAthlete.mutation(completeSession, {
      ...args,
      exercises: [{ ...before[0], sets: [set(false), set(true)] }],
    })
    expect(finished.exercises[0]).toMatchObject({ completed: true, sets: [set(true), set(true)] })
  })

  it('protects a correction and a cleared set while allowing a legacy finish after reopen', async () => {
    const { asAthlete, ids } = await setupLift(3)
    const { getById, updateProgress, completeSession } = api.gppWorkoutSessions
    const args = { sessionId: ids.sessionId }
    const before = (await asAthlete.query(getById, args))!.exercises
    const logged = [{ ...before[0], sets: [set(true), set(true), set(false)] }]
    await asAthlete.mutation(updateProgress, { ...args, baseExercises: before, exercises: logged })
    const corrected = { ...set(true), repsCompleted: 15 }
    await asAthlete.mutation(updateProgress, {
      ...args,
      baseExercises: logged,
      exercises: [{ ...logged[0], sets: [corrected, set(false), set(false)] }],
    })
    const reopened = (await asAthlete.query(getById, args))!.exercises
    for (const sets of [
      [set(true), set(false), set(true)],
      [corrected, set(true), set(true)],
    ]) {
      await expect(
        asAthlete.mutation(completeSession, { ...args, exercises: [{ ...logged[0], sets }] })
      ).rejects.toThrow('WORKOUT_SET_CONFLICT')
    }
    const result = await asAthlete.mutation(completeSession, {
      ...args,
      exercises: [{ ...reopened[0], sets: [corrected, set(false), set(true)] }],
    })
    expect(result.exercises[0].sets).toEqual([corrected, set(false), set(true)])
  })

  it('logs a legacy saved plan and rejects a replay after a competing logged correction', async () => {
    const { asAthlete, ids } = await setupLift(1)
    const { getById, updateProgress, completeSession } = api.gppWorkoutSessions
    const args = { sessionId: ids.sessionId }
    const before = (await asAthlete.query(getById, args))!.exercises
    const plan = { ...set(false), weight: 30, repsCompleted: 8 }
    await asAthlete.mutation(updateProgress, {
      ...args,
      exercises: [{ ...before[0], sets: [plan] }],
    })
    const logged = [{ ...before[0], completed: true, sets: [{ ...plan, completed: true }] }]
    await asAthlete.mutation(updateProgress, { ...args, exercises: logged })
    const after = (await asAthlete.query(getById, args))!.exercises
    expect(after[0].sets).toEqual(logged[0].sets)
    const corrected = { ...logged[0].sets[0], weight: 35 }
    await asAthlete.mutation(updateProgress, {
      ...args,
      baseExercises: after,
      exercises: [{ ...after[0], sets: [corrected] }],
    })
    await expect(
      asAthlete.mutation(completeSession, { ...args, exercises: logged })
    ).rejects.toThrow('WORKOUT_SET_CONFLICT')
    expect((await asAthlete.query(getById, args))!.exercises[0].sets).toEqual([corrected])
  })
})
