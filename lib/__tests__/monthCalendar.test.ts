import {
  dateOf,
  dayLabel,
  dayOf,
  dayTitle,
  daysRange,
  monthGrid,
  monthOf,
  monthTitle,
} from '../monthCalendar'

const day = (year: number, month: number, date: number) =>
  dayOf(new Date(year, month - 1, date, 12).getTime())
const month = (year: number, m: number) => year * 12 + m - 1

describe('days', () => {
  it('puts a time on the local day, up to midnight and from it', () => {
    const late = new Date(2026, 11, 16, 23, 59, 59).getTime()
    const midnight = new Date(2026, 11, 17, 0, 0, 0).getTime()
    expect(dayOf(midnight) - dayOf(late)).toBe(1)
    expect(dateOf(dayOf(late))).toEqual({ year: 2026, month: 11, date: 16 })
  })

  it('counts one day per day through both clock changes', () => {
    // US clocks change on Mar 8 and Nov 1, 2026. In a zone without them this holds anyway.
    for (const [m, d] of [
      [3, 7],
      [10, 31],
    ]) {
      const days = [0, 1, 2].map((i) => dayOf(new Date(2026, m - 1, d + i, 0, 30).getTime()))
      expect(days).toEqual([days[0], days[0] + 1, days[0] + 2])
    }
  })

  it('names a day in full and short', () => {
    expect(dayTitle(day(2026, 12, 17))).toBe('Thursday, December 17')
    expect(dayLabel(day(2026, 12, 20))).toBe('Sun, Dec 20')
  })
})

describe('monthGrid', () => {
  it('starts on the Sunday on or before the 1st and ends after the last day', () => {
    // December 2026: Tuesday the 1st to Thursday the 31st
    const grid = monthGrid(month(2026, 12))
    expect([dayLabel(grid.top), dayLabel(grid.first), dayLabel(grid.last), grid.weeks]).toEqual([
      'Sun, Nov 29',
      'Tue, Dec 1',
      'Thu, Dec 31',
      5,
    ])
  })

  it('takes four, five or six weeks', () => {
    // February 2026 starts on a Sunday and has 28 days; August 2026 starts on a Saturday
    expect(
      [month(2026, 2), month(2026, 12), month(2026, 8)].map((m) => monthGrid(m).weeks)
    ).toEqual([4, 5, 6])
  })

  it('crosses the year, and knows a leap February', () => {
    expect(monthTitle(month(2026, 12) + 1)).toBe('January 2027')
    expect(monthTitle(month(2027, 1) - 1, true)).toBe('Dec 2026')
    const leap = monthGrid(month(2028, 2))
    expect(leap.last - leap.first + 1).toBe(29)
    expect(monthOf(leap.last)).toBe(month(2028, 2))
  })

  it('runs from local midnight to local midnight', () => {
    const { from, to } = daysRange(day(2026, 11, 1), day(2026, 11, 30))
    expect(new Date(from)).toEqual(new Date(2026, 10, 1))
    expect(new Date(to)).toEqual(new Date(2026, 11, 1))
  })
})
