import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import { convexModules } from '../../jest/convexModules'
import { workoutReviewData } from '../../lib/workoutScreens'
import type { Doc, Id } from '../_generated/dataModel'
import { allocatedSets, isMainRecord, sessionPrescription } from '../gppWorkoutSessions'

const modules = convexModules()

const set = (weight: number) => ({ completed: true, skipped: false, repsCompleted: 10, weight })

/**
 * One athlete with two completed sessions of the same workout (an older one
 * at 35 lb and the latest at 45 lb), plus one abandoned session, and a
 * second athlete.
 */
async function setup() {
  const t = convexTest(schema, modules)
  const ids = await t.run(async (ctx) => {
    const now = Date.now()
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const goblet = await ctx.db.insert('exercises', {
      name: 'Goblet Squat',
      slug: 'goblet_squat',
      tags: ['squat'],
    })
    const templateId = await ctx.db.insert('program_templates', {
      gppCategoryId: 2,
      phase: 'GPP',
      skillLevel: 'Moderate',
      week: 1,
      day: 1,
      name: 'Lower Body Foundation',
      estimatedDurationMinutes: 40,
      exercises: [
        {
          exerciseId: goblet,
          sets: 2,
          reps: '10',
          restSeconds: 60,
          orderIndex: 0,
          section: 'main' as const,
        },
      ],
    })

    const athlete = async (n: number) => {
      const userId = await ctx.db.insert('users', {
        email: `athlete${n}@example.com`,
        name: `Athlete ${n}`,
        clerkId: `clerk_${n}`,
        role: 'client',
        createdAt: now,
      })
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
      return { userId, userProgramId }
    }

    const me = await athlete(0)
    await athlete(1)
    const week = 7 * 24 * 60 * 60 * 1000
    const session = (startedAt: number, status: 'completed' | 'abandoned', weight: number) =>
      ctx.db.insert('gpp_workout_sessions', {
        userId: me.userId,
        templateId,
        userProgramId: me.userProgramId,
        startedAt,
        ...(status === 'completed'
          ? { completedAt: startedAt + 40 * 60 * 1000, totalDurationSeconds: 40 * 60 }
          : {}),
        status,
        templateSnapshot: {
          name: 'Lower Body Foundation',
          phase: 'GPP',
          week: 1,
          day: 1,
          workoutDate: startedAt,
        },
        exercises: [
          { exerciseId: goblet, completed: true, skipped: false, sets: [set(weight), set(weight)] },
        ],
      })
    const older = await session(now - 2 * week, 'completed', 35)
    const latest = await session(now - week, 'completed', 45)
    const quit = await session(now, 'abandoned', 50)
    return { templateId, older, latest, quit }
  })
  return {
    t,
    ids,
    asMe: t.withIdentity({ subject: 'clerk_0', email: 'athlete0@example.com' }),
    asOther: t.withIdentity({ subject: 'clerk_1', email: 'athlete1@example.com' }),
  }
}

describe('gppWorkoutSessions.getCompletedSessionReview', () => {
  it("returns the tapped session's own log, not the workout's latest", async () => {
    const { ids, asMe } = await setup()
    const review = await asMe.query(api.gppWorkoutSessions.getCompletedSessionReview, {
      sessionId: ids.older,
    })
    expect(review).toMatchObject({
      _id: ids.older,
      templateId: ids.templateId,
      name: 'Lower Body Foundation',
      totalDurationSeconds: 40 * 60,
    })
    expect(review?.exercises).toHaveLength(1)
    expect(review?.exercises[0]).toMatchObject({
      exerciseName: 'Goblet Squat',
      prescribedSets: 2,
      prescribedReps: '10',
    })
    expect(review?.exercises[0].sets.map((s) => [s.setNumber, s.weight])).toEqual([
      [1, 35],
      [2, 35],
    ])
  })

  it('matches the latest-session query for the latest session', async () => {
    const { ids, asMe } = await setup()
    const byId = await asMe.query(api.gppWorkoutSessions.getCompletedSessionReview, {
      sessionId: ids.latest,
    })
    const latest = await asMe.query(api.gppWorkoutSessions.getLastCompletedSessionForTemplate, {
      templateId: ids.templateId,
    })
    expect(latest?._id).toBe(ids.latest)
    expect(byId?.exercises).toEqual(latest?.exercises)
  })

  it('returns null for a session not finished', async () => {
    const { ids, asMe } = await setup()
    expect(
      await asMe.query(api.gppWorkoutSessions.getCompletedSessionReview, { sessionId: ids.quit })
    ).toBeNull()
  })

  it("returns null for another athlete's session, and when signed out", async () => {
    const { t, ids, asOther } = await setup()
    expect(
      await asOther.query(api.gppWorkoutSessions.getCompletedSessionReview, {
        sessionId: ids.older,
      })
    ).toBeNull()
    expect(
      await t.query(api.gppWorkoutSessions.getCompletedSessionReview, { sessionId: ids.older })
    ).toBeNull()
  })
})

