/**
 * The exact workout (docs/training-calendar/SPEC.md, "The exact workout"): a
 * 5-week phase runs the week-2 workouts in weeks 2 and 3. Opening one week's
 * copy must show, start and finish that copy, not the earliest open one.
 */
import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import { isoDate } from '../athleteClock'
import { SLOT_MOVED_MESSAGE } from '../blockCompletion'
import { PHASE_LOCKED_MESSAGE } from '../phaseUnlocks'
import { PAUSED_SESSION_MESSAGE } from '../../lib/sessionTiming'
import { convexModules } from '../../jest/convexModules'
import type { Id } from '../_generated/dataModel'

const modules = convexModules()
const DAY = 86_400_000

type Slot = { phase: 'GPP' | 'SPP' | 'SSP'; week: number; day: number }
const gpp = (week: number, day: number): Slot => ({ phase: 'GPP', week, day })

// The calendar warns about the SPP and SSP workouts this fixture leaves out
let warn: jest.SpyInstance
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => warn.mockRestore())

/**
 * An athlete in a 5-week Build, two workouts a week, whose calendar puts today
 * in `currentWeek`. Today is a rest day unless `trainsToday`, so a start
 * shifts nothing. `done` names the slots finished so far. The real catalog has
 * more days a week than the athlete trains; `catalogDays` adds them.
 */
async function setup(options: {
  currentWeek: number
  done: string[]
  trainsToday?: boolean
  catalogDays?: number
}) {
  const t = convexTest(schema, modules)
  const ids = await t.run(async (ctx) => {
    const now = Date.now()
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    start.setDate(start.getDate() - (options.currentWeek - 1) * 7)
    const first = options.trainsToday ? start.getDay() : start.getDay() + 1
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
      selectedTrainingDays: [first % 7, (first + 3) % 7],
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
      currentWeek: options.currentWeek,
      currentDay: 1,
      weeksPerPhase: 5,
      phaseStartDate: start.getTime(),
      createdAt: start.getTime(),
      updatedAt: now,
    })
    const exerciseId = await ctx.db.insert('exercises', {
      name: 'Goblet Squat',
      slug: 'goblet_squat',
      tags: ['squat'],
    })
    const templates: Record<string, Id<'program_templates'>> = {}
    for (const phase of ['GPP', 'SPP'] as const) {
      for (let week = 1; week <= 4; week++) {
        for (let day = 1; day <= (options.catalogDays ?? 2); day++) {
          const name = `${phase === 'GPP' ? '' : 'SPP '}W${week}D${day}`
          templates[name] = await ctx.db.insert('program_templates', {
            gppCategoryId: 2,
            phase,
            skillLevel: 'Moderate',
            week,
            day,
            name,
            estimatedDurationMinutes: 30,
            exercises: [
              {
                exerciseId,
                sets: 4,
                reps: '10',
                restSeconds: 60,
                orderIndex: 0,
                section: 'main' as const,
              },
            ],
          })
        }
      }
    }
    for (const [i, name] of options.done.entries()) {
      const at = start.getTime() + (i + 1) * 60_000
      await ctx.db.insert('gpp_workout_sessions', {
        userId,
        templateId: templates[name],
        userProgramId: programId,
        startedAt: at - 30_000,
        completedAt: at,
        status: 'completed',
        templateSnapshot: { name, phase: 'GPP', week: 1, day: 1, workoutDate: at },
        exercises: [
          {
            exerciseId,
            completed: true,
            skipped: false,
            sets: [{ completed: true, skipped: false, repsCompleted: 10 }],
          },
        ],
      })
    }
    return { userId, programId, templates, exerciseId }
  })
  return { t, ids, asAthlete: t.withIdentity({ subject: 'clerk_a', email: 'a@example.com' }) }
}
type Setup = Awaited<ReturnType<typeof setup>>

/** Start as the app does, or as an installed build does: with no slot. */
const start = ({ asAthlete }: Setup, templateId: Id<'program_templates'>, slot?: Slot) =>
  asAthlete.mutation(api.gppWorkoutSessions.startSession, {
    templateId,
    ...(slot && { slot }),
  })

const preview = ({ asAthlete }: Setup, templateId: Id<'program_templates'>, slot?: Slot) =>
  asAthlete.query(api.programTemplates.getWorkoutWithScaling, {
    templateId,
    ...(slot && { slot }),
  })

const sessionOf = ({ asAthlete }: Setup, templateId: Id<'program_templates'>, slot?: Slot) =>
  asAthlete.query(api.gppWorkoutSessions.getSessionForTemplate, {
    templateId,
    ...(slot && { slot }),
  })

const reviewOf = ({ asAthlete }: Setup, templateId: Id<'program_templates'>, slot?: Slot) =>
  asAthlete.query(api.gppWorkoutSessions.getLastCompletedSessionForTemplate, {
    templateId,
    ...(slot && { slot }),
  })

/** Today as the app asks for it, or as an installed build does: naming no slot. */
const today = ({ asAthlete }: Setup, namesSlot?: true) =>
  asAthlete.query(api.scheduleOverrides.getTodayWorkout, { ...(namesSlot && { namesSlot }) })

