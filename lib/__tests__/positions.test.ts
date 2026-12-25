import { SPORTS } from '../../convex/seedData'
import {
  CATEGORY,
  categoryForPosition,
  isCategoryId,
  POSITION_SPORTS,
  positionChoice,
  positionQuestion,
} from '../positions'
import { knownSportSlug } from '../sportTokens'

describe('positions', () => {
  it('knows every sport in the catalog', () => {
    expect(SPORTS.filter((s) => !knownSportSlug(s.name)).map((s) => s.name)).toEqual([])
  })

  it('asks sixteen sports, with ids and top-bar words that fit', () => {
    expect(POSITION_SPORTS).toHaveLength(16)
    const choices = POSITION_SPORTS.flatMap((sport) => positionQuestion(sport)!.choices)
    expect(choices).toHaveLength(48)
    expect(choices.filter((c) => c.short.length > 10 || !isCategoryId(c.category))).toEqual([])
    for (const sport of POSITION_SPORTS) {
      const ids = positionQuestion(sport)!.choices.map((c) => c.id)
      expect(new Set(ids).size).toBe(ids.length)
    }
  })

  it('stacks cheerleading like a stunt, with every category where it was', () => {
    expect(positionQuestion('cheerleading')!.choices.map((c) => [c.id, c.category])).toEqual([
      ['flyer', CATEGORY.rotation],
      ['tumbler', CATEGORY.power],
      ['base', CATEGORY.strength],
    ])
  })

  it('leaves the other sports to their own category', () => {
    expect(positionQuestion('running')).toBeNull()
    expect(positionQuestion('pickleball')).toBeNull()
    expect(positionQuestion(null)).toBeNull()
  })

  it('reads an answer only for the sport that has it', () => {
    expect(positionChoice('soccer', 'striker')?.name).toBe('Striker')
    expect(positionChoice('soccer', 'guard')).toBeNull()
    expect(categoryForPosition('soccer', 'goalkeeper', 1)).toBe(7)
    expect(categoryForPosition('soccer', null, 1)).toBe(1)
  })
})
