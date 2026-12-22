import { slotFromParam, workoutRoute } from '../workoutSlot'

describe('workoutRoute', () => {
  const slot = { phase: 'GPP', week: 3, day: 1 } as const

  it("names the week's copy, and the tab it was opened from", () => {
    expect(workoutRoute('t1', { slot, from: 'program' })).toBe(
      '/(athlete)/workout/t1?from=program&slot=GPP-3-1'
    )
    expect(workoutRoute('t1', { slot })).toBe('/(athlete)/workout/t1?slot=GPP-3-1')
  })

  it('is the plain route with neither', () => {
    expect(workoutRoute('t1')).toBe('/(athlete)/workout/t1')
    expect(workoutRoute('t1', { slot: null })).toBe('/(athlete)/workout/t1')
  })
})

describe('slotFromParam', () => {
  it('reads back what workoutRoute writes', () => {
    expect(slotFromParam('SSP-8-12')).toEqual({ phase: 'SSP', week: 8, day: 12 })
  })

  it('is undefined for a missing or malformed param, so the workout opens without a copy', () => {
    for (const param of [undefined, '', 'GPP', 'GPP-3', 'OFF-3-1', 'GPP-3-1-2', 'GPP-x-1']) {
      expect(slotFromParam(param)).toBeUndefined()
    }
  })
})
