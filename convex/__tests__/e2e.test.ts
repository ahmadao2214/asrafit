import { convexTest } from 'convex-test'
import schema from '../schema'
import { api, internal } from '../_generated/api'
import type { Id } from '../_generated/dataModel'
import { convexModules } from '../../jest/convexModules'
import { isPrivateRatingEligible } from '../../lib/feedbackEligibility'
import { sessionPrescription } from '../gppWorkoutSessions'
import { isEquipmentFixture } from '../equipmentFixture'
import { countsAsDone } from '../blockCompletion'
import { mainTemplateIndices } from '../../lib/executionOrder'
import { BLOCKED_CONVEX_HOSTS, E2E_DEV_HOST } from '../../scripts/verify/targets.mjs'

const modules = convexModules()
const newTest = () => convexTest(schema, modules)
type TestConvex = ReturnType<typeof newTest>

const email = 'e2e.1+clerk_test@example.com'
const persona = { clerkId: 'user_e2e_1', email, name: 'Verify Athlete' }

async function seedBasketball(t: TestConvex) {
  return t.run((ctx) => ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 }))
}

async function rowsFor(t: TestConvex) {
  return t.run(async (ctx) => {
    const user = await ctx.db
      .query('users')
      .withIndex('by_email', (q) => q.eq('email', email))
      .first()
    if (!user) return { users: 0, programs: 0, intakes: 0, user: null }
    const programs = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .collect()
    const intakes = await ctx.db
      .query('intake_responses')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .collect()
    return { users: 1, programs: programs.length, intakes: intakes.length, user }
  })
}

