import { currentPhaseWord, trainingCategory, TRAINING_CATEGORIES } from '../trainingScience'

describe('trainingCategory', () => {
  it('names each training category', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((id) => trainingCategory(id)?.name)).toEqual([
      'Endurance',
      'Power',
      'Rotation',
      'Strength',
      'Speed',
      'Defense',
      'Keeper',
    ])
  })

  it('has no category for a missing or unknown id', () => {
    expect([trainingCategory(null), trainingCategory(undefined), trainingCategory(9)]).toEqual([
      null,
      null,
      null,
    ])
  })

  it('keeps phase codes out of the copy', () => {
    const copy = JSON.stringify(TRAINING_CATEGORIES)
    expect(copy.match(/\b(GPP|SPP|SSP)\b/g)).toBeNull()
  })
})

describe('currentPhaseWord', () => {
  it('turns the phase code into its word, or null with no program', () => {
    expect([
      currentPhaseWord('GPP'),
      currentPhaseWord('SPP'),
      currentPhaseWord('SSP'),
      currentPhaseWord(null),
    ]).toEqual(['Build', 'Train', 'Sharpen', null])
  })
})