/** The athlete swaps two workouts, as the schedule saves it. */
const swap = (
  { t, ids }: Setup,
  slotOverrides: (Slot & { templateId: Id<'program_templates'> })[]
) =>
  t.run((ctx) =>
    ctx.db.insert('user_schedule_overrides', {
      userId: ids.userId,
      userProgramId: ids.programId,
      slotOverrides,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    })
  )

const setsOf = (workout: { exercises: { scaledSets?: number }[] } | null) =>
  workout?.exercises.map((row) => row.scaledSets)

/** Everything a start could write. */
const written = ({ t }: Setup) =>
  t.run(async (ctx) => ({
    sessions: await ctx.db.query('gpp_workout_sessions').collect(),
    overrides: await ctx.db.query('user_schedule_overrides').collect(),
    program: await ctx.db.query('user_programs').first(),
  }))

async function finish({ t, asAthlete }: Setup, sessionId: Id<'gpp_workout_sessions'>) {
  const session = (await t.run((ctx) => ctx.db.get(sessionId)))!
  await asAthlete.mutation(api.gppWorkoutSessions.completeSession, {
    sessionId,
    exercises: session.exercises.map((row) => ({
      ...row,
      completed: true,
      sets: row.sets.map(() => ({ completed: true, skipped: false, repsCompleted: 10 })),
    })),
  })
  return session
}

/** The check-in that moves the athlete on to `phase`, at `at`. */
const moveOnTo = ({ t, ids }: Setup, phase: 'SPP' | 'SSP', at: number) =>
  t.run((ctx) =>
    ctx.db.patch(ids.programId, {
      currentPhase: phase,
      currentWeek: 1,
      phaseStartDate: at,
      ...(phase === 'SPP'
        ? { sppUnlockedAt: at, gppReassessmentCompletedAt: at }
        : { sspUnlockedAt: at, sppReassessmentCompletedAt: at }),
    })
  )

/** The session as the app saved it before it kept a redo's slot. */
const withoutSlot = ({ t }: Setup, sessionId: Id<'gpp_workout_sessions'>) =>
  t.run(async (ctx) => {
    const { scalingSnapshot } = (await ctx.db.get(sessionId))!
    await ctx.db.patch(sessionId, {
      scalingSnapshot: { ...scalingSnapshot!, slotKey: undefined },
    })
  })

/** Links the program to a three-day intake: another athlete's, or their own. */
const linkThreeDayIntake = ({ t, ids }: Setup, whose: 'own' | "another's") =>
  t.run(async (ctx) => {
    const { intakeResponseId } = (await ctx.db.get(ids.programId))!
    const { _id, _creationTime, ...intake } = (await ctx.db.get(intakeResponseId))!
    const [first] = intake.selectedTrainingDays!
    const userId =
      whose === 'own'
        ? ids.userId
        : await ctx.db.insert('users', {
            email: 'b@example.com',
            name: 'B',
            clerkId: 'clerk_b',
            role: 'client',
            createdAt: Date.now(),
          })
    await ctx.db.patch(ids.programId, {
      intakeResponseId: await ctx.db.insert('intake_responses', {
        ...intake,
        userId,
        preferredTrainingDaysPerWeek: 3,
        selectedTrainingDays: [first, (first + 2) % 7, (first + 4) % 7],
      }),
    })
  })

/** Which Build slots the calendar marks done, as "W3D1". */
async function doneSlots({ asAthlete }: Setup) {
  const calendar = await asAthlete.query(api.workoutCalendar.getFullProgramCalendar, {})
  return Object.values(calendar!.calendarData)
    .flatMap((date) => date.workouts)
    .filter((w) => w.isCompleted && !w.loggedOnly)
    .map((w) => `W${w.week}D${w.day}`)
    .sort()
}

