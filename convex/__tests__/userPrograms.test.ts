import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import type { Id } from '../_generated/dataModel'
import { convexModules } from '../../jest/convexModules'
import { intakeArgs, revealProgram, type CompleteFirstRunAnswers } from '../../lib/firstRun'
import { newPlanAnchors } from '../userPrograms'
import { NO_STARTING_WORKOUT_MESSAGE } from '../programShape'
import { calendarStart } from '../blockCompletion'
import { trainingSchedule } from '../trainingDays'
import { isoDate } from '../athleteClock'

const modules = convexModules()
const newTest = () => convexTest(schema, modules)
type TestConvex = ReturnType<typeof newTest>

const clerkId = 'user_first_run'

async function setup(t: TestConvex, { templates = true }: { templates?: boolean } = {}) {
  return t.run(async (ctx) => {
    const sportId = await ctx.db.insert('sports', {
      name: 'Basketball',
      gppCategoryId: 2,
    })
    // A first workout (GPP week 1) for every level, so completeIntake can save.
    if (templates) {
      const exerciseId = await ctx.db.insert('exercises', {
        name: 'Goblet Squat',
        slug: 'goblet_squat',
        tags: [],
      })
      for (const skillLevel of ['Novice', 'Moderate', 'Advanced'] as const) {
        await ctx.db.insert('program_templates', {
          gppCategoryId: 2,
          phase: 'GPP',
          skillLevel,
          week: 1,
          day: 1,
          name: 'Lower Body Foundation',
          estimatedDurationMinutes: 40,
          exercises: [{ exerciseId, sets: 3, reps: '10', restSeconds: 60, orderIndex: 0 }],
        })
      }
    }
    const userId = await ctx.db.insert('users', {
      email: 'athlete@example.com',
      name: 'Athlete',
      clerkId,
      createdAt: Date.now(),
    })
    return { sportId, userId }
  })
}

async function rows(t: TestConvex, userId: Id<'users'>) {
  return t.run(async (ctx) => ({
    user: await ctx.db.get(userId),
    programs: await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect(),
    intakes: await ctx.db
      .query('intake_responses')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect(),
  }))
}

const intake = (sportId: Id<'sports'>) => ({
  sportId,
  yearsOfExperience: 0,
  preferredTrainingDaysPerWeek: 3,
  selectedTrainingDays: [1, 3, 5],
  ageGroup: '14-17' as const,
})

