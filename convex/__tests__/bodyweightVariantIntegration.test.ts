import { getBodyweightVariant } from '../intensityScaling'
import { EXERCISES } from '../seedData'

it.each([
  ['side_plank', 'GPP', '0-1', 'knee_side_plank'],
  ['broad_jump', 'SPP', '2-5', 'broad_jump'],
  ['deceleration_skater_jump', 'SSP', '6+', 'lateral_single_leg_bounds'],
  ['jump_squat', 'SSP', '6+', 'jump_squat'],
] as const)(
  'selects the seeded variant of %s for %s (%s years)',
  (slug, phase, years, expected) => {
    const exercise = EXERCISES.find((e) => e.slug === slug)
    expect(exercise).toBeDefined()
    expect(getBodyweightVariant(slug, phase, years, exercise?.progressions)).toEqual({
      slug: expected,
      isSubstituted: slug !== expected,
    })
  }
)
