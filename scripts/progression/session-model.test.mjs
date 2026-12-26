import {
  CORRECTION_HOURS,
  deviceSchedules,
  finished,
  interleavings,
  lateWrite,
  lateWrites,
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

describe('a phone that comes back after the finish', () => {
  const [planned, most] = [3, 5]
  const after = (hours) =>
    Object.fromEntries(
      lateWrites(planned, most).map((late) => [late.name, lateWrite(late, hours, planned, most)])
    )
  const was = finished(planned)

  it('fills empty places at any time and corrects its own set for a while', () => {
    for (const hours of [0, CORRECTION_HOURS, CORRECTION_HOURS + 1, 1000]) {
      const result = after(hours)
      expect(result['fills an empty set']).toEqual({
        sets: [10, 11, 12],
        told: false,
        tooLate: false,
      })
      expect(result['adds a set'].sets).toEqual([...was, 13])
      const canCorrect = hours <= CORRECTION_HOURS
      expect(result['corrects its own set']).toEqual({
        sets: canCorrect ? [20, 11, null] : was,
        told: !canCorrect,
        tooLate: !canCorrect,
      })
      expect(result['un-logs its own set']).toEqual({
        sets: canCorrect ? [null, 11, null] : was,
        told: !canCorrect,
        tooLate: !canCorrect,
      })
    }
  })

  it('never writes over the other phone’s set, past the limit, or an impossible value', () => {
    const refused = Object.entries(after(0)).filter(([, { told }]) => told)
    expect(refused.map(([name]) => name)).toEqual([
      'has another result for the other phone’s set',
      'adds one too many',
      'adds a thousandth set',
      'sends a negative weight',
      'sends a weight nobody lifts',
      'sends reps nobody does',
    ])
    expect(refused.map(([, { sets }]) => sets)).toEqual(
      refused.map(([name]) => (name === 'adds one too many' ? [...was, 13, 14] : was))
    )
  })
})