describe('training equipment', () => {
  const gym = { mode: 'gym' as const, gear: [] }
  const home = { mode: 'home' as const, gear: ['dumbbell', 'band'] }

  it('defaults new and legacy programs to Gym, including the current program state', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const athlete = t.withIdentity({ subject: clerkId })
    const { programId } = await athlete.mutation(api.userPrograms.completeIntake, intake(sportId))
    const { programs, intakes } = await rows(t, userId)
    expect(programs[0].equipmentSetup).toEqual(gym)
    expect(intakes[0].equipmentSetup).toEqual(gym)
    await t.run((ctx) => ctx.db.patch(programId, { equipmentSetup: undefined }))
    expect(
      (await athlete.query(api.userPrograms.getCurrentProgramState, {}))?.equipmentSetup
    ).toEqual(gym)
  })

  it('snapshots the current default when a phase check-in creates a new intake', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const athlete = t.withIdentity({ subject: clerkId })
    const { programId } = await athlete.mutation(api.userPrograms.completeIntake, intake(sportId))
    await athlete.mutation(api.userPrograms.setEquipmentSetup, { equipmentSetup: home })
    await t.run((ctx) => ctx.db.patch(programId, { reassessmentPendingForPhase: 'GPP' }))
    await athlete.mutation(api.userPrograms.completeReassessment, {
      phaseDifficulty: 'just_right',
      maxesUpdated: false,
      decision: 'repeat',
    })
    const { programs, intakes } = await rows(t, userId)
    expect(programs[0].equipmentSetup).toEqual(home)
    expect(intakes.find((row) => row.intakeType === 'reassessment')?.equipmentSetup).toEqual(home)
    expect(intakes.find((row) => row.intakeType === 'initial')?.equipmentSetup).toEqual(gym)
  })

  it('keeps an existing program, edits only the active default, and carries it into reassessment', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const athlete = t.withIdentity({ subject: clerkId })
    await athlete.mutation(api.userPrograms.completeIntake, {
      ...intake(sportId),
      equipmentSetup: { mode: 'home', gear: ['band', 'dumbbell', 'unknown', 'band'] },
    })
    await athlete.mutation(api.userPrograms.completeIntake, {
      ...intake(sportId),
      equipmentSetup: gym,
    })
    expect(
      (await athlete.query(api.userPrograms.getCurrentProgramState, {}))?.equipmentSetup
    ).toEqual(home)
    const bodyweight = { mode: 'home' as const, gear: [] }
    await athlete.mutation(api.userPrograms.setEquipmentSetup, { equipmentSetup: bodyweight })
    expect(
      (await athlete.query(api.userPrograms.getCurrentProgramState, {}))?.equipmentSetup
    ).toEqual(bodyweight)
    const next = await athlete.mutation(api.userPrograms.completeIntake, {
      ...intake(sportId),
      intakeType: 'reassessment',
    })
    const { programs, intakes } = await rows(t, userId)
    expect(programs[0].equipmentSetup).toEqual(bodyweight)
    expect(intakes.find((row) => row._id === next.intakeResponseId)?.equipmentSetup).toEqual(
      bodyweight
    )
    expect(intakes.find((row) => row.intakeType === 'initial')?.equipmentSetup).toEqual(home)
    await athlete.mutation(api.userPrograms.setEquipmentSetup, {
      equipmentSetup: { mode: 'gym', gear: ['band'] },
    })
    expect(
      (await athlete.query(api.userPrograms.getCurrentProgramState, {}))?.equipmentSetup
    ).toEqual(gym)
  })

  it('isolates the signed-in athlete and refuses writes without a program', async () => {
    const t = newTest()
    const { sportId } = await setup(t)
    const athlete = t.withIdentity({ subject: clerkId })
    await athlete.mutation(api.userPrograms.completeIntake, {
      ...intake(sportId),
      equipmentSetup: home,
    })
    await t.run((ctx) =>
      ctx.db.insert('users', {
        clerkId: 'other',
        email: 'other@example.com',
        name: 'Other',
        createdAt: Date.now(),
      })
    )
    const other = t.withIdentity({ subject: 'other' })
    await expect(
      other.mutation(api.userPrograms.setEquipmentSetup, { equipmentSetup: gym })
    ).rejects.toThrow('Program not found')
    await expect(
      t.mutation(api.userPrograms.setEquipmentSetup, { equipmentSetup: gym })
    ).rejects.toThrow('Not authenticated')
    expect(
      (await athlete.query(api.userPrograms.getCurrentProgramState, {}))?.equipmentSetup
    ).toEqual(home)
  })

  it('refuses equipment and weights sent for another account, and takes them without one', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const otherId = await t.run((ctx) =>
      ctx.db.insert('users', {
        clerkId: 'other',
        email: 'other@example.com',
        name: 'Other',
        createdAt: Date.now(),
      })
    )
    const other = t.withIdentity({ subject: 'other' })
    await other.mutation(api.userPrograms.completeIntake, {
      ...intake(sportId),
      equipmentSetup: home,
    })
    const saved = async () => {
      const program = await other.query(api.userPrograms.getCurrentUserProgram, {})
      return [program?.equipmentSetup, program?.homeWeights]
    }
    const homeWeights = { dumbbell: { fixed: [{ lb: 25, count: 2 as const }] } }
    const saves = [
      (expectedUserId?: Id<'users'>) =>
        other.mutation(api.userPrograms.setEquipmentSetup, {
          equipmentSetup: gym,
          expectedUserId,
        }),
      (expectedUserId?: Id<'users'>) =>
        other.mutation(api.userPrograms.setHomeWeights, { homeWeights, expectedUserId }),
    ]

    // Queued offline by the first athlete, and sent once the other one is signed in
    for (const save of saves)
      await expect(save(userId)).rejects.toThrow('This change was for another account.')
    expect(await saved()).toEqual([home, undefined])
    // Older builds send no account
    for (const save of saves) for (const id of [otherId, undefined]) await save(id)
    expect(await saved()).toEqual([gym, homeWeights])
  })
})

