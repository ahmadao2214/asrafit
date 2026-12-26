import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import { convexModules } from '../../jest/convexModules'
import type { Doc, Id } from '../_generated/dataModel'

const modules = convexModules()

/** Finish rules on a four-week, two-day phase, also replayed by scripts/progression. */
async function setup() {
  const t = convexTest(schema, modules)
  const ids = await t.run(async (ctx) => {
    const now = Date.now()
    const userId = await ctx.db.insert('users', {
      email: 'a@example.com',
      name: 'A',
      clerkId: 'clerk_a',
      role: 'client',
      createdAt: now,
      intakeCompletedAt: now,
    })
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId,
      sportId,
      yearsOfExperience: 2,
      preferredTrainingDaysPerWeek: 2,
      assignedGppCategoryId: 2,
      assignedSkillLevel: 'Moderate',
      ageGroup: '18-35',
      intakeType: 'initial',
      completedAt: now,
    })
    const programId = await ctx.db.insert('user_programs', {
      userId,
      intakeResponseId,
      gppCategoryId: 2,
      skillLevel: 'Moderate',
      ageGroup: '18-35',
      currentPhase: 'GPP',
      currentWeek: 1,
      currentDay: 1,
      weeksPerPhase: 4,
      phaseStartDate: now - 1000,
      createdAt: now - 1000,
      updatedAt: now,
    })
    const exerciseId = await ctx.db.insert('exercises', {
      name: 'Goblet Squat',
      slug: 'goblet_squat',
      tags: ['squat'],
    })
    const templates: Id<'program_templates'>[] = []
    for (const week of [1, 2, 3, 4]) {
      for (const day of [1, 2]) {
        templates.push(
          await ctx.db.insert('program_templates', {
            gppCategoryId: 2,
            phase: 'GPP',
            skillLevel: 'Moderate',
            week,
            day,
            name: `W${week}D${day}`,
            estimatedDurationMinutes: 30,
            exercises: [
              { exerciseId, sets: 3, reps: '10', restSeconds: 60, orderIndex: 0, section: 'main' },
            ],
          })
        )
      }
    }
    return { userId, programId, templates }
  })
  const athlete = t.withIdentity({ subject: 'clerk_a', email: 'a@example.com' })
  const program = async () => (await t.run((ctx) => ctx.db.get(ids.programId)))!
  const start = async (index: number) => {
    const { sessionId } = await athlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.templates[index],
      skipCascade: true,
    })
    const read = async () => (await t.run((ctx) => ctx.db.get(sessionId)))!
    return { sessionId, read, exercises: (await read()).exercises }
  }
  const finish = async (index: number) => {
    const { sessionId, exercises } = await start(index)
    const sets = withSets(exercises, [0])
    await athlete.mutation(api.gppWorkoutSessions.completeSession, { sessionId, exercises: sets })
    return sessionId
  }
  const saveWithoutAdvance = async (index: number) => {
    const { sessionId, exercises } = await start(index)
    await t.run((ctx) =>
      ctx.db.patch(sessionId, {
        status: 'completed',
        completedAt: Date.now(),
        exercises: withSets(exercises, [0]),
      })
    )
    return sessionId
  }
  return { ...ids, t, athlete, program, start, finish, saveWithoutAdvance }
}

type Exercises = Doc<'gpp_workout_sessions'>['exercises']
const withSets = (exercises: Exercises, done: number[]): Exercises =>
  exercises.map((exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set, index) =>
      done.includes(index) ? { completed: true, skipped: false, repsCompleted: 10 } : set
    ),
  }))
const logged = (session: Doc<'gpp_workout_sessions'>) =>
  session.exercises[0].sets.flatMap((set, index) => (set.completed ? [index] : []))

describe('finishing a workout', () => {
  it('takes no second finish, and a late save without sets changes nothing', async () => {
    const { athlete, start, program } = await setup()
    const { sessionId, exercises, read } = await start(0)
    const { completeSession, updateProgress } = api.gppWorkoutSessions
    await athlete.mutation(completeSession, { sessionId, exercises: withSets(exercises, [0, 1]) })
    const [finished, advanced] = [await read(), await program()]
    const again = await athlete.mutation(completeSession, { sessionId, exercises })
    expect(again.success).toBe(false)
    await athlete.mutation(updateProgress, { sessionId, exercises })
    expect(await read()).toEqual(finished)
    expect(await program()).toEqual(advanced)
    expect(logged(finished)).toEqual([0, 1])
  })

  it('opens the check-in after the last workout when every advance arrives', async () => {
    const { athlete, program, programId, templates, finish } = await setup()
    for (const index of templates.keys()) {
      const sessionId = await finish(index)
      await athlete.mutation(api.userPrograms.advanceToNextDay, { programId, sessionId })
    }
    expect((await program()).reassessmentPendingForPhase).toBe('GPP')
  })
})