describe('e2e persona provisioning', () => {
  // The Today rating auto-prompt once covered the history journey's persona
  it('starts every persona inside the rating-prompt cooldown', async () => {
    const t = newTest()
    await seedBasketball(t)
    await t.mutation(internal.e2e.provision, { ...persona, state: 'onboarded' })
    await t.mutation(internal.e2e.provision, { ...persona, state: 'onboarded' })

    const states = await t.run(async (ctx) => {
      const user = await ctx.db
        .query('users')
        .withIndex('by_email', (q) => q.eq('email', email))
        .first()
      return ctx.db
        .query('feedback_prompt_state')
        .withIndex('by_user', (q) => q.eq('userId', user!._id))
        .collect()
    })
    expect(states).toHaveLength(1)
    expect(
      isPrivateRatingEligible({
        completedWorkoutsCount: 15,
        reassessmentPending: false,
        promptState: states[0],
        now: Date.now(),
      })
    ).toBe(false)
  })

  it('new writes a user row only', async () => {
    const t = newTest()
    await seedBasketball(t)
    await t.mutation(internal.e2e.provision, { ...persona, state: 'new' })

    const rows = await rowsFor(t)
    expect(rows).toMatchObject({ users: 1, programs: 0, intakes: 0 })
    expect(rows.user?.intakeCompletedAt).toBeUndefined()
    expect(rows.user?.onboardingCompletedAt).toBeUndefined()

    const inspected = await t.query(internal.e2e.inspect, { email })
    expect(inspected).toMatchObject({
      found: true,
      intakeCompleted: false,
      onboardingCompleted: false,
      hasProgram: false,
      phase: null,
    })
  })

  it('new resets a user that already had a program', async () => {
    const t = newTest()
    await seedBasketball(t)
    await t.mutation(internal.e2e.provision, { ...persona, state: 'onboarded' })
    expect(await rowsFor(t)).toMatchObject({ programs: 1, intakes: 1 })

    await t.mutation(internal.e2e.provision, { ...persona, state: 'new' })
    const rows = await rowsFor(t)
    expect(rows).toMatchObject({ users: 1, programs: 0, intakes: 0 })
    expect(rows.user?.onboardingSkipped).toBeUndefined()
  })

  it('inspect shows GPP week 1 day 1 and the first launch after the First Run saves', async () => {
    const t = newTest()
    const sportId = await seedBasketball(t)
    await t.mutation(internal.e2e.provision, { ...persona, state: 'new' })
    expect(await t.query(internal.e2e.inspect, { email })).toMatchObject({
      firstLaunchRecorded: false,
    })

    // completeIntake refuses a level with no first workout.
    await t.run(async (ctx) => {
      const exerciseId = await ctx.db.insert('exercises', {
        name: 'Goblet Squat',
        slug: 'goblet_squat',
        tags: [],
      })
      await ctx.db.insert('program_templates', {
        gppCategoryId: 2,
        phase: 'GPP',
        skillLevel: 'Novice',
        week: 1,
        day: 1,
        name: 'Lower Body Foundation',
        estimatedDurationMinutes: 40,
        exercises: [{ exerciseId, sets: 3, reps: '10', restSeconds: 60, orderIndex: 0 }],
      })
    })

    const athlete = t.withIdentity({ subject: persona.clerkId })
    await athlete.mutation(api.userPrograms.completeIntake, {
      sportId,
      yearsOfExperience: 0,
      preferredTrainingDaysPerWeek: 3,
      selectedTrainingDays: [1, 3, 5],
      ageGroup: '18-35',
      firstLaunchAt: Date.now() - 60_000,
    })

    expect(await t.query(internal.e2e.inspect, { email })).toMatchObject({
      found: true,
      intakeCompleted: true,
      hasProgram: true,
      phase: 'GPP',
      week: 1,
      day: 1,
      firstLaunchRecorded: true,
    })
  })

  it('remove deletes the user, program, and intake rows', async () => {
    const t = newTest()
    await seedBasketball(t)
    await t.mutation(internal.e2e.provision, { ...persona, state: 'onboarded' })

    expect(await t.mutation(internal.e2e.remove, { email })).toEqual({ deleted: true, email })
    expect(await rowsFor(t)).toMatchObject({ users: 0, programs: 0, intakes: 0 })
    expect(await t.mutation(internal.e2e.remove, { email })).toEqual({ deleted: false, email })
  })

  it('with-history adds completed GPP sessions that History lists, and remove deletes them', async () => {
    const t = newTest()
    await seedBasketball(t)
    await t.run(async (ctx) => {
      const exerciseId = await ctx.db.insert('exercises', {
        name: 'Goblet Squat',
        slug: 'goblet_squat',
        tags: [],
      })
      await ctx.db.insert('program_templates', {
        gppCategoryId: 2,
        phase: 'GPP',
        skillLevel: 'Novice',
        week: 1,
        day: 1,
        name: 'Lower Body Foundation',
        estimatedDurationMinutes: 40,
        exercises: [{ exerciseId, sets: 3, reps: '10', restSeconds: 60, orderIndex: 0 }],
      })
    })
    await t.mutation(internal.e2e.provision, { ...persona, state: 'with-history' })

    const asPersona = t.withIdentity({ subject: persona.clerkId, email })
    const history = await asPersona.query(api.gppWorkoutSessions.getHistory, {})
    // Today's session, plus every day of the two weeks before this one
    expect(history).toHaveLength(15)
    expect(new Set(history.map((s) => `${s.status} ${s.templateSnapshot?.name}`))).toEqual(
      new Set(['completed Lower Body Foundation'])
    )

    // History's streak and total: "2 weeks on plan", "15 workouts, ..."
    const progress = await asPersona.query(api.userPrograms.getProgressSummary, {
      today: new Date().toISOString().slice(0, 10),
      timezoneOffsetMinutes: 0,
    })
    expect([progress?.daysCompleted, progress?.weeksOnPlan]).toEqual([15, 2])

    // Program shows today's workout as done; the two earlier weeks are only history
    const done = await t.run(async (ctx) => {
      const program = (await ctx.db.query('user_programs').first())!
      const sessions = await ctx.db.query('gpp_workout_sessions').collect()
      return sessions.filter((session) => countsAsDone(session, program))
    })
    expect(done).toHaveLength(1)

    // Installed builds still call the old endpoint and read the old field names
    const legacy = await asPersona.query(api.workoutSessions.getHistory, {})
    expect(legacy[0]).toMatchObject({
      totalDuration: 45 * 60,
      workout: { name: 'Lower Body Foundation' },
      templateSnapshot: { name: 'Lower Body Foundation' },
    })

    // persona inspect lists the sessions, so the workout-loop flow can check its own
    const inspected = await t.query(internal.e2e.inspect, { email })
    expect(inspected.found && inspected.sessions).toHaveLength(15)
    expect(inspected.found && inspected.sessions[0]).toMatchObject({
      status: 'completed',
      mainExercises: 1,
      mainExercisesNotLogged: 0,
    })

    // The one main exercise (3 sets) counts as not logged when it is
    // missing, saved as skipped, or short of a set
    const [first] = await t.run((ctx) => ctx.db.query('gpp_workout_sessions').collect())
    const notLoggedAfter = async (exercises: typeof first.exercises) => {
      await t.run((ctx) => ctx.db.patch(first._id, { exercises }))
      const after = await t.query(internal.e2e.inspect, { email })
      return after.found ? after.sessions[0].mainExercisesNotLogged : null
    }
    const [main] = first.exercises
    expect(await notLoggedAfter([])).toBe(1)
    expect(await notLoggedAfter([{ ...main, skipped: true }])).toBe(1)
    expect(await notLoggedAfter([{ ...main, sets: main.sets.slice(1) }])).toBe(1)
    // Completed, with a skipped set: every set is done or skipped, one short of logged
    const skippedSet = { completed: false, skipped: true }
    expect(await notLoggedAfter([{ ...main, sets: [...main.sets.slice(1), skippedSet] }])).toBe(1)
    expect(await notLoggedAfter([main])).toBe(0)

    await t.mutation(internal.e2e.remove, { email })
    const left = await t.run((ctx) => ctx.db.query('gpp_workout_sessions').collect())
    expect(left).toEqual([])
  })
})