describe('season date after intake is redone', () => {
  // Deterministic equal-millisecond regression: both intakes share completedAt.
  afterEach(() => {
    jest.useRealTimers()
  })

  it('drops the old first game when the new intake has no season', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    jest.setSystemTime(new Date(2026, 10, 16, 9, 0))
    const t = newTest()
    const { sportId } = await setup(t)
    const asAthlete = t.withIdentity({ subject: clerkId })

    await asAthlete.mutation(api.userPrograms.completeIntake, {
      ...intake(sportId),
      weeksUntilSeason: 12,
      firstLaunchAt: Date.now() - 1000,
    })
    const first = await asAthlete.query(api.userPrograms.getCurrentProgramState, {})
    expect(typeof first?.seasonStartsAt).toBe('number')

    await asAthlete.mutation(api.userPrograms.deleteProgram, {})
    await asAthlete.mutation(api.userPrograms.completeIntake, {
      ...intake(sportId),
      firstLaunchAt: Date.now(),
    })
    const second = await asAthlete.query(api.userPrograms.getCurrentProgramState, {})
    expect(second?.seasonStartsAt).toBeNull()
  })
})

describe('completeIntake from the First Run', () => {
  it('stores firstLaunchAt and starts a new program at GPP week 1 day 1', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const firstLaunchAt = Date.now() - 90_000

    const result = await t
      .withIdentity({ subject: clerkId })
      .mutation(api.userPrograms.completeIntake, { ...intake(sportId), firstLaunchAt })

    expect(result.keptExistingProgram).toBe(false)
    const { user, programs, intakes } = await rows(t, userId)
    expect(user?.firstLaunchAt).toBe(firstLaunchAt)
    expect(user?.intakeCompletedAt).toBeDefined()
    expect(intakes).toHaveLength(1)
    expect(programs).toHaveLength(1)
    expect(programs[0]).toMatchObject({
      currentPhase: 'GPP',
      currentWeek: 1,
      currentDay: 1,
      totalProgramWeeks: 12,
      weeksPerPhase: 4,
      skillLevel: 'Novice',
    })
  })

  it('clamps a firstLaunchAt from the future to now', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const before = Date.now()

    await t.withIdentity({ subject: clerkId }).mutation(api.userPrograms.completeIntake, {
      ...intake(sportId),
      firstLaunchAt: before + 10 * 24 * 60 * 60 * 1000,
    })

    const { user } = await rows(t, userId)
    expect(user?.firstLaunchAt).toBeGreaterThanOrEqual(before)
    expect(user?.firstLaunchAt).toBeLessThanOrEqual(Date.now())
  })

  it('keeps an existing program and its intake, and reports that it did', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const athlete = t.withIdentity({ subject: clerkId })
    const first = await athlete.mutation(api.userPrograms.completeIntake, {
      ...intake(sportId),
      firstLaunchAt: 1_000,
    })
    const before = await rows(t, userId)

    const second = await athlete.mutation(api.userPrograms.completeIntake, {
      ...intake(sportId),
      yearsOfExperience: 5,
      weeksUntilSeason: 24,
      ageGroup: '36+',
      firstLaunchAt: 2_000,
    })

    expect(second.keptExistingProgram).toBe(true)
    expect(second.programId).toBe(first.programId)
    const after = await rows(t, userId)
    expect(after.programs).toEqual(before.programs)
    expect(after.intakes).toEqual(before.intakes)
    expect(after.user?.firstLaunchAt).toBe(1_000)
  })

  it('still lets a reassessment update the program', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const athlete = t.withIdentity({ subject: clerkId })
    await athlete.mutation(api.userPrograms.completeIntake, intake(sportId))

    const result = await athlete.mutation(api.userPrograms.completeIntake, {
      ...intake(sportId),
      yearsOfExperience: 3,
      intakeType: 'reassessment',
    })

    expect(result.keptExistingProgram).toBe(false)
    const { programs, intakes } = await rows(t, userId)
    expect(programs).toHaveLength(1)
    expect(programs[0].skillLevel).toBe('Advanced')
    expect(intakes).toHaveLength(2)
  })

  it('saves the program the reveal shows, for every season length and years choice', async () => {
    const now = new Date()
    const cases: {
      seasonStart: string | null
      years: CompleteFirstRunAnswers['years']
    }[] = [{ seasonStart: null, years: 'new' }]
    for (let weeks = 1; weeks <= 52; weeks++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + weeks * 7)
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      cases.push({ seasonStart: iso, years: (['new', '1-2', '3+'] as const)[weeks % 3] })
    }

    const mismatches: string[] = []
    for (const c of cases) {
      const t = newTest()
      const { sportId, userId } = await setup(t)
      const answers: CompleteFirstRunAnswers = {
        sportId,
        seasonStart: c.seasonStart,
        trainingDays: [1, 3, 5],
        ageGroup: '18-35',
        ageCheck: 1,
        years: c.years,
      }
      const shown = revealProgram(answers, now)
      const args = intakeArgs(answers, now)
      await t
        .withIdentity({ subject: clerkId })
        .mutation(api.userPrograms.completeIntake, { ...args, sportId })
      const [saved] = (await rows(t, userId)).programs
      if (
        saved.totalProgramWeeks !== shown.totalProgramWeeks ||
        saved.weeksPerPhase !== shown.weeksPerPhase ||
        saved.skillLevel !== shown.skillLevel
      ) {
        mismatches.push(`${c.seasonStart ?? 'no season'} ${c.years}`)
      }
    }
    expect(mismatches).toEqual([])
  })
})

