import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import { convexModules } from '../../jest/convexModules'
import { isoDate } from '../athleteClock'
import type { Id } from '../_generated/dataModel'

const modules = convexModules()

/** A Monday in a plain week, far from the program's last week. */
function aMonday(): Date {
  const d = new Date(2030, 0, 1, 12)
  while (d.getDay() !== 1) d.setDate(d.getDate() + 1)
  return d
}
const MONDAY = aMonday()
const on = (offset: number) =>
  isoDate(new Date(MONDAY.getFullYear(), MONDAY.getMonth(), MONDAY.getDate() + offset))
const TODAY = { today: on(0), timezoneOffsetMinutes: new Date().getTimezoneOffset() }

/**
 * Trains Monday and Wednesday, from this Monday. Build and Train are both
 * open; Train's week 1 day 1 has been put on Thursday, so this one calendar
 * week holds two phases (as it does where one phase ends and the next begins).
 */
async function setup() {
  const t = convexTest(schema, modules)
  const ids = await t.run(async (ctx) => {
    const now = MONDAY.getTime()
    const userId = await ctx.db.insert('users', {
      email: 'm@example.com',
      name: 'M',
      clerkId: 'clerk_m',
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
      selectedTrainingDays: [1, 3],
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
      weeksPerPhase: 4,
      phaseStartDate: now,
      sppUnlockedAt: now,
      createdAt: now,
      updatedAt: now,
    })
    await ctx.db.insert('user_schedule_overrides', {
      userId,
      userProgramId: programId,
      slotOverrides: [],
      dateOverrides: [{ phase: 'SPP', week: 1, day: 1, dateISO: on(3) }],
      createdAt: now,
      updatedAt: now,
    })
    return { userId, programId }
  })
  return { t, ids, asAthlete: t.withIdentity({ subject: 'clerk_m', email: 'm@example.com' }) }
}

async function dateOverrides(t: Awaited<ReturnType<typeof setup>>['t']) {
  const record = await t.run((ctx) => ctx.db.query('user_schedule_overrides').first())
  return record?.dateOverrides ?? []
}

