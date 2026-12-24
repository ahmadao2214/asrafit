import { daysSummary, monthGrid, workoutShortName } from '../firstRunStory'

describe('daysSummary', () => {
  it('counts sessions and lists days Monday first', () => {
    expect(daysSummary([5, 1, 3])).toEqual({ count: '3 sessions a week', list: 'Mon / Wed / Fri' })
    expect(daysSummary([0])).toEqual({ count: '1 session a week', list: 'Sun' })
  })
})

describe('monthGrid', () => {
  it('pads to whole weeks, Sunday first, and disables today and earlier', () => {
    // November 2026 starts on a Sunday and has 30 days.
    const cells = monthGrid(2026, 10, new Date(2026, 10, 15, 9))
    expect(cells.length % 7).toBe(0)
    expect(cells[0]).toEqual({ day: 1, iso: '2026-11-01', disabled: true })
    expect(cells[14]).toEqual({ day: 15, iso: '2026-11-15', disabled: true })
    expect(cells[15]).toEqual({ day: 16, iso: '2026-11-16', disabled: false })
    // December 2026 starts on a Tuesday.
    expect(
      monthGrid(2026, 11, new Date(2026, 10, 15))
        .slice(0, 3)
        .map((c) => c?.day ?? null)
    ).toEqual([null, null, 1])
  })
})

describe('workoutShortName', () => {
  it('drops the block suffix', () => {
    expect(workoutShortName('Lower Body A - Foundation')).toBe('Lower Body A')
    expect(workoutShortName('Power & Conditioning')).toBe('Power & Conditioning')
  })
})