const DAY_MS = 24 * 60 * 60 * 1000

describe('a new plan starts on the athlete’s local day', () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  /** Saves an M/W/F plan at `now` with the athlete's day, and reads where the calendar starts. */
  async function saveAt(now: number, day: { today?: string; timezoneOffsetMinutes?: number }) {
    jest.useFakeTimers({
      doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
    })
    jest.setSystemTime(now)
    const t = newTest()
    const { sportId, userId } = await setup(t)
    await t.withIdentity({ subject: clerkId }).mutation(api.userPrograms.completeIntake, {
      ...intake(sportId),
      ...day,
    })
    const [program] = (await rows(t, userId)).programs
    const start = calendarStart(program)
    // The first date the calendar puts GPP week 1 day 1 on, in the next week.
    const schedule = trainingSchedule(program, {
      preferredTrainingDaysPerWeek: 3,
      selectedTrainingDays: [1, 3, 5],
    })
    let first: string | null = null
    for (let i = -1; i <= 7 && first === null; i++) {
      const date = new Date(start.getTime() + i * DAY_MS)
      const slot = schedule.slotOn(date)
      if (slot?.phase === 'GPP' && slot.week === 1 && slot.day === 1) first = isoDate(date)
    }
    return { program, start: isoDate(start), first }
  }

  it('Wed Dec 16 4pm Pacific (already Thu in UTC) starts the plan Wed, not Fri', async () => {
    const now = Date.UTC(2026, 11, 17, 0, 0)
    const { program, start, first } = await saveAt(now, {
      today: '2026-12-16',
      timezoneOffsetMinutes: 480,
    })
    expect(start).toBe('2026-12-16')
    expect(first).toBe('2026-12-16')
    expect(program.calendarAnchors?.GPP).toBe(program.calendarAnchors?.SPP)
    expect(program.calendarAnchors?.SSP).toBe(program.calendarAnchors?.GPP)
    // Progress clocks stay on the real save time.
    expect(program.createdAt).toBe(now)
    expect(program.phaseStartDate).toBe(now)
  })

  it('a late-evening save far west of UTC (Thu in UTC and in Pacific) still starts Wed', async () => {
    // Wed Dec 16 23:00 at UTC-11 is Thu Dec 17 10:00 UTC and Thu 02:00 Pacific.
    const now = Date.UTC(2026, 11, 17, 10, 0)
    const fixed = await saveAt(now, {
      today: '2026-12-16',
      timezoneOffsetMinutes: 660,
    })
    expect(fixed.first).toBe('2026-12-16')
    // Only the offset (no date string) gives the same day.
    const offsetOnly = await saveAt(now, { timezoneOffsetMinutes: 660 })
    expect(offsetOnly.first).toBe('2026-12-16')
  })

  it('an older build that sends no day keeps the old start (no anchors stored)', async () => {
    const now = Date.UTC(2026, 11, 17, 10, 0)
    const { program } = await saveAt(now, {})
    expect(program.calendarAnchors).toBeUndefined()
  })

  it('ignores a day string far from now', () => {
    const now = Date.UTC(2026, 11, 17, 0, 0)
    expect(newPlanAnchors({ today: '2027-03-01', timezoneOffsetMinutes: 480 }, now)).toEqual({})
    expect(newPlanAnchors({ timezoneOffsetMinutes: Number.NaN }, now)).toEqual({})
    expect(newPlanAnchors({}, now)).toEqual({})
  })
})

