import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import type { Doc } from '../_generated/dataModel'
import { convexModules } from '../../jest/convexModules'
import { localDayArgs } from '../../lib/weeksOnPlan'
import { daysToDate, isOpenDate, MAX_DAYS_TO_DATE } from '../targetDate'

const modules = convexModules()
const clerkId = 'user_target_date'
const DAY_MS = 24 * 60 * 60 * 1000

/** The date `days` after a YYYY-MM-DD date. */
const plus = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

afterEach(() => {
  jest.useRealTimers()
})

type Intake = {
  targetDate?: string
  weeksUntilSeason?: number
  intakeType?: 'initial' | 'reassessment'
  today?: string
  timezoneOffsetMinutes?: number
}

/** A new athlete who can save a plan at `now`. */
async function athlete(now: number) {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
  jest.setSystemTime(now)
  const t = convexTest(schema, modules)
  const sportId = await t.run(async (ctx) => {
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
    await ctx.db.insert('users', {
      email: 'athlete@example.com',
      name: 'Athlete',
      clerkId,
      createdAt: now,
    })
    return ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
  })
  const me = t.withIdentity({ subject: clerkId })
  return {
    save: (args: Intake) =>
      me.mutation(api.userPrograms.completeIntake, {
        sportId,
        yearsOfExperience: 0,
        preferredTrainingDaysPerWeek: 3,
        selectedTrainingDays: [1, 3, 5],
        ageGroup: '18-35',
        ...args,
      }),
    state: () => me.query(api.userPrograms.getCurrentProgramState, {}),
    program: () => t.run(async (ctx) => (await ctx.db.query('user_programs').first())!),
  }
}

/** Everything the plan is made of, without the ids a new database gives it. */
const planOf = ({ _id, _creationTime, userId, intakeResponseId, ...plan }: Doc<'user_programs'>) =>
  plan

describe('isOpenDate', () => {
  it('takes every date from tomorrow to 364 days away, and nothing else', () => {
    const wrong: string[] = []
    // Over a leap day and both clock changes
    for (const today of ['2027-01-04', '2027-12-24', '2028-02-28'])
      for (let days = -30; days <= 400; days++) {
        const date = plus(today, days)
        if (daysToDate(today, date) !== days) wrong.push(`${today} ${days}: counted wrong`)
        if (isOpenDate(date, today) !== (days >= 1 && days <= MAX_DAYS_TO_DATE))
          wrong.push(`${today} ${days}`)
      }
    expect(wrong).toEqual([])
  })

  it('refuses a date that does not exist', () => {
    const today = '2027-01-04'
    const bad = ['2027-02-30', '2027-13-01', '2027-3-1', 'next spring', '', '2027-03-29T00:00']
    expect(bad.filter((date) => isOpenDate(date, today))).toEqual([])
  })
})

describe('completeIntake and the target date', () => {
  const NOW = Date.UTC(2027, 0, 4, 18)
  const TODAY = { today: '2027-01-04', timezoneOffsetMinutes: 360 }

  it('keeps the date and returns it with the plan', async () => {
    const { save, state, program } = await athlete(NOW)
    await save({ ...TODAY, weeksUntilSeason: 12, targetDate: '2027-03-29' })
    expect((await program()).targetDate).toBe('2027-03-29')
    expect((await state())?.targetDate).toBe('2027-03-29')
  })

  it('returns null for No date yet, and for an installed app that sends no date', async () => {
    const { save, state, program } = await athlete(NOW)
    await save({ ...TODAY, weeksUntilSeason: 12 })
    expect('targetDate' in (await program())).toBe(false)
    expect((await state())?.targetDate).toBeNull()
  })

  it.each([
    ['today', '2027-01-04'],
    ['a past date', '2026-12-01'],
    ['more than 364 days away', '2028-01-04'],
    ['a day that does not exist', '2027-02-30'],
    ['not a date', 'soon'],
  ])('saves the plan without a date that is %s', async (_what, targetDate) => {
    const { save, state } = await athlete(NOW)
    const saved = await save({ ...TODAY, weeksUntilSeason: 12, targetDate })
    expect(saved.keptExistingProgram).toBe(false)
    expect(await state()).toMatchObject({ phase: 'GPP', week: 1, day: 1, targetDate: null })
  })

  it('changes nothing else in the plan, whatever the date', async () => {
    const different: number[] = []
    for (const days of [1, 4, 10, 17, 24, 35, 56, 73, 77, 84, 210, 364]) {
      const weeksUntilSeason = Math.ceil(days / 7)
      const without = await athlete(NOW)
      await without.save({ ...TODAY, weeksUntilSeason })
      const before = planOf(await without.program())
      const dated = await athlete(NOW)
      await dated.save({ ...TODAY, weeksUntilSeason, targetDate: plus(TODAY.today, days) })
      const { targetDate, ...rest } = planOf(await dated.program())
      expect(targetDate).toBe(plus(TODAY.today, days))
      if (JSON.stringify(rest) !== JSON.stringify(before)) different.push(days)
    }
    expect(different).toEqual([])
  })

  it('leaves the date of a plan that already exists alone', async () => {
    const { save, program } = await athlete(NOW)
    await save({ ...TODAY, targetDate: '2027-03-29' })
    const kept = await save({ ...TODAY, targetDate: '2027-05-01' })
    expect(kept.keptExistingProgram).toBe(true)
    await save({ ...TODAY, targetDate: '2027-05-01', intakeType: 'reassessment' })
    expect((await program()).targetDate).toBe('2027-03-29')
  })

  // Tomorrow and 364 days away hold in the athlete's day, not the server's.
  it.each([
    // Mon Mar 1, 9pm in Honolulu: already Tuesday in UTC
    ['Honolulu', Date.UTC(2027, 2, 2, 7), 600, '2027-03-01'],
    // Sat Apr 3, 8am in Auckland: still Friday in UTC, the day before its clocks go back
    ['Auckland', Date.UTC(2027, 3, 2, 19), -780, '2027-04-03'],
    // Sat Mar 13, 11pm in Chicago: Sunday in UTC, the night its clocks go forward
    ['Chicago', Date.UTC(2027, 2, 14, 5), 360, '2027-03-13'],
  ])('counts from the athlete’s day in %s', async (_where, now, offset, today) => {
    const kept: Record<number, string | undefined> = {}
    const clock = new Date(now)
    jest.spyOn(clock, 'getTimezoneOffset').mockReturnValue(offset)
    const day = localDayArgs(clock)
    expect(day.today).toBe(today)
    for (const days of [0, 1, 364, 365]) {
      const { save, program } = await athlete(now)
      await save({ ...day, targetDate: plus(today, days) })
      kept[days] = (await program()).targetDate
    }
    expect(kept).toEqual({
      0: undefined,
      1: plus(today, 1),
      364: plus(today, 364),
      365: undefined,
    })
  })

  it('counts from the server’s day when the device’s clock is far off', async () => {
    const { save, program } = await athlete(Date.UTC(2027, 0, 4, 18))
    await save({ today: '2025-01-04', timezoneOffsetMinutes: 360, targetDate: '2025-02-01' })
    expect((await program()).targetDate).toBeUndefined()
  })
})
