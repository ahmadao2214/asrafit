import {
  CORE_LIFT_NAMES,
  estimateProfileMax,
  MAX_SHEET_START_LB,
  maxSheetStart,
  shortDateLabel,
  toProfileFacts,
  toProfileMaxes,
} from '../profileScreen'

const PROGRAM = {
  phase: 'SPP',
  week: 3,
  skillLevel: 'Intermediate',
  sportName: 'Soccer',
  categoryName: 'Endurance',
}
const INTAKE = {
  preferredTrainingDaysPerWeek: 4,
  yearsOfExperience: 2,
  completedAt: new Date(2026, 8, 28, 10).getTime(),
}

describe('toProfileFacts', () => {
  it('maps the program and the latest intake to the facts Profile shows', () => {
    expect(
      toProfileFacts({
        name: 'Jordan Lee',
        email: 'j@example.com',
        program: PROGRAM,
        intake: INTAKE,
      })
    ).toEqual({
      name: 'Jordan Lee',
      email: 'j@example.com',
      sport: 'Soccer',
      skillLevel: 'Intermediate',
      phase: 'Train',
      week: 3,
      category: 'Endurance',
      daysPerWeek: 4,
      experience: '1–2 years',
      lastAssessment: 'Sep 28',
    })
  })

  it('leaves every program and intake fact null before they exist', () => {
    const facts = toProfileFacts({ name: 'Jordan Lee', email: null, program: null, intake: null })
    const { name, ...rest } = facts
    expect(name).toBe('Jordan Lee')
    expect(Object.values(rest).filter((v) => v !== null)).toEqual([])
  })

  it('names a blank account Athlete rather than showing an empty title', () => {
    expect(toProfileFacts({ name: '  ', email: null, program: null, intake: null }).name).toBe(
      'Athlete'
    )
  })

  it('keeps a very long name whole: the screen wraps it', () => {
    const name = 'Alexandra Montgomery-Okonkwo the Third'
    expect(toProfileFacts({ name, email: null, program: null, intake: null }).name).toBe(name)
  })
})

describe('toProfileMaxes', () => {
  it('orders the three core lifts and names them in sentence case', () => {
    const maxes = toProfileMaxes([
      { slug: 'trap_bar_deadlift', currentMax: 235, lastUpdated: 1 },
      { slug: 'back_squat', currentMax: 135, lastUpdated: 2 },
      { slug: 'bench_press', currentMax: null, lastUpdated: null },
    ])
    expect(maxes).toEqual([
      { slug: 'back_squat', name: 'Back squat', value: 135, lastUpdated: 2 },
      { slug: 'bench_press', name: 'Bench press', value: null, lastUpdated: null },
      { slug: 'trap_bar_deadlift', name: 'Trap bar deadlift', value: 235, lastUpdated: 1 },
    ])
  })

  it('leaves off a lift the query did not return, and any other slug', () => {
    const slugs = toProfileMaxes([
      { slug: 'back_squat', currentMax: 100, lastUpdated: null },
      { slug: 'front_squat', currentMax: 90, lastUpdated: null },
    ]).map((m) => m.slug)
    expect(slugs).toEqual(['back_squat'])
  })

  it('reads a zero max as not set', () => {
    expect(
      toProfileMaxes([{ slug: 'back_squat', currentMax: 0, lastUpdated: null }])[0].value
    ).toBeNull()
  })

  it('covers exactly the core lifts in convex/userMaxes.ts', () => {
    expect(Object.keys(CORE_LIFT_NAMES)).toEqual(['back_squat', 'bench_press', 'trap_bar_deadlift'])
  })
})

describe('maxSheetStart', () => {
  it('opens on the saved max, or the empty bar when none is set', () => {
    expect([
      maxSheetStart({ slug: 'back_squat', name: 'Back squat', value: 135 }),
      maxSheetStart({ slug: 'bench_press', name: 'Bench press', value: null }),
    ]).toEqual([135, MAX_SHEET_START_LB])
  })
})

describe('estimateProfileMax', () => {
  it.each([
    ['152.5', '1', 152.5],
    ['152,5', '1', 152.5],
    ['100', '5', 117],
    ['135', '10', 180],
    ['1500', '10', 2000],
  ] as const)('estimates %s lb for %s reps', (weight, reps, value) => {
    expect(estimateProfileMax(weight, reps)).toEqual({ value, error: null })
  })

  it('waits for both inputs without showing an error', () => {
    for (const [weight, reps] of [
      ['', ''],
      ['135', ''],
      ['135.', '5'],
      ['', '3'],
    ]) {
      expect(estimateProfileMax(weight, reps)).toEqual({ value: null, error: null })
    }
  })

  it.each(['0', '11', '-1', '2.5', '1.0', '1e1', '5x', 'Infinity'])(
    'rejects %s reps without stripping or rounding',
    (reps) => {
      expect(estimateProfileMax('135', reps)).toEqual({
        value: null,
        error: expect.stringContaining('1 to 10'),
      })
    }
  )

  it.each(['0', '-135', '135lb', '12.3.4', '1,000', 'NaN', 'Infinity', '1e2', '2000.1', '10000'])(
    'rejects an invalid load of %s instead of changing it',
    (weight) => {
      expect(estimateProfileMax(weight, '1')).toEqual({
        value: null,
        error: expect.stringContaining('weight'),
      })
    }
  )

  it('rejects a valid set if its rounded estimate would fall outside the save range', () => {
    for (const weight of ['0.1', '1501']) {
      expect(estimateProfileMax(weight, '10')).toEqual({
        value: null,
        error: expect.stringContaining('estimated max'),
      })
    }
  })
})

describe('shortDateLabel', () => {
  it('reads as month and day', () => {
    expect(shortDateLabel(new Date(2026, 10, 15, 18).getTime())).toBe('Nov 15')
  })
})