describe('starting either copy of a repeated workout', () => {
  it("week 3's copy first: it finishes week 3's, and week 2's stays open", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { sessionId } = await start(athlete, athlete.ids.templates.W2D1, gpp(3, 1))
    await finish(athlete, sessionId)
    expect(await doneSlots(athlete)).toEqual(['W1D1', 'W1D2', 'W3D1'])
  })

  it("week 3's copy after week 2's is done, still in week 2: new work, not a redo", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2', 'W2D1'] })
    const { sessionId } = await start(athlete, athlete.ids.templates.W2D1, gpp(3, 1))
    const session = await finish(athlete, sessionId)
    expect(session.redo).toBeUndefined()
    expect(await doneSlots(athlete)).toEqual(['W1D1', 'W1D2', 'W2D1', 'W3D1'])
  })

  it("week 2's copy first, then week 3's: each start fills its own week", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { W2D1 } = athlete.ids.templates
    await finish(athlete, (await start(athlete, W2D1, gpp(2, 1))).sessionId)
    expect(await doneSlots(athlete)).toEqual(['W1D1', 'W1D2', 'W2D1'])
    await finish(athlete, (await start(athlete, W2D1, gpp(3, 1))).sessionId)
    expect(await doneSlots(athlete)).toEqual(['W1D1', 'W1D2', 'W2D1', 'W3D1'])
  })

  it("week 3's copy first, then week 2's: the second is not a redo either", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { W2D1 } = athlete.ids.templates
    await finish(athlete, (await start(athlete, W2D1, gpp(3, 1))).sessionId)
    const second = await finish(athlete, (await start(athlete, W2D1, gpp(2, 1))).sessionId)
    expect(second.redo).toBeUndefined()
    expect(await doneSlots(athlete)).toEqual(['W1D1', 'W1D2', 'W2D1', 'W3D1'])
  })

  it("in week 3 with week 2's copy missed, Today means week 2's and starting it does week 2's", async () => {
    const athlete = await setup({ currentWeek: 3, done: ['W1D1', 'W1D2', 'W2D2'] })
    const { W2D1 } = athlete.ids.templates
    const today = await athlete.asAthlete.query(api.scheduleOverrides.getTodayWorkout, {})
    expect([today?._id, today?.slot]).toEqual([W2D1, gpp(2, 1)])
    await finish(athlete, (await start(athlete, W2D1, today!.slot!)).sessionId)
    expect(await doneSlots(athlete)).toEqual(['W1D1', 'W1D2', 'W2D1', 'W2D2'])
  })
})

describe('what the workout screen reads for one copy', () => {
  it('each copy has its own week, status and review', async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2', 'W2D1'] })
    const { W2D1 } = athlete.ids.templates
    expect((await preview(athlete, W2D1, gpp(2, 1)))?.scheduledWeek).toBe(2)
    expect((await preview(athlete, W2D1, gpp(3, 1)))?.scheduledWeek).toBe(3)
    expect((await preview(athlete, W2D1, gpp(3, 1)))?.slot).toEqual(gpp(3, 1))
    expect((await sessionOf(athlete, W2D1, gpp(2, 1)))?.status).toBe('completed')
    expect(await sessionOf(athlete, W2D1, gpp(3, 1))).toBeNull()
    expect(await reviewOf(athlete, W2D1, gpp(2, 1))).not.toBeNull()
    expect(await reviewOf(athlete, W2D1, gpp(3, 1))).toBeNull()
  })

  it("reviews each copy's own session once both are done", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2', 'W2D1'] })
    const { W2D1 } = athlete.ids.templates
    const first = await sessionOf(athlete, W2D1, gpp(2, 1))
    const { sessionId } = await start(athlete, W2D1, gpp(3, 1))
    await finish(athlete, sessionId)
    expect((await reviewOf(athlete, W2D1, gpp(2, 1)))?._id).toBe(first!._id)
    expect((await reviewOf(athlete, W2D1, gpp(3, 1)))?._id).toBe(sessionId)
    expect((await sessionOf(athlete, W2D1, gpp(2, 1)))?._id).toBe(first!._id)
    expect((await sessionOf(athlete, W2D1, gpp(3, 1)))?._id).toBe(sessionId)
  })

  it('a slot that no longer holds the workout reads as no copy, not as another one', async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2', 'W2D1'] })
    const { W2D1 } = athlete.ids.templates
    expect((await preview(athlete, W2D1, gpp(4, 1)))?.slot).toBeNull()
    expect(await sessionOf(athlete, W2D1, gpp(4, 1))).toBeNull()
    expect(await reviewOf(athlete, W2D1, gpp(4, 1))).toBeNull()
  })
})