describe('finish interruptions and retries', () => {
  it.each([true, false])(
    'reconciles a workout saved by the old backend once (session ID %s)',
    async (sendId) => {
      const { athlete, t, program, programId, saveWithoutAdvance } = await setup()
      const sessionId = await saveWithoutAdvance(0)
      const before = await t.run((ctx) => ctx.db.get(sessionId))
      const args = { programId, ...(sendId && { sessionId }) }
      expect(await program()).toMatchObject({ currentWeek: 1, currentDay: 1 })
      const results = await Promise.all([
        athlete.mutation(api.userPrograms.advanceToNextDay, args),
        athlete.mutation(api.userPrograms.advanceToNextDay, args),
      ])
      expect(results.map((result) => result.advanced).sort()).toEqual([false, true])
      expect(await program()).toMatchObject({ currentWeek: 1, currentDay: 2 })
      expect(await t.run((ctx) => ctx.db.get(sessionId))).toEqual(before)
    }
  )

  it('reconciles distinct out-of-order saves through the latest completion', async () => {
    const { athlete, program, programId, saveWithoutAdvance } = await setup()
    const older = await saveWithoutAdvance(1)
    const latest = await saveWithoutAdvance(0)
    const advance = (sessionId: Id<'gpp_workout_sessions'>) =>
      athlete.mutation(api.userPrograms.advanceToNextDay, { programId, sessionId })

    expect(await advance(older)).toMatchObject({ advanced: false, currentWeek: 1, currentDay: 1 })
    expect(await advance(latest)).toMatchObject({ advanced: true, currentWeek: 2, currentDay: 1 })
    expect(await advance(latest)).toMatchObject({ advanced: false })
    expect(await program()).toMatchObject({ currentWeek: 2, currentDay: 1 })
  })

  it('does not advance through a Redo or a second completion for the same slot', async () => {
    const { athlete, t, program, programId, finish, saveWithoutAdvance } = await setup()
    await saveWithoutAdvance(0)
    const redo = await finish(0)
    const advance = (sessionId?: Id<'gpp_workout_sessions'>) =>
      athlete.mutation(api.userPrograms.advanceToNextDay, { programId, sessionId })
    expect(await advance(redo)).toMatchObject({ advanced: false })
    expect(await advance()).toMatchObject({ advanced: false })
    expect(await program()).toMatchObject({ currentWeek: 1, currentDay: 1 })

    // Old clients could also save a duplicate session without the Redo flag.
    await t.run((ctx) => ctx.db.patch(redo, { redo: undefined }))
    await t.run((ctx) => ctx.db.patch(programId, { currentDay: 2 }))
    expect(await advance(redo)).toMatchObject({ advanced: false })
    expect(await advance()).toMatchObject({ advanced: false })
    expect(await program()).toMatchObject({ currentWeek: 1, currentDay: 2 })
  })

  it('saves the log while a program is paused and defers advancement until resume', async () => {
    const { athlete, t, program, programId, start } = await setup()
    const { sessionId, exercises, read } = await start(0)
    await t.run((ctx) => ctx.db.patch(programId, { pausedAt: Date.now() }))
    const before = await program()
    await athlete.mutation(api.gppWorkoutSessions.completeSession, {
      sessionId,
      exercises: withSets(exercises, [0]),
    })
    const advance = () =>
      athlete.mutation(api.userPrograms.advanceToNextDay, { programId, sessionId })
    expect(await read()).toMatchObject({ status: 'completed' })
    expect(logged(await read())).toEqual([0])
    expect(await advance()).toMatchObject({ advanced: false, phaseComplete: false })
    expect(await program()).toEqual(before)
    await t.run((ctx) => ctx.db.patch(programId, { pausedAt: undefined }))
    expect(await advance()).toMatchObject({ advanced: true, currentWeek: 1, currentDay: 2 })
    expect(await advance()).toMatchObject({ advanced: false })
  })

  it('a repeated advance for one workout moves the program once', async () => {
    const { athlete, program, programId, finish } = await setup()
    const sessionId = await finish(0)
    await athlete.mutation(api.userPrograms.advanceToNextDay, { programId, sessionId })
    await athlete.mutation(api.userPrograms.advanceToNextDay, { programId })
    await athlete.mutation(api.userPrograms.advanceToNextDay, { programId, sessionId })
    const { currentWeek, currentDay } = await program()
    expect({ currentWeek, currentDay }).toEqual({ currentWeek: 1, currentDay: 2 })
  })

  it.each([0, 1, 2, 3, 4, 5, 6, 7])(
    'opens the check-in after relaunch when the old advance at position %i never arrives',
    async (missed) => {
      const { athlete, program, programId, templates, finish } = await setup()
      for (const index of templates.keys()) {
        const sessionId = await finish(index)
        const next = Math.min(index + 1, templates.length - 1)
        expect(await program()).toMatchObject({
          currentWeek: Math.floor(next / 2) + 1,
          currentDay: (next % 2) + 1,
        })
        if (index !== missed) {
          await athlete.mutation(api.userPrograms.advanceToNextDay, { programId, sessionId })
        }
      }
      expect((await program()).reassessmentPendingForPhase).toBe('GPP')
      expect(await athlete.query(api.userPrograms.getReassessmentStatus)).toMatchObject({
        reassessmentPending: true,
        pendingForPhase: 'GPP',
      })
    }
  )

  it('keeps an existing check-in pending without prompting for it after a Redo', async () => {
    const { athlete, program, programId, templates, finish } = await setup()
    for (const index of templates.keys()) await finish(index)
    const redo = await finish(0)
    for (const args of [{ programId }, { programId, sessionId: redo }]) {
      expect(await athlete.mutation(api.userPrograms.advanceToNextDay, args)).toMatchObject({
        advanced: false,
        phaseComplete: false,
      })
    }
    expect((await program()).reassessmentPendingForPhase).toBe('GPP')
  })

  it('reconciles the last legacy save once and ignores it after repeating the phase', async () => {
    const { athlete, program, programId, finish, saveWithoutAdvance } = await setup()
    for (let index = 0; index < 7; index++) await finish(index)
    const advance = (id?: Id<'gpp_workout_sessions'>) =>
      athlete.mutation(api.userPrograms.advanceToNextDay, { programId, sessionId: id })
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 1)
    try {
      const sessionId = await saveWithoutAdvance(7)
      expect(await advance(sessionId)).toMatchObject({
        advanced: true,
        currentWeek: 4,
        currentDay: 2,
        phaseComplete: true,
      })
      expect(await advance()).toMatchObject({ advanced: false, phaseComplete: true })

      await athlete.mutation(api.userPrograms.completeReassessment, {
        decision: 'repeat',
        phaseDifficulty: 'challenging',
        maxesUpdated: false,
      })
      for (const id of [sessionId, undefined]) {
        expect(await advance(id)).toMatchObject({ advanced: false, phaseComplete: false })
      }
      expect(await program()).toMatchObject({ currentPhase: 'GPP', currentWeek: 1, currentDay: 1 })
      const repeatSession = await saveWithoutAdvance(0)
      expect(await advance(repeatSession)).toMatchObject({ advanced: true, currentDay: 2 })
    } finally {
      clock.mockRestore()
    }
  })

  it('matches the current unsnapshotted completion before a previous block can claim its slot', async () => {
    const { t, athlete, userId, programId, templates, program } = await setup()
    const { phaseStartDate } = await program()
    await t.run(async (ctx) => {
      for (const [i, templateId] of [templates[0], ...templates].entries()) {
        const startedAt = phaseStartDate + (i === 0 ? -100 : 100)
        await ctx.db.insert('gpp_workout_sessions', {
          userId,
          userProgramId: programId,
          templateId,
          startedAt,
          completedAt: startedAt,
          status: 'completed',
          exercises: [],
        })
      }
    })
    expect(await athlete.query(api.userPrograms.getReassessmentStatus)).toMatchObject({
      reassessmentPending: true,
      completionStats: { completed: 8 },
    })
  })

  it('recovers a stranded historical block with a missing snapshot without touching its history', async () => {
    const { athlete, t, program, programId, templates, finish } = await setup()
    const finished: Id<'gpp_workout_sessions'>[] = []
    for (const index of templates.keys()) finished.push(await finish(index))
    const history = () => t.run((ctx) => Promise.all(finished.map((id) => ctx.db.get(id))))
    // A block from before atomic Finish, with the cursor left one workout behind.
    await t.run(async (ctx) => {
      await ctx.db.patch(programId, { currentDay: 1, reassessmentPendingForPhase: undefined })
      await ctx.db.patch(finished[0], { templateSnapshot: undefined, scalingSnapshot: undefined })
    })
    const before = await history()
    expect(await athlete.query(api.userPrograms.getReassessmentStatus)).toMatchObject({
      reassessmentPending: true,
      pendingForPhase: 'GPP',
      completionStats: { expected: 8, completed: 8, completionRate: 1 },
    })
    await athlete.mutation(api.userPrograms.advanceToNextDay, { programId, sessionId: finished[7] })
    expect((await program()).reassessmentPendingForPhase).toBe('GPP')
    expect(await athlete.query(api.userPrograms.getReassessmentStatus)).toMatchObject({
      completionStats: { expected: 8, completed: 8, completionRate: 1 },
    })
    await athlete.mutation(api.userPrograms.completeReassessment, {
      phaseDifficulty: 'challenging',
      maxesUpdated: false,
    })
    expect(await program()).toMatchObject({ currentPhase: 'SPP', currentWeek: 1, currentDay: 1 })
    const legacy = await athlete.mutation(api.userPrograms.advanceToNextDay, {
      programId,
      sessionId: finished[7],
    })
    expect(legacy).toMatchObject({ advanced: false, phaseComplete: false })
    expect(await history()).toEqual(before)
  })
})