describe('completeIntake never saves an empty plan', () => {
  it('refuses, and writes nothing, when the level has no first workout', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t, { templates: false })

    await expect(
      t
        .withIdentity({ subject: clerkId })
        .mutation(api.userPrograms.completeIntake, intake(sportId))
    ).rejects.toThrow(NO_STARTING_WORKOUT_MESSAGE)

    const { user, programs, intakes } = await rows(t, userId)
    expect(programs).toHaveLength(0)
    expect(intakes).toHaveLength(0)
    expect(user?.intakeCompletedAt).toBeUndefined()
  })

  it('rejects a missing Day 1, empty rows and broken exercise links', async () => {
    for (const missing of ['day', 'rows', 'exercise']) {
      const t = newTest()
      const { sportId, userId } = await setup(t)
      await t.run(async (ctx) => {
        const templates = await ctx.db.query('program_templates').collect()
        if (missing === 'exercise') await ctx.db.delete(templates[0].exercises[0].exerciseId)
        else
          for (const template of templates) {
            await ctx.db.patch(template._id, missing === 'day' ? { day: 2 } : { exercises: [] })
          }
      })
      await expect(
        t
          .withIdentity({ subject: clerkId })
          .mutation(api.userPrograms.completeIntake, intake(sportId))
      ).rejects.toThrow(NO_STARTING_WORKOUT_MESSAGE)
      expect((await rows(t, userId)).programs).toHaveLength(0)
    }
  })

  it('refuses Day 1 if the only exercise is restricted and there is no replacement', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    await t.run(async (ctx) => {
      const original = (await ctx.db.query('exercises').first())!
      await ctx.db.patch(original._id, { slug: 'depth_jump', name: 'Depth Jump' })
    })
    await expect(
      t
        .withIdentity({ subject: clerkId })
        .mutation(api.userPrograms.completeIntake, intake(sportId))
    ).rejects.toThrow(NO_STARTING_WORKOUT_MESSAGE)
    const after = await rows(t, userId)
    expect(after.programs).toHaveLength(0)
    expect(after.user?.intakeCompletedAt).toBeUndefined()
  })

  it('schedules the same first Day 1 that passed intake when the catalog has a duplicate', async () => {
    const t = newTest()
    const { sportId } = await setup(t)
    const first = await t.run(async (ctx) => {
      const { _id, _creationTime, ...template } = (await ctx.db.query('program_templates').first())!
      await ctx.db.insert('program_templates', { ...template, exercises: [] })
      return _id
    })
    const athlete = t.withIdentity({ subject: clerkId })
    await athlete.mutation(api.userPrograms.completeIntake, intake(sportId))
    const today = await athlete.query(api.scheduleOverrides.getTodayWorkout, {})
    expect(today?._id).toBe(first)
    const calendar = await athlete.query(api.workoutCalendar.getFullProgramCalendar, {})
    const cards = Object.values(calendar!.calendarData).flatMap((day) => day.workouts)
    expect(cards[0]?.templateId).toBe(first)
  })

  it('refuses a reassessment that moves to a level with no first workout', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const athlete = t.withIdentity({ subject: clerkId })
    await athlete.mutation(api.userPrograms.completeIntake, intake(sportId))
    await t.run(async (ctx) => {
      for (const row of await ctx.db
        .query('program_templates')
        .filter((q) => q.eq(q.field('skillLevel'), 'Advanced'))
        .collect())
        await ctx.db.delete(row._id)
    })
    const before = await rows(t, userId)

    await expect(
      athlete.mutation(api.userPrograms.completeIntake, {
        ...intake(sportId),
        yearsOfExperience: 3,
        intakeType: 'reassessment',
      })
    ).rejects.toThrow(NO_STARTING_WORKOUT_MESSAGE)
    expect(await rows(t, userId)).toEqual(before)
  })
})

