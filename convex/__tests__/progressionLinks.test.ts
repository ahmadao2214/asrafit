import { EXERCISES, ALL_VALID_TAGS, EQUIPMENT_GLOSSARY } from '../seedData'
import { generateTemplate, PHASE_EXERCISE_POOLS } from '../generateTemplates'

/**
 * Easier and harder links between exercises (`progressions` in seedData).
 *
 * The runtime swaps an exercise for its `easier` or `harder` link, so a wrong link hands an
 * athlete the wrong move. The rules, with A and B any two exercises:
 *
 * 1. Order: `A.easier` is never harder than A, and `A.harder` never easier than A.
 * 2. Harder comes back down: if `A.harder = B`, then `B.easier` is A or one of A's own easier
 *    steps. Several exercises may share one easier step (box jump, depth jump and drop jump all
 *    regress to the drop landing), so going up from box jump and back down can land on that
 *    shared step, never on something harder than box jump.
 * 3. Easier leads back up: if `A.easier = B`, then B has a `harder` link.
 * 4. Every link names a library exercise other than itself, and no chain loops.
 */

type Difficulty = 'beginner' | 'intermediate' | 'advanced'
type Exercise = (typeof EXERCISES)[number] & {
  progressions?: { easier?: string; harder?: string }
}

const RANK: Record<Difficulty, number> = { beginner: 0, intermediate: 1, advanced: 2 }
const exercises = EXERCISES as readonly Exercise[]
const bySlug = new Map(exercises.map((e) => [e.slug, e]))
const linkOf = (slug: string, way: 'easier' | 'harder') => bySlug.get(slug)?.progressions?.[way]

/** A's easier steps, nearest first. Stops at a loop, which rule 4 reports. */
function easierChain(slug: string): string[] {
  const chain: string[] = []
  let next = linkOf(slug, 'easier')
  while (next && next !== slug && !chain.includes(next)) {
    chain.push(next)
    next = linkOf(next, 'easier')
  }
  return chain
}

const links = exercises.flatMap((e) =>
  (['easier', 'harder'] as const)
    .filter((way) => e.progressions?.[way])
    .map((way) => ({ from: e.slug, way, to: e.progressions![way]! }))
)

describe('new landing and Nordic exercises', () => {
  const added = [
    { slug: 'snap_down', difficulty: 'beginner', equipment: ['bodyweight'] },
    { slug: 'drop_landing', difficulty: 'beginner', equipment: ['plyo_box'] },
    { slug: 'band_assisted_nordic_curl', difficulty: 'intermediate', equipment: ['band'] },
  ] as const

  for (const { slug, difficulty, equipment } of added) {
    it(`${slug} is a complete library entry`, () => {
      const exercise = bySlug.get(slug)
      expect(exercise).toBeDefined()
      expect({
        slug,
        difficulty: exercise?.difficulty,
        equipment: exercise?.equipment,
      }).toEqual({ slug, difficulty, equipment })
      expect(exercise?.name).toBeTruthy()
      expect((exercise?.instructions ?? '').length).toBeGreaterThan(120)
      const badTags = (exercise?.tags ?? []).filter((t) => !ALL_VALID_TAGS.includes(t))
      expect(badTags).toEqual([])
      const badEquipment = (exercise?.equipment ?? []).filter(
        (item) => !EQUIPMENT_GLOSSARY.includes(item)
      )
      expect(badEquipment).toEqual([])
    })
  }

  it('teach the landing in each instruction: knees out over the toes, stick and hold', () => {
    for (const slug of ['snap_down', 'drop_landing']) {
      const text = bySlug.get(slug)?.instructions ?? ''
      expect({ slug, knees: /knees/i.test(text), stick: /stick/i.test(text) }).toEqual({
        slug,
        knees: true,
        stick: true,
      })
    }
    expect(bySlug.get('drop_landing')?.instructions).toMatch(/step off/i)
    // In front, the band would pull the athlete down instead of holding them back
    expect(bySlug.get('band_assisted_nordic_curl')?.instructions).toMatch(
      /band overhead and slightly behind/i
    )
  })

  it('are tagged as landing drills, so the scaler doses them as jumps', () => {
    for (const slug of ['snap_down', 'drop_landing']) {
      const tags = bySlug.get(slug)?.tags ?? []
      expect({
        slug,
        tags: ['plyometric', 'deceleration_mechanics'].filter((t) => tags.includes(t)),
      }).toEqual({ slug, tags: ['plyometric', 'deceleration_mechanics'] })
    }
  })
})

