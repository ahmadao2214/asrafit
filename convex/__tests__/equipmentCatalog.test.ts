import { APPROVED_SWAPS, missingGear, TEST_SWAPS } from '../equipmentCatalog'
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

describe('coaching review', () => {
  it('keeps production empty pending explicit review, with deterministic E2E examples only', () => {
    expect(APPROVED_SWAPS).toEqual({})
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