describe('First Run on an account with a half-saved program', () => {
  async function withProgram(
    t: TestConvex,
    userId: Id<'users'>,
    sportId: Id<'sports'>,
    { linkIntake, ageGroup }: { linkIntake: boolean; ageGroup?: '14-17' | '18-35' | '36+' }
  ) {
    return t.run(async (ctx) => {
      const intakeResponseId = await ctx.db.insert('intake_responses', {
        userId,
        sportId,
        yearsOfExperience: 2,
        preferredTrainingDaysPerWeek: 2,
        selectedTrainingDays: [2, 4],
        assignedGppCategoryId: 2,
        assignedSkillLevel: 'Moderate',
        ageGroup,
        intakeType: 'initial',
        completedAt: 5_000,
      })
      if (!linkIntake) await ctx.db.delete(intakeResponseId)
      const programId = await ctx.db.insert('user_programs', {
        userId,
        intakeResponseId,
        gppCategoryId: 2,
        skillLevel: 'Moderate',
        ageGroup,
        currentPhase: 'GPP',
        currentWeek: 2,
        currentDay: 1,
        phaseStartDate: 5_000,
        createdAt: 5_000,
        updatedAt: 5_000,
      })
      await ctx.db.insert('gpp_workout_sessions', {
        userId,
        userProgramId: programId,
        templateId: (await ctx.db.query('program_templates').first())!._id,
        startedAt: 6_000,
        completedAt: 7_000,
        status: 'completed',
        exercises: [],
      })
      return programId
    })
  }

  it('marks intake done for a healthy program missing intakeCompletedAt, changing nothing else', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const programId = await withProgram(t, userId, sportId, {
      linkIntake: true,
      ageGroup: '18-35',
    })
    const before = await rows(t, userId)

    const result = await t
      .withIdentity({ subject: clerkId })
      .mutation(api.userPrograms.completeIntake, {
        ...intake(sportId),
        firstLaunchAt: 4_000,
      })

    expect(result).toMatchObject({ keptExistingProgram: true, programId })
    const after = await rows(t, userId)
    expect(after.programs).toEqual(before.programs)
    expect(after.intakes).toEqual(before.intakes)
    expect(after.user?.intakeCompletedAt).toBe(5_000)
    expect(after.user?.firstLaunchAt).toBe(4_000)
    const state = await t
      .withIdentity({ subject: clerkId })
      .query(api.userPrograms.getCurrentProgramState, {})
    expect(state).toMatchObject({ phase: 'GPP', week: 2 })
  })

  it('links a new intake to a program whose intake is gone, keeping its progress and sessions', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const programId = await withProgram(t, userId, sportId, {
      linkIntake: false,
    })
    await t.run((ctx) => ctx.db.patch(userId, { intakeCompletedAt: 5000 }))
    const state = () =>
      t.withIdentity({ subject: clerkId }).query(api.userPrograms.getCurrentProgramState, {})
    expect((await state())?.hasLinkedIntake).toBe(false)
    const sessionsBefore = await t.run((ctx) => ctx.db.query('gpp_workout_sessions').collect())

    const result = await t
      .withIdentity({ subject: clerkId })
      .mutation(api.userPrograms.completeIntake, intake(sportId))

    expect(result.keptExistingProgram).toBe(true)
    expect((await state())?.hasLinkedIntake).toBe(true)
    const { user, programs, intakes } = await rows(t, userId)
    expect(programs).toHaveLength(1)
    expect(programs[0]).toMatchObject({
      _id: programId,
      intakeResponseId: result.intakeResponseId,
      skillLevel: 'Moderate',
      currentWeek: 2,
      ageGroup: '14-17',
      createdAt: 5_000,
    })
    expect(intakes).toHaveLength(1)
    expect(intakes[0]).toMatchObject({
      _id: result.intakeResponseId,
      selectedTrainingDays: [1, 3, 5],
      assignedSkillLevel: 'Moderate',
      ageGroup: '14-17',
    })
    expect(user?.intakeCompletedAt).toBeDefined()
    expect(await t.run((ctx) => ctx.db.query('gpp_workout_sessions').collect())).toEqual(
      sessionsBefore
    )
  })
})