/**
 * One athlete and a workout with a warm-up and two main lifts, as History
 * reviews it after the workout's template changed or went away.
 */
/** One template slot, as generated: 3 sets of 10 unless given. */
const slot = (
  exerciseId: Id<'exercises'>,
  section: 'warmup' | 'main',
  orderIndex: number,
  sets = 3
) => ({
  exerciseId,
  sets,
  reps: '10',
  restSeconds: 60,
  orderIndex,
  section,
})

async function setupTemplateChange() {
  const t = convexTest(schema, modules)
  const ids = await t.run(async (ctx) => {
    const now = Date.now()
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const exercise = (name: string, slug: string, tags: string[]) =>
      ctx.db.insert('exercises', { name, slug, tags })
    const hipCircle = await exercise('Hip Circles', 'hip_circle', ['warmup', 'mobility'])
    const stretch = await exercise("World's Greatest Stretch", 'worlds_greatest_stretch', [
      'warmup',
      'mobility',
    ])
    const goblet = await exercise('Goblet Squat', 'goblet_squat', ['squat'])
    const rdl = await exercise('Romanian Deadlift', 'romanian_deadlift', ['hinge'])
    const templateId = await ctx.db.insert('program_templates', {
      gppCategoryId: 2,
      phase: 'GPP',
      skillLevel: 'Moderate',
      week: 1,
      day: 1,
      name: 'Lower Body Foundation',
      estimatedDurationMinutes: 40,
      exercises: [slot(hipCircle, 'warmup', 0), slot(goblet, 'main', 1), slot(rdl, 'main', 2)],
    })
    const userId = await ctx.db.insert('users', {
      email: 'athlete0@example.com',
      name: 'Athlete 0',
      clerkId: 'clerk_0',
      role: 'client',
      createdAt: now,
    })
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
    // As the workout screen saves it: the warm-up record completed and
    // skipped, then the main lifts in template order
    const sessionId = await ctx.db.insert('gpp_workout_sessions', {
      userId,
      templateId,
      userProgramId,
      startedAt: now - 40 * 60 * 1000,
      completedAt: now,
      totalDurationSeconds: 40 * 60,
      status: 'completed',
      templateSnapshot: {
        name: 'Lower Body Foundation',
        phase: 'GPP',
        week: 1,
        day: 1,
        workoutDate: now,
      },
      exercises: [
        {
          exerciseId: hipCircle,
          completed: true,
          skipped: true,
          sets: [{ completed: true, skipped: true }],
        },
        { exerciseId: goblet, completed: true, skipped: false, sets: [set(45), set(45), set(45)] },
        { exerciseId: rdl, completed: true, skipped: false, sets: [set(95), set(95), set(95)] },
      ],
    })
    return { templateId, sessionId, hipCircle, stretch, goblet, rdl }
  })
  return { t, ids, asMe: t.withIdentity({ subject: 'clerk_0', email: 'athlete0@example.com' }) }
}

