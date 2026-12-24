import { daysToKeep, readStreak, streakOf, type StreakInput } from '../streak'

const wentOut = (input: StreakInput) => readStreak(input).wentOut
import { dateToDayNumber, weekOf } from '../weeksOnPlan'

// Weeks start on Sunday: 2026-11-01, 11-08, 11-15, 11-22, 11-29, 12-06

/** Noon UTC on a date, so the tests never sit near midnight */
const at = (date: string, hourUtc = 12) =>
  Date.parse(`${date}T${String(hourUtc).padStart(2, '0')}:00:00Z`)

/** A three-a-week athlete's streak on `today`, as "weeks fire" */
const streak = (dates: string[], today: string, input: Partial<StreakInput> = {}) => {
  const { weeks, fire } = streakOf({
    completedAt: dates.map((date) => at(date)),
    workoutsPerWeek: 3,
    timezoneOffsetMinutes: 0,
    today,
    ...input,
  })
  return `${weeks} ${fire}`
}

// Two days each: enough for three planned
const NOV_1 = ['2026-11-02', '2026-11-04']
const NOV_8 = ['2026-11-09', '2026-11-11']
const NOV_15 = ['2026-11-16', '2026-11-18']
const NOV_22 = ['2026-11-23', '2026-11-25']
const NOV_29 = ['2026-11-30', '2026-12-02']

describe('daysToKeep', () => {
  it('is half the planned days, rounded up', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(daysToKeep)).toEqual([1, 1, 2, 2, 3, 3, 4])
  })

  it('reads a missing or impossible plan as 1 to 7 days', () => {
    expect([0, Number.NaN, 12].map(daysToKeep)).toEqual([1, 1, 4])
  })
})

describe('streakOf', () => {
  it('is unlit until a week is kept, however many were short', () => {
    expect(streak([], '2026-11-18')).toBe('0 unlit')
    expect(streak(['2026-11-02'], '2026-11-04')).toBe('0 unlit')
    expect(streak(['2026-11-02'], '2026-12-08')).toBe('0 unlit')
  })

  it('goes up on the day the week is kept', () => {
    expect(streak([...NOV_1, NOV_8[0]], '2026-11-10')).toBe('1 burning')
    expect(streak([...NOV_1, ...NOV_8], '2026-11-11')).toBe('2 burning')
    // The third workout of that week adds nothing
    expect(streak([...NOV_1, ...NOV_8, '2026-11-13'], '2026-11-13')).toBe('2 burning')
  })

  it('counts days, not workouts', () => {
    expect(streak(['2026-11-02', '2026-11-02'], '2026-11-07')).toBe('0 unlit')
  })

  it('counts any day of the week, planned or not', () => {
    expect(streak(['2026-11-01', '2026-11-07'], '2026-11-07')).toBe('1 burning')
  })

  it('burns low after one short week, from Sunday on, and keeps the number', () => {
    const dates = [...NOV_1, ...NOV_8, NOV_15[0]]
    expect(streak(dates, '2026-11-21')).toBe('2 burning')
    expect(streak(dates, '2026-11-22')).toBe('2 low')
    expect(streak([...NOV_1, ...NOV_8], '2026-11-22')).toBe('2 low')
  })

  it('burns again once the next week is kept, and forgets the short one', () => {
    const dates = [...NOV_1, ...NOV_15]
    expect(streak(dates, '2026-11-18')).toBe('2 burning')
    // Short, kept, short: never two in a row
    expect(streak(dates, '2026-11-29')).toBe('2 low')
  })

  it('goes out after two short weeks in a row, and starts again at 1', () => {
    const dates = [...NOV_1, ...NOV_8, NOV_15[0], NOV_22[0]]
    expect(streak(dates, '2026-11-28')).toBe('2 low')
    expect(streak(dates, '2026-11-29')).toBe('0 out')
    expect(streak([...NOV_1, ...NOV_8], '2026-11-29')).toBe('0 out')
    expect(streak([...dates, ...NOV_29], '2026-12-02')).toBe('1 burning')
    // An empty week and a short one, in either order
    expect(streak([...NOV_1, NOV_15[0], ...NOV_22], '2026-11-25')).toBe('1 burning')
    expect(streak([...NOV_1, NOV_8[0], ...NOV_22], '2026-11-25')).toBe('1 burning')
  })

  it('does not count a short first week against the athlete', () => {
    // Started on a Friday
    expect(streak(['2026-11-06'], '2026-11-08')).toBe('0 unlit')
    expect(streak(['2026-11-06', ...NOV_8], '2026-11-15')).toBe('1 burning')
  })

  it("reads each workout on the athlete's own day", () => {
    // Saturday 2026-11-07, 9pm in New York (UTC-5) is Sunday 02:00 UTC
    const completedAt = [at('2026-11-02', 15), at('2026-11-08', 2)]
    expect(streak([], '2026-11-08', { completedAt, timezoneOffsetMinutes: 300 })).toBe('1 burning')
    expect(streak([], '2026-11-08', { completedAt })).toBe('0 unlit')
  })

  it('still counts workouts dated after today (clock skew)', () => {
    expect(streak([...NOV_1, ...NOV_8], '2026-11-08')).toBe('2 burning')
  })

  it('stays quick whatever date it is given', () => {
    const started = Date.now()
    expect(streak([...NOV_1, ...NOV_8], '9999-12-31')).toBe('0 out')
    const holds = [{ from: '2026-11-15', until: '9999-12-30' }]
    expect(streak([...NOV_1, ...NOV_8], '9999-12-31', { holds })).toBe('2 burning')
    expect(Date.now() - started).toBeLessThan(1000)
  })
})