describe('e2e inspect: a saved log against what the session allocated', () => {
  /** The with-history persona, on a template of the given base sets, plus its first session. */
  async function provisioned(baseSets: number) {
    const t = newTest()
    await seedBasketball(t)
    const exerciseId = await t.run(async (ctx) => {
      const exerciseId = await ctx.db.insert('exercises', {
        name: 'Goblet Squat',
        slug: 'goblet_squat',
        tags: ['squat'],
      })
      await ctx.db.insert('program_templates', {
        gppCategoryId: 2,
        phase: 'GPP',
        skillLevel: 'Novice',
        week: 1,
        day: 1,
        name: 'Lower Body Foundation',
        estimatedDurationMinutes: 40,
        exercises: [{ exerciseId, sets: baseSets, reps: '10', restSeconds: 60, orderIndex: 0 }],
      })
      return exerciseId
    })
    await t.mutation(internal.e2e.provision, { ...persona, state: 'with-history' })
    const [first] = await t.run((ctx) => ctx.db.query('gpp_workout_sessions').collect())
    // As startSession saves it: with the athlete's scaling snapshot
    const scalingSnapshot = {
      categoryId: 2,
      phase: 'GPP' as const,
      ageGroup: '18-35' as const,
      yearsOfExperience: 2,
    }
    const allocated = sessionPrescription(
      { ...first, scalingSnapshot },
      { tags: ['squat'], equipment: undefined }
    )!.sets
    const notLoggedAfter = async (sets: { completed: boolean; skipped: boolean }[]) => {
      await t.run((ctx) =>
        ctx.db.patch(first._id, {
          scalingSnapshot,
          exercises: [{ exerciseId, completed: true, skipped: false, sets }],
        })
      )
      const after = await t.query(internal.e2e.inspect, { email })
      return after.found ? after.sessions[0].mainExercisesNotLogged : null
    }
    return { t, allocated, notLoggedAfter }
  }
  const logged = { completed: true, skipped: false, repsCompleted: 10 }
  const skipped = { completed: false, skipped: true }

  it('catches a lift with 2 of its allocated sets logged and the rest skipped (regression)', async () => {
    // The template's base sets are fewer than the session allocated
    const { allocated, notLoggedAfter } = await provisioned(2)
    expect(allocated).toBeGreaterThan(2)
    const partial = [logged, logged, ...Array.from({ length: allocated - 2 }, () => skipped)]
    expect(await notLoggedAfter(partial)).toBe(1)
    expect(await notLoggedAfter(Array.from({ length: allocated }, () => logged))).toBe(0)
  })

  it('asks for no sets of an exercise taken out before Start', async () => {
    const { t, notLoggedAfter } = await provisioned(2)
    const [first] = await t.run((ctx) => ctx.db.query('gpp_workout_sessions').collect())
    const { exerciseId } = first.exercises[0]
    const row = {
      sourceId: exerciseId,
      exerciseId,
      sets: 2,
      reps: '10',
      restSeconds: 60,
      orderIndex: 0,
      hasOneRepMax: false,
      isBodyweight: false,
    }
    const withRow = (dropped?: true) =>
      t.run((ctx) => ctx.db.patch(first._id, { rows: [{ ...row, dropped }] }))
    await withRow()
    expect(await notLoggedAfter([skipped, skipped])).toBe(1)
    await withRow(true)
    expect(await notLoggedAfter([])).toBe(0)
  })

  it('catches a save that left allocated sets out', async () => {
    const { allocated, notLoggedAfter } = await provisioned(2)
    expect(await notLoggedAfter(Array.from({ length: allocated - 1 }, () => logged))).toBe(1)
  })

  it('seeds warm-ups the way the workout screen saves them, so reviews leave them out', async () => {
    const t = newTest()
    await seedBasketball(t)
    await t.run(async (ctx) => {
      const exercise = (name: string, slug: string) =>
        ctx.db.insert('exercises', { name, slug, tags: [] })
      const catCow = await exercise('Cat-Cow', 'cat_cow')
      const goblet = await exercise('Goblet Squat', 'goblet_squat')
      await ctx.db.insert('program_templates', {
        gppCategoryId: 2,
        phase: 'GPP',
        skillLevel: 'Novice',
        week: 1,
        day: 1,
        name: 'Lower Body Foundation',
        estimatedDurationMinutes: 40,
        exercises: [
          {
            exerciseId: catCow,
            sets: 1,
            reps: '10',
            restSeconds: 0,
            orderIndex: 0,
            section: 'warmup',
          },
          {
            exerciseId: goblet,
            sets: 3,
            reps: '10',
            restSeconds: 60,
            orderIndex: 1,
            section: 'main',
          },
        ],
      })
    })
    await t.mutation(internal.e2e.provision, { ...persona, state: 'with-history' })

    const inspected = await t.query(internal.e2e.inspect, { email })
    expect(inspected.found && inspected.sessions[0]).toMatchObject({
      mainExercises: 1,
      mainExercisesNotLogged: 0,
    })
    const [first] = await t.run((ctx) => ctx.db.query('gpp_workout_sessions').collect())
    const review = await t
      .withIdentity({ subject: persona.clerkId, email })
      .query(api.gppWorkoutSessions.getCompletedSessionReview, { sessionId: first._id })
    expect(review?.exercises.map((lift) => lift.exerciseName)).toEqual(['Goblet Squat'])
  })
})