describe('a redo is of the copy that was opened', () => {
  it("shows on the calendar as its own session, not as the workout's first week", async () => {
    const athlete = await setup({ currentWeek: 3, done: ['W1D1', 'W1D2', 'W2D1'] })
    const { W2D1 } = athlete.ids.templates
    const third = await start(athlete, W2D1, gpp(3, 1))
    await finish(athlete, third.sessionId)
    const redo = await start(athlete, W2D1, gpp(3, 1))
    await finish(athlete, redo.sessionId)
    // The redo was done the day after
    await athlete.t.run((ctx) => ctx.db.patch(redo.sessionId, { completedAt: Date.now() + DAY }))
    const calendar = await athlete.asAthlete.query(api.workoutCalendar.getFullProgramCalendar, {})
    const logged = Object.values(calendar!.calendarData)
      .flatMap((date) => date.workouts)
      .filter((w) => w.loggedOnly)
    expect(logged.map((w) => w.sessionId)).toEqual([redo.sessionId])
  })

  it("redoes week 2's while week 3's stays open, and shows it in week 2's review", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2', 'W2D1'] })
    const { W2D1 } = athlete.ids.templates
    const { sessionId } = await start(athlete, W2D1, gpp(2, 1))
    const session = await finish(athlete, sessionId)
    expect(session.redo).toBe(true)
    expect(await doneSlots(athlete)).toEqual(['W1D1', 'W1D2', 'W2D1'])
    expect((await reviewOf(athlete, W2D1, gpp(2, 1)))?._id).toBe(sessionId)
    expect(await sessionOf(athlete, W2D1, gpp(3, 1))).toBeNull()
  })

  it("redoes week 3's, done early, while week 2's stays open", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { W2D1 } = athlete.ids.templates
    await finish(athlete, (await start(athlete, W2D1, gpp(3, 1))).sessionId)
    const again = await start(athlete, W2D1, gpp(3, 1))
    expect((await finish(athlete, again.sessionId)).redo).toBe(true)
    expect(await doneSlots(athlete)).toEqual(['W1D1', 'W1D2', 'W3D1'])
    expect((await reviewOf(athlete, W2D1, gpp(3, 1)))?._id).toBe(again.sessionId)
    expect(await sessionOf(athlete, W2D1, gpp(2, 1))).toBeNull()
  })

  it("an installed build's redo, with no slot, keeps the copy Start gave it", async () => {
    // Week 3's copy is done first, then week 2's
    const athlete = await setup({ currentWeek: 3, done: ['W1D1', 'W1D2'] })
    const { W2D1 } = athlete.ids.templates
    const third = await start(athlete, W2D1, gpp(3, 1))
    await finish(athlete, third.sessionId)
    const second = await start(athlete, W2D1, gpp(2, 1))
    await finish(athlete, second.sessionId)

    const redo = await start(athlete, W2D1)
    expect(redo.slot).toEqual(gpp(3, 1))
    expect((await today(athlete))?.slot).toEqual(gpp(3, 1))
    expect((await finish(athlete, redo.sessionId)).redo).toBe(true)
    expect((await reviewOf(athlete, W2D1, gpp(3, 1)))?._id).toBe(redo.sessionId)
    expect((await reviewOf(athlete, W2D1, gpp(2, 1)))?._id).toBe(second.sessionId)
  })

  it('one saved before slots were kept reads as the same copy, open and finished', async () => {
    const athlete = await setup({ currentWeek: 3, done: ['W1D1', 'W1D2'] })
    const { W2D1 } = athlete.ids.templates
    await finish(athlete, (await start(athlete, W2D1, gpp(3, 1))).sessionId)
    await finish(athlete, (await start(athlete, W2D1, gpp(2, 1))).sessionId)
    const { sessionId } = await start(athlete, W2D1)
    await withoutSlot(athlete, sessionId)
    expect((await today(athlete))?.slot).toEqual(gpp(3, 1))
    await finish(athlete, sessionId)
    expect((await reviewOf(athlete, W2D1, gpp(3, 1)))?._id).toBe(sessionId)
    // And still once the athlete is in the next phases
    await moveOnTo(athlete, 'SPP', Date.now() + 1)
    expect((await reviewOf(athlete, W2D1, gpp(3, 1)))?._id).toBe(sessionId)
    await moveOnTo(athlete, 'SSP', Date.now() + 2)
    expect((await reviewOf(athlete, W2D1, gpp(3, 1)))?._id).toBe(sessionId)
  })

  it('one started in Build and still open in Train keeps the copy it had in Build', async () => {
    const athlete = await setup({ currentWeek: 3, done: ['W1D1', 'W1D2', 'W2D1', 'W2D2'] })
    const { W2D1 } = athlete.ids.templates
    await finish(athlete, (await start(athlete, W2D1, gpp(3, 1))).sessionId)
    const { sessionId } = await start(athlete, W2D1)
    await withoutSlot(athlete, sessionId)
    await moveOnTo(athlete, 'SPP', Date.now() + 1)
    expect((await today(athlete))?.slot).toEqual(gpp(3, 1))
    expect((await preview(athlete, W2D1))?.scheduledWeek).toBe(3)
    await finish(athlete, sessionId)
    expect((await reviewOf(athlete, W2D1, gpp(3, 1)))?._id).toBe(sessionId)
  })

  /** Both copies done in Build, then the Build workout again from Train. */
  async function redoneInTrain() {
    const athlete = await setup({ currentWeek: 3, done: ['W1D1', 'W1D2', 'W2D1', 'W2D2'] })
    const { W2D1 } = athlete.ids.templates
    const third = await start(athlete, W2D1, gpp(3, 1))
    await finish(athlete, third.sessionId)
    await moveOnTo(athlete, 'SPP', Date.now())
    const { sessionId } = await start(athlete, W2D1)
    await withoutSlot(athlete, sessionId)
    return { athlete, W2D1, third: third.sessionId, sessionId }
  }

  it("a Build redo started in Train with no slot is of the first copy, week 2's, while open", async () => {
    const { athlete, W2D1, third, sessionId } = await redoneInTrain()
    expect((await preview(athlete, W2D1))?.scheduledWeek).toBe(2)
    expect((await today(athlete))?.slot).toEqual(gpp(2, 1))
    expect((await sessionOf(athlete, W2D1, gpp(2, 1)))?._id).toBe(sessionId)
    expect((await sessionOf(athlete, W2D1, gpp(3, 1)))?._id).toBe(third)
    // Week 2's copy resumes it; week 3's is another one
    expect((await start(athlete, W2D1, gpp(2, 1))).sessionId).toBe(sessionId)
    await expect(start(athlete, W2D1, gpp(3, 1))).rejects.toThrow(PAUSED_SESSION_MESSAGE)
  })

  it("and week 2's once finished, in Train and in Sharpen", async () => {
    const { athlete, W2D1, third, sessionId } = await redoneInTrain()
    await finish(athlete, sessionId)
    const reviews = async () => [
      (await reviewOf(athlete, W2D1, gpp(2, 1)))?._id,
      (await reviewOf(athlete, W2D1, gpp(3, 1)))?._id,
    ]
    expect(await reviews()).toEqual([sessionId, third])
    await moveOnTo(athlete, 'SSP', Date.now() + 1)
    expect(await reviews()).toEqual([sessionId, third])
  })

  it('a redo saved with no slot is of the only copy done', async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2', 'W2D1'] })
    const { W2D1 } = athlete.ids.templates
    const { sessionId } = await start(athlete, W2D1)
    expect((await finish(athlete, sessionId)).redo).toBe(true)
    expect((await reviewOf(athlete, W2D1, gpp(2, 1)))?._id).toBe(sessionId)
    expect(await reviewOf(athlete, W2D1, gpp(3, 1))).toBeNull()
  })
})

