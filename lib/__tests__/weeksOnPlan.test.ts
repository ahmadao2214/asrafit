import {
  localDayArgs,
  toLocalDayNumber,
  dateToDayNumber,
  datesInWeek,
  weekOf,
  weekStart,
} from '../weeksOnPlan'

/** A UTC hour on a date */
const at = (date: string, hourUtc: number) =>
  Date.parse(`${date}T${String(hourUtc).padStart(2, '0')}:00:00Z`)

describe('day helpers', () => {
  it('starts a week on Sunday', () => {
    const sunday = dateToDayNumber('2026-11-08')
    expect(weekStart(weekOf(sunday))).toBe(sunday)
    expect(weekOf(sunday + 6)).toBe(weekOf(sunday))
    expect(weekOf(sunday - 1)).toBe(weekOf(sunday) - 1)
  })

  it('lists the dates of a week, Sunday to Saturday', () => {
    const dates = datesInWeek(weekOf(dateToDayNumber('2026-11-09')))
    expect(dates).toHaveLength(7)
    expect([dates[0], dates[6]]).toEqual(['2026-11-08', '2026-11-14'])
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