describe('strength training experience', () => {
  const ANSWERS = ['new', '1-2', '3+'] as const

  afterEach(() => {
    jest.useRealTimers()
  })

  it.each(ANSWERS)(
    'stores %s on the saved intake, apart from years of training',
    async (answer) => {
      const t = newTest()
      const { sportId, userId } = await setup(t)
      const athlete = t.withIdentity({ subject: clerkId })
      const { intakeResponseId } = await athlete.mutation(api.userPrograms.completeIntake, {
        ...intake(sportId),
        yearsOfExperience: 1,
      })
      const before = await rows(t, userId)
      // A save without the answer (an older build) leaves it off.
      expect(before.intakes[0]).not.toHaveProperty('strengthTrainingExperience')

      await athlete.mutation(api.userPrograms.saveStrengthTrainingExperience, {
        intakeResponseId,
        strengthTrainingExperience: answer,
      })

      const after = await rows(t, userId)
      expect(after.intakes).toEqual([{ ...before.intakes[0], strengthTrainingExperience: answer }])
      expect(after.programs).toEqual(before.programs)
      expect(after.user).toEqual(before.user)
    }
  )

  it('refuses an answer that is not one of the choices', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const athlete = t.withIdentity({ subject: clerkId })
    const { intakeResponseId } = await athlete.mutation(
      api.userPrograms.completeIntake,
      intake(sportId)
    )
    await expect(
      athlete.mutation(api.userPrograms.saveStrengthTrainingExperience, {
        intakeResponseId,
        strengthTrainingExperience: '5+' as '3+',
      })
    ).rejects.toThrow()
    expect((await rows(t, userId)).intakes[0]).not.toHaveProperty('strengthTrainingExperience')
  })

  it('writes to the caller’s own intake only', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const { intakeResponseId } = await t
      .withIdentity({ subject: clerkId })
      .mutation(api.userPrograms.completeIntake, intake(sportId))
    await t.run(async (ctx) => {
      const { _id, _creationTime, ...user } = (await ctx.db.get(userId))!
      await ctx.db.insert('users', { ...user, clerkId: 'clerk_other', email: 'other@example.com' })
    })
    const args = { intakeResponseId, strengthTrainingExperience: '3+' as const }
    await expect(
      t
        .withIdentity({ subject: 'clerk_other' })
        .mutation(api.userPrograms.saveStrengthTrainingExperience, args)
    ).rejects.toThrow('Intake not found')
    await expect(
      t.mutation(api.userPrograms.saveStrengthTrainingExperience, args)
    ).rejects.toThrow()
    expect((await rows(t, userId)).intakes[0]).not.toHaveProperty('strengthTrainingExperience')
  })

  it('does not copy the answer into a later reassessment', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const athlete = t.withIdentity({ subject: clerkId })
    const { programId, intakeResponseId } = await athlete.mutation(
      api.userPrograms.completeIntake,
      intake(sportId)
    )
    await athlete.mutation(api.userPrograms.saveStrengthTrainingExperience, {
      intakeResponseId,
      strengthTrainingExperience: '1-2',
    })
    await t.run((ctx) => ctx.db.patch(programId, { reassessmentPendingForPhase: 'GPP' }))
    await athlete.mutation(api.userPrograms.completeReassessment, {
      phaseDifficulty: 'just_right',
      maxesUpdated: false,
      decision: 'repeat',
    })
    await athlete.mutation(api.userPrograms.completeIntake, {
      ...intake(sportId),
      intakeType: 'reassessment',
    })
    const { intakes } = await rows(t, userId)
    const reassessments = intakes.filter((row) => row.intakeType === 'reassessment')
    expect(reassessments).toHaveLength(2)
    for (const row of reassessments) expect(row).not.toHaveProperty('strengthTrainingExperience')
    expect(intakes.find((row) => row.intakeType === 'initial')?.strengthTrainingExperience).toBe(
      '1-2'
    )
  })

  it('changes no level, plan or dose, whatever the answer', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    jest.setSystemTime(Date.UTC(2026, 11, 21, 17, 0))

    /** The saved program and today's dosed workout, without ids and creation times. */
    async function planFor(yearsOfExperience: number, answer?: (typeof ANSWERS)[number]) {
      const t = newTest()
      const { sportId, userId } = await setup(t)
      const athlete = t.withIdentity({ subject: clerkId })
      const saved = await athlete.mutation(api.userPrograms.completeIntake, {
        ...intake(sportId),
        ageGroup: '18-35',
        yearsOfExperience,
      })
      if (answer) {
        await athlete.mutation(api.userPrograms.saveStrengthTrainingExperience, {
          intakeResponseId: saved.intakeResponseId,
          strengthTrainingExperience: answer,
        })
      }
      const {
        _id,
        _creationTime,
        userId: _user,
        intakeResponseId,
        ...program
      } = (await rows(t, userId)).programs[0]
      const today = (await athlete.query(api.scheduleOverrides.getTodayWorkout, {}))!
      return {
        program,
        minutes: today.estimatedDurationMinutes,
        doses: today.exercises.map(({ exerciseId, exercise, ...dose }) => ({
          slug: exercise?.slug,
          ...dose,
        })),
      }
    }

    const doses: string[] = []
    for (const years of [0, 1, 3]) {
      const legacy = await planFor(years)
      expect(legacy.doses).toHaveLength(1)
      doses.push(JSON.stringify(legacy))
      for (const answer of ANSWERS) expect(await planFor(years, answer)).toEqual(legacy)
    }
    // yearsOfExperience still decides the plan, so the comparison can fail.
    expect(new Set(doses).size).toBe(3)
  })
})

