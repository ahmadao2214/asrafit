import {
  deviceSchedules,
  interleavings,
  retrySchedules,
  run,
  shortest,
  violations,
} from './session-model.mjs'

const check = (schedule) =>
  run(schedule).map(({ action, outcome, state }) => ({
    action,
    outcome,
    broken: violations(state),
  }))
const breaks = (rule) => (trace) => trace.at(-1).broken.includes(rule)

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
  it('loses an acknowledged set when both devices opened before either saved', () => {
    const traces = deviceSchedules().map(check)
    expect(traces.filter(breaks('lostSet')).length).toBe(30)
    expect(shortest(traces, 'lostSet')).toEqual(['A.open', 'B.open', 'A.save', 'B.save'])
    expect(traces.filter(breaks('movedTwice'))).toEqual([])
  })

  it('moves the program twice only when an advance is repeated', () => {
    const traces = retrySchedules().map(check)
    const repeated = traces.filter((trace) => trace.some(({ action }) => action === "A.advance'"))
    expect(traces.filter(breaks('movedTwice'))).toEqual(repeated)
    expect(traces.filter(breaks('lostSet'))).toEqual([])
  })
})
