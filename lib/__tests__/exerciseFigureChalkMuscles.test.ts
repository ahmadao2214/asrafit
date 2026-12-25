import { EXERCISES } from '../../convex/seedData'
import { FIGURE_CLIP_BY_SLUG } from '../exerciseFigure/clips'
import {
  CHALK_MUSCLE_REGIONS,
  MUSCLE_PROFILES,
  MUSCLE_PROFILE_BY_SLUG,
  musclesForExercise,
} from '../exerciseFigure/chalk/muscles'

// The 16 regions and the ten reference exercises of the approved Chalk-Cel figure spec.
const SPEC_REGIONS = [
  'quads',
  'glutes',
  'hamstrings',
  'calves',
  'chest',
  'front_delts',
  'side_delts',
  'rear_delts',
  'lats',
  'upper_back',
  'biceps',
  'triceps',
  'forearms',
  'core',
  'lower_back',
  'hip_flexors',
]

const SPEC_REFERENCES: Record<string, { primary: string[]; supporting: string[] }> = {
  goblet_squat: { primary: ['quads', 'glutes'], supporting: ['core', 'upper_back'] },
  bench_press: { primary: ['chest'], supporting: ['triceps', 'front_delts'] },
  romanian_deadlift: {
    primary: ['hamstrings', 'glutes'],
    supporting: ['lower_back', 'upper_back'],
  },
  pull_up: { primary: ['lats'], supporting: ['biceps', 'upper_back', 'rear_delts'] },
  reverse_lunge: { primary: ['quads', 'glutes'], supporting: ['hamstrings', 'calves', 'core'] },
  box_jump: { primary: ['quads', 'glutes', 'calves'], supporting: ['hamstrings', 'core'] },
  db_bench_press: { primary: ['chest'], supporting: ['triceps', 'front_delts'] },
  worlds_greatest_stretch: {
    primary: ['hip_flexors', 'hamstrings', 'upper_back'],
    supporting: ['glutes', 'front_delts'],
  },
  overhead_press: {
    primary: ['front_delts', 'side_delts'],
    supporting: ['triceps', 'upper_back', 'core'],
  },
  plank: { primary: ['core'], supporting: ['front_delts', 'glutes', 'quads'] },
}

const figureSlugs = Object.keys(FIGURE_CLIP_BY_SLUG)

describe('Chalk-Cel exercise muscles', () => {
  it('uses exactly the 16 spec regions', () => {
    expect([...CHALK_MUSCLE_REGIONS]).toEqual(SPEC_REGIONS)
  })

  it('matches every spec reference exercise exactly', () => {
    for (const [slug, expected] of Object.entries(SPEC_REFERENCES)) {
      const actual = musclesForExercise(slug)
      expect({ slug, primary: [...actual.primary], supporting: [...actual.supporting] }).toEqual({
        slug,
        ...expected,
      })
    }
  })

  it('maps every figure slug, and only figure slugs', () => {
    expect(figureSlugs).toHaveLength(201)
    expect(Object.keys(MUSCLE_PROFILE_BY_SLUG).sort()).toEqual([...figureSlugs].sort())
  })

  it('maps only slugs that exist in the seed', () => {
    const seedSlugs = new Set(EXERCISES.map((e) => e.slug))
    const missing = Object.keys(MUSCLE_PROFILE_BY_SLUG).filter((slug) => !seedSlugs.has(slug))
    expect(missing).toEqual([])
  })

  it('points every slug at a defined profile', () => {
    const unknown = Object.entries(MUSCLE_PROFILE_BY_SLUG).filter(
      ([, name]) => !Object.hasOwn(MUSCLE_PROFILES, name)
    )
    expect(unknown).toEqual([])
  })

  it('keeps every profile to spec regions, without duplicates or overlap', () => {
    const valid = new Set<string>(SPEC_REGIONS)
    const problems: string[] = []
    for (const [name, { primary, supporting }] of Object.entries(MUSCLE_PROFILES)) {
      for (const r of [...primary, ...supporting]) if (!valid.has(r)) problems.push(`${name}: ${r}`)
      if (new Set(primary).size !== primary.length) problems.push(`${name}: duplicate primary`)
      if (new Set(supporting).size !== supporting.length)
        problems.push(`${name}: duplicate supporting`)
      for (const r of supporting) if (primary.includes(r)) problems.push(`${name}: ${r} in both`)
      if (primary.length === 0 && supporting.length > 0) problems.push(`${name}: supporting only`)
    }
    expect(problems).toEqual([])
  })

  it('leaves no profile unused', () => {
    const used = new Set(Object.values(MUSCLE_PROFILE_BY_SLUG))
    const unused = Object.keys(MUSCLE_PROFILES).filter(
      (name) => !used.has(name as keyof typeof MUSCLE_PROFILES)
    )
    expect(unused).toEqual([])
  })

  it('lights nothing for an unknown slug or a prototype key', () => {
    for (const slug of ['', 'not_an_exercise', 'toString', '__proto__', 'constructor']) {
      expect({ slug, ...musclesForExercise(slug) }).toEqual({ slug, primary: [], supporting: [] })
    }
  })

  it('lights nothing where the seed gives no evidence', () => {
    for (const slug of [
      'foam_roll_quads',
      'foam_roll_thoracic',
      'ankle_circles',
      'aggressive_dribble',
      'lateral_lean',
    ]) {
      expect({ slug, ...musclesForExercise(slug) }).toEqual({ slug, primary: [], supporting: [] })
    }
  })

  it('lights the quads the sled and tank pull instructions name', () => {
    for (const slug of ['sled_pull', 'tank_pull']) {
      const { instructions } = EXERCISES.find((e) => e.slug === slug)!
      expect(instructions).toContain('Feel it in your quads')
      expect({ slug, ...musclesForExercise(slug) }).toEqual({
        slug,
        primary: ['quads'],
        supporting: [],
      })
    }
  })

  it('agrees with explicit seed muscle tags', () => {
    const TAG_REGION: Record<string, string> = {
      hamstring: 'hamstrings',
      glute: 'glutes',
      hip_flexor: 'hip_flexors',
      chest: 'chest',
      rear_delt: 'rear_delts',
      quad_dominant: 'quads',
    }
    const mismatches: string[] = []
    for (const exercise of EXERCISES) {
      if (!Object.hasOwn(MUSCLE_PROFILE_BY_SLUG, exercise.slug)) continue
      const tags: readonly string[] = exercise.tags
      // Foam rolling tags name the rolled tissue, not the trained muscle.
      if (tags.includes('foam_rolling')) continue
      const { primary, supporting } = musclesForExercise(exercise.slug)
      const lit = new Set([...primary, ...supporting])
      for (const [tag, region] of Object.entries(TAG_REGION)) {
        if (tags.includes(tag) && !lit.has(region)) mismatches.push(`${exercise.slug}: ${tag}`)
      }
    }
    expect(mismatches).toEqual([])
  })

  it('returns frozen lists', () => {
    const { primary, supporting } = musclesForExercise('goblet_squat')
    expect(Object.isFrozen(primary)).toBe(true)
    expect(Object.isFrozen(supporting)).toBe(true)
  })
})