describe('age group follows the intake', () => {
  it('a reassessment intake updates the program’s age group', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const athlete = t.withIdentity({ subject: clerkId })
    await athlete.mutation(api.userPrograms.completeIntake, {
      ...intake(sportId),
      ageGroup: '18-35',
    })
    await athlete.mutation(api.userPrograms.completeIntake, {
      ...intake(sportId),
      ageGroup: '14-17',
      intakeType: 'reassessment',
    })
    const [program] = (await rows(t, userId)).programs
    expect(program.ageGroup).toBe('14-17')
  })

  it('a phase check-in fills a legacy program’s missing age group from its intake', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const athlete = t.withIdentity({ subject: clerkId })
    await athlete.mutation(api.userPrograms.completeIntake, intake(sportId))
    await t.run(async (ctx) => {
      const program = (await ctx.db.query('user_programs').first())!
      await ctx.db.patch(program._id, {
        ageGroup: undefined,
        reassessmentPendingForPhase: 'GPP',
      })
    })

    await athlete.mutation(api.userPrograms.completeReassessment, {
      phaseDifficulty: 'just_right',
      maxesUpdated: false,
      decision: 'repeat',
    })

    const { programs, intakes } = await rows(t, userId)
    expect(programs[0].ageGroup).toBe('14-17')
    expect(intakes.find((i) => i.intakeType === 'reassessment')?.ageGroup).toBe('14-17')
  })

  it('a check-in keeps a program age group that is already set', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const athlete = t.withIdentity({ subject: clerkId })
    await athlete.mutation(api.userPrograms.completeIntake, intake(sportId))
    await t.run(async (ctx) => {
      const program = (await ctx.db.query('user_programs').first())!
      await ctx.db.patch(program._id, {
        ageGroup: '36+',
        reassessmentPendingForPhase: 'GPP',
      })
    })
    await athlete.mutation(api.userPrograms.completeReassessment, {
      phaseDifficulty: 'just_right',
      maxesUpdated: false,
      decision: 'repeat',
    })
    expect((await rows(t, userId)).programs[0].ageGroup).toBe('36+')
  })
})

describe('automatic app tour', () => {
  it.each(['done', 'skipped'] as const)(
    'offers a new athlete the tour once and preserves %s',
    async (outcome) => {
      const t = newTest()
      const { sportId, userId } = await setup(t)
      const athlete = t.withIdentity({ subject: clerkId })
      await expect(t.mutation(api.onboarding.claimAppTour, {})).rejects.toThrow('Not authenticated')
      expect(await athlete.mutation(api.onboarding.claimAppTour, {})).toBe(false)
      await athlete.mutation(api.userPrograms.completeIntake, intake(sportId))
      await athlete.mutation(api.onboarding.finishAppTour, { outcome })
      expect((await rows(t, userId)).user?.appTour).toBe('pending')
      expect(await athlete.mutation(api.onboarding.claimAppTour, {})).toBe(true)
      expect(await athlete.mutation(api.onboarding.claimAppTour, {})).toBe(false)
      await athlete.mutation(api.onboarding.finishAppTour, { outcome })
      await athlete.mutation(api.onboarding.finishAppTour, {
        outcome: outcome === 'done' ? 'skipped' : 'done',
      })
      await athlete.mutation(api.userPrograms.completeIntake, intake(sportId))
      expect((await rows(t, userId)).user?.appTour).toBe(outcome)
    }
  )

  it('defers during an active session, then permits a claim', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const athlete = t.withIdentity({ subject: clerkId })
    const { programId } = await athlete.mutation(api.userPrograms.completeIntake, intake(sportId))
    const sessionId = await t.run(async (ctx) => {
      const template = await ctx.db.query('program_templates').first()
      return ctx.db.insert('gpp_workout_sessions', {
        userId,
        userProgramId: programId,
        templateId: template!._id,
        startedAt: Date.now(),
        status: 'in_progress',
        exercises: [],
      })
    })
    expect(await athlete.mutation(api.onboarding.claimAppTour, {})).toBe(false)
    await t.run((ctx) => ctx.db.patch(sessionId, { status: 'abandoned' }))
    expect(await athlete.mutation(api.onboarding.claimAppTour, {})).toBe(true)
  })

  it('keeps pre-tour accounts replay-only even after a program reset', async () => {
    const t = newTest()
    const { sportId, userId } = await setup(t)
    const athlete = t.withIdentity({ subject: clerkId })
    const { programId } = await athlete.mutation(api.userPrograms.completeIntake, intake(sportId))
    await t.run(async (ctx) => {
      await ctx.db.patch(userId, { appTour: undefined, intakeCompletedAt: undefined })
      await ctx.db.delete(programId)
    })
    await athlete.mutation(api.userPrograms.completeIntake, intake(sportId))
    expect(await athlete.mutation(api.onboarding.claimAppTour, {})).toBe(false)
  })
})