describe('getCompletedSessionReview after the workout changed', () => {
  const names = (review: { exercises: { exerciseName: string }[] } | null) =>
    review?.exercises.map((exercise) => exercise.exerciseName)

  it('leaves the warm-up out and keeps both logged lifts', async () => {
    const { ids, asMe } = await setupTemplateChange()
    const review = await asMe.query(api.gppWorkoutSessions.getCompletedSessionReview, {
      sessionId: ids.sessionId,
    })
    expect(review?.hasTemplate).toBe(true)
    expect(names(review)).toEqual(['Goblet Squat', 'Romanian Deadlift'])
  })

  it('still shows the logged lifts, and no warm-up, after the warm-up was regenerated', async () => {
    const { t, ids, asMe } = await setupTemplateChange()
    // Regenerated in place: a new warm-up, and the main lifts swapped
    await t.run(async (ctx) => {
      await ctx.db.patch(ids.templateId, {
        exercises: [
          slot(ids.stretch, 'warmup', 0),
          slot(ids.rdl, 'main', 1),
          slot(ids.goblet, 'main', 2),
        ],
      })
    })
    const review = await asMe.query(api.gppWorkoutSessions.getCompletedSessionReview, {
      sessionId: ids.sessionId,
    })
    expect(names(review)).toEqual(['Goblet Squat', 'Romanian Deadlift'])
    expect(review?.exercises.map((exercise) => exercise.sets.length)).toEqual([3, 3])
  })

  it('keeps a logged lift whose slot the regenerated workout removed', async () => {
    const { t, ids, asMe } = await setupTemplateChange()
    await t.run(async (ctx) => {
      await ctx.db.patch(ids.templateId, {
        exercises: [slot(ids.hipCircle, 'warmup', 0), slot(ids.goblet, 'main', 1)],
      })
    })
    const review = await asMe.query(api.gppWorkoutSessions.getCompletedSessionReview, {
      sessionId: ids.sessionId,
    })
    expect(names(review)).toEqual(['Goblet Squat', 'Romanian Deadlift'])
  })

  it('opens the log without a template once the workout is removed', async () => {
    const { t, ids, asMe } = await setupTemplateChange()
    await t.run(async (ctx) => {
      await ctx.db.delete(ids.templateId)
    })
    const review = await asMe.query(api.gppWorkoutSessions.getCompletedSessionReview, {
      sessionId: ids.sessionId,
    })
    expect(review).toMatchObject({
      hasTemplate: false,
      name: 'Lower Body Foundation',
      totalDurationSeconds: 40 * 60,
    })
    expect(names(review)).toEqual(['Goblet Squat', 'Romanian Deadlift'])
  })
})

describe('getCompletedSessionReview: scaled sets', () => {
  it('reads a lift with every scaled set logged as done, not partial against the template', async () => {
    const { t, ids, asMe } = await setupTemplateChange()
    // A base template with more sets than the athlete's scaling gives
    const baseSets = 8
    await t.run(async (ctx) => {
      await ctx.db.patch(ids.templateId, {
        exercises: [slot(ids.goblet, 'main', 0, baseSets)],
      })
    })
    const { sessionId } = await asMe.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.templateId,
      skipCascade: true,
    })
    // Log every set the session allocated, then finish
    const allocated = await t.run(async (ctx) => {
      const session = await ctx.db.get(sessionId)
      const sets = session!.exercises[0].sets.map(() => set(45))
      await ctx.db.patch(sessionId, {
        status: 'completed',
        completedAt: Date.now(),
        totalDurationSeconds: 30 * 60,
        exercises: [{ ...session!.exercises[0], completed: true, sets }],
      })
      return sets.length
    })
    expect(allocated).toBeLessThan(baseSets)

    const review = await asMe.query(api.gppWorkoutSessions.getCompletedSessionReview, { sessionId })
    expect(review?.exercises[0].prescribedSets).toBe(allocated)
    const data = workoutReviewData({
      name: review!.name,
      completedAt: review!.completedAt,
      totalDurationSeconds: review!.totalDurationSeconds,
      exercises: review!.exercises.map((exercise) => ({
        ...exercise,
        exerciseId: String(exercise.exerciseId),
      })),
      plan: [],
    })
    // Every set the session allocated is logged: Done, with no shortfall
    expect(data.lifts.map((lift) => [lift.status, lift.shortfall])).toEqual([['Done', null]])
  })
})

