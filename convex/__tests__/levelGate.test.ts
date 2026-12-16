import { convexTest } from 'convex-test'
import { ConvexError } from 'convex/values'
import schema from '../schema'
import { api } from '../_generated/api'
import type { Id } from '../_generated/dataModel'
import { convexModules } from '../../jest/convexModules'
import { ABOVE_LEVEL_MESSAGE, isAboveLevel } from '../programShape'
import { loadProgramCompletion } from '../programCompletion'
import { applyWorkoutSwap, resolveSlotPair } from '../scheduleOverrides'
import { startErrorMessage } from '../../lib/startWorkout'

const modules = convexModules()
const LEVELS = ['Novice', 'Moderate', 'Advanced'] as const
type Level = (typeof LEVELS)[number]

/** A Moderate athlete in a 1-week GPP, with a 3-workout GPP week at every level. */
async function setup() {
  const t = convexTest(schema, modules)
  const ids = await t.run(async (ctx) => {
    const now = Date.now()
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const exerciseId = await ctx.db.insert('exercises', {
      name: 'Goblet Squat',
      slug: 'goblet_squat',
      tags: ['squat'],
    })
    const workouts = {} as Record<Level, Id<'program_templates'>[]>
    for (const skillLevel of LEVELS) {
      workouts[skillLevel] = []
      for (const day of [1, 2, 3]) {
        workouts[skillLevel].push(
          await ctx.db.insert('program_templates', {
            gppCategoryId: 2,
            phase: 'GPP',
            skillLevel,
            week: 1,
            day,
            name: `${skillLevel} day ${day}`,
            estimatedDurationMinutes: 40,
            exercises: [
              {
                exerciseId,
                sets: 3,
                reps: '10',
                restSeconds: 60,
                orderIndex: 0,
                section: 'main' as const,
              },
            ],
          })
        )
      }
    }
    const userId = await ctx.db.insert('users', {
      email: 'athlete0@example.com',
      name: 'Athlete 0',
      clerkId: 'clerk_0',
      role: 'client',
      createdAt: now,
      intakeCompletedAt: now,
    })
    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId,
      sportId,
      yearsOfExperience: 1,
      preferredTrainingDaysPerWeek: 3,
      assignedGppCategoryId: 2,
      assignedSkillLevel: 'Moderate',
      intakeType: 'initial',
      completedAt: now,
    })
    const programId = await ctx.db.insert('user_programs', {
      userId,
      intakeResponseId,
      gppCategoryId: 2,
      skillLevel: 'Moderate',
      currentPhase: 'GPP',
      currentWeek: 1,
      currentDay: 1,
      weeksPerPhase: 1,
      phaseStartDate: now,
      createdAt: now,
      updatedAt: now,
    })
    return { userId, programId, workouts }
  })

  /** Save overrides as an earlier level left them. */
  const saveOverrides = (input: {
    focus?: Id<'program_templates'>
    day1?: Id<'program_templates'>
  }) =>
    t.run(async (ctx) => {
      const now = Date.now()
      await ctx.db.insert('user_schedule_overrides', {
        userId: ids.userId,
        userProgramId: ids.programId,
        ...(input.focus ? { todayFocusTemplateId: input.focus, todayFocusSetAt: now } : {}),
        slotOverrides: input.day1
          ? [{ phase: 'GPP', week: 1, day: 1, templateId: input.day1 }]
          : [],
        createdAt: now,
        updatedAt: now,
      })
    })

  const addSession = (templateId: Id<'program_templates'>, status: 'in_progress' | 'completed') =>
    t.run(async (ctx) => {
      const now = Date.now()
      return ctx.db.insert('gpp_workout_sessions', {
        userId: ids.userId,
        templateId,
        userProgramId: ids.programId,
        startedAt: now,
        ...(status === 'completed' ? { completedAt: now } : {}),
        status,
        templateSnapshot: { name: 'Workout', phase: 'GPP', week: 1, day: 1, workoutDate: now },
        exercises: [],
      })
    })

  const asMe = t.withIdentity({ subject: 'clerk_0', email: 'athlete0@example.com' })
  const start = (templateId: Id<'program_templates'>) =>
    asMe.mutation(api.gppWorkoutSessions.startSession, { templateId, skipCascade: true })
  return { t, ids, asMe, start, saveOverrides, addSession }
}

