import { chooseFinish, heavierLift, type BeforeFinish } from '../finish/choose'

const EXERCISES = [
  { exerciseId: 'squat', name: 'Back Squat' },
  { exerciseId: 'press', name: 'Bench Press' },
  { exerciseId: 'plank', name: 'Plank' },
]
const HEAVIEST = [
  { exerciseId: 'press', weight: 95 },
  { exerciseId: 'squat', weight: 145 },
]
const lift = (...weights: number[]) => heavierLift(EXERCISES, weights, HEAVIEST)

describe('heavierLift', () => {
  it('finds the exercise done with more weight than ever', () => {
    expect(lift(145, 100, 0)).toEqual({ name: 'Bench Press', weight: 100, before: 95 })
  })

  it('needs more weight: the same again is not it', () => {
    expect(lift(145, 95, 0)).toBeNull()
    expect(lift(0, 0, 0)).toBeNull()
  })

  it('does not count the first time an exercise has a weight', () => {
    expect(lift(0, 0, 25)).toBeNull()
  })

  it('has to beat a heavier weight that may have been for two dumbbells', () => {
    const known = [{ exerciseId: 'press', weight: 50, unsure: 60 }]
    expect(heavierLift(EXERCISES, [0, 55, 0], known)).toBeNull()
    expect(heavierLift(EXERCISES, [0, 65, 0], known)?.before).toBe(50)
  })

  it('names the heaviest when several went up', () => {
    expect(lift(150, 135, 0)?.name).toBe('Back Squat')
    expect(lift(150, 155, 0)?.name).toBe('Bench Press')
  })
})

describe('chooseFinish', () => {
  const before = (week: BeforeFinish['week']): BeforeFinish => ({ week, heaviest: HEAVIEST })
  const heavier = lift(150, 0, 0)

  it.each([
    ['an ordinary day', before(null), null, 'bump'],
    ['a heavier lift', before(null), heavier, 'drop'],
    ['the last workout of the week', before({ week: 3, workouts: 4 }), null, 'pour'],
    ['both', before({ week: 3, workouts: 4 }), heavier, 'pour'],
    ['nothing known yet', null, null, 'bump'],
  ] as const)('%s', (_, known, lifted, kind) => {
    expect(chooseFinish(known, lifted, 'basketball')).toBe(kind)
    // General Fitness opens a jar on the days others bump
    expect(chooseFinish(known, lifted, 'general-fitness')).toBe(kind === 'bump' ? 'jar' : kind)
  })
})