/**
 * Both review entry points for one completed session: History's (by session
 * id) and Workout detail's (the template's latest completed session). They
 * read the same server classification, so they must list the same rows.
 */
async function bothReviews(
  asMe: ReturnType<ReturnType<typeof convexTest>['withIdentity']>,
  ids: { sessionId: Id<'gpp_workout_sessions'>; templateId: Id<'program_templates'> }
) {
  const history = await asMe.query(api.gppWorkoutSessions.getCompletedSessionReview, {
    sessionId: ids.sessionId,
  })
  const detail = await asMe.query(api.gppWorkoutSessions.getLastCompletedSessionForTemplate, {
    templateId: ids.templateId,
  })
  expect(detail?._id).toBe(ids.sessionId)
  return { history: history!.exercises, detail: detail!.exercises }
}

/** The review's lift rows as the screen shows them: name and status. */
const liftRows = (
  exercises: {
    exerciseId: Id<'exercises'>
    exerciseName: string
    prescribedSets: number
    prescribedReps: string
    sets: { completed: boolean; skipped: boolean }[]
  }[]
) =>
  workoutReviewData({
    name: 'Workout',
    exercises: exercises.map((exercise) => ({
      ...exercise,
      exerciseId: String(exercise.exerciseId),
    })),
    plan: [],
  }).lifts.map((lift) => [lift.name, lift.status])

/** One athlete, the exercises below, and a template of the given slots. */
async function setupReview(
  slots: (ex: Record<string, Id<'exercises'>>) => ReturnType<typeof slot>[]
) {
  const t = convexTest(schema, modules)
  const ids = await t.run(async (ctx) => {
    const now = Date.now()
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const exercise = (name: string, slug: string, tags: string[], equipment?: string[]) =>
      ctx.db.insert('exercises', { name, slug, tags, ...(equipment ? { equipment } : {}) })
    const ex = {
      hipCircle: await exercise('Hip Circles', 'hip_circle', ['warmup', 'mobility']),
      catCow: await exercise('Cat-Cow', 'cat_cow', ['warmup', 'mobility']),
      stretch: await exercise("World's Greatest Stretch", 'worlds_greatest_stretch', [
        'warmup',
        'mobility',
      ]),
      hip9090: await exercise('90/90 Hip Stretch', 'hip_90_90', ['mobility']),
      goblet: await exercise('Goblet Squat', 'goblet_squat', ['squat'], ['barbell']),
      rdl: await exercise('Romanian Deadlift', 'romanian_deadlift', ['hinge']),
      plank: await exercise('Plank', 'plank', ['core', 'isometric'], ['bodyweight']),
      carry: await exercise('Goblet Carry', 'goblet_carry', ['carry'], ['kettlebell']),
      rower: await exercise('Rower', 'rower', ['conditioning'], ['rower']),
      slam: await exercise('Medicine Ball Slam', 'med_ball_slam', ['power'], ['medicine_ball']),
      climbers: await exercise(
        'Mountain Climbers',
        'mountain_climbers',
        ['conditioning'],
        ['bodyweight']
      ),
    }
    const templateId = await ctx.db.insert('program_templates', {
      gppCategoryId: 2,
      phase: 'GPP',
      skillLevel: 'Moderate',
      week: 1,
      day: 1,
      name: 'Lower Body Foundation',
      estimatedDurationMinutes: 40,
      exercises: slots(ex),
    })
    const userId = await ctx.db.insert('users', {
      email: 'athlete0@example.com',
      name: 'Athlete 0',
      clerkId: 'clerk_0',
      role: 'client',
      createdAt: now,
    })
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
    return { ...ex, templateId, userId, userProgramId }
  })

  /** A completed session of the template, saved as given. */
  const completed = (
    exercises: Doc<'gpp_workout_sessions'>['exercises'],
    extra: Partial<Doc<'gpp_workout_sessions'>> = {}
  ) =>
    t.run(async (ctx) => {
      const now = Date.now()
      return ctx.db.insert('gpp_workout_sessions', {
        userId: ids.userId,
        templateId: ids.templateId,
        userProgramId: ids.userProgramId,
        startedAt: now - 40 * 60 * 1000,
        completedAt: now,
        totalDurationSeconds: 40 * 60,
        status: 'completed',
        exercises,
        ...extra,
      })
    })
  const setTemplate = (next: ReturnType<typeof slot>[]) =>
    t.run((ctx) => ctx.db.patch(ids.templateId, { exercises: next }))

  return {
    t,
    ids,
    completed,
    setTemplate,
    asMe: t.withIdentity({ subject: 'clerk_0', email: 'athlete0@example.com' }),
  }
}

