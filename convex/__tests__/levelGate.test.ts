import { convexTest } from 'convex-test'
import { ConvexError } from 'convex/values'
import schema from '../schema'
import { api, internal } from '../_generated/api'
import type { Id } from '../_generated/dataModel'
import { ALLOWED } from '../../jest/chatHandsFixture'
import { convexModules } from '../../jest/convexModules'
import { isoDate } from '../athleteClock'
import { ABOVE_LEVEL_MESSAGE, isAboveLevel } from '../programShape'
import { loadProgramCompletion } from '../programCompletion'
import { startErrorMessage } from '../../lib/startWorkout'

const modules = convexModules()
const LEVELS = ['Novice', 'Moderate', 'Advanced'] as const
type Level = (typeof LEVELS)[number]
/** A date by which all three workouts are due. */
const allDue = () => isoDate(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000))
type Picks = { focus?: Id<'program_templates'>; day1?: Id<'program_templates'> }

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
      assistantAccess: ALLOWED,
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
      weeksPerPhase: 1,
      phaseStartDate: now,
      createdAt: now,
      updatedAt: now,
    })
    return { userId, programId, sportId, workouts }
  })

  /** Save overrides as an earlier level left them. */
  const saveOverrides = (input: Picks) =>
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
  const finish = async (sessionId: Id<'gpp_workout_sessions'>) => {
    const session = (await t.run((ctx) => ctx.db.get(sessionId)))!
    await asMe.mutation(api.gppWorkoutSessions.completeSession, {
      sessionId,
      exercises: session.exercises.map((record) => ({
        ...record,
        completed: true,
        sets: record.sets.map(() => ({ completed: true, skipped: false, repsCompleted: 8 })),
      })),
    })
  }
  return { t, ids, asMe, start, finish, saveOverrides, addSession }
}

/** How a call was refused: production only shows the app a ConvexError's data. */
const refusal = (call: Promise<unknown>) =>
  call.then(
    () => 'allowed',
    (error: unknown) => ({
      isConvexError: error instanceof ConvexError,
      text: String(error),
    })
  )