describe('streakOf this week', () => {
  const thisWeek = (dates: string[], today: string, input: Partial<StreakInput> = {}) =>
    streakOf({
      completedAt: dates.map((date) => at(date)),
      workoutsPerWeek: 5,
      timezoneOffsetMinutes: 0,
      today,
      ...input,
    }).thisWeek

  it('has the days trained since Sunday, and the days that keep it', () => {
    expect(thisWeek([...NOV_1, NOV_8[0], NOV_8[0]], '2026-11-10')).toEqual({
      trained: 1,
      toKeep: 3,
    })
    expect(thisWeek(NOV_1, '2026-11-10')).toEqual({ trained: 0, toKeep: 3 })
    expect(thisWeek([], '2026-11-10')).toEqual({ trained: 0, toKeep: 3 })
  })

  it('goes by what this week planned', () => {
    const plannedInWeek = (week: number) => (week === weekOf(dateToDayNumber('2026-11-10')) ? 2 : 6)
    expect(thisWeek([], '2026-11-10', { plannedInWeek }).toKeep).toBe(1)
  })
})

describe('streakOf after the training days changed', () => {
  const week = (date: string) => weekOf(dateToDayNumber(date))

  it('judges each week by what it planned', () => {
    // Three a week, then five from November 15
    const plannedInWeek = (w: number) => (w < week('2026-11-15') ? 3 : 5)
    const dates = [...NOV_1, ...NOV_8, ...NOV_15]
    expect(streak(dates, '2026-11-22', { plannedInWeek })).toBe('2 low')
    expect(streak([...dates, '2026-11-20'], '2026-11-22', { plannedInWeek })).toBe('3 burning')
  })

  it('a week that planned nothing is never short', () => {
    const plannedInWeek = (w: number) => (w === week('2026-11-08') ? 0 : 3)
    expect(streak(NOV_1, '2026-11-15', { plannedInWeek })).toBe('1 burning')
    // The week after it is judged again
    expect(streak(NOV_1, '2026-11-22', { plannedInWeek })).toBe('1 low')
  })
})