describe('e2e repeated-week persona', () => {
  it('sits at GPP week 3 of 5 with weeks 1-2 done but one, and Today offers the one missed', async () => {
    const t = newTest()
    await seedBasketball(t)
    await t.run(async (ctx) => {
      const exerciseId = await ctx.db.insert('exercises', {
        name: 'Goblet Squat',
        slug: 'goblet_squat',
        tags: [],
      })
      // A novice gets the easier one, in these sessions as in a real one
      const pushUp = await ctx.db.insert('exercises', {
        name: 'Push-Up',
        slug: 'push_up',
        tags: ['bodyweight'],
        equipment: ['bodyweight'],
        progressions: { easier: 'incline_push_up' },
      })
      await ctx.db.insert('exercises', {
        name: 'Incline Push-Up',
        slug: 'incline_push_up',
        tags: ['bodyweight'],
        equipment: ['bodyweight'],
      })
      for (let week = 1; week <= 4; week++) {
        for (let day = 1; day <= 7; day++) {
          await ctx.db.insert('program_templates', {
            gppCategoryId: 2,
            phase: 'GPP',
            skillLevel: 'Novice',
            week,
            day,
            name: `W${week}D${day}`,
            estimatedDurationMinutes: 40,
            exercises: [exerciseId, pushUp].map((exerciseId, orderIndex) => ({
              exerciseId,
              sets: 3,
              reps: '10',
              restSeconds: 60,
              orderIndex,
            })),
          })
        }
      }
    })
    await t.mutation(internal.e2e.provision, { ...persona, state: 'repeated-week' })

    const inspected = await t.query(internal.e2e.inspect, { email })
    expect(inspected.found && [inspected.phase, inspected.week, inspected.day]).toEqual([
      'GPP',
      3,
      1,
    ])
    expect(inspected.found && inspected.sessions.length).toBe(13)
    const program = await t.run((ctx) => ctx.db.query('user_programs').first())
    expect(program?.weeksPerPhase).toBe(5)
    // Every finished workout belongs to this block, the first one too
    const sessions = await t.run((ctx) => ctx.db.query('gpp_workout_sessions').collect())
    expect(sessions.filter((session) => countsAsDone(session, program!))).toHaveLength(13)

    // What the repeated-week flow sees: the workout week 2 missed, not done
    const asPersona = t.withIdentity({ subject: persona.clerkId, email })
    const today = await asPersona.query(api.scheduleOverrides.getTodayWorkout, {})
    expect([today?.name, today?.slot]).toEqual(['W2D2', { phase: 'GPP', week: 2, day: 2 }])
    expect(
      await asPersona.query(api.gppWorkoutSessions.getSessionForTemplate, {
        templateId: today!._id,
      })
    ).toBeNull()

    // Then what the flow does: opens week 3's copy of the workout week 2 missed
    // and starts it. It moves to today, and week 2's copy stays open.
    const missed = await t.run(async (ctx) =>
      (await ctx.db.query('program_templates').collect()).find((row) => row.name === 'W2D2')
    )
    const started = await asPersona.mutation(api.gppWorkoutSessions.startSession, {
      templateId: missed!._id,
      slot: { phase: 'GPP', week: 3, day: 2 },
    })
    expect(started.slot).toEqual({ phase: 'GPP', week: 3, day: 1 })
    const after = await t.query(internal.e2e.inspect, { email })
    expect(after.found && after.sessions.at(-1)).toMatchObject({
      status: 'in_progress',
      slotKey: 'GPP-3-1',
      redo: false,
    })
    expect(
      await asPersona.query(api.gppWorkoutSessions.getSessionForTemplate, {
        templateId: missed!._id,
        slot: { phase: 'GPP', week: 2, day: 2 },
      })
    ).toBeNull()

    // What its finish knows: the week isn't over, and the weight to beat
    const before = (sessionId: Id<'gpp_workout_sessions'>) =>
      asPersona.query(api.workoutFinish.getBeforeFinish, { sessionId })
    const { exercises } = (await t.run((ctx) => ctx.db.get(started.sessionId)))!
    expect(exercises.map((record) => record.exerciseId)).not.toEqual(
      missed!.exercises.map((row) => row.exerciseId)
    )
    const heaviest = exercises.map(({ exerciseId }) => ({ exerciseId, weight: 5 }))
    expect(await before(started.sessionId)).toEqual({ week: null, heaviest })

    // Then week 2's own copy, the last one open in that week
    await asPersona.mutation(api.gppWorkoutSessions.completeSession, {
      sessionId: started.sessionId,
      exercises: exercises.map((record) => ({ ...record, completed: true, sets: [] })),
    })
    const last = await asPersona.mutation(api.gppWorkoutSessions.startSession, {
      templateId: missed!._id,
      slot: { phase: 'GPP', week: 2, day: 2 },
    })
    expect(await before(last.sessionId)).toEqual({ week: { week: 2, workouts: 7 }, heaviest })
  })
})

