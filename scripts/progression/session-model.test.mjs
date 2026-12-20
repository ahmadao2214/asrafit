import {
  deviceSchedules,
  interleavings,
  retrySchedules,
  run,
  violations,
} from './session-model.mjs'

describe('session model schedules', () => {
  it('covers every order once and keeps each device in its own order', () => {
    expect(interleavings(['a', 'b'], ['c'])).toEqual([
      ['a', 'b', 'c'],
      ['a', 'c', 'b'],
      ['c', 'a', 'b'],
    ])
    const all = deviceSchedules()
    // 8 choose 4
    expect([all.length, new Set(all.map(String)).size]).toEqual([70, 70])
  })

  it('places each repeated request at every later point', () => {
    const all = retrySchedules()
    expect([all.length, new Set(all.map(String)).size]).toEqual([37, 37])
    const early = all.filter((schedule) =>
      schedule.some(
        (action, at) => action.endsWith("'") && schedule.indexOf(action.slice(0, -1)) > at
      )
    )
    expect(early).toEqual([])
  })
})

describe('session model rules', () => {
  it.each([
    ['two devices', deviceSchedules()],
    ['request retries', retrySchedules()],
  ])('%s keep acknowledged sets and move the program once', (_, schedules) => {
    for (const schedule of schedules) {
      const steps = run(schedule)
      expect(steps.flatMap(({ state }) => violations(state))).toEqual([])
      expect(steps.at(-1).state.moved).toBe(1)
    }
  })
})
