import {
  CORE_LIFT_NAMES,
  estimateProfileMax,
  liftList,
  maxSheetDraft,
  noMaxesSet,
  shortDateLabel,
  toProfileFacts,
  toProfileMaxes,
} from '../profileScreen'

const PROGRAM = {
  phase: 'SPP',
  week: 3,
  skillLevel: 'Intermediate',
  sportName: 'Soccer',
  gppCategoryId: 5,
  position: 'striker',
  asksPosition: true,
  equipmentSetup: { mode: 'home' as const, gear: ['bench' as const] },
}
const INTAKE = {
  preferredTrainingDaysPerWeek: 4,
  yearsOfExperience: 2,
  completedAt: new Date(2026, 8, 28, 10).getTime(),
  intakeType: 'initial',
}

describe('toProfileFacts', () => {
  it('calls a sport what the app calls it now', () => {
    const sportOf = (sportName: string | null) =>
      toProfileFacts({ name: 'Jordan Lee', program: { ...PROGRAM, sportName }, intakes: [INTAKE] })
        .sport
    expect(
      ['Cross Country', 'Running', 'Track (Sprints/Jumps)', 'Racquetball', null].map(sportOf)
    ).toEqual(['Running', 'Running', 'Track (Sprints/Jumps)', 'Racquetball', null])
  })

  it('maps the program and the latest intake to the facts Profile shows', () => {
    expect(
      toProfileFacts({
        name: 'Jordan Lee',
        gender: 'female',
        program: PROGRAM,
        intakes: [INTAKE],
      })
    ).toEqual({
      name: 'Jordan Lee',
      gender: 'Female',
      sport: 'Soccer',
      skillLevel: 'Intermediate',
      category: 'Speed',
      position: { label: 'Position', name: 'Striker' },
      daysPerWeek: 4,
      trainingDays: null,
      equipment: 'Home',
      experience: '1–2 years',
    })
  })

  it('has a position to show only where the app asks for one', () => {
    const position = (more: object) =>
      toProfileFacts({ name: 'Jordan Lee', program: { ...PROGRAM, ...more }, intakes: [] }).position
    expect(position({ position: null })).toEqual({ label: 'Position', name: null })
    expect(position({ asksPosition: false })).toBeNull()
    expect(position({ sportName: 'Pickleball' })).toBeNull()
    expect(position({ sportName: 'Swimming', position: 'sprint' })?.label).toBe('Event')
  })

  it('shows a corrected experience', () => {
    const correction = {
      ...INTAKE,
      yearsOfExperience: 0,
      completedAt: new Date(2026, 10, 3, 10).getTime(),
      intakeType: 'correction',
    }
    const facts = toProfileFacts({
      name: 'Jordan Lee',
      program: PROGRAM,
      intakes: [correction, INTAKE],
    })
    expect(facts).toMatchObject({ experience: 'New to training' })
  })

  it('leaves every program and intake fact null before they exist', () => {
    const facts = toProfileFacts({
      name: 'Jordan Lee',
      program: null,
      intakes: [],
    })
    const { name, ...rest } = facts
    expect(name).toBe('Jordan Lee')
    expect(Object.values(rest).filter((v) => v !== null)).toEqual([])
  })

  it('names a blank account Athlete rather than showing an empty title', () => {
    expect(toProfileFacts({ name: '  ', program: null, intakes: [] }).name).toBe('Athlete')
  })

  it('keeps a very long name whole: the screen wraps it', () => {
    const name = 'Alexandra Montgomery-Okonkwo the Third'
    expect(toProfileFacts({ name, program: null, intakes: [] }).name).toBe(name)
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
      {
        slug: 'bench_press',
        name: 'Bench press',
        value: null,
        lastUpdated: null,
      },
      {
        slug: 'trap_bar_deadlift',
        name: 'Trap bar deadlift',
        value: 235,
        lastUpdated: 1,
      },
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

describe('maxSheetDraft', () => {
  it('opens a saved max as a one-rep set, and an unset lift blank', () => {
    expect([
      maxSheetDraft({ slug: 'back_squat', name: 'Back squat', value: 135 }),
      maxSheetDraft({ slug: 'bench_press', name: 'Bench press', value: null }),
    ]).toEqual([
      { weight: '135', reps: '1' },
      { weight: '', reps: '' },
    ])
  })
})

describe('noMaxesSet', () => {
  const lifts = (...values: (number | null)[]) =>
    values.map((value, i) => ({
      slug: 'back_squat' as const,
      name: `L${i}`,
      value,
    }))
  it('is true only when every lift is in and unset', () => {
    expect([
      noMaxesSet(lifts(null, null, null)),
      noMaxesSet(lifts(135, null, null)),
      noMaxesSet(lifts(135, 145, 235)),
      noMaxesSet([]),
    ]).toEqual([true, false, false, false])
  })
})

describe('liftList', () => {
  it('names the lifts in words', () => {
    expect([
      liftList(Object.values(CORE_LIFT_NAMES).map((name) => ({ name }))),
      liftList([{ name: 'Back squat' }]),
    ]).toEqual(['Back squat, Bench press and Trap bar deadlift', 'Back squat'])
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
      ['135.', '5'],
      ['135.', ''],
      ['', '3'],
    ]) {
      expect(estimateProfileMax(weight, reps)).toEqual({
        value: null,
        error: null,
      })
    }
  })

  it('asks for reps once a valid weight has none (#374)', () => {
    for (const reps of ['', '  ']) {
      expect(estimateProfileMax('95', reps)).toEqual({
        value: null,
        error: 'Enter reps (1 for a known max).',
      })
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