describe('moveWorkoutToDate', () => {
  it('moves a workout to a free day of its week', async () => {
    const { t, asAthlete } = await setup()
    const result = await asAthlete.mutation(api.workoutCalendar.moveWorkoutToDate, {
      ...TODAY,
      sourcePhase: 'GPP',
      sourceWeek: 1,
      sourceDay: 1,
      targetDateISO: on(1),
    })
    expect(result.success).toBe(true)
    expect(await dateOverrides(t)).toContainEqual({
      phase: 'GPP',
      week: 1,
      day: 1,
      dateISO: on(1),
    })
  })

  it('swaps two workouts of the same phase when one is dropped on the other', async () => {
    const { t, asAthlete } = await setup()
    // Monday's workout onto Wednesday's
    const result = await asAthlete.mutation(api.workoutCalendar.moveWorkoutToDate, {
      ...TODAY,
      sourcePhase: 'GPP',
      sourceWeek: 1,
      sourceDay: 1,
      targetDateISO: on(2),
    })
    expect(result.success).toBe(true)
    expect(result.moved?.swappedWith).toEqual({ phase: 'GPP', week: 1, day: 2 })
    const overrides = await dateOverrides(t)
    expect(overrides).toContainEqual({ phase: 'GPP', week: 1, day: 1, dateISO: on(2) })
    expect(overrides).toContainEqual({ phase: 'GPP', week: 1, day: 2, dateISO: on(0) })
  })

  it('refuses a swap across phases, and leaves the schedule as it was', async () => {
    const { t, asAthlete } = await setup()
    const before = await dateOverrides(t)
    await expect(
      asAthlete.mutation(api.workoutCalendar.moveWorkoutToDate, {
        ...TODAY,
        sourcePhase: 'GPP',
        sourceWeek: 1,
        sourceDay: 2,
        targetDateISO: on(3),
      })
    ).rejects.toThrow('Swaps must be within the same phase')
    expect(await dateOverrides(t)).toEqual(before)
  })

  it('refuses a day outside the workout’s own week', async () => {
    const { asAthlete } = await setup()
    await expect(
      asAthlete.mutation(api.workoutCalendar.moveWorkoutToDate, {
        ...TODAY,
        sourcePhase: 'GPP',
        sourceWeek: 1,
        sourceDay: 2,
        targetDateISO: on(7),
      })
    ).rejects.toThrow('Workouts can only be moved within the same week')
  })

  /** Build's week 1 templates for days 1 and 2, and a session under way on one of them. */
  async function underWay(
    t: Awaited<ReturnType<typeof setup>>['t'],
    ids: Awaited<ReturnType<typeof setup>>['ids'],
    day: 1 | 2,
    paused = false
  ) {
    return t.run(async (ctx) => {
      const exerciseId = await ctx.db.insert('exercises', {
        name: 'Goblet Squat',
        slug: 'goblet_squat',
        tags: ['squat'],
      })
      const templates: Id<'program_templates'>[] = []
      for (const d of [1, 2]) {
        templates.push(
          await ctx.db.insert('program_templates', {
            gppCategoryId: 2,
            phase: 'GPP',
            skillLevel: 'Moderate',
            week: 1,
            day: d,
            name: `W1D${d}`,
            estimatedDurationMinutes: 30,
            exercises: [
              { exerciseId, sets: 1, reps: '10', restSeconds: 60, orderIndex: 0, section: 'main' },
            ],
          })
        )
      }
      await ctx.db.insert('gpp_workout_sessions', {
        userId: ids.userId,
        templateId: templates[day - 1],
        userProgramId: ids.programId,
        startedAt: MONDAY.getTime(),
        ...(paused ? { pausedAt: MONDAY.getTime() + 60_000 } : {}),
        status: 'in_progress',
        templateSnapshot: {
          name: `W1D${day}`,
          phase: 'GPP',
          week: 1,
          day,
          workoutDate: MONDAY.getTime(),
        },
        exercises: [],
      })
    })
  }

  it('refuses to move the workout in progress, paused or not', async () => {
    const { t, ids, asAthlete } = await setup()
    await underWay(t, ids, 1, true)
    const before = await dateOverrides(t)
    await expect(
      asAthlete.mutation(api.workoutCalendar.moveWorkoutToDate, {
        ...TODAY,
        sourcePhase: 'GPP',
        sourceWeek: 1,
        sourceDay: 1,
        targetDateISO: on(1),
      })
    ).rejects.toThrow('Finish or end the workout in progress before moving it')
    expect(await dateOverrides(t)).toEqual(before)
  })

  it('refuses to swap another workout with the one in progress', async () => {
    const { t, ids, asAthlete } = await setup()
    await underWay(t, ids, 2)
    // Monday's onto Wednesday's, which is under way
    await expect(
      asAthlete.mutation(api.workoutCalendar.moveWorkoutToDate, {
        ...TODAY,
        sourcePhase: 'GPP',
        sourceWeek: 1,
        sourceDay: 1,
        targetDateISO: on(2),
      })
    ).rejects.toThrow('Finish or end the workout in progress before moving it')
    // Any other move still goes through
    const result = await asAthlete.mutation(api.workoutCalendar.moveWorkoutToDate, {
      ...TODAY,
      sourcePhase: 'GPP',
      sourceWeek: 1,
      sourceDay: 1,
      targetDateISO: on(1),
    })
    expect(result.success).toBe(true)
  })

  it("takes today from the athlete's day: a move onto their today is not in the past", async () => {
    const { asAthlete } = await setup()
    // Monday evening for the athlete; the server's clock would say otherwise
    const result = await asAthlete.mutation(api.workoutCalendar.moveWorkoutToDate, {
      today: on(0),
      timezoneOffsetMinutes: 8 * 60,
      sourcePhase: 'GPP',
      sourceWeek: 1,
      sourceDay: 2,
      targetDateISO: on(0),
    })
    expect(result.success).toBe(true)
    // An athlete whose day is already Tuesday can't put it on Monday
    const later = await setup()
    await expect(
      later.asAthlete.mutation(api.workoutCalendar.moveWorkoutToDate, {
        today: on(1),
        timezoneOffsetMinutes: 8 * 60,
        sourcePhase: 'GPP',
        sourceWeek: 1,
        sourceDay: 2,
        targetDateISO: on(0),
      })
    ).rejects.toThrow('Cannot move workout to a past date')
  })

  it('refuses a swap with a workout that is done', async () => {
    const { t, ids, asAthlete } = await setup()
    // Wednesday's workout, done on Tuesday: it is on Tuesday now
    const doneAt = MONDAY.getTime() + 24 * 60 * 60 * 1000
    await t.run(async (ctx) => {
      const exerciseId = await ctx.db.insert('exercises', {
        name: 'Goblet Squat',
        slug: 'goblet_squat',
        tags: ['squat'],
      })
      const templateId = await ctx.db.insert('program_templates', {
        gppCategoryId: 2,
        phase: 'GPP',
        skillLevel: 'Moderate',
        week: 1,
        day: 2,
        name: 'W1D2',
        estimatedDurationMinutes: 30,
        exercises: [
          { exerciseId, sets: 1, reps: '10', restSeconds: 60, orderIndex: 0, section: 'main' },
        ],
      })
      await ctx.db.insert('gpp_workout_sessions', {
        userId: ids.userId,
        templateId,
        userProgramId: ids.programId,
        startedAt: doneAt,
        completedAt: doneAt,
        status: 'completed',
        templateSnapshot: {
          name: 'W1D2',
          phase: 'GPP',
          week: 1,
          day: 2,
          workoutDate: doneAt,
        },
        exercises: [],
      })
    })
    await expect(
      asAthlete.mutation(api.workoutCalendar.moveWorkoutToDate, {
        ...TODAY,
        today: on(1),
        sourcePhase: 'GPP',
        sourceWeek: 1,
        sourceDay: 1,
        targetDateISO: on(1),
      })
    ).rejects.toThrow('Cannot swap with a completed workout')
  })

  it.each([
    // 2030-02-31 read as March 3, and was saved as February 31
    ['a date that does not exist', { targetDateISO: '2030-02-31' }, 'Choose a date that exists'],
    // On Tuesday, Monday's workout is missed: Wednesday's would land on Monday
    [
      'a missed workout trading places',
      { today: on(1), targetDateISO: on(2) },
      'Cannot swap a missed workout',
    ],
  ])('refuses %s, and leaves the schedule as it was', async (_, move, message) => {
    const { t, asAthlete } = await setup()
    const before = await dateOverrides(t)
    const source = { sourcePhase: 'GPP' as const, sourceWeek: 1, sourceDay: 1 }
    await expect(
      asAthlete.mutation(api.workoutCalendar.moveWorkoutToDate, { ...TODAY, ...source, ...move })
    ).rejects.toThrow(message)
    expect(await dateOverrides(t)).toEqual(before)
  })
})