describe('e2e phase-end persona', () => {
  it('inspect shows the pending check-in, then the repeat the reassessment flow chooses', async () => {
    const t = newTest()
    await seedBasketball(t)
    await t.mutation(internal.e2e.provision, { ...persona, state: 'phase-end' })

    expect(await t.query(internal.e2e.inspect, { email })).toMatchObject({
      phase: 'GPP',
      reassessmentPendingForPhase: 'GPP',
      sppUnlocked: false,
      reassessments: [],
    })

    // What the reassessment flow submits: Just right, maxes skipped, Repeat GPP
    const asPersona = t.withIdentity({ subject: persona.clerkId, email })
    await asPersona.mutation(api.userPrograms.completeReassessment, {
      phaseDifficulty: 'just_right',
      maxesUpdated: false,
      decision: 'repeat',
    })

    expect(await t.query(internal.e2e.inspect, { email })).toMatchObject({
      phase: 'GPP',
      week: 1,
      day: 1,
      reassessmentPendingForPhase: null,
      sppUnlocked: false,
      reassessments: [
        {
          completedPhase: 'GPP',
          decision: 'repeat',
          phaseDifficulty: 'just_right',
          maxesUpdated: false,
        },
      ],
    })
  })
  it("offers Train's first workout the day the check-in moves on, as the flow starts it", async () => {
    const t = newTest()
    await seedBasketball(t)
    await t.run(async (ctx) => {
      const exerciseId = await ctx.db.insert('exercises', { name: 'Row', slug: 'row', tags: [] })
      await ctx.db.insert('program_templates', {
        gppCategoryId: 2,
        phase: 'SPP',
        skillLevel: 'Novice',
        week: 1,
        day: 1,
        name: 'Train W1D1',
        estimatedDurationMinutes: 40,
        exercises: [{ exerciseId, sets: 3, reps: '10', restSeconds: 60, orderIndex: 0 }],
      })
    })
    await t.mutation(internal.e2e.provision, { ...persona, state: 'phase-end' })
    const asPersona = t.withIdentity({ subject: persona.clerkId, email })
    await asPersona.mutation(api.userPrograms.completeReassessment, {
      phaseDifficulty: 'just_right',
      maxesUpdated: false,
      decision: 'move_on',
    })
    expect(await asPersona.query(api.scheduleOverrides.getTodayWorkout, {})).toMatchObject({
      name: 'Train W1D1',
      slot: { phase: 'SPP', week: 1, day: 1 },
      done: false,
    })
  })
})

