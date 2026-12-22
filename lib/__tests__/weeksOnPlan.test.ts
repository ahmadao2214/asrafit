import {
  weeksOnPlan,
  localDayArgs,
  toLocalDayNumber,
  dateToDayNumber,
  datesInWeek,
  weekOf,
  weekStart,
} from '../weeksOnPlan'

// Weeks start on Sunday: 2026-10-25, 11-01, 11-08, 11-15, 11-22
// Their Mondays: 2026-10-26, 11-02, 11-09, 11-16, 11-23
/** Noon UTC on a date, so the UTC tests never sit near midnight */
const at = (date: string, hourUtc = 12) =>
  Date.parse(`${date}T${String(hourUtc).padStart(2, '0')}:00:00Z`)
const utc = { timezoneOffsetMinutes: 0 }

/** A Mon/Wed/Fri athlete's sessions for the week starting on a Monday */
const monWedFri = (monday: string) => {
  const d = dateToDayNumber(monday)
  return [0, 2, 4].map((offset) => new Date((d + offset) * 86_400_000 + 12 * 3_600_000).getTime())
}

describe('weeksOnPlan', () => {
  it('is 0 with no workouts', () => {
    expect(weeksOnPlan({ completedAt: [], workoutsPerWeek: 3, today: '2026-11-18', ...utc })).toBe(
      0
    )
  })

  it('counts consecutive full weeks, including this week once it is on plan', () => {
    const completedAt = [
      ...monWedFri('2026-11-02'),
      ...monWedFri('2026-11-09'),
      ...monWedFri('2026-11-16'),
    ]
    expect(weeksOnPlan({ completedAt, workoutsPerWeek: 3, today: '2026-11-21', ...utc })).toBe(3)
  })

  it('counts a week by how many workouts were done, on any days', () => {
    // Scheduled Mon/Wed/Fri, trained Sun/Tue/Thu instead
    const completedAt = [
      ...monWedFri('2026-11-02'),
      at('2026-11-08'),
      at('2026-11-10'),
      at('2026-11-12'),
    ]
    expect(weeksOnPlan({ completedAt, workoutsPerWeek: 3, today: '2026-11-16', ...utc })).toBe(2)
  })

  it('counts two workouts on one day as two', () => {
    const completedAt = [
      at('2026-11-02', 9),
      at('2026-11-02', 15),
      at('2026-11-09'),
      at('2026-11-11'),
    ]
    expect(weeksOnPlan({ completedAt, workoutsPerWeek: 2, today: '2026-11-12', ...utc })).toBe(2)
  })

  it('does not let the week in progress end the streak before it is over', () => {
    // Two full weeks; this week has one of three so far
    const completedAt = [...monWedFri('2026-11-02'), ...monWedFri('2026-11-09'), at('2026-11-16')]
    expect(weeksOnPlan({ completedAt, workoutsPerWeek: 3, today: '2026-11-18', ...utc })).toBe(2)
  })

  it('starts over after a finished week falls short', () => {
    const completedAt = [
      ...monWedFri('2026-10-26'),
      ...monWedFri('2026-11-02'),
      at('2026-11-09'), // 1 of 3
      ...monWedFri('2026-11-16'),
    ]
    expect(weeksOnPlan({ completedAt, workoutsPerWeek: 3, today: '2026-11-21', ...utc })).toBe(1)
  })

  it('ends at 0 after a whole week with no workouts', () => {
    const completedAt = [...monWedFri('2026-11-02'), ...monWedFri('2026-11-09')]
    expect(weeksOnPlan({ completedAt, workoutsPerWeek: 3, today: '2026-11-24', ...utc })).toBe(0)
  })

  it('does not count a short first week against the athlete (a program can start midweek)', () => {
    // Started on a Friday with one workout, then two full weeks
    const completedAt = [at('2026-11-06'), ...monWedFri('2026-11-09'), ...monWedFri('2026-11-16')]
    expect(weeksOnPlan({ completedAt, workoutsPerWeek: 3, today: '2026-11-21', ...utc })).toBe(2)
  })

  it('does not end the streak while the program is paused', () => {
    const completedAt = [...monWedFri('2026-11-02'), ...monWedFri('2026-11-09')]
    const pausedAt = at('2026-11-15')
    expect(
      weeksOnPlan({ completedAt, workoutsPerWeek: 3, today: '2026-11-25', pausedAt, ...utc })
    ).toBe(2)
  })

  it('means the same for a 2-day and a 7-day program', () => {
    const twoDay = [at('2026-11-02'), at('2026-11-05'), at('2026-11-09'), at('2026-11-12')]
    expect(
      weeksOnPlan({ completedAt: twoDay, workoutsPerWeek: 2, today: '2026-11-16', ...utc })
    ).toBe(2)
    // Two whole weeks, Sunday Nov 1 to Saturday Nov 14
    const sevenDay = Array.from(
      { length: 14 },
      (_, i) => (dateToDayNumber('2026-11-01') + i) * 86_400_000 + 43_200_000
    )
    expect(
      weeksOnPlan({
        completedAt: sevenDay,
        workoutsPerWeek: 7,
        today: '2026-11-15',
        ...utc,
      })
    ).toBe(2)
    // Six of seven is short: the finished week ends the run, from Sunday on
    const short = sevenDay.slice(0, 13)
    expect(
      weeksOnPlan({
        completedAt: short,
        workoutsPerWeek: 7,
        today: '2026-11-14',
        ...utc,
      })
    ).toBe(1)
    expect(
      weeksOnPlan({
        completedAt: short,
        workoutsPerWeek: 7,
        today: '2026-11-15',
        ...utc,
      })
    ).toBe(0)
  })

  it('treats a missing or out-of-range weekly count as 1 to 7', () => {
    const completedAt = [at('2026-11-02'), at('2026-11-09')]
    expect(
      weeksOnPlan({
        completedAt,
        workoutsPerWeek: 0,
        today: '2026-11-16',
        ...utc,
      })
    ).toBe(2)
    expect(
      weeksOnPlan({
        completedAt,
        workoutsPerWeek: Number.NaN,
        today: '2026-11-16',
        ...utc,
      })
    ).toBe(2)
    expect(weeksOnPlan({ completedAt, workoutsPerWeek: 12, today: '2026-11-10', ...utc })).toBe(0)
  })

  it('counts a Sunday workout toward the week it starts, not the one before', () => {
    // Mon and Wed, then Sunday Nov 8: two of three in the first week, and the
    // Sunday opens the next, which Tue and Thu fill
    const completedAt = [
      at('2026-11-02'),
      at('2026-11-04'),
      at('2026-11-08'),
      at('2026-11-10'),
      at('2026-11-12'),
    ]
    expect(
      weeksOnPlan({
        completedAt,
        workoutsPerWeek: 3,
        today: '2026-11-13',
        ...utc,
      })
    ).toBe(1)
    // Without that Sunday the second week is short
    expect(
      weeksOnPlan({
        completedAt: completedAt.filter((ts) => ts !== at('2026-11-08')),
        workoutsPerWeek: 3,
        today: '2026-11-15',
        ...utc,
      })
    ).toBe(0)
  })

  it('ends the streak on Sunday when the week that just finished was short', () => {
    const completedAt = [...monWedFri('2026-11-02'), ...monWedFri('2026-11-09'), at('2026-11-16')]
    const on = (today: string) => weeksOnPlan({ completedAt, workoutsPerWeek: 3, today, ...utc })
    expect(on('2026-11-21')).toBe(2)
    expect(on('2026-11-22')).toBe(0)
  })

  it("puts a Saturday-night workout in the athlete's week, west of UTC", () => {
    // Saturday 2026-11-07, 9pm in New York (UTC-5) is Sunday 02:00 UTC
    const saturdayNight = at('2026-11-08', 2)
    const completedAt = [
      at('2026-11-02', 15),
      at('2026-11-04', 15),
      saturdayNight,
      at('2026-11-10', 15),
      at('2026-11-12', 15),
    ]
    const newYork = { timezoneOffsetMinutes: 300 }
    const streak = (workoutsPerWeek: number, zone: { timezoneOffsetMinutes: number }) =>
      weeksOnPlan({
        completedAt,
        workoutsPerWeek,
        today: '2026-11-13',
        ...zone,
      })
    // New York: 3 then 2 so far. UTC: 2 in the short first week, then 3.
    expect([streak(3, newYork), streak(3, utc)]).toEqual([1, 1])
    expect(streak(2, newYork)).toBe(2)
    expect(
      weeksOnPlan({
        completedAt,
        workoutsPerWeek: 3,
        today: '2026-11-15',
        ...newYork,
      })
    ).toBe(0)
    expect(
      weeksOnPlan({
        completedAt,
        workoutsPerWeek: 3,
        today: '2026-11-15',
        ...utc,
      })
    ).toBe(1)
  })

  it('keeps a noon workout in its week across a clock change', () => {
    // US clocks go back on Sunday 2026-11-01. The workout two days before was
    // logged at UTC-4 and is read at UTC-5.
    const completedAt = [
      at('2026-10-26', 16),
      at('2026-10-28', 16),
      at('2026-10-30', 16),
      ...monWedFri('2026-11-02'),
    ]
    expect(
      weeksOnPlan({
        completedAt,
        workoutsPerWeek: 3,
        today: '2026-11-07',
        timezoneOffsetMinutes: 300,
      })
    ).toBe(2)
  })

  it('ends the run on an empty finished week between two trained ones', () => {
    const completedAt = [
      ...monWedFri('2026-10-26'),
      ...monWedFri('2026-11-09'),
      ...monWedFri('2026-11-16'),
    ]
    expect(weeksOnPlan({ completedAt, workoutsPerWeek: 3, today: '2026-11-21', ...utc })).toBe(2)
  })

  it('does work per session, not per week, whatever dates it is given (Greptile P1)', () => {
    const completedAt = [...monWedFri('2026-11-02'), ...monWedFri('2026-11-09')]
    const started = Date.now()
    expect(weeksOnPlan({ completedAt, workoutsPerWeek: 3, today: '9999-12-31', ...utc })).toBe(0)
    expect(
      weeksOnPlan({
        completedAt,
        workoutsPerWeek: 3,
        today: '2026-11-16',
        timezoneOffsetMinutes: 1e12,
      })
    ).toBe(0)
    expect(Date.now() - started).toBeLessThan(1000)
  })

  it('counts sessions dated after today (clock skew)', () => {
    const completedAt = [...monWedFri('2026-11-02'), ...monWedFri('2026-11-09')]
    expect(weeksOnPlan({ completedAt, workoutsPerWeek: 3, today: '2026-11-08', ...utc })).toBe(2)
  })
})

