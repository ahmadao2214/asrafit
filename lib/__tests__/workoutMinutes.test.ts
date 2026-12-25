import { SETUP_SECONDS, shownMinutes, workoutMinutes, type TimedRow } from '../workoutMinutes'

const row = (over: Partial<TimedRow> = {}): TimedRow => ({
  kind: 'lift',
  sets: 3,
  reps: '10',
  restSeconds: 60,
  buildUp: false,
  ...over,
})
const seconds = (over?: Partial<TimedRow>) => Math.round(workoutMinutes([row(over)]) * 60)

describe('workoutMinutes', () => {
  it('counts the work, the rest between sets, and getting to the exercise', () => {
    expect(seconds()).toBe(3 * 30 + 2 * 60 + SETUP_SECONDS.exercise)
    expect(seconds({ sets: 1, restSeconds: 600 })).toBe(30 + SETUP_SECONDS.exercise)
    expect(seconds({ sets: 1, reps: '30s each side' })).toBe(60 + SETUP_SECONDS.exercise)
  })

  it('adds up to two lighter sets before a lift given as a share of a max', () => {
    const plain = seconds()
    expect(seconds({ buildUp: true }) - plain).toBe(2 * SETUP_SECONDS.buildUpSet)
    expect(seconds({ sets: 1, buildUp: true }) - seconds({ sets: 1 })).toBe(
      SETUP_SECONDS.buildUpSet
    )
  })

  it('takes less time to start a warm-up drill or the cooldown', () => {
    expect(seconds({ kind: 'warmup', sets: 1, reps: '30s' })).toBe(30 + SETUP_SECONDS.warmupDrill)
    expect(seconds({ kind: 'cooldown', sets: 1, reps: '30s' })).toBe(30 + SETUP_SECONDS.cooldown)
  })

  it('takes no time for a row with no sets', () => {
    expect(seconds({ sets: 0, buildUp: true })).toBe(0)
  })
})

describe('shownMinutes', () => {
  it.each([
    [0, 5],
    [2, 5],
    [26.9, 25],
    [27.5, 30],
    [52.49, 50],
    [52.5, 55],
    [53, 55],
  ])('shows %s as %s', (minutes, shown) => expect(shownMinutes(minutes)).toBe(shown))
})