describe('e2e template seed', () => {
  // Mirrors scripts/verify/run.mjs: seed:seedAll, then the generator per category.
  it('gives the e2e database the generated Day 1 that production serves', async () => {
    const t = newTest()
    await t.mutation(internal.seed.seedAll, {})
    // An older hand-written seed row must be replaced, not kept.
    await t.mutation(internal.seed.seedAllSkillLevelTemplates, {})
    for (const categoryId of [1, 2, 3, 4, 5, 6, 7]) {
      await t.mutation(internal.generateTemplates.regenerateCategoryTemplates, {
        categoryId,
        failOnErrors: true,
      })
    }

    const day1 = await t.query(api.programTemplates.getWorkout, {
      gppCategoryId: 2,
      phase: 'GPP',
      skillLevel: 'Novice',
      week: 1,
      day: 1,
    })
    expect(day1?.name).toBe('Lower Body A')

    const count = await t.run(
      async (ctx) => (await ctx.db.query('program_templates').collect()).length
    )
    expect(count).toBe(7 * 3 * 3 * 4 * 7)

    // A second seed (every deploy) keeps template IDs, so saved sessions
    // still open their workout.
    await t.mutation(internal.generateTemplates.regenerateCategoryTemplates, {
      categoryId: 2,
      failOnErrors: true,
    })
    const again = await t.query(api.programTemplates.getWorkout, {
      gppCategoryId: 2,
      phase: 'GPP',
      skillLevel: 'Novice',
      week: 1,
      day: 1,
    })
    expect(again?._id).toBe(day1?._id)
    const recount = await t.run(
      async (ctx) => (await ctx.db.query('program_templates').collect()).length
    )
    expect(recount).toBe(count)
  }, 60_000)
})