describe('day helpers', () => {
  it('starts a week on Sunday', () => {
    const sunday = dateToDayNumber('2026-11-08')
    expect(weekStart(weekOf(sunday))).toBe(sunday)
    expect(weekOf(sunday + 6)).toBe(weekOf(sunday))
    expect(weekOf(sunday - 1)).toBe(weekOf(sunday) - 1)
  })

  it('buckets a timestamp into the local day', () => {
    // 2026-11-16 03:00 UTC is still the 15th in Los Angeles (UTC-8)
    expect(toLocalDayNumber(at('2026-11-16', 3), 480)).toBe(dateToDayNumber('2026-11-15'))
    expect(toLocalDayNumber(at('2026-11-16', 3), 0)).toBe(dateToDayNumber('2026-11-16'))
    // East of UTC: 22:00 UTC is the next day in Tokyo (UTC+9)
    expect(toLocalDayNumber(at('2026-11-16', 22), -540)).toBe(dateToDayNumber('2026-11-17'))
  })

  it('gives the local date and offset for the query', () => {
    const now = new Date(2026, 10, 16, 23, 30)
    expect(localDayArgs(now)).toEqual({
      today: '2026-11-16',
      timezoneOffsetMinutes: now.getTimezoneOffset(),
    })
  })
})

describe('weeksOnPlan after the training days changed', () => {
  const week = (monday: string) => weekOf(dateToDayNumber(monday))
  /** Three a week, then two from November 9 */
  const threeThenTwo = (w: number) => (w < week('2026-11-09') ? 3 : 2)
  const twoAWeek = [at('2026-11-09'), at('2026-11-12'), at('2026-11-16'), at('2026-11-19')]
  const run = (completedAt: number[], plannedInWeek: (week: number) => number, today: string) =>
    weeksOnPlan({ completedAt, workoutsPerWeek: 3, plannedInWeek, today, ...utc })

  it('judges each week by what it planned', () => {
    const completedAt = [...monWedFri('2026-10-26'), ...monWedFri('2026-11-02'), ...twoAWeek]
    expect(run(completedAt, threeThenTwo, '2026-11-24')).toBe(4)
    // Two of three in the week before the change ends the run there
    const short = completedAt.filter((ts) => ts !== at('2026-11-06'))
    expect(run(short, threeThenTwo, '2026-11-24')).toBe(2)
  })

  it('a week that planned nothing never ends the streak', () => {
    const planned = (empty: string) => (w: number) => (w === week(empty) ? 0 : 1)
    const between = [at('2026-11-02'), at('2026-11-16')]
    expect(run(between, planned('2026-11-09'), '2026-11-18')).toBe(2)
    // The same gap with a workout planned in it does
    expect(run(between, planned('2026-11-23'), '2026-11-18')).toBe(1)
    const last = [at('2026-11-09'), at('2026-11-16')]
    expect(run(last, planned('2026-11-23'), '2026-12-01')).toBe(2)
    // The week after it is judged again
    expect(run(last, planned('2026-11-23'), '2026-12-08')).toBe(0)
  })

  it('lists the dates of a week, Sunday to Saturday', () => {
    const dates = datesInWeek(week('2026-11-09'))
    expect(dates).toHaveLength(7)
    expect([dates[0], dates[6]]).toEqual(['2026-11-08', '2026-11-14'])
  })
})
