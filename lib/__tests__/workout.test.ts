import {
  parseReps,
  normalizeTrackedSets,
  isCardioExercise,
  mapIntensityToLevel,
  visibleEquipment,
  nextSetIndex,
  setTileLayout,
} from '../workout'

it.each([
  ['15', 15],
  ['08-12', 8],
  ['30s', 30],
  ['5+', 5],
  [' 3x10 ', 3],
  ['AMRAP', 10],
  ['', 10],
] as const)('reads the first rep count in "%s" or defaults to ten', (text, expected) => {
  expect(parseReps(text)).toBe(expected)
})

describe('normalizeTrackedSets', () => {
  it('pads tracked sets when prescription increases', () => {
    const sets = [
      { completed: false, skipped: false },
      { completed: true, skipped: false, repsCompleted: 8 },
      { completed: false, skipped: true },
    ]

    const normalized = normalizeTrackedSets(sets, 4)

    expect(normalized).toHaveLength(4)
    expect(normalized[1].repsCompleted).toBe(8)
    expect(normalized[3]).toEqual({ completed: false, skipped: false })
  })

  it('trims tracked sets when prescription decreases', () => {
    const sets = [
      { completed: true, skipped: false, repsCompleted: 8 },
      { completed: true, skipped: false, repsCompleted: 8 },
      { completed: false, skipped: false },
      { completed: false, skipped: false },
    ]

    const normalized = normalizeTrackedSets(sets, 3)

    expect(normalized).toHaveLength(3)
    expect(normalized[2]).toEqual({ completed: false, skipped: false })
  })

  it('keeps logged sets past a smaller prescription, so a resumed lift loses none', () => {
    const sets = [
      { completed: true, skipped: false, repsCompleted: 8 },
      { completed: true, skipped: false, repsCompleted: 8 },
      { completed: true, skipped: false, repsCompleted: 7 },
      { completed: false, skipped: false },
    ]

    const normalized = normalizeTrackedSets(sets, 2)

    expect(normalized).toHaveLength(3)
    expect(normalized[2].repsCompleted).toBe(7)
  })
})

describe('isCardioExercise', () => {
  it.each(['cardio', 'run', 'walk', 'jump', 'Plyometric', 'sprint', 'jog', 'conditioning'])(
    'recognizes %s among unrelated tags',
    (tag) => {
      expect(isCardioExercise(['strength', tag])).toBe(true)
    }
  )

  it('excludes lifts and untagged exercises', () => {
    expect(isCardioExercise(['strength', 'upper_body'])).toBe(false)
    expect(isCardioExercise([])).toBe(false)
  })
})

it.each([
  ['Low', 'low'],
  ['Moderate', 'medium'],
  ['High', 'high'],
  ['low', 'medium'],
] as const)('displays backend intensity %s as %s', (input, expected) => {
  expect(mapIntensityToLevel(input)).toBe(expected)
})

it('uses medium intensity when the backend omits the value', () => {
  expect(mapIntensityToLevel(undefined)).toBe('medium')
  expect(mapIntensityToLevel(null)).toBe('medium')
})

describe('visibleEquipment', () => {
  it('hides bodyweight, which needs nothing from the athlete', () => {
    expect(visibleEquipment(['bodyweight'])).toEqual([])
  })

  it('keeps real equipment and drops bodyweight beside it', () => {
    expect(visibleEquipment(['bodyweight', 'pull_up_bar'])).toEqual(['pull_up_bar'])
  })

  it("ignores case, spacing and 'none'", () => {
    expect(visibleEquipment([' Bodyweight ', 'None', 'dumbbell'])).toEqual(['dumbbell'])
  })

  it('handles missing equipment', () => {
    expect(visibleEquipment(undefined)).toEqual([])
  })
})

describe('nextSetIndex', () => {
  const set = (completed: boolean, skipped = false) => ({ completed, skipped })

  it('is the first set neither completed nor skipped', () => {
    expect(nextSetIndex([set(true), set(false, true), set(false), set(false)])).toBe(2)
  })

  it('is -1 when every set is done', () => {
    expect(nextSetIndex([set(true), set(false, true)])).toBe(-1)
  })
})

describe('setTileLayout', () => {
  it("makes every tile a third of the row, so a single set isn't full width", () => {
    expect(setTileLayout(340, 8)).toEqual({ tileWidth: 108 })
  })

  it('waits for the row to be measured', () => {
    expect(setTileLayout(0, 8)).toEqual({ tileWidth: undefined })
  })
})