describe('landing and Nordic chains', () => {
  it.each([
    ['snap_down', undefined, 'drop_landing'],
    ['drop_landing', 'snap_down', 'box_jump'],
    ['box_jump', 'drop_landing', 'depth_jump'],
    ['depth_jump', 'drop_landing', 'drop_jump'],
    ['drop_jump', 'drop_landing', undefined],
    ['hamstring_curl', undefined, 'band_assisted_nordic_curl'],
    ['band_assisted_nordic_curl', 'hamstring_curl', 'nordic_curl'],
    ['nordic_curl', 'band_assisted_nordic_curl', undefined],
  ])('%s: easier %s, harder %s', (slug, easier, harder) => {
    expect({ easier: linkOf(slug, 'easier'), harder: linkOf(slug, 'harder') }).toEqual({
      easier,
      harder,
    })
  })

  it('fix the shoulder press and the throws that pointed at harder moves', () => {
    expect(linkOf('db_shoulder_press', 'easier')).toBe('half_kneeling_press')
    expect(linkOf('pike_pushup', 'harder')).toBe('wall_handstand_push_up')
    expect(linkOf('med_ball_chest_pass', 'easier')).toBeUndefined()
    expect(linkOf('med_ball_overhead_pass', 'easier')).toBeUndefined()
  })
})

describe('every progression link', () => {
  it('names a library exercise other than itself', () => {
    const bad = links.filter((l) => l.to === l.from || !bySlug.has(l.to))
    expect(bad).toEqual([])
  })

  it('never calls a harder exercise easier, or an easier one harder (rule 1)', () => {
    const inverted = links
      .filter((l) => {
        const from = RANK[bySlug.get(l.from)!.difficulty as Difficulty]
        const to = RANK[bySlug.get(l.to)!.difficulty as Difficulty]
        return l.way === 'easier' ? to > from : to < from
      })
      .map((l) => `${l.from}.${l.way} = ${l.to}`)
    expect(inverted).toEqual([])
  })

  it('comes back down from every harder link (rule 2)', () => {
    const stranded = links
      .filter((l) => l.way === 'harder')
      .filter((l) => {
        const back = linkOf(l.to, 'easier')
        return !back || ![l.from, ...easierChain(l.from)].includes(back)
      })
      .map((l) => `${l.from}.harder = ${l.to}, but ${l.to}.easier = ${linkOf(l.to, 'easier')}`)
    expect(stranded).toEqual([])
  })

  it('leads back up from every easier link (rule 3)', () => {
    const deadEnds = links
      .filter((l) => l.way === 'easier' && !linkOf(l.to, 'harder'))
      .map((l) => `${l.from}.easier = ${l.to}, which has no harder`)
    expect(deadEnds).toEqual([])
  })

  it('never loops (rule 4)', () => {
    const loops = exercises.flatMap((e) =>
      (['easier', 'harder'] as const).flatMap((way) => {
        const seen = new Set([e.slug])
        let next = linkOf(e.slug, way)
        while (next) {
          if (seen.has(next)) return [`${e.slug} via ${way}`]
          seen.add(next)
          next = linkOf(next, way)
        }
        return []
      })
    )
    expect(loops).toEqual([])
  })
})

describe('landing drills in the plans', () => {
  const powerDay = (category: 1 | 2, level: 'Novice' | 'Moderate') =>
    generateTemplate(category, 'GPP', level, 1, 3)
      .exercises.filter((e) => e.section === 'main')
      .map((e) => e.exerciseSlug)

  it('open the Novice GPP power day with the snap down, same size as before', () => {
    expect(PHASE_EXERCISE_POOLS.GPP[1].power.basic[0]).toBe('snap_down')
    expect(PHASE_EXERCISE_POOLS.GPP[2].power.basic[0]).toBe('snap_down')
    // Main work, then core, then the cooldown stretch.
    // The chest pass is the week's second push (three-day balance, slice 4).
    expect(powerDay(1, 'Novice')).toEqual([
      'snap_down',
      'med_ball_chest_pass',
      'kettlebell_swing',
      'plank',
      'hip_flexor_stretch',
    ])
    // Category 2 lands first, then still jumps.
    expect(powerDay(2, 'Novice')).toEqual([
      'snap_down',
      'pogo_hops',
      'med_ball_chest_pass',
      'plank',
      'hip_flexor_stretch',
    ])
  })

  it('put the drop landing before the box jump on the Moderate category 2 GPP power day', () => {
    expect(powerDay(2, 'Moderate')).toEqual([
      'drop_landing',
      'box_jump',
      'med_ball_slam',
      'deceleration_skater_jump',
      'pallof_press',
      'plank_shoulder_taps',
      'hip_flexor_stretch',
    ])
  })
})