describe('a start the slot does not allow writes nothing', () => {
  const refusal = async (athlete: Setup, templateId: Id<'program_templates'>, slot: Slot) => {
    const before = await written(athlete)
    const error = await start(athlete, templateId, slot).then(
      () => null,
      (caught: unknown) => String(caught)
    )
    expect(await written(athlete)).toEqual(before)
    return error
  }

  it('refuses a slot that holds another workout, or that is not in the program', async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { W2D1 } = athlete.ids.templates
    for (const slot of [gpp(3, 2), gpp(4, 1), gpp(9, 1), gpp(3, 0)]) {
      expect(await refusal(athlete, W2D1, slot)).toContain(SLOT_MOVED_MESSAGE)
    }
  })

  it("refuses a day the catalog has but the athlete's program doesn't", async () => {
    // Two workouts a week, from a catalog with a third day
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'], catalogDays: 3 })
    const { W2D3 } = athlete.ids.templates
    expect(await refusal(athlete, W2D3, gpp(3, 3))).toContain(SLOT_MOVED_MESSAGE)
    expect((await preview(athlete, W2D3, gpp(3, 3)))?.slot).toBeNull()
    await expect(
      athlete.asAthlete.mutation(api.scheduleOverrides.setTodayFocus, {
        templateId: W2D3,
        slot: gpp(3, 3),
      })
    ).rejects.toThrow(SLOT_MOVED_MESSAGE)
  })

  it("trusts only the athlete's own intake for their days a week", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'], catalogDays: 3 })
    const { W2D3 } = athlete.ids.templates
    await linkThreeDayIntake(athlete, "another's")
    expect(await refusal(athlete, W2D3, gpp(3, 3))).toContain(SLOT_MOVED_MESSAGE)
    expect((await preview(athlete, W2D3, gpp(3, 3)))?.slot).toBeNull()
    // Their own three-day intake makes it one of their days
    await linkThreeDayIntake(athlete, 'own')
    expect((await preview(athlete, W2D3, gpp(3, 3)))?.slot).toEqual(gpp(3, 3))
  })

  it('Today never names a day outside the program, so what it offers still starts', async () => {
    const athlete = await setup({
      currentWeek: 2,
      done: ['W1D1', 'W1D2', 'W2D1', 'W2D2'],
      catalogDays: 3,
    })
    // Week 2's two workouts are done and week 3's are not due yet
    expect(await today(athlete, true)).toBeNull()
    await athlete.asAthlete.mutation(api.scheduleOverrides.setTodayFocus, {
      templateId: athlete.ids.templates.W2D3,
    })
    const offered = (await today(athlete, true))!
    expect([offered._id, offered.slot]).toEqual([athlete.ids.templates.W2D3, null])
    const { sessionId } = await start(athlete, offered._id)
    expect((await today(athlete, true))?.slot).toBeNull()
    expect((await start(athlete, offered._id)).sessionId).toBe(sessionId)
  })

  it("refuses a slot the athlete's own swap gave to another workout", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { W2D1, W2D2 } = athlete.ids.templates
    await swap(athlete, [
      { ...gpp(3, 1), templateId: W2D2 },
      { ...gpp(3, 2), templateId: W2D1 },
    ])
    expect(await refusal(athlete, W2D1, gpp(3, 1))).toContain(SLOT_MOVED_MESSAGE)
    await finish(athlete, (await start(athlete, W2D1, gpp(3, 2))).sessionId)
    expect(await doneSlots(athlete)).toEqual(['W1D1', 'W1D2', 'W3D2'])
  })

  it('refuses a slot in a locked phase, whatever workout is named', async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { templates } = athlete.ids
    const locked: Slot = { phase: 'SPP', week: 1, day: 1 }
    for (const id of [templates['SPP W1D1'], templates.W2D1]) {
      expect(await refusal(athlete, id, locked)).toContain(PHASE_LOCKED_MESSAGE)
    }
  })
})

