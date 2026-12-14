import {
  CORE_LIFT_NAMES,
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

describe('shortDateLabel', () => {
  it('reads as month and day', () => {
    expect(shortDateLabel(new Date(2026, 10, 15, 18).getTime())).toBe('Nov 15')
  })
})