describe('equipment fixture', () => {
  const deployment = process.env.CONVEX_CLOUD_URL
  const marker = process.env.E2E_SEED_HASH

  beforeEach(() => {
    process.env.CONVEX_CLOUD_URL = `https://${E2E_DEV_HOST}`
    delete process.env.E2E_SEED_HASH
  })

  afterEach(() => {
    if (deployment === undefined) delete process.env.CONVEX_CLOUD_URL
    else process.env.CONVEX_CLOUD_URL = deployment
    if (marker === undefined) delete process.env.E2E_SEED_HASH
    else process.env.E2E_SEED_HASH = marker
  })

  it('refuses an ordinary account even with the same editable profile and a seeded backend', async () => {
    const t = newTest()
    await t.mutation(internal.e2e.provision, { ...persona, state: 'new' })
    const { user } = await rowsFor(t)
    expect(isEquipmentFixture(user!)).toBe(false)
    await expect(
      t.mutation(internal.e2e.provision, { ...persona, state: 'equipment' })
    ).rejects.toThrow(/existing account/)
    const marked = { ...user!, equipmentFixture: true }
    expect(isEquipmentFixture({ ...marked, email: 'athlete@example.com' })).toBe(false)
    process.env.CONVEX_CLOUD_URL = 'https://a-preview-321.convex.cloud'
    expect(isEquipmentFixture(marked)).toBe(false)
    process.env.E2E_SEED_HASH = '1234567890abcdef'
    expect(isEquipmentFixture(marked)).toBe(true)
    for (const host of BLOCKED_CONVEX_HOSTS) {
      process.env.CONVEX_CLOUD_URL = `https://${host}`
      expect(isEquipmentFixture(marked)).toBe(false)
    }
  })

  it('requires the generated Football workout and leaves the shared template alone', async () => {
    const t = newTest()
    await t.mutation(internal.seed.seedAll, {})
    const provision = () => t.mutation(internal.e2e.provision, { ...persona, state: 'equipment' })
    await expect(provision()).rejects.toThrow(/Football Moderate GPP/)
    expect((await rowsFor(t)).users).toBe(0)

    await t.mutation(internal.generateTemplates.regenerateCategoryTemplates, {
      categoryId: 4,
      failOnErrors: true,
    })
    const readWorkout = () =>
      t.query(api.programTemplates.getWorkout, {
        gppCategoryId: 4,
        phase: 'GPP',
        skillLevel: 'Moderate',
        week: 1,
        day: 1,
      })
    const original = await readWorkout()
    const templateId = original!._id
    await provision()
    expect(isEquipmentFixture((await rowsFor(t)).user!)).toBe(true)
    const athlete = t.withIdentity({ subject: persona.clerkId, email })
    const today = await athlete.query(api.scheduleOverrides.getTodayWorkout, {})
    expect(today?._id).toBe(templateId)
    expect(await t.query(internal.e2e.inspect, { email })).toMatchObject({
      equipmentSetup: { mode: 'gym', gear: [] },
      equipmentIds: {
        back_squat: expect.any(String),
        bodyweight_squat: expect.any(String),
        trap_bar_deadlift: expect.any(String),
      },
      sessions: [],
    })
    const equipmentSetup = { mode: 'home' as const, gear: [] }
    const preview = await athlete.query(api.programTemplates.getWorkoutWithScaling, {
      templateId,
      equipmentSetup,
    })
    const main = mainTemplateIndices(original!.exercises)
    const [squat, gap] = main
    const rows = preview!.exercises
    expect(rows[squat].exercise?.slug).toBe('bodyweight_squat')
    expect(rows[gap].exercise?.slug).toBe('trap_bar_deadlift')
    // Each row names what it needs beyond bodyweight, for "Needs trap bar" on the row
    expect(rows[squat].equipmentNeeds).toEqual([])
    expect(rows[gap].equipmentNeeds).toContain('trap bar')
    const previewExerciseIds = rows.map((row) => row.exerciseId)
    const started = await athlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId,
      equipmentSetup,
      previewExerciseIds,
      skipEquipmentIndices: [gap],
    })
    // The open workout's rows keep their gear line (the page reads them from getById)
    const open = await athlete.query(api.gppWorkoutSessions.getById, {
      sessionId: started.sessionId,
    })
    expect(open?.template?.exercises[gap].equipmentNeeds).toContain('trap bar')
    const inspected = await t.query(internal.e2e.inspect, { email })
    expect(inspected).toMatchObject({
      equipmentSetup: { mode: 'gym', gear: [] },
      sessions: [
        {
          equipmentSetup,
          exerciseIds: previewExerciseIds,
          templateExerciseIds: original!.exercises.map((row) => row.exerciseId),
          mainIndices: main,
          skippedIndices: [gap],
          prescriptions: expect.arrayContaining([
            { sourceId: original!.exercises[squat].exerciseId, exerciseId: rows[squat].exerciseId },
            {
              sourceId: original!.exercises[gap].exerciseId,
              exerciseId: rows[gap].exerciseId,
              equipmentSkipped: true,
            },
          ]),
        },
      ],
    })

    // Taken out instead, it keeps its place beside its saved exercise
    await t.run(async (ctx) => {
      const session = (await ctx.db.get(started.sessionId))!
      const saved = session.rows!.map((row, i) =>
        i === gap ? { ...row, dropped: true as const } : row
      )
      await ctx.db.patch(session._id, { rows: saved })
    })
    expect(await t.query(internal.e2e.inspect, { email })).toMatchObject({
      sessions: [{ mainIndices: main, droppedIndices: [gap] }],
    })
    expect(await readWorkout()).toEqual(original)
    await t.mutation(internal.e2e.provision, { ...persona, state: 'onboarded' })
    expect(isEquipmentFixture((await rowsFor(t)).user!)).toBe(false)
  })
})
