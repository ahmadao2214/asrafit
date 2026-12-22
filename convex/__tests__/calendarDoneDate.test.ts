import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import { convexModules } from '../../jest/convexModules'
import type { Id } from '../_generated/dataModel'

const modules = convexModules()

/** 2030-01-07 is a Monday. `at(9)` is Wednesday of the first week, at noon. */
const at = (date: number, hour = 12) => new Date(2030, 0, date, hour).getTime()
const iso = (date: number) => {
  const d = new Date(2030, 0, date)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const dayOf = (date: number) => ({
  today: iso(date),
  timezoneOffsetMinutes: new Date(2030, 0, date).getTimezoneOffset(),
})

type Slot = { week: number; day: number }
type Done = { workout: string; on: number; redo?: boolean }

/**
 * Trains Monday, Wednesday and Friday from Monday, January 7: week 1 is
 * planned for the 7th, 9th and 11th, week 2 for the 14th, 16th and 18th.
 * Workouts are named by their template, "W1D2".
 */
async function setup(
  done: Done[],
  options: {
    weeksPerPhase?: number
    dateOverrides?: (Slot & { dateISO: string })[]
    currentPhase?: 'GPP' | 'SPP'
  } = {}
) {
  const { weeksPerPhase = 4, dateOverrides = [], currentPhase = 'GPP' } = options
  const t = convexTest(schema, modules)
  const start = at(7, 9)
  await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', {
      email: 'd@example.com',
      name: 'D',
      clerkId: 'clerk_d',
      role: 'client',
      createdAt: start,
      intakeCompletedAt: start,
    })
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId,
      sportId,
      yearsOfExperience: 2,
      preferredTrainingDaysPerWeek: 3,
      selectedTrainingDays: [1, 3, 5],
      assignedGppCategoryId: 2,
      assignedSkillLevel: 'Moderate',
      intakeType: 'initial',
      completedAt: start,
    })
    const userProgramId = await ctx.db.insert('user_programs', {
      userId,
      intakeResponseId,
      gppCategoryId: 2,
      skillLevel: 'Moderate',
      currentPhase,
      currentWeek: 1,
      currentDay: 1,
      weeksPerPhase,
      phaseStartDate: start,
      sppUnlockedAt: start,
      createdAt: start,
      updatedAt: start,
    })
    const templates: Record<string, Id<'program_templates'>> = {}
    for (const phase of ['GPP', 'SPP'] as const) {
      for (let week = 1; week <= 4; week++) {
        for (let day = 1; day <= 3; day++) {
          const name = `${phase === 'SPP' ? 'SPP ' : ''}W${week}D${day}`
          templates[name] = await ctx.db.insert('program_templates', {
            gppCategoryId: 2,
            phase,
            skillLevel: 'Moderate',
            week,
            day,
            name,
            estimatedDurationMinutes: 30,
            exercises: [],
          })
        }
      }
    }
    if (dateOverrides.length > 0) {
      await ctx.db.insert('user_schedule_overrides', {
        userId,
        userProgramId,
        slotOverrides: [],
        dateOverrides: dateOverrides.map((o) => ({ phase: 'GPP' as const, ...o })),
        createdAt: start,
        updatedAt: start,
      })
    }
    for (const { workout, on, redo } of done) {
      const template = (await ctx.db.get(templates[workout]))!
      await ctx.db.insert('gpp_workout_sessions', {
        userId,
        templateId: template._id,
        userProgramId,
        startedAt: at(on, 11),
        completedAt: at(on),
        status: 'completed',
        ...(redo ? { redo } : {}),
        templateSnapshot: {
          name: template.name,
          phase: template.phase,
          week: template.week,
          day: template.day,
          workoutDate: at(on),
        },
        exercises: [],
      })
    }
  })
  const asAthlete = t.withIdentity({ subject: 'clerk_d', email: 'd@example.com' })
  /** Each workout on the calendar as "date name", with "done" when it is. */
  const shown = async (today: number, day: Partial<ReturnType<typeof dayOf>> = {}) => {
    const calendar = await asAthlete.query(api.workoutCalendar.getFullProgramCalendar, {
      ...dayOf(today),
      ...day,
    })
    return Object.entries(calendar!.calendarData).flatMap(([date, { workouts }]) =>
      workouts.map((w) => ({ date, ...w }))
    )
  }
  const move = (slot: Slot, to: number, today: number) =>
    asAthlete.mutation(api.workoutCalendar.moveWorkoutToDate, {
      ...dayOf(today),
      sourcePhase: 'GPP',
      sourceWeek: slot.week,
      sourceDay: slot.day,
      targetDateISO: iso(to),
    })
  return { shown, move }
}

const lines = (rows: { date: string; name: string; isCompleted: boolean }[], upTo: number) =>
  rows
    .filter((w) => w.date <= iso(upTo))
    .map((w) => `${Number(w.date.slice(-2))} ${w.name}${w.isCompleted ? ' done' : ''}`)