describe('a workout above the athlete’s level', () => {
  it('is one from a harder plan, not an easier one', () => {
    const above = LEVELS.flatMap((program) =>
      LEVELS.filter((template) =>
        isAboveLevel({ skillLevel: program }, { skillLevel: template })
      ).map((template) => `${program} < ${template}`)
    )
    expect(above).toEqual(['Novice < Moderate', 'Novice < Advanced', 'Moderate < Advanced'])
  })

  it('cannot be started, and nothing is saved', async () => {
    const { t, ids, start } = await setup()
    await expect(start(ids.workouts.Advanced[0])).rejects.toThrow(ABOVE_LEVEL_MESSAGE)
    const sessions = await t.run((ctx) => ctx.db.query('gpp_workout_sessions').collect())
    expect(sessions).toEqual([])
  })

  it('can still be finished if it was already open', async () => {
    const { ids, start, addSession } = await setup()
    await addSession(ids.workouts.Advanced[0], 'in_progress')
    expect((await start(ids.workouts.Advanced[0])).isExisting).toBe(true)
  })

  it('cannot become today’s focus', async () => {
    const { ids, asMe } = await setup()
    await expect(
      asMe.mutation(api.scheduleOverrides.setTodayFocus, { templateId: ids.workouts.Advanced[0] })
    ).rejects.toThrow(ABOVE_LEVEL_MESSAGE)
  })

  it('tells the athlete why', () => {
    // What a production app receives: the text hidden, the data kept
    const refused = new ConvexError(ABOVE_LEVEL_MESSAGE)
    refused.message = '[CONVEX M(gppWorkoutSessions:startSession)] Server Error'
    expect(startErrorMessage(refused)).toBe(ABOVE_LEVEL_MESSAGE)
  })

  it('leaves the athlete’s own and easier workouts open', async () => {
    for (const level of ['Moderate', 'Novice'] as const) {
      const { ids, start } = await setup()
      expect((await start(ids.workouts[level][0])).isExisting).toBe(false)
    }
  })
})