describe("another athlete's session linked to this program by mistake", () => {
  /** Athlete B's finished session of the workout, saved with athlete A's program. */
  const linkAnothers = (
    { t, ids }: Setup,
    templateId: Id<'program_templates'>,
    saved: { slotKey?: string; redo?: boolean } = {}
  ) =>
    t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {
        email: 'b@example.com',
        name: 'B',
        clerkId: 'clerk_b',
        role: 'client',
        createdAt: Date.now(),
      })
      return await ctx.db.insert('gpp_workout_sessions', {
        userId,
        templateId,
        userProgramId: ids.programId,
        startedAt: Date.now(),
        completedAt: Date.now() + 1,
        status: 'completed',
        redo: saved.redo,
        templateSnapshot: { name: 'B', phase: 'GPP', week: 2, day: 1, workoutDate: Date.now() },
        scalingSnapshot: {
          categoryId: 2,
          yearsOfExperience: 2,
          phase: 'GPP',
          ageGroup: '18-35',
          slotKey: saved.slotKey,
        },
        exercises: [
          {
            exerciseId: ids.exerciseId,
            completed: true,
            skipped: false,
            sets: [{ completed: true, skipped: false, repsCompleted: 99 }],
          },
        ],
      })
    })
  const idsRead = async (athlete: Setup, slot?: Slot) => {
    const { W2D1 } = athlete.ids.templates
    return [(await sessionOf(athlete, W2D1, slot))?._id, (await reviewOf(athlete, W2D1, slot))?._id]
  }

  it.each([
    ['with its slot', { slotKey: 'GPP-2-1' }],
    ['without one', {}],
  ])('fills no slot of theirs, saved %s, when they have none', async (_saved, saved) => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'], trainsToday: true })
    const { W2D1 } = athlete.ids.templates
    await linkAnothers(athlete, W2D1, saved)
    expect(await idsRead(athlete, gpp(2, 1))).toEqual([undefined, undefined])
    expect(await idsRead(athlete)).toEqual([undefined, undefined])
    expect(await doneSlots(athlete)).toEqual(['W1D1', 'W1D2'])
    expect((await today(athlete, true))?.slot).toEqual(gpp(2, 1))
    // So their own start is new work, not a redo of B's
    const own = await finish(athlete, (await start(athlete, W2D1, gpp(2, 1))).sessionId)
    expect(own.redo).toBeUndefined()
    expect(await idsRead(athlete, gpp(2, 1))).toEqual([own._id, own._id])
  })

  it.each([
    ['the same slot', { slotKey: 'GPP-2-1' }],
    ['a redo of it', { slotKey: 'GPP-2-1', redo: true }],
    ['no slot', {}],
  ])('never replaces their own session, saved with %s', async (_saved, saved) => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { W2D1 } = athlete.ids.templates
    const { sessionId } = await start(athlete, W2D1, gpp(2, 1))
    await finish(athlete, sessionId)
    await linkAnothers(athlete, W2D1, saved)
    expect(await idsRead(athlete, gpp(2, 1))).toEqual([sessionId, sessionId])
    expect(await idsRead(athlete)).toEqual([sessionId, sessionId])
    expect(await idsRead(athlete, gpp(3, 1))).toEqual([undefined, undefined])
    expect(await doneSlots(athlete)).toEqual(['W1D1', 'W1D2', 'W2D1'])
    // Nor shows as a workout they logged, with a review to open
    const calendar = await athlete.asAthlete.query(api.workoutCalendar.getFullProgramCalendar, {})
    const logged = Object.values(calendar!.calendarData).flatMap((date) => date.workouts)
    expect(logged.filter((w) => w.loggedOnly)).toEqual([])
  })
})

