import { experienceChangePreview } from '../experienceChange'
import { YEARS_CHOICES, skillLevelLabel, yearsChoiceFor } from '../firstRun'

const LEVELS = ['Novice', 'Moderate', 'Advanced']

describe('experienceChangePreview', () => {
  it.each(LEVELS.flatMap((level) => YEARS_CHOICES.map((c) => [level, c.value] as const)))(
    'from %s, picking %s names the level the server will save',
    (level, choice) => {
      const next = skillLevelLabel(choice)
      const { change, action } = experienceChangePreview(level, choice)
      expect([change, action]).toEqual(
        next === level
          ? [`Your plan stays ${level}.`, 'Save']
          : [`Your plan goes from ${level} to ${next}.`, `Switch to ${next}`]
      )
    }
  )

  it('says finished work is kept', () => {
    expect(experienceChangePreview('Novice', '3+').keeps).toContain('Finished and open workouts')
  })
})

describe('yearsChoiceFor', () => {
  it('reads back every choice', () => {
    expect(YEARS_CHOICES.map((c) => yearsChoiceFor(c.years))).toEqual(
      YEARS_CHOICES.map((c) => c.value)
    )
  })

  it('reads the exact years older intakes stored', () => {
    expect([0.5, 0.99, 2, 2.9, 12, -1].map(yearsChoiceFor)).toEqual([
      'new',
      'new',
      '1-2',
      '1-2',
      '3+',
      'new',
    ])
  })
})