describe('overrides saved at another level', () => {
  it('Today skips a focus above the level', async () => {
    const { ids, asMe, saveOverrides } = await setup()
    await saveOverrides({ focus: ids.workouts.Advanced[1] })
    const today = await asMe.query(api.scheduleOverrides.getTodayWorkout, {})
    expect(today?._id).toBe(ids.workouts.Moderate[0])
  })

  /** The GPP week's workouts, as each screen that reads the schedule has them. */
  async function weekInEveryView({ t, ids, asMe }: Awaited<ReturnType<typeof setup>>) {
    const week = await asMe.query(api.scheduleOverrides.getWeekSchedule, { phase: 'GPP', week: 1 })
    const overview = await asMe.query(api.scheduleOverrides.getPhaseOverviewWithOverrides, {
      phase: 'GPP',
    })
    const calendar = await asMe.query(api.workoutCalendar.getFullProgramCalendar, {})
    const onCalendar = Object.values(calendar?.calendarData ?? {})
      .flatMap((day) => day.workouts)
      .filter((w) => w.phase === 'GPP')
      .sort((x, y) => x.day - y.day)
    const slots = [1, 2, 3].map((day) => ({ phase: 'GPP' as const, week: 1, day }))
    const resolved = await t.run(async (ctx) => {
      const program = (await ctx.db.get(ids.programId))!
      const completion = await loadProgramCompletion(ctx, program)
      const swap = await Promise.all(slots.map((s) => resolveSlotPair(ctx, program, s, s)))
      return {
        completion: slots.map((s) => completion.templateAt(s) ?? null),
        swap: swap.map((pair) => pair.templateA?._id ?? null),
        done: slots.map((s) => completion.isSlotDone(s)),
      }
    })
    return {
      views: [
        week?.map((w) => w._id),
        overview?.[0].workouts.map((w) => w._id),
        onCalendar.map((w) => w.templateId),
        resolved.completion,
        resolved.swap,
      ].map((view) => view?.map(String)),
      done: resolved.done,
      doneOnCalendar: onCalendar.map((w) => w.isCompleted),
    }
  }

  it.each(['Advanced', 'Novice'] as const)(
    'every view shows the slot’s own workout, not the %s one saved there',
    async (level) => {
      const s = await setup()
      await s.saveOverrides({ day1: s.ids.workouts[level][0] })
      const own = s.ids.workouts.Moderate.map(String)
      expect((await weekInEveryView(s)).views).toEqual([own, own, own, own, own])
      const today = await s.asMe.query(api.scheduleOverrides.getTodayWorkout, {})
      expect([today?._id, today?._isSlotOverride]).toEqual([s.ids.workouts.Moderate[0], false])
    }
  )

  it('a deleted workout’s slot shows its own workout in every view too', async () => {
    const s = await setup()
    await s.saveOverrides({ day1: s.ids.workouts.Advanced[0] })
    await s.t.run((ctx) => ctx.db.delete(s.ids.workouts.Advanced[0]))
    const own = s.ids.workouts.Moderate.map(String)
    expect((await weekInEveryView(s)).views).toEqual([own, own, own, own, own])
  })

  it.each(['Advanced', 'Novice'] as const)(
    'a slot already done with the %s workout stays done, and doing it again is a Redo',
    async (level) => {
      const s = await setup()
      await s.saveOverrides({ day1: s.ids.workouts[level][0] })
      await s.addSession(s.ids.workouts[level][0], 'completed')
      const own = s.ids.workouts.Moderate.map(String)
      const week = await weekInEveryView(s)
      expect(week.views).toEqual([own, own, own, own, own])
      expect([week.done, week.doneOnCalendar]).toEqual([
        [true, false, false],
        [true, false, false],
      ])
      const { sessionId } = await s.start(s.ids.workouts.Moderate[0])
      expect((await s.t.run((ctx) => ctx.db.get(sessionId)))?.redo).toBe(true)
    }
  )

  it('with the whole week done, Today shows the slot’s own workout', async () => {
    const { ids, asMe, saveOverrides, addSession } = await setup()
    await saveOverrides({ day1: ids.workouts.Advanced[0] })
    await addSession(ids.workouts.Advanced[0], 'completed')
    await addSession(ids.workouts.Moderate[1], 'completed')
    await addSession(ids.workouts.Moderate[2], 'completed')
    const today = await asMe.query(api.scheduleOverrides.getTodayWorkout, {})
    expect(today?._id).toBe(ids.workouts.Moderate[0])
  })

  it('a slot done that way leaves later sessions to the slots they belong to', async () => {
    const { t, ids, addSession } = await setup()
    // An 8-week phase repeats the week 2 workouts in weeks 2, 3 and 4
    await t.run(async (ctx) => {
      const now = Date.now()
      await ctx.db.patch(ids.programId, { weeksPerPhase: 8 })
      await ctx.db.patch(ids.workouts.Moderate[0], { week: 2 })
      await ctx.db.insert('user_schedule_overrides', {
        userId: ids.userId,
        userProgramId: ids.programId,
        slotOverrides: [{ phase: 'GPP', week: 2, day: 1, templateId: ids.workouts.Advanced[0] }],
        createdAt: now,
        updatedAt: now,
      })
    })
    await addSession(ids.workouts.Advanced[0], 'completed')
    await addSession(ids.workouts.Moderate[0], 'completed')
    const done = await t.run(async (ctx) => {
      const completion = await loadProgramCompletion(ctx, (await ctx.db.get(ids.programId))!)
      return [2, 3, 4].map((week) => completion.isSlotDone({ phase: 'GPP', week, day: 1 }))
    })
    expect(done).toEqual([true, true, false])
  })

  it('doing that workout marks the slot done, so Today moves on', async () => {
    const { ids, asMe, saveOverrides, addSession } = await setup()
    await saveOverrides({ day1: ids.workouts.Advanced[0] })
    await addSession(ids.workouts.Moderate[0], 'completed')
    const today = await asMe.query(api.scheduleOverrides.getTodayWorkout, {})
    expect(today?._id).toBe(ids.workouts.Moderate[1])
  })

  it('a swap trades the slot’s own workout, not the harder one', async () => {
    const { t, ids, saveOverrides } = await setup()
    await saveOverrides({ day1: ids.workouts.Advanced[0] })
    await t.run(async (ctx) => {
      const user = (await ctx.db.get(ids.userId))!
      const program = (await ctx.db.get(ids.programId))!
      await applyWorkoutSwap(
        ctx,
        user,
        program,
        { phase: 'GPP', week: 1, day: 1 },
        { phase: 'GPP', week: 1, day: 2 }
      )
    })
    const saved = await t.run((ctx) => ctx.db.query('user_schedule_overrides').first())
    expect(saved?.slotOverrides.map((o) => [o.day, o.templateId])).toEqual([
      [1, ids.workouts.Moderate[1]],
      [2, ids.workouts.Moderate[0]],
    ])
  })

  it.each(['Advanced', 'Novice'] as const)(
    'starting a later workout shifts the slot’s own workout, not the %s one',
    async (level) => {
      const { t, ids, asMe, saveOverrides } = await setup()
      // Training every day puts day 1 on today, so day 3 is a later workout
      await t.run(async (ctx) => {
        const program = (await ctx.db.get(ids.programId))!
        await ctx.db.patch(program.intakeResponseId, {
          selectedTrainingDays: [0, 1, 2, 3, 4, 5, 6],
        })
      })
      await saveOverrides({ day1: ids.workouts[level][0] })
      const started = await asMe.mutation(api.gppWorkoutSessions.startSession, {
        templateId: ids.workouts.Moderate[2],
      })
      expect(started.cascadeApplied).toBe(true)
      const saved = await t.run((ctx) => ctx.db.query('user_schedule_overrides').first())
      expect(saved?.slotOverrides.map((o) => [o.day, o.templateId])).toEqual([
        [1, ids.workouts.Moderate[2]],
        [2, ids.workouts.Moderate[0]],
        [3, ids.workouts.Moderate[1]],
      ])
    }
  )
})