describe('an open session belongs to one copy', () => {
  it("an old link to a slot the workout left doesn't show or resume another week's", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { W2D1, W2D2 } = athlete.ids.templates
    await swap(athlete, [
      { ...gpp(3, 1), templateId: W2D2 },
      { ...gpp(3, 2), templateId: W2D1 },
    ])
    const { sessionId } = await start(athlete, W2D1, gpp(2, 1))
    // The link opened before the swap still says week 3, day 1
    expect(await sessionOf(athlete, W2D1, gpp(3, 1))).toBeNull()
    expect((await preview(athlete, W2D1, gpp(3, 1)))?.slot).toBeNull()
    const before = await written(athlete)
    await expect(start(athlete, W2D1, gpp(3, 1))).rejects.toThrow(SLOT_MOVED_MESSAGE)
    expect(await written(athlete)).toEqual(before)
    // Week 2's own link still resumes it
    expect((await start(athlete, W2D1, gpp(2, 1))).sessionId).toBe(sessionId)
  })

  it("week 3's copy doesn't show, resume or replace week 2's paused session", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { W2D1 } = athlete.ids.templates
    const { sessionId } = await start(athlete, W2D1, gpp(2, 1))
    expect((await sessionOf(athlete, W2D1, gpp(2, 1)))?.status).toBe('in_progress')
    expect(await sessionOf(athlete, W2D1, gpp(3, 1))).toBeNull()
    expect((await preview(athlete, W2D1, gpp(3, 1)))?.scheduledWeek).toBe(3)

    const before = await written(athlete)
    await expect(start(athlete, W2D1, gpp(3, 1))).rejects.toThrow(PAUSED_SESSION_MESSAGE)
    expect(await written(athlete)).toEqual(before)

    const resumed = await start(athlete, W2D1, gpp(2, 1))
    expect([resumed.sessionId, resumed.isExisting]).toEqual([sessionId, true])
    await finish(athlete, sessionId)
    expect(await doneSlots(athlete)).toEqual(['W1D1', 'W1D2', 'W2D1'])
  })

  it("week 2's copy doesn't resume week 3's, and Today names week 3's while it is open", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { W2D1 } = athlete.ids.templates
    const { sessionId } = await start(athlete, W2D1, gpp(3, 1))
    await expect(start(athlete, W2D1, gpp(2, 1))).rejects.toThrow(PAUSED_SESSION_MESSAGE)
    const today = await athlete.asAthlete.query(api.scheduleOverrides.getTodayWorkout, {})
    expect(today?.slot).toEqual(gpp(3, 1))
    // An installed build names no slot: it resumes whichever copy is open
    expect((await start(athlete, W2D1)).sessionId).toBe(sessionId)
  })

  it("a session discarded in one copy isn't the other's, and its order stays with its own", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { W2D1 } = athlete.ids.templates
    const { sessionId } = await start(athlete, W2D1, gpp(3, 1))
    await athlete.asAthlete.mutation(api.gppWorkoutSessions.abandonSession, { sessionId })
    expect((await sessionOf(athlete, W2D1, gpp(3, 1)))?.status).toBe('abandoned')
    expect(await sessionOf(athlete, W2D1, gpp(2, 1))).toBeNull()
  })

  it("a discarded copy keeps its order after the other copy's workout is finished", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { W2D1 } = athlete.ids.templates
    await athlete.t.run(async (ctx) => {
      const { exercises } = (await ctx.db.get(W2D1))!
      await ctx.db.patch(W2D1, { exercises: [...exercises, { ...exercises[0], orderIndex: 1 }] })
    })
    const { sessionId } = await start(athlete, W2D1, gpp(3, 1))
    await athlete.asAthlete.mutation(api.gppWorkoutSessions.abandonSession, {
      sessionId,
      exerciseOrder: [1, 0],
    })
    await finish(athlete, (await start(athlete, W2D1, gpp(2, 1))).sessionId)
    expect(await sessionOf(athlete, W2D1, gpp(3, 1))).toMatchObject({
      _id: sessionId,
      status: 'abandoned',
      exerciseOrder: [1, 0],
    })
    expect((await sessionOf(athlete, W2D1, gpp(2, 1)))?.status).toBe('completed')
  })
})

describe('starting a later copy on a training day', () => {
  it("lands in today's slot at the sets the preview showed, and leaves the other copy open", async () => {
    // Today is week 1, day 1: the start moves week 3's copy to week 1's lighter sets
    const athlete = await setup({ currentWeek: 1, done: [], trainsToday: true })
    const { W2D1 } = athlete.ids.templates
    const shown = (await preview(athlete, W2D1, gpp(3, 1)))!
    expect(shown.scheduledWeek).toBe(3)

    const started = await start(athlete, W2D1, gpp(3, 1))
    expect([started.cascadeApplied, started.slot]).toEqual([true, gpp(1, 1)])
    const session = await finish(athlete, started.sessionId)
    expect(session.exercises.map((row) => row.sets.length)).toEqual(
      shown.exercises.map((row) => row.scaledSets)
    )
    expect(session.scalingSnapshot).toMatchObject({ slotKey: 'GPP-1-1', templateWeek: 1 })
    expect(await doneSlots(athlete)).toEqual(['W1D1'])
    // Week 2's copy moved down one slot with the rest, and is still to do
    expect(await sessionOf(athlete, W2D1, gpp(2, 2))).toBeNull()
    expect((await preview(athlete, W2D1, gpp(2, 2)))?.slot).toEqual(gpp(2, 2))
  })

  it('stays in its own slot when a workout in between was moved to another date', async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'], trainsToday: true })
    const { W2D1 } = athlete.ids.templates
    await athlete.t.run((ctx) =>
      ctx.db.insert('user_schedule_overrides', {
        userId: athlete.ids.userId,
        userProgramId: athlete.ids.programId,
        slotOverrides: [],
        dateOverrides: [
          {
            ...gpp(2, 2),
            dateISO: new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10),
          },
        ],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
    )
    const started = await start(athlete, W2D1, gpp(3, 1))
    expect([started.cascadeApplied, started.slot]).toEqual([false, gpp(3, 1)])
    await finish(athlete, started.sessionId)
    expect(await doneSlots(athlete)).toEqual(['W1D1', 'W1D2', 'W3D1'])
  })

  it("shifts the days of the athlete's own intake only", async () => {
    const shifts = async (whose: 'own' | "another's") => {
      const athlete = await setup({
        currentWeek: 2,
        done: ['W1D1', 'W1D2'],
        trainsToday: true,
        catalogDays: 3,
      })
      await linkThreeDayIntake(athlete, whose)
      await start(athlete, athlete.ids.templates.W2D2)
      return (await written(athlete)).overrides.length
    }
    expect([await shifts('own'), await shifts("another's")]).toEqual([1, 0])
  })

  it('a redo of a copy done ahead moves nothing', async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { W2D1 } = athlete.ids.templates
    await finish(athlete, (await start(athlete, W2D1, gpp(3, 1))).sessionId)
    const again = await start(athlete, W2D1, gpp(3, 1))
    expect([again.cascadeApplied, again.slot]).toEqual([false, gpp(3, 1)])
  })
})

