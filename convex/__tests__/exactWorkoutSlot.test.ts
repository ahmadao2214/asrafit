/**
 * The exact workout (docs/training-calendar/SPEC.md, "The exact workout"): a
 * 5-week phase runs the week-2 workouts in weeks 2 and 3. Opening one week's
 * copy must show, start and finish that copy, not the earliest open one.
 */
import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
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
 * shifts nothing. `done` names the slots finished so far.
 */
async function setup(options: { currentWeek: number; done: string[]; trainsToday?: boolean }) {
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
        for (let day = 1; day <= 2; day++) {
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

  it("in week 3 with week 2's copy missed, Today means week 3's and starting it does week 3's", async () => {
    const athlete = await setup({ currentWeek: 3, done: ['W1D1', 'W1D2', 'W2D2'] })
    const { W2D1 } = athlete.ids.templates
    const today = await athlete.asAthlete.query(api.scheduleOverrides.getTodayWorkout, {})
    expect([today?._id, today?.slot]).toEqual([W2D1, gpp(3, 1)])
    await finish(athlete, (await start(athlete, W2D1, today!.slot!)).sessionId)
    expect(await doneSlots(athlete)).toEqual(['W1D1', 'W1D2', 'W2D2', 'W3D1'])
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

  it('a slot that no longer holds the workout reads as if none was named', async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2', 'W2D1'] })
    const { W2D1 } = athlete.ids.templates
    expect(await preview(athlete, W2D1, gpp(4, 1))).toEqual(await preview(athlete, W2D1))
    expect(await sessionOf(athlete, W2D1, gpp(4, 1))).toEqual(await sessionOf(athlete, W2D1))
    expect(await reviewOf(athlete, W2D1, gpp(4, 1))).toEqual(await reviewOf(athlete, W2D1))
  })
})

describe('a redo is of the copy that was opened', () => {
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

  it('a redo saved by an installed build, with no slot, is of the copy finished last', async () => {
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

  it("refuses a slot the athlete's own swap gave to another workout", async () => {
    const athlete = await setup({ currentWeek: 2, done: ['W1D1', 'W1D2'] })
    const { W2D1, W2D2 } = athlete.ids.templates
    await athlete.t.run((ctx) =>
      ctx.db.insert('user_schedule_overrides', {
        userId: athlete.ids.userId,
        userProgramId: athlete.ids.programId,
        slotOverrides: [
          { ...gpp(3, 1), templateId: W2D2 },
          { ...gpp(3, 2), templateId: W2D1 },
        ],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
    )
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

describe('an open session belongs to one copy', () => {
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
    // As before, a Redo with no slot saves none
    expect(redo.scalingSnapshot?.slotKey).toBeUndefined()

    const week3 = await setup({ currentWeek: 3, done: ['W1D1', 'W1D2', 'W2D1', 'W2D2'] })
    await finish(week3, (await start(week3, week3.ids.templates.W2D1)).sessionId)
    expect(await doneSlots(week3)).toEqual(['W1D1', 'W1D2', 'W2D1', 'W2D2', 'W3D1'])
  })
})
