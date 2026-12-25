import {
  HOME_SWAPS,
  POWER_DAY_SWAPS,
  missingGear,
  relevantHomeGear,
  TEST_SWAPS,
  unloadedAtHome,
} from '../equipmentCatalog'
import { DAYS, generateTemplate, PHASES, SKILL_LEVELS, WEEKS } from '../generateTemplates'
import { EXERCISES } from '../seedData'
import { generateWarmupPrescriptions } from '../warmupSequences'
import { FIGURE_CLIP_BY_SLUG } from '../../lib/exerciseFigure/clips'

const bySlug = new Map(EXERCISES.map((exercise) => [exercise.slug, exercise]))
const allGear = ['bench', 'dumbbell', 'kettlebell', 'pull_up_bar', 'band']

function atHome(slug: string, ...gear: string[]) {
  const exercise = bySlug.get(slug)
  if (!exercise) throw new Error(`Unknown exercise: ${slug}`)
  return missingGear(exercise, { mode: 'home', gear })
}

describe('equipment availability', () => {
  it('preserves the whole catalog at the gym', () => {
    expect(EXERCISES.filter((e) => missingGear(e, { mode: 'gym', gear: [] }).length)).toEqual([])
  })

  it('allows floor and wall, and uses the seed for incomplete legacy rows', () => {
    const home = { mode: 'home' as const, gear: [] }
    expect(missingGear({ slug: 'floor_drill', equipment: ['floor', 'wall'] }, home)).toEqual([])
    expect(missingGear({ slug: 'unloaded' }, home)).toEqual([])
    expect(missingGear({ slug: 'back_squat' }, home)).toEqual(['barbell', 'rack'])
    expect(missingGear({ slug: 'trap_bar_deadlift', equipment: [] }, home)).toEqual(['trap bar'])
    expect(missingGear({ slug: 'incline_push_up', equipment: ['bodyweight'] }, home)).toEqual([
      'bench',
    ])
    expect(missingGear({ slug: 'reverse_lunge', equipment: ['box'] }, home)).toEqual(['box'])
    expect(atHome('wall_push_up')).toEqual([])
  })

  it('keeps unfamiliar gear visible even beside bodyweight and ignores unsupported settings', () => {
    const exercise = { slug: 'drill', equipment: ['bodyweight', 'jump_rope', 'jump_rope'] }
    expect(missingGear(exercise, { mode: 'home', gear: ['jump_rope'] })).toEqual(['jump rope'])
    expect(atHome('back_squat', 'barbell', 'rack')).toEqual(['barbell', 'rack'])
  })

  it('only drops the optional load on bodyweight variants', () => {
    for (const slug of ['reverse_lunge', 'walking_lunge', 'lateral_lunge', 'cossack_squat']) {
      expect(atHome(slug)).toEqual([])
    }
    for (const slug of ['incline_push_up', 'decline_push_up', 'single_leg_hip_thrust']) {
      expect(atHome(slug)).toEqual(['bench'])
      expect(atHome(slug, 'bench')).toEqual([])
    }
    expect(atHome('bird_dog_band')).toEqual(['resistance band'])
    expect(atHome('bird_dog_band', 'band')).toEqual([])
    expect(atHome('assisted_pistol_squat', ...allGear)).toEqual(['TRX straps or support stick'])
  })

  it('requires both implements and names only the missing ones', () => {
    expect(atHome('bench_press', 'bench')).toEqual(['barbell', 'rack'])
    for (const slug of ['db_bench_press', 'db_row', 'bulgarian_split_squat']) {
      expect(atHome(slug, 'bench')).toEqual(['dumbbells'])
      expect(atHome(slug, 'dumbbell')).toEqual(['bench'])
      expect(atHome(slug, 'bench', 'dumbbell')).toEqual([])
    }
    expect(atHome('pull_up')).toEqual(['pull-up bar'])
    expect(atHome('pull_up', 'pull_up_bar')).toEqual([])
    expect(atHome('assisted_pull_up', 'pull_up_bar')).toEqual(['resistance band'])
    expect(atHome('assisted_pull_up', 'band')).toEqual(['pull-up bar'])
    expect(atHome('assisted_pull_up', 'band', 'pull_up_bar')).toEqual([])
    expect(atHome('weighted_pull_up', 'pull_up_bar', 'band')).toEqual(['dumbbells'])
    expect(atHome('weighted_pull_up', 'pull_up_bar', 'dumbbell')).toEqual([])
    expect(atHome('step_up', ...allGear)).toEqual(['box'])
    expect(atHome('step_up', 'box', 'dumbbell')).toEqual([])
    expect(atHome('incline_db_press', ...allGear)).toEqual(['incline bench'])
  })

  it('accepts either implement for a genuine choice and reports it as one choice', () => {
    for (const slug of ['goblet_squat', 'farmers_carry', 'single_leg_rdl', 'half_kneeling_press']) {
      expect(atHome(slug)).toEqual(['dumbbells or kettlebell'])
      expect(atHome(slug, 'dumbbell')).toEqual([])
      expect(atHome(slug, 'kettlebell')).toEqual([])
    }
    for (const slug of ['face_pull', 'pallof_press', 'pallof_press_march']) {
      expect(atHome(slug)).toEqual(['resistance band or cable machine'])
      expect(atHome(slug, 'band')).toEqual([])
    }
    expect(atHome('single_leg_squat_box', 'bench')).toEqual([])
    expect(atHome('inverted_row', ...allGear)).toEqual(['rings or barbell and rack'])
    expect(atHome('front_rack_carry', 'kettlebell')).toEqual([])
    expect(atHome('kettlebell_swing', 'dumbbell')).toEqual(['kettlebell'])
    expect(atHome('romanian_deadlift', 'dumbbell')).toEqual([])
  })

  it('includes mini bands with bands and checks warmup props', () => {
    const drill = { slug: 'drill', equipment: ['mini_band'] }
    expect(missingGear(drill, { mode: 'home', gear: [] })).toEqual(['mini band'])
    expect(missingGear(drill, { mode: 'home', gear: ['band'] })).toEqual([])
    expect(atHome('shoulder_pass_through', 'band')).toEqual([])
    expect(atHome('foam_roll_quads', ...allGear)).toEqual(['foam roller'])
    expect(atHome('med_ball_chest_pass_warmup', ...allGear)).toEqual(['medicine ball'])
    expect(atHome('box_jump_warmup', ...allGear)).toEqual(['plyometric box'])
    // One Box covers both of the seed's box tags, and straps cover rings and TRX
    expect(atHome('box_jump_warmup', 'box')).toEqual([])
    expect(atHome('med_ball_chest_pass_warmup', 'medicine_ball')).toEqual([])
    // Ticking the ball brings the chest pass back instead of Push-Up
    expect(atHome('med_ball_chest_pass', 'medicine_ball')).toEqual([])
    expect(atHome('inverted_row', 'suspension_trainer')).toEqual([])
    expect(atHome('assisted_pistol_squat', 'suspension_trainer')).toEqual([])
    expect(atHome('trx_row', 'suspension_trainer')).toEqual([])
  })

  it('respects setup requirements omitted or mislabeled in the seed', () => {
    expect(atHome('nordic_curl', ...allGear)).toEqual(['ankle anchor or partner'])
    expect(atHome('band_assisted_nordic_curl', ...allGear)).toEqual([
      'ankle anchor or partner',
      'overhead band anchor',
    ])
    expect(atHome('overhead_plate_carry', ...allGear)).toEqual(['weight plate'])
    expect(atHome('assisted_squat')).toEqual(['sturdy support'])
    expect(atHome('landmine_press')).toEqual(['barbell', 'landmine attachment'])
    expect(atHome('hamstring_curl')).toEqual(['leg curl machine'])
  })
})