describe("Today's focus", () => {
  const focus = ({ asAthlete }: Setup, templateId: Id<'program_templates'>, slot?: Slot) =>
    asAthlete.mutation(api.scheduleOverrides.setTodayFocus, { templateId, ...(slot && { slot }) })
  const savedFocus = async (athlete: Setup) =>
    (await written(athlete)).overrides[0]?.todayFocusTemplateId

  it("takes the copy Today would show, and saves nothing for another week's", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { W2D1 } = athlete.ids.templates
    await focus(athlete, W2D1, gpp(3, 1))
    expect(await savedFocus(athlete)).toBeUndefined()
    await focus(athlete, W2D1, gpp(2, 1))
    expect(await savedFocus(athlete)).toBe(W2D1)
  })

  it("doesn't refuse week 3's copy because week 2's is done, as it does with no slot", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2', 'W2D1'] })
    const { W2D1 } = athlete.ids.templates
    await expect(focus(athlete, W2D1)).rejects.toThrow('Cannot set completed workout')
    await expect(focus(athlete, W2D1, gpp(2, 1))).rejects.toThrow('Cannot set completed workout')
    expect(await focus(athlete, W2D1, gpp(3, 1))).toMatchObject({ success: true })
    expect(await savedFocus(athlete)).toBeUndefined()
  })

  it('refuses a slot that holds another workout', async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    await expect(focus(athlete, athlete.ids.templates.W2D1, gpp(3, 2))).rejects.toThrow(
      SLOT_MOVED_MESSAGE
    )
  })
})

describe('an installed build, which names no slot', () => {
  it('sees on Today the sets its own Start gives, as before slots', async () => {
    // Week 4, with week 2's copy of W2D1 still open and week 3's swapped into week 4
    const athlete = await setup({ currentWeek: 4, done: ['W1D1', 'W1D2', 'W2D2'] })
    const { W2D1, W3D1 } = athlete.ids.templates
    await swap(athlete, [
      { ...gpp(3, 1), templateId: W3D1 },
      { ...gpp(4, 1), templateId: W2D1 },
    ])
    // Moved onto today, so Today means week 4's copy
    await athlete.t.run(async (ctx) => {
      const saved = (await ctx.db.query('user_schedule_overrides').first())!
      const dateOverrides = [{ ...gpp(4, 1), dateISO: isoDate(new Date()) }]
      await ctx.db.patch(saved._id, { dateOverrides })
    })
    // Week 2's sets with no slot named, as on main
    const old = (await today(athlete))!
    expect([old._id, setsOf(old)]).toEqual([W2D1, [5]])
    expect(setsOf(await preview(athlete, W2D1))).toEqual([5])
    // Week 4's for the slot the app names
    const app = (await today(athlete, true))!
    expect([app._id, app.slot, setsOf(app)]).toEqual([W2D1, gpp(4, 1), [6]])
    expect(setsOf(await preview(athlete, W2D1, gpp(4, 1)))).toEqual([6])
    expect(old.estimatedDurationMinutes).toBeLessThan(app.estimatedDurationMinutes)

    const started = await finish(athlete, (await start(athlete, W2D1)).sessionId)
    expect(started.exercises.map((row) => row.sets.length)).toEqual(setsOf(old))
  })

  it('still starts and finishes the earliest open copy', async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { W2D1 } = athlete.ids.templates
    await finish(athlete, (await start(athlete, W2D1)).sessionId)
    expect(await doneSlots(athlete)).toEqual(['W1D1', 'W1D2', 'W2D1'])
  })

  it('still gets a redo while this week is done, and new work once week 3 arrives', async () => {
    const week2 = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2', 'W2D1'] })
    const redo = await finish(week2, (await start(week2, week2.ids.templates.W2D1)).sessionId)
    expect(redo.redo).toBe(true)
    expect(redo.scalingSnapshot?.slotKey).toBe('GPP-2-1')

    const week3 = await setup({ currentWeek: 3, done: ['W1D1', 'W1D2', 'W2D1', 'W2D2'] })
    await finish(week3, (await start(week3, week3.ids.templates.W2D1)).sessionId)
    expect(await doneSlots(week3)).toEqual(['W1D1', 'W1D2', 'W2D1', 'W2D2', 'W3D1'])
  })
})