/** How the workout screen saves a warm-up record. */
const warmupRecord = (exerciseId: Id<'exercises'>) => ({
  exerciseId,
  completed: true,
  skipped: true,
  sets: [{ completed: true, skipped: true }],
})
/** A main record with every set logged. */
const loggedRecord = (exerciseId: Id<'exercises'>, sets = 3) => ({
  exerciseId,
  completed: true,
  skipped: false,
  sets: Array.from({ length: sets }, () => set(45)),
})
/** A main record the athlete skipped: each set skipped, the lift itself not. */
const skippedRecord = (exerciseId: Id<'exercises'>, sets = 3) => ({
  exerciseId,
  completed: true,
  skipped: false,
  sets: Array.from({ length: sets }, () => ({ completed: false, skipped: true })),
})

describe('review rows: sets the session allocated', () => {
  it('keeps a fully logged lift Done after the exercise catalog changes its prescription', async () => {
    const { t, ids, asMe } = await setupReview((ex) => [slot(ex.goblet, 'main', 0)])
    const { sessionId } = await asMe.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.templateId,
      skipCascade: true,
    })
    // Log every set the session allocated, then finish
    const { allocated, session } = await t.run(async (ctx) => {
      const started = (await ctx.db.get(sessionId))!
      const record = started.exercises[0]
      await ctx.db.patch(sessionId, {
        status: 'completed',
        completedAt: Date.now(),
        totalDurationSeconds: 30 * 60,
        exercises: [{ ...record, completed: true, sets: record.sets.map(() => set(45)) }],
      })
      return { allocated: record.sets.length, session: (await ctx.db.get(sessionId))! }
    })

    // The catalog edits the lift: its tags and equipment now scale to more sets
    const edited = { tags: ['squat'], equipment: [] as string[] }
    await t.run((ctx) => ctx.db.patch(ids.goblet, edited))
    expect(sessionPrescription(session, edited)!.sets).toBeGreaterThan(allocated)

    const { history, detail } = await bothReviews(asMe, { sessionId, templateId: ids.templateId })
    const expected = [['Goblet Squat', 'Done']]
    expect(liftRows(history)).toEqual(expected)
    expect(liftRows(detail)).toEqual(expected)
    expect(history.map((lift) => lift.prescribedSets)).toEqual([allocated])
  })

  it('reads a one-set lift as 1/1, not against what the catalog scales to now', async () => {
    const { ids, completed, asMe } = await setupReview((ex) => [slot(ex.goblet, 'main', 0)])
    const sessionId = await completed([loggedRecord(ids.goblet, 1)], {
      scalingSnapshot: { categoryId: 2, phase: 'GPP', ageGroup: '18-35', yearsOfExperience: 2 },
    })
    const { history, detail } = await bothReviews(asMe, { sessionId, templateId: ids.templateId })
    expect(liftRows(history)).toEqual([['Goblet Squat', 'Done']])
    expect(liftRows(detail)).toEqual([['Goblet Squat', 'Done']])
  })

  it('falls back to the snapshot only for a record that saved no sets', () => {
    const record = { exerciseId: 'x' as Id<'exercises'>, completed: false, skipped: false }
    expect(allocatedSets({ ...record, sets: [] }, () => 4)).toBe(4)
    expect(allocatedSets({ ...record, sets: [] }, () => undefined)).toBe(0)
    expect(allocatedSets({ ...record, sets: [{ completed: true, skipped: false }] }, () => 4)).toBe(
      1
    )
  })
})