describe('two devices saving one workout', () => {
  it.each([false, true])(
    'keeps both separate sets through stale saves and finish (baseline %s)',
    async (useBaseline) => {
      const { athlete, start } = await setup()
      const { sessionId, exercises, read } = await start(0)
      const baseExercises = useBaseline ? exercises : undefined
      const { updateProgress, completeSession, getCompletedSessionReview } = api.gppWorkoutSessions
      const a = withSets(exercises, [0])
      const b = withSets(exercises, [1])
      await Promise.all(
        [a, b].map((change) =>
          athlete.mutation(updateProgress, { sessionId, exercises: change, baseExercises })
        )
      )
      // A never received B's update. A replays its save, then finishes from that snapshot.
      await athlete.mutation(updateProgress, { sessionId, exercises: a, baseExercises })
      await athlete.mutation(completeSession, {
        sessionId,
        exercises: a,
        baseExercises: useBaseline ? a : undefined,
      })
      expect(logged(await read())).toEqual([0, 1])
      const review = await athlete.query(getCompletedSessionReview, { sessionId })
      expect(
        review?.exercises[0].sets.filter((set) => set.completed).map((set) => set.setNumber)
      ).toEqual([1, 2])
    }
  )

  it('keeps a correction and an un-log across stale pause, reconnect and legacy finish', async () => {
    const { athlete, start } = await setup()
    const { sessionId, exercises, read } = await start(0)
    const { updateProgress, pauseSession, resumeSession, completeSession } = api.gppWorkoutSessions
    const loggedBoth = withSets(exercises, [0, 1])
    await athlete.mutation(updateProgress, { sessionId, exercises: loggedBoth })
    const corrected = withSets(exercises, [0])
    corrected[0].sets[0].repsCompleted = 6
    await athlete.mutation(updateProgress, {
      sessionId,
      exercises: corrected,
      baseExercises: loggedBoth,
    })
    await expect(
      athlete.mutation(completeSession, { sessionId, exercises: loggedBoth })
    ).rejects.toThrow('WORKOUT_SET_CONFLICT')
    await athlete.mutation(pauseSession, {
      sessionId,
      exercises: loggedBoth,
      baseExercises: loggedBoth,
    })
    await athlete.mutation(resumeSession, { sessionId })
    expect((await read()).exercises[0].sets[0].repsCompleted).toBe(6)
    expect(logged(await read())).toEqual([0])
    const reconnected = (await read()).exercises
    await athlete.mutation(completeSession, {
      sessionId,
      exercises: withSets(reconnected, [2]),
      baseExercises: reconnected,
    })
    expect(logged(await read())).toEqual([0, 2])
  })

  it('rejects competing corrections to the same set before changing history or the cursor', async () => {
    const { athlete, start, program } = await setup()
    const { sessionId, exercises, read } = await start(0)
    const original = withSets(exercises, [0])
    const { updateProgress, completeSession } = api.gppWorkoutSessions
    await athlete.mutation(updateProgress, {
      sessionId,
      exercises: original,
      baseExercises: exercises,
    })
    const correction = (repsCompleted: number) =>
      original.map((row) => ({
        ...row,
        sets: [{ ...row.sets[0], repsCompleted }, ...row.sets.slice(1)],
      }))
    await athlete.mutation(updateProgress, {
      sessionId,
      exercises: correction(7),
      baseExercises: original,
    })
    await expect(
      athlete.mutation(completeSession, {
        sessionId,
        exercises: correction(8),
        baseExercises: original,
      })
    ).rejects.toThrow('WORKOUT_SET_CONFLICT')
    expect(await read()).toMatchObject({ status: 'in_progress' })
    expect((await read()).exercises[0].sets[0].repsCompleted).toBe(7)
    expect((await program()).currentDay).toBe(1)
    await athlete.mutation(completeSession, {
      sessionId,
      exercises: correction(8),
      baseExercises: (await read()).exercises,
    })
    expect((await read()).exercises[0].sets[0].repsCompleted).toBe(8)
    expect((await program()).currentDay).toBe(2)
  })
})