const refused = { isConvexError: true, text: expect.stringContaining(ABOVE_LEVEL_MESSAGE) }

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
    expect(await refusal(start(ids.workouts.Advanced[0]))).toEqual(refused)
    const sessions = await t.run((ctx) => ctx.db.query('gpp_workout_sessions').collect())
    expect(sessions).toEqual([])
  })

  it('can still be finished if it was already open', async () => {
    const { ids, start, addSession } = await setup()
    await addSession(ids.workouts.Advanced[0], 'in_progress')
    expect((await start(ids.workouts.Advanced[0])).isExisting).toBe(true)
  })

  it('checks athlete level even when years qualify, and ignores stale harder picks', async () => {
    const { ids, asMe, t, saveOverrides, finish } = await setup()
    const templateId = ids.workouts.Advanced[0]
    await t.run(async (ctx) => {
      const intake = (await ctx.db.query('intake_responses').first())!
      await ctx.db.patch(intake._id, { yearsOfExperience: 3 })
      const exerciseId = await ctx.db.insert('exercises', {
        slug: 'depth_jump',
        name: 'Depth Jump',
        tags: [],
      })
      await ctx.db.insert('exercises', { slug: 'box_jump', name: 'Box Jump', tags: [] })
      const [row] = (await ctx.db.get(templateId))!.exercises
      await ctx.db.patch(templateId, { exercises: [{ ...row, exerciseId }] })
    })
    await saveOverrides({ focus: templateId, day1: templateId })
    const preview = await asMe.query(api.programTemplates.getWorkoutWithScaling, { templateId })
    expect(preview!.exercises[0].exercise?.slug).toBe('box_jump')
    const today = await asMe.query(api.scheduleOverrides.getTodayWorkout, {})
    expect(today!._id).toBe(ids.workouts.Moderate[0])
    const slot = { phase: 'GPP' as const, week: 1, day: 1 }
    const chat = await t.query(internal.chatHands.readDay, { clerkId: 'clerk_0', slot })
    expect(chat.templateId).toBe(today!._id)
    const { sessionId } = await asMe.mutation(api.gppWorkoutSessions.startSession, {
      templateId: today!._id,
    })
    await finish(sessionId)
    const calendar = await asMe.query(api.workoutCalendar.getFullProgramCalendar, {})
    const cards = Object.values(calendar!.calendarData).flatMap((day) => day.workouts)
    const first = cards.find((card) => card.phase === 'GPP' && card.day === 1 && card.week === 1)
    expect(first).toMatchObject({ templateId: today!._id, isCompleted: true })
    expect(await asMe.query(api.scheduleOverrides.getTodayWorkout, {})).toMatchObject({
      _id: today!._id,
      done: true,
    })
    const next = await asMe.query(api.scheduleOverrides.getTodayWorkout, { today: allDue() })
    expect(next?._id).toBe(ids.workouts.Moderate[1])
  })

  it('falls back from a same-level pick missing a safe lift, then credits the fallback', async () => {
    const { ids, asMe, t, saveOverrides, addSession } = await setup()
    const [first, second, picked] = ids.workouts.Moderate
    await t.run(async (ctx) => {
      const exerciseId = await ctx.db.insert('exercises', {
        name: 'Depth Jump',
        slug: 'depth_jump',
        tags: [],
      })
      const [row] = (await ctx.db.get(picked))!.exercises
      await ctx.db.patch(picked, { exercises: [{ ...row, exerciseId }] })
    })
    await saveOverrides({ focus: picked, day1: picked })
    const slot = { phase: 'GPP' as const, week: 1, day: 1 }
    expect((await asMe.query(api.scheduleOverrides.getTodayWorkout, {}))?._id).toBe(first)
    expect(
      (await t.query(internal.chatHands.readDay, { clerkId: 'clerk_0', slot })).templateId
    ).toBe(first)
    await addSession(first, 'completed')
    const calendar = await asMe.query(api.workoutCalendar.getFullProgramCalendar, {})
    const cards = Object.values(calendar!.calendarData).flatMap((day) => day.workouts)
    expect(cards.find((card) => card.templateId === first)?.isCompleted).toBe(true)
    const next = await asMe.query(api.scheduleOverrides.getTodayWorkout, { today: allDue() })
    expect(next?._id).toBe(second)
  })

  it.each([1, 3])(
    'keeps credit on Day %i when a swap loses its only substitute',
    async (completedDay) => {
      const { ids, asMe, t, saveOverrides, start, finish } = await setup()
      const [first, picked, third] = ids.workouts.Moderate
      const substitute = await t.run(async (ctx) => {
        const exerciseId = await ctx.db.insert('exercises', {
          name: 'Depth Jump',
          slug: 'depth_jump',
          tags: [],
        })
        const [row] = (await ctx.db.get(picked))!.exercises
        await ctx.db.patch(picked, { exercises: [{ ...row, exerciseId }] })
        if (completedDay === 3) await ctx.db.patch(third, { exercises: [{ ...row, exerciseId }] })
        return ctx.db.insert('exercises', { name: 'Box Jump', slug: 'box_jump', tags: [] })
      })
      await saveOverrides(completedDay === 1 ? { day1: picked } : {})
      await t.run(async (ctx) => {
        const saved = (await ctx.db.query('user_schedule_overrides').first())!
        await ctx.db.patch(saved._id, {
          slotOverrides: [
            ...saved.slotOverrides,
            { phase: 'GPP', week: 1, day: 2, templateId: completedDay === 1 ? first : third },
            { phase: 'GPP', week: 1, day: 3, templateId: picked },
          ],
        })
      })
      const { sessionId } = await start(picked)
      await finish(sessionId)
      await t.run((ctx) => ctx.db.delete(substitute))
      const calendar = await asMe.query(api.workoutCalendar.getFullProgramCalendar, {})
      const cards = Object.values(calendar!.calendarData).flatMap((day) => day.workouts)
      const card = (day: number) =>
        cards.find((c) => c.day === day && c.phase === 'GPP' && c.week === 1)
      expect(card(completedDay)).toMatchObject({ templateId: picked, isCompleted: true })
      if (completedDay === 1)
        expect(card(3)).toMatchObject({ templateId: third, isCompleted: false })
      else {
        // The calendar also lists history on the actual date of completion.
        // Check which scheduled slot owns the session, independent of that copy.
        const credited = await t.run(async (ctx) => {
          const completion = await loadProgramCompletion(ctx, (await ctx.db.get(ids.programId))!)
          return completion.currentWeekSlots.map((slot) => completion.sessionFor(slot)?._id ?? null)
        })
        expect(credited).toEqual([null, null, sessionId])
      }
      const chat = await t.query(internal.chatHands.readDay, {
        clerkId: 'clerk_0',
        slot: { phase: 'GPP', week: 1, day: completedDay },
      })
      expect(chat.main[0].exerciseId).toBe(substitute)
      const today = await asMe.query(api.scheduleOverrides.getTodayWorkout, { today: allDue() })
      expect(today?._id).toBe(first)
      // Finish advances the cursor to day 2 even if day 3 was done first.
      const program = await t.run((ctx) => ctx.db.get(ids.programId))
      expect(program?.currentDay).toBe(2)
    }
  )

  it('honors a chat swap confirmed after Start when the athlete finishes', async () => {
    const { ids, t, start, finish } = await setup()
    const [first, second] = ids.workouts.Moderate
    const { sessionId } = await start(first)
    const swap = {
      clerkId: 'clerk_0',
      slotA: { phase: 'GPP' as const, week: 1, day: 1 },
      slotB: { phase: 'GPP' as const, week: 1, day: 2 },
    }
    const preview = await t.query(internal.chatHands.previewSwap, swap)
    const result = await t.mutation(internal.chatHands.commitSwap, {
      ...swap,
      version: preview.version!,
      accepted: true,
    })
    expect(result.written).toBe(true)
    await finish(sessionId)
    const schedule = await t.run(async (ctx) => {
      const completion = await loadProgramCompletion(ctx, (await ctx.db.get(ids.programId))!)
      return [swap.slotA, swap.slotB].map((slot) => [
        completion.workoutAt(slot)?._id,
        completion.sessionFor(slot)?._id ?? null,
      ])
    })
    expect(schedule).toEqual([
      [second, null],
      [first, sessionId],
    ])
  })

  it('skips unavailable moved and default workouts and returns null if none remain', async () => {
    const { ids, asMe, t, saveOverrides } = await setup()
    const [first, second, third] = ids.workouts.Moderate
    const today = allDue()
    await saveOverrides({})
    const unavailable = await t.run(async (ctx) => {
      const saved = (await ctx.db.query('user_schedule_overrides').first())!
      await ctx.db.patch(saved._id, {
        dateOverrides: [{ phase: 'GPP', week: 1, day: 1, dateISO: today }],
      })
      const exerciseId = await ctx.db.insert('exercises', {
        name: 'Depth Jump',
        slug: 'depth_jump',
        tags: [],
      })
      const [row] = (await ctx.db.get(first))!.exercises
      const exercises = [{ ...row, exerciseId }]
      await ctx.db.patch(first, { exercises })
      await ctx.db.patch(second, { exercises })
      return exercises
    })
    const read = () => asMe.query(api.scheduleOverrides.getTodayWorkout, { today })
    expect((await read())?._id).toBe(third)
    await t.run((ctx) => ctx.db.patch(third, { exercises: unavailable }))
    expect(await read()).toBeNull()
    expect(
      (await t.query(internal.chatHands.readToday, { clerkId: 'clerk_0', today })).status
    ).toBe('none')
  })

  it('cannot become today’s focus', async () => {
    const { ids, asMe } = await setup()
    const focus = asMe.mutation(api.scheduleOverrides.setTodayFocus, {
      templateId: ids.workouts.Advanced[0],
    })
    expect(await refusal(focus)).toEqual(refused)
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

describe('when intake lowers the level', () => {
  /** An Advanced athlete answers again with fewer years. */
  async function lowered(picks: (ids: Awaited<ReturnType<typeof setup>>['ids']) => Picks) {
    const s = await setup()
    await s.t.run((ctx) => ctx.db.patch(s.ids.programId, { skillLevel: 'Advanced' }))
    await s.saveOverrides(picks(s.ids))
    await s.asMe.mutation(api.userPrograms.completeIntake, {
      sportId: s.ids.sportId,
      yearsOfExperience: 1,
      preferredTrainingDaysPerWeek: 3,
      ageGroup: '18-35',
      intakeType: 'reassessment',
    })
    const saved = await s.t.run((ctx) => ctx.db.query('user_schedule_overrides').first())
    const today = await s.asMe.query(api.scheduleOverrides.getTodayWorkout, {})
    return { ...s, saved, today }
  }

  it('drops the harder swap and pick, so Today offers a workout that starts', async () => {
    const { ids, saved, today, start } = await lowered(({ workouts }) => ({
      focus: workouts.Advanced[1],
      day1: workouts.Advanced[2],
    }))
    expect([saved?.slotOverrides, saved?.todayFocusTemplateId]).toEqual([[], undefined])
    expect(today?._id).toBe(ids.workouts.Moderate[0])
    expect((await start(today!._id)).isExisting).toBe(false)
  })

  it('keeps the swaps and pick the new level allows', async () => {
    const { ids, saved } = await lowered(({ workouts }) => ({
      focus: workouts.Moderate[1],
      day1: workouts.Novice[2],
    }))
    expect(saved?.slotOverrides.map((o) => o.templateId)).toEqual([ids.workouts.Novice[2]])
    expect(saved?.todayFocusTemplateId).toBe(ids.workouts.Moderate[1])
  })
})