describe('Home replacements', () => {
  const rank = { beginner: 0, intermediate: 1, advanced: 2 }
  const bare = { mode: 'home' as const, gear: [] }
  const needsGear = (slug: string) => missingGear(bySlug.get(slug)!, bare).length > 0

  it('lists real, demoed movements that are never advanced or harder than the source', () => {
    const problems: string[] = []
    for (const [source, targets] of [
      ...Object.entries(HOME_SWAPS),
      ...Object.entries(POWER_DAY_SWAPS),
    ]) {
      const from = bySlug.get(source)
      if (!from || !needsGear(source)) problems.push(`${source}: needs no replacement`)
      if (new Set(targets).size !== targets.length) problems.push(`${source}: repeats a target`)
      for (const target of targets) {
        const to = bySlug.get(target)
        if (!to || !from) problems.push(`${source} > ${target}: unknown`)
        else if (to.difficulty === 'advanced' || rank[to.difficulty] > rank[from.difficulty])
          problems.push(`${source} > ${target}: harder`)
        if (target === source) problems.push(`${source}: replaces itself`)
        if (!FIGURE_CLIP_BY_SLUG[target]) problems.push(`${source} > ${target}: no demo`)
      }
    }
    expect(problems).toEqual([])
  })

  it('ends every list in a movement that needs no gear, so bare Home is bodyweight', () => {
    const loaded = Object.entries(HOME_SWAPS)
      .filter(([, targets]) => needsGear(targets[targets.length - 1]))
      .map(([source]) => source)
    expect(loaded).toEqual([])
  })

  it('covers every generated lift and warm-up that needs gear', () => {
    const generated = new Set<string>()
    for (const category of [1, 2, 3, 4, 5, 6, 7] as const) {
      for (const phase of PHASES) {
        for (const skill of SKILL_LEVELS) {
          for (const week of WEEKS) {
            for (const day of DAYS) {
              for (const row of generateTemplate(category, phase, skill, week, day).exercises) {
                generated.add(row.exerciseSlug)
              }
            }
          }
        }
      }
    }
    const uncovered = [...generated].filter((slug) => needsGear(slug) && !HOME_SWAPS[slug])
    expect(uncovered).toEqual([])
  })

  it('prefers the loaded version when the athlete has the gear', () => {
    const first = (slug: string, ...gear: string[]) =>
      HOME_SWAPS[slug].find((target) => atHome(target, ...gear).length === 0)
    expect(first('back_squat')).toBe('bodyweight_squat')
    expect(first('back_squat', 'kettlebell')).toBe('goblet_squat')
    expect(first('bench_press')).toBe('push_up')
    expect(first('bench_press', 'dumbbell', 'bench')).toBe('db_bench_press')
    expect(first('bench_press', 'dumbbell')).toBe('sa_db_floor_press')
    expect(first('pull_up')).toBe('reverse_plank')
    expect(first('pull_up', 'band')).toBe('band_row')
    expect(first('pull_up', 'suspension_trainer')).toBe('inverted_row')
    expect(first('box_jump_warmup')).toBe('vertical_jump_warmup')
  })

  it('treats an optional load as bodyweight only when the athlete has no dumbbells at Home', () => {
    const home = (...gear: string[]) => ({ mode: 'home' as const, gear })
    expect(unloadedAtHome('reverse_lunge', home())).toBe(true)
    expect(unloadedAtHome('reverse_lunge', home('band'))).toBe(true)
    expect(unloadedAtHome('reverse_lunge', home('dumbbell'))).toBe(false)
    expect(unloadedAtHome('reverse_lunge', { mode: 'gym', gear: [] })).toBe(false)
    expect(unloadedAtHome('goblet_squat', home())).toBe(false)
  })

  it('offers only the Home options a workout or its replacements can use', () => {
    // Back squat: goblet squat (DB or KB) and split squat (DB + bench) can replace it
    const rows = (...slugs: string[]) => slugs.map((slug) => ({ slug }))
    expect(relevantHomeGear(rows('back_squat'), HOME_SWAPS)).toEqual([
      'dumbbell',
      'bench',
      'kettlebell',
    ])
    expect(relevantHomeGear(rows('med_ball_chest_pass'), HOME_SWAPS)).toEqual(['medicine_ball'])
    // A bodyweight workout offers nothing
    expect(relevantHomeGear(rows('push_up', 'plank', 'bodyweight_squat'), HOME_SWAPS)).toEqual([])
    // An optional load still counts
    expect(relevantHomeGear(rows('reverse_lunge'), HOME_SWAPS)).toEqual(['dumbbell'])
    // A source with no replacement list still offers its own gear
    expect(relevantHomeGear(rows('pull_up'), {})).toEqual(['pull_up_bar'])
    // A stored row's extra prop is offered, so its "Needs" can be met
    expect(relevantHomeGear([{ slug: 'push_up', equipment: ['bench'] }], HOME_SWAPS)).toEqual([
      'bench',
    ])
  })

  it('keeps the E2E examples apart from the live list', () => {
    expect(TEST_SWAPS).toEqual({
      bench_press: ['push_up'],
      back_squat: ['bodyweight_squat'],
      tall_kneeling_pallof_hold: ['bear_crawl_hold'],
    })
    for (const [source, targets] of Object.entries(TEST_SWAPS)) {
      expect(atHome(source).length).toBeGreaterThan(0)
      for (const target of targets) {
        expect(atHome(target)).toEqual([])
        expect(bySlug.get(target)?.difficulty).toBe('beginner')
        expect(FIGURE_CLIP_BY_SLUG[target]).toBeDefined()
      }
    }
    expect(TEST_SWAPS.trap_bar_deadlift).toBeUndefined()
  })

  it('exercises a real warmup phase and dose without repeating the target in the same warmup', () => {
    const upper = generateWarmupPrescriptions('upper_a')
    const source = upper.find((row) => row.exerciseSlug === 'tall_kneeling_pallof_hold')
    const [target] = TEST_SWAPS.tall_kneeling_pallof_hold
    expect(upper.some((row) => row.exerciseSlug === target)).toBe(false)
    const lower = generateWarmupPrescriptions('lower_a')
    const expected = { warmupPhase: 'core_isometric', sets: 1, reps: '20s', restSeconds: 0 }
    expect(source).toMatchObject(expected)
    expect(lower.find((row) => row.exerciseSlug === target)).toMatchObject(expected)
  })
})