describe('review rows: classified from the session, not the template now', () => {
  it('keeps the logged seconds after a regenerated power day drops a legacy Plank', async () => {
    const { ids, completed, setTemplate, asMe } = await setupReview((ex) => [
      { ...slot(ex.plank, 'main', 0, 2), reps: '30s' },
    ])
    const sets = [
      { completed: true, skipped: false, repsCompleted: 30 },
      { completed: true, skipped: false, durationSeconds: 27 },
    ]
    const sessionId = await completed([{ ...loggedRecord(ids.plank), sets }])
    const before = await bothReviews(asMe, { sessionId, templateId: ids.templateId })
    expect(before.history[0].prescribedReps).toBe('30s')

    await setTemplate([slot(ids.rower, 'main', 0)])
    const { history, detail } = await bothReviews(asMe, { sessionId, templateId: ids.templateId })
    for (const exercises of [history, detail]) {
      const review = workoutReviewData({ name: 'Power & Conditioning', exercises, plan: [] })
      expect(review.lifts).toEqual([
        expect.objectContaining({ name: 'Plank', logged: '30s, 27s', status: 'Done' }),
      ])
    }
  })

  it('keeps carry logs and meters when a power day replaces a carry with a machine', async () => {
    const { ids, completed, setTemplate, asMe } = await setupReview((ex) => [
      slot(ex.carry, 'main', 0),
    ])
    const record = loggedRecord(ids.carry, 2)
    const sessionId = await completed([record], {
      scalingSnapshot: {
        categoryId: 1,
        phase: 'GPP',
        ageGroup: '18-35',
        yearsOfExperience: 2,
        doseVersion: 2,
        prescriptions: [{ sourceId: ids.carry, exerciseId: ids.carry }],
      },
    })
    await setTemplate([slot(ids.rower, 'main', 0)])
    const { history, detail } = await bothReviews(asMe, { sessionId, templateId: ids.templateId })
    expect(detail).toEqual(history)
    expect(history).toHaveLength(1)
    expect(history[0]).toMatchObject({
      exerciseId: ids.carry,
      prescribedSets: 2,
      prescribedReps: '20 m',
      sets: record.sets,
    })
  })

  for (const [source, seconds] of [
    ['rower', 20],
    ['slam', 30],
  ] as const) {
    it(`keeps Mountain Climbers at ${seconds}s after the template drops the ${source}`, async () => {
      const { ids, completed, setTemplate, asMe } = await setupReview((ex) => [
        slot(ex[source], 'main', 0),
      ])
      const record = {
        ...loggedRecord(ids.climbers, 1),
        sets: [{ completed: true, skipped: false, repsCompleted: seconds }],
      }
      const sessionId = await completed([record], {
        scalingSnapshot: {
          categoryId: 1,
          phase: 'SPP',
          ageGroup: '18-35',
          yearsOfExperience: 2,
          doseVersion: 2,
          prescriptions: [{ sourceId: ids[source], exerciseId: ids.climbers }],
        },
      })
      await setTemplate([slot(ids.goblet, 'main', 0)])
      const { history, detail } = await bothReviews(asMe, { sessionId, templateId: ids.templateId })
      expect(detail).toEqual(history)
      expect(history[0]).toMatchObject({ exerciseId: ids.climbers, prescribedReps: `${seconds}s` })
    })
  }

  it('keeps a skipped lift of a main-only session after the template made it a warm-up', async () => {
    const { ids, completed, setTemplate, asMe } = await setupReview((ex) => [
      slot(ex.hipCircle, 'warmup', 0),
      slot(ex.goblet, 'main', 1),
      slot(ex.hip9090, 'main', 2),
    ])
    // An older build saved the main exercises only, the 90/90 skipped set by set
    const sessionId = await completed([loggedRecord(ids.goblet), skippedRecord(ids.hip9090)])
    // Regenerated: 90/90 Hip Stretch is now a warm-up
    await setTemplate([slot(ids.hip9090, 'warmup', 0), slot(ids.goblet, 'main', 1)])

    const { history, detail } = await bothReviews(asMe, { sessionId, templateId: ids.templateId })
    const expected = [
      ['Goblet Squat', 'Done'],
      ['90/90 Hip Stretch', 'Skipped'],
    ]
    expect(liftRows(history)).toEqual(expected)
    expect(liftRows(detail)).toEqual(expected)
  })

  it('keeps an untouched lift of a main-only session after the template made it a warm-up', async () => {
    const { ids, completed, setTemplate, asMe } = await setupReview((ex) => [
      slot(ex.goblet, 'main', 0),
      slot(ex.hip9090, 'main', 1),
    ])
    const untouched = {
      exerciseId: ids.hip9090,
      completed: false,
      skipped: false,
      sets: [{ completed: false, skipped: false }],
    }
    const sessionId = await completed([loggedRecord(ids.goblet), untouched])
    await setTemplate([slot(ids.hip9090, 'warmup', 0), slot(ids.goblet, 'main', 1)])

    const { history, detail } = await bothReviews(asMe, { sessionId, templateId: ids.templateId })
    expect(history.map((lift) => lift.exerciseName)).toEqual(['Goblet Squat', '90/90 Hip Stretch'])
    expect(detail).toEqual(history)
  })

  it('lists no warm-up records after the template drops one of its warm-ups', async () => {
    const warmups = (ex: Record<string, Id<'exercises'>>) => [
      slot(ex.hipCircle, 'warmup', 0),
      slot(ex.catCow, 'warmup', 1),
      slot(ex.stretch, 'warmup', 2),
    ]
    const { ids, completed, setTemplate, asMe } = await setupReview((ex) => [
      ...warmups(ex),
      slot(ex.goblet, 'main', 3),
      slot(ex.rdl, 'main', 4),
    ])
    // As the workout screen saves it: every warm-up record, then the lifts
    const sessionId = await completed(
      [
        warmupRecord(ids.hipCircle),
        warmupRecord(ids.catCow),
        warmupRecord(ids.stretch),
        loggedRecord(ids.goblet),
        skippedRecord(ids.rdl),
      ],
      { exerciseOrder: [4, 3] }
    )
    const lifts = [
      ['Goblet Squat', 'Done'],
      ['Romanian Deadlift', 'Skipped'],
    ]
    const before = await bothReviews(asMe, { sessionId, templateId: ids.templateId })
    expect(liftRows(before.history)).toEqual(lifts)
    expect(liftRows(before.detail)).toEqual(lifts)

    // Regenerated with one warm-up fewer
    await setTemplate([
      slot(ids.hipCircle, 'warmup', 0),
      slot(ids.stretch, 'warmup', 1),
      slot(ids.goblet, 'main', 2),
      slot(ids.rdl, 'main', 3),
    ])
    const after = await bothReviews(asMe, { sessionId, templateId: ids.templateId })
    expect(liftRows(after.history)).toEqual(lifts)
    expect(liftRows(after.detail)).toEqual(lifts)
  })

  it('lists no warm-up records after the template makes a warm-up exercise a lift', async () => {
    const { ids, completed, setTemplate, asMe } = await setupReview((ex) => [
      slot(ex.hip9090, 'warmup', 0),
      slot(ex.goblet, 'main', 1),
    ])
    const sessionId = await completed([warmupRecord(ids.hip9090), loggedRecord(ids.goblet)])
    await setTemplate([slot(ids.goblet, 'main', 0), slot(ids.hip9090, 'main', 1)])

    const { history, detail } = await bothReviews(asMe, { sessionId, templateId: ids.templateId })
    expect(history.map((lift) => lift.exerciseName)).toEqual(['Goblet Squat'])
    expect(detail).toEqual(history)
  })

  it("treats a record at a position the session's order lists as a lift", async () => {
    const { ids, completed, asMe } = await setupReview((ex) => [
      slot(ex.hipCircle, 'warmup', 0),
      slot(ex.goblet, 'main', 1),
      slot(ex.hip9090, 'main', 2),
    ])
    // The 90/90 record reads like a warm-up, but the session ordered it as a lift
    const sessionId = await completed(
      [warmupRecord(ids.hipCircle), loggedRecord(ids.goblet), warmupRecord(ids.hip9090)],
      { exerciseOrder: [2, 1] }
    )
    const { history, detail } = await bothReviews(asMe, { sessionId, templateId: ids.templateId })
    expect(history.map((lift) => lift.exerciseName)).toEqual(['Goblet Squat', '90/90 Hip Stretch'])
    expect(detail).toEqual(history)
  })
})

