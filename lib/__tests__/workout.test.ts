import { normalizeTrackedSets, visibleEquipment, nextSetIndex } from '../workout'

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
