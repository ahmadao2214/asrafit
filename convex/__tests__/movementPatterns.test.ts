import { MOVEMENT_PATTERNS, movementPatternOf } from '../movementPatterns'
import { PHASE_EXERCISE_POOLS } from '../generateTemplates'
import { EXERCISES } from '../seedData'

const bySlug = new Map(EXERCISES.map((e) => [e.slug, e]))

/** Every slug a pool lists, at any phase, category, day type and level. */
function pooledSlugs(): Map<string, string[]> {
  const where = new Map<string, string[]>()
  for (const [phase, categories] of Object.entries(PHASE_EXERCISE_POOLS)) {
    for (const [category, days] of Object.entries(categories)) {
      for (const [dayType, tiers] of Object.entries(days)) {
        for (const [tier, slugs] of Object.entries(tiers as Record<string, string[]>)) {
          for (const slug of slugs) {
            const list = where.get(slug) ?? []
            list.push(`${phase}/${category}/${dayType}/${tier}`)
            where.set(slug, list)
          }
        }
      }
    }
  }
  return where
}

describe('movement patterns', () => {
  it('name every exercise a pool lists', () => {
    const missing = [...pooledSlugs().keys()].filter((slug) => !movementPatternOf(slug))
    expect(missing).toEqual([])
  })

  it('name every easier or harder version the runtime can swap in', () => {
    const missing = [...pooledSlugs().keys()].flatMap((slug) => {
      const { easier, harder } = bySlug.get(slug)?.progressions ?? {}
      return [easier, harder].filter((s): s is string => !!s && !movementPatternOf(s))
    })
    expect(missing).toEqual([])
  })

  it('list only exercises the library has', () => {
    expect(Object.keys(MOVEMENT_PATTERNS).filter((slug) => !bySlug.has(slug))).toEqual([])
  })

  it('agree with the pools on what core and recovery work is', () => {
    const wrong = [...pooledSlugs()].flatMap(([slug, where]) =>
      where
        .filter((w) => {
          const pattern = movementPatternOf(slug)
          // Core pools also hold a loaded carry and, unpicked, a glute bridge.
          if (w.includes('/core/')) return !['core', 'carry', 'hip'].includes(pattern ?? '')
          if (w.includes('/recovery/')) return pattern !== 'mobility' && pattern !== 'core'
          return false
        })
        .map((w) => `${w}: ${slug} is ${movementPatternOf(slug)}`)
    )
    expect(wrong).toEqual([])
  })

  it('put the lifts the ratios hinge on where a coach would', () => {
    expect(
      Object.fromEntries(
        [
          'goblet_squat',
          'bulgarian_split_squat',
          'lateral_lunge',
          'romanian_deadlift',
          'hip_thrust',
          'nordic_curl',
          'kettlebell_swing',
          'push_up',
          'push_press',
          'med_ball_chest_pass',
          'face_pull',
          'assisted_pull_up',
          'lat_pulldown',
          'med_ball_slam',
          'kneeling_med_ball_rotation',
          'box_jump',
        ].map((slug) => [slug, movementPatternOf(slug)])
      )
    ).toEqual({
      goblet_squat: 'knee',
      bulgarian_split_squat: 'knee',
      lateral_lunge: 'knee',
      romanian_deadlift: 'hip',
      hip_thrust: 'hip',
      nordic_curl: 'hip',
      kettlebell_swing: 'hip',
      push_up: 'horizontal_push',
      push_press: 'vertical_push',
      med_ball_chest_pass: 'horizontal_push',
      face_pull: 'horizontal_pull',
      assisted_pull_up: 'vertical_pull',
      lat_pulldown: 'vertical_pull',
      med_ball_slam: 'throw',
      kneeling_med_ball_rotation: 'rotation',
      box_jump: 'jump',
    })
  })
})