describe('isMainRecord', () => {
  const session = (exercises: Doc<'gpp_workout_sessions'>['exercises'], exerciseOrder?: number[]) =>
    ({ exercises, exerciseOrder }) as Doc<'gpp_workout_sessions'>
  const id = 'x' as Id<'exercises'>

  it('reads a logged record as a lift, even one saved completed and skipped', () => {
    const record = { ...warmupRecord(id), sets: [set(45)] }
    expect(isMainRecord(session([record]), 0)).toBe(true)
  })

  it('reads a completed-and-skipped record as a warm-up unless the order lists it', () => {
    expect(isMainRecord(session([warmupRecord(id)]), 0)).toBe(false)
    expect(isMainRecord(session([warmupRecord(id)], [0]), 0)).toBe(true)
  })

  it('reads a skipped or untouched record as a lift', () => {
    expect(isMainRecord(session([skippedRecord(id)]), 0)).toBe(true)
    const untouched = { exerciseId: id, completed: false, skipped: false, sets: [] }
    expect(isMainRecord(session([untouched]), 0)).toBe(true)
  })
})

describe('an extra set the athlete added ("+ Add set")', () => {
  it('is saved by pause and complete, and the review counts it as logged, Done', async () => {
    const { t, ids, asMe } = await setup()
    // An in-progress session of the same workout (2 sets prescribed)
    const sessionId = await t.run(async (ctx) => {
      const latest = await ctx.db.get(ids.latest)
      if (!latest) throw new Error('missing session')
      return ctx.db.insert('gpp_workout_sessions', {
        userId: latest.userId,
        templateId: latest.templateId,
        userProgramId: latest.userProgramId,
        startedAt: Date.now(),
        status: 'in_progress',
        exercises: latest.exercises.map((record) => ({
          ...record,
          completed: false,
          sets: [
            { completed: false, skipped: false },
            { completed: false, skipped: false },
          ],
        })),
      })
    })
    const exerciseId = (await t.run((ctx) => ctx.db.get(ids.latest)))!.exercises[0].exerciseId
    const threeSets = [
      { exerciseId, completed: true, skipped: false, sets: [set(45), set(45), set(50)] },
    ]

    await asMe.mutation(api.gppWorkoutSessions.pauseSession, { sessionId, exercises: threeSets })
    const paused = await t.run((ctx) => ctx.db.get(sessionId))
    expect(paused?.exercises[0].sets).toHaveLength(3)

    await asMe.mutation(api.gppWorkoutSessions.resumeSession, { sessionId })
    await asMe.mutation(api.gppWorkoutSessions.completeSession, { sessionId, exercises: threeSets })
    const review = await asMe.query(api.gppWorkoutSessions.getCompletedSessionReview, { sessionId })
    expect(review?.exercises).toHaveLength(1)
    expect(review?.exercises[0].prescribedSets).toBe(3)
    expect(review?.exercises[0].sets.map((s) => s.weight)).toEqual([45, 45, 50])

    const data = workoutReviewData({
      name: review!.name,
      exercises: review!.exercises as never,
      plan: [],
    })
    expect(data.lifts[0]).toMatchObject({
      status: 'Done',
      logged: '45 lb × 10, 45 lb × 10, 50 lb × 10',
    })
    expect(data.meta).toContain('3 sets logged')
  })
})