describe('streakOf on hold', () => {
  it('shows the hold until the athlete says they are back', () => {
    const on = (today: string, until?: string) =>
      streak(NOV_1, today, { holds: [{ from: '2026-11-10', until }] })
    expect(on('2026-11-09', '2026-11-25')).toBe('1 burning')
    expect(on('2026-11-10')).toBe('1 held')
    // A phone with its date a day slow
    expect(on('2026-11-09')).toBe('1 held')
    expect(on('2026-12-30')).toBe('1 held')
    // Back in Tokyo, then flown west to the day before
    expect(on('2026-11-24', '2026-11-25')).toBe('1 burning')
    expect(on('2026-11-25', '2026-11-25')).toBe('1 burning')
  })

  it('no week with a held day in it is short', () => {
    // Tuesday the 10th to Wednesday the 25th touches three weeks
    const holds = [{ from: '2026-11-10', until: '2026-11-25' }]
    expect(streak(NOV_1, '2026-11-29', { holds })).toBe('1 burning')
    expect(streak(NOV_1, '2026-12-06', { holds })).toBe('1 low')
    expect(streak(NOV_1, '2026-12-13', { holds })).toBe('0 out')
    // Back on a Sunday: that week counts in full
    expect(
      streak(NOV_1, '2026-11-22', { holds: [{ from: '2026-11-10', until: '2026-11-15' }] })
    ).toBe('1 low')
  })

  it('a week trained once, then hurt, is not short', () => {
    const holds = [{ from: '2026-11-10', until: '2026-11-15' }]
    expect(streak([...NOV_1, '2026-11-09'], '2026-11-15', { holds })).toBe('1 burning')
  })

  it('leaves the fire as it was: a short week each side of a hold puts it out', () => {
    const holds = [{ from: '2026-11-15', until: '2026-11-22' }]
    expect(streak(NOV_1, '2026-11-22', { holds })).toBe('1 low')
    expect(streak(NOV_1, '2026-11-29', { holds })).toBe('0 out')
  })

  it('never takes back a day trained before or during it', () => {
    const holds = [{ from: '2026-11-11' }]
    expect(streak([...NOV_1, ...NOV_8], '2026-11-11', { holds })).toBe('2 held')
  })

  it('reads several holds', () => {
    const holds = [
      { from: '2026-11-22', until: '2026-11-29' },
      { from: '2026-11-08', until: '2026-11-15' },
    ]
    expect(streak([...NOV_1, ...NOV_15], '2026-11-29', { holds })).toBe('2 burning')
  })
})

describe('wentOut', () => {
  const out = (dates: string[], today: string, input: Partial<StreakInput> = {}) =>
    wentOut({
      completedAt: dates.map((date) => at(date)),
      workoutsPerWeek: 3,
      timezoneOffsetMinutes: 0,
      today,
      ...input,
    })

  it('is the first short week, and the Sunday it went out', () => {
    expect(out([...NOV_1, ...NOV_8], '2026-11-29')).toEqual({
      from: '2026-11-15',
      on: '2026-11-29',
    })
    // The same months later
    expect(out([...NOV_1, ...NOV_8], '2027-03-01')).toEqual({
      from: '2026-11-15',
      on: '2026-11-29',
    })
  })

  it('is null while it burns, before it was ever lit, and once it is lit again', () => {
    expect(out(NOV_1, '2026-11-15')).toBeNull()
    expect(out([NOV_1[0]], '2026-12-30')).toBeNull()
    expect(out([...NOV_1, ...NOV_29], '2026-12-02')).toBeNull()
  })

  it('is about the last fire, not an earlier one', () => {
    expect(out([...NOV_1, ...NOV_22], '2026-12-13')).toEqual({
      from: '2026-11-29',
      on: '2026-12-13',
    })
  })

  it('a hold over those weeks gives the number back', () => {
    const today = '2026-12-10'
    const { from } = out([...NOV_1, ...NOV_8], today)!
    expect(streak([...NOV_1, ...NOV_8], today, { holds: [{ from, until: today }] })).toBe(
      '2 burning'
    )
  })
})