describe('a finished workout shows once, on the day it was done', () => {
  it('done on its planned day', async () => {
    const { shown } = await setup([{ workout: 'W1D1', on: 7 }])
    const rows = await shown(8)
    expect(lines(rows, 11)).toEqual(['7 W1D1 done', '9 W1D2', '11 W1D3'])
    expect(rows.find((w) => w.name === 'W1D1')?.plannedDate).toBeUndefined()
  })

  it('done a day late: later workouts keep their dates', async () => {
    const { shown } = await setup([
      { workout: 'W1D1', on: 7 },
      { workout: 'W1D2', on: 10 },
    ])
    const rows = await shown(10)
    expect(lines(rows, 18)).toEqual([
      '7 W1D1 done',
      '10 W1D2 done',
      '11 W1D3',
      '14 W2D1',
      '16 W2D2',
      '18 W2D3',
    ])
    expect(rows.find((w) => w.name === 'W1D2')).toMatchObject({
      week: 1,
      day: 2,
      plannedDate: iso(9),
      completedOnDate: iso(10),
    })
  })

  it('done early, on a rest day: not marked done on a day still to come', async () => {
    const { shown } = await setup([
      { workout: 'W1D1', on: 7 },
      { workout: 'W1D2', on: 8 },
    ])
    expect(lines(await shown(8), 11)).toEqual(['7 W1D1 done', '8 W1D2 done', '11 W1D3'])
  })

  it('done on another day than the one it was moved to', async () => {
    const { shown } = await setup([{ workout: 'W1D2', on: 12 }], {
      dateOverrides: [{ week: 1, day: 2, dateISO: iso(10) }],
    })
    expect(lines(await shown(12), 12)).toEqual(['7 W1D1', '11 W1D3', '12 W1D2 done'])
  })

  it('done in the evening: the day is the athlete’s, not the server’s', async () => {
    const { shown } = await setup([{ workout: 'W1D2', on: 10 }])
    // 13 hours behind the server's noon is still the evening before
    const rows = await shown(9, {
      timezoneOffsetMinutes: new Date(2030, 0, 9).getTimezoneOffset() + 13 * 60,
    })
    expect(lines(rows, 11)).toEqual(['7 W1D1', '9 W1D2 done', '11 W1D3'])
  })

  it('done the evening of signing up, when the server’s day is already the next', async () => {
    // A plan with no saved anchors starts on the server's day: the 7th here,
    // while the athlete, 13 hours behind, trains late on the 6th
    const { shown } = await setup([{ workout: 'W1D1', on: 7 }])
    const rows = await shown(6, {
      timezoneOffsetMinutes: new Date(2030, 0, 6).getTimezoneOffset() + 13 * 60,
    })
    expect(lines(rows, 9)).toEqual(['6 W1D1 done', '9 W1D2'])
  })

  it('a Redo is its own workout: it shows on its day too', async () => {
    const { shown } = await setup([
      { workout: 'W1D1', on: 8 },
      { workout: 'W1D1', on: 10, redo: true },
    ])
    expect(lines(await shown(10), 11)).toEqual(['8 W1D1 done', '9 W1D2', '10 W1D1 done', '11 W1D3'])
  })

  it('a workout that repeats: each time shows on its own day, in its own week', async () => {
    // Weeks 2 and 3 of a five-week phase both hold W2D1 (the 14th and the 21st)
    const { shown } = await setup(
      [
        { workout: 'W2D1', on: 15 },
        { workout: 'W2D1', on: 22 },
      ],
      { weeksPerPhase: 5 }
    )
    const rows = (await shown(22)).filter((w) => w.phase === 'GPP' && w.name === 'W2D1')
    expect(rows.map((w) => [w.date, w.week, w.isCompleted])).toEqual([
      [iso(15), 2, true],
      [iso(22), 3, true],
    ])
  })

  it('done before this calendar began: the slot keeps its planned day', async () => {
    // A session of another phase counts as done whenever it was, so one from
    // before the start must not empty its day in the plan
    const { shown } = await setup([{ workout: 'W1D2', on: 2 }], { currentPhase: 'SPP' })
    const slot = (await shown(8)).filter((w) => w.name === 'W1D2' && w.date >= iso(7))
    expect(slot.map((w) => w.date)).toEqual([iso(9)])
  })
})

describe('moving a workout, with one done off its planned day', () => {
  const doneEarly: Done[] = [
    { workout: 'W1D1', on: 7 },
    { workout: 'W1D2', on: 8 },
  ]

  it('takes the planned day the done workout left free', async () => {
    const { shown, move } = await setup(doneEarly)
    const result = await move({ week: 1, day: 3 }, 9, 8)
    expect(result.moved?.swappedWith).toBeNull()
    expect(lines(await shown(8), 11)).toEqual(['7 W1D1 done', '8 W1D2 done', '9 W1D3'])
  })

  it('refuses the day the workout was really done', async () => {
    const { move } = await setup(doneEarly)
    await expect(move({ week: 1, day: 3 }, 8, 8)).rejects.toThrow(
      'Cannot swap with a completed workout'
    )
  })
})
