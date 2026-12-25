import { CONDITIONING_NOTE } from './intensityScaling'
import { EXERCISES } from './seedData'

// Ordered, directional pairs: the first target the athlete has the gear for,
// and that the workout doesn't already use, replaces the source. Every list
// ends in movements that need no gear, so Home with nothing checked is a
// bodyweight workout wherever the workout hasn't already used them all. A lift
// left with none stays visible with its missing gear and a Skip.
//
// PROVISIONAL (#276, 2026-12-17): these are engineering's best guess, live at
// the owner's request and not yet reviewed by the coach. The seed has no
// bodyweight pull, so the last resort for a row or pull-up (reverse plank,
// reverse bear crawl) is the weakest guess here. See docs/equipment-review.md.
const noGearPull = ['reverse_plank', 'reverse_bear_crawl']
const rows = ['trx_row', 'band_row', ...noGearPull]
const bridges = ['single_leg_glute_bridge', 'glute_bridge', 'reverse_plank']
const rotation = ['bicycle_crunch', 'ab_bicycle']
const crawls = ['bear_crawl', 'reverse_bear_crawl', 'plank', 'side_plank', 'hollow_body_hold']

export const HOME_SWAPS: Readonly<Record<string, readonly string[]>> = {
  // Squat and single-leg
  back_squat: ['goblet_squat', 'bulgarian_split_squat', 'bodyweight_squat', 'reverse_lunge'],
  front_squat: ['goblet_squat', 'bulgarian_split_squat', 'bodyweight_squat', 'reverse_lunge'],
  goblet_squat: ['bodyweight_squat', 'reverse_lunge', 'walking_lunge'],
  bulgarian_split_squat: ['single_leg_squat_box', 'reverse_lunge', 'walking_lunge'],
  assisted_pistol_squat: ['single_leg_squat_box', 'reverse_lunge', 'cossack_squat'],
  single_leg_squat_box: ['reverse_lunge', 'walking_lunge', 'bodyweight_squat'],
  low_box_step_up: ['reverse_lunge', 'walking_lunge', 'bodyweight_squat'],
  deficit_reverse_lunge: ['reverse_lunge', 'walking_lunge', 'lateral_lunge'],
  step_up: ['low_box_step_up', 'reverse_lunge', 'walking_lunge'],
  lateral_step_up: ['low_box_step_up', 'lateral_lunge', 'reverse_lunge'],

  // Hinge
  trap_bar_deadlift: ['romanian_deadlift', 'goblet_squat', ...bridges],
  conventional_deadlift: ['romanian_deadlift', 'kettlebell_swing', ...bridges],
  romanian_deadlift: ['single_leg_rdl', ...bridges],
  single_leg_rdl: bridges,
  kickstand_rdl: bridges,
  single_leg_deadlift: bridges,
  hip_thrust: ['glute_bridge', 'single_leg_glute_bridge', 'reverse_plank'],
  single_leg_hip_thrust: bridges,
  nordic_curl: bridges,
  // No jump here: a swing has no landing
  kettlebell_swing: bridges,
  band_assisted_nordic_curl: bridges,
  hamstring_curl: bridges,

  // Push
  bench_press: ['db_bench_press', 'sa_db_floor_press', 'push_up', 'diamond_pushup'],
  db_bench_press: ['sa_db_floor_press', 'push_up', 'incline_push_up', 'wall_push_up'],
  incline_db_press: ['db_bench_press', 'sa_db_floor_press', 'push_up', 'wall_push_up'],
  sa_db_bench_press: ['sa_db_floor_press', 'push_up', 'diamond_pushup'],
  sa_rotational_bench_press: ['sa_db_floor_press', 'push_up', 'plank_shoulder_taps'],
  incline_bench_press: ['db_bench_press', 'sa_db_floor_press', 'decline_push_up', 'push_up'],
  sa_db_floor_press: ['push_up', 'wall_push_up'],
  incline_push_up: ['wall_push_up', 'push_up'],
  decline_push_up: ['push_up', 'diamond_pushup'],
  db_shoulder_press: ['half_kneeling_press', 'push_up', 'wall_push_up'],
  half_kneeling_press: ['push_up', 'wall_push_up'],
  overhead_press: ['half_kneeling_press', 'pike_pushup', 'push_up'],
  landmine_press: ['half_kneeling_press', 'pike_pushup', 'push_up'],
  push_press: ['half_kneeling_press', 'pike_pushup', 'explosive_pushup'],

  // Pull
  pull_up: ['inverted_row', ...rows],
  weighted_pull_up: ['pull_up', 'inverted_row', ...rows],
  assisted_pull_up: ['negative_pull_up', 'inverted_row', ...rows],
  lat_pulldown: ['assisted_pull_up', 'negative_pull_up', 'inverted_row', ...rows],
  negative_pull_up: rows,
  scapular_pull_up: rows,
  inverted_row: rows,
  elevated_inverted_row: ['inverted_row', ...rows],
  feet_elevated_inverted_row: ['inverted_row', 'trx_row', 'kroc_row', 'band_row', ...noGearPull],
  db_row: rows,
  kroc_row: rows,
  chest_supported_row: ['db_row', ...rows],
  face_pull: ['trx_row', ...noGearPull],

  // Trunk
  pallof_press: ['bird_dog', 'side_plank', 'dead_bug'],
  pallof_press_march: ['plank_shoulder_taps', 'bird_dog', 'side_plank'],
  cable_woodchop: ['band_woodchop', ...rotation],
  low_high_woodchop: ['band_woodchop', ...rotation],
  band_woodchop: rotation,
  kneeling_med_ball_rotation: ['band_woodchop', ...rotation],
  bird_dog_band: ['bird_dog', 'dead_bug', 'plank_shoulder_taps'],
  hanging_leg_raise: ['lying_leg_raise', 'hollow_body_hold', 'dead_bug'],
  toes_to_bar: ['lying_leg_raise', 'hollow_body_hold', 'mountain_climbers'],

  // Jumps and throws. A replacement is never harder than its source.
  box_jump: ['jump_squat', 'broad_jump', 'standing_long_jump'],
  depth_jump: ['pogo_hops', 'jump_squat', 'consecutive_broad_jumps'],
  drop_jump: ['pogo_hops', 'consecutive_broad_jumps', 'jump_squat'],
  drop_landing: ['bodyweight_squat', 'pogo_hops'],
  med_ball_slam: ['mountain_climbers', 'squat_thrust'],
  rotational_med_ball_slam: ['skater_jump', 'skater_hops', 'bicycle_crunch'],
  med_ball_rotational_throw: ['band_woodchop', 'skater_jump', 'bicycle_crunch'],
  med_ball_chest_pass: ['push_up', 'wall_push_up'],
  med_ball_overhead_pass: ['broad_jump', 'skater_jump'],

  // Carries and sleds
  trap_bar_carry: ['farmers_carry', 'suitcase_carry', ...crawls],
  front_rack_carry: ['goblet_carry', 'farmers_carry', ...crawls],
  zercher_carry: ['goblet_carry', 'front_rack_carry', ...crawls],
  goblet_carry: crawls,
  farmers_carry: crawls,
  suitcase_carry: ['bear_crawl', 'side_plank'],
  sled_push: ['bear_crawl', 'mountain_climbers'],
  sled_pull: crawls,
  single_arm_overhead_carry: crawls,

  // Conditioning machines (#394): the same timed intervals with no gear,
  // closest movement first. Two rows of one block each get their own.
  air_bike: ['high_knees', 'mountain_climbers'],
  rower: ['mountain_climbers', 'high_knees'],
  ski_erg: ['mountain_climbers', 'high_knees'],

  // Warm-ups: the replacement keeps the phase, dose and rest
  med_ball_chest_pass_warmup: ['explosive_pushup_warmup', 'vertical_jump_warmup'],
  med_ball_overhead_throw_warmup: ['vertical_jump_warmup', 'broad_jump_warmup'],
  box_jump_warmup: ['vertical_jump_warmup', 'broad_jump_warmup'],
  shoulder_pass_through: ['arm_circles', 'arm_cross_body_stretch'],
  tall_kneeling_pallof_hold: ['bear_crawl_hold', 'hollow_body_hold', 'quadruped_belly_lift'],
}

// The usual strength-day replacements can put conditioning (mountain
// climbers) or slow strength work (bridges) before the power block is done.
// Keep these alternatives local to the new power days. The push-up drill
// includes a knees-down version and gets a main-work dose outside warm-up.
export const POWER_DAY_SWAPS: typeof HOME_SWAPS = {
  ...HOME_SWAPS,
  drop_landing: ['snap_down'],
  kettlebell_swing: ['snap_down', 'skater_jump'],
  med_ball_chest_pass: ['explosive_pushup_warmup'],
  med_ball_slam: ['snap_down', 'pogo_hops', 'skater_jump'],
  med_ball_rotational_throw: ['skater_jump', 'ascending_skater_jumps'],
  rotational_med_ball_slam: ['ascending_skater_jumps', 'skater_jump'],
}

export function swapsForTemplate(rows: readonly { notes?: string }[], swaps: typeof HOME_SWAPS) {
  return swaps === HOME_SWAPS && rows.some((row) => row.notes === CONDITIONING_NOTE)
    ? POWER_DAY_SWAPS
    : swaps
}

/** For the E2E persona only, so its journey doesn't move when HOME_SWAPS does. */
export const TEST_SWAPS: Readonly<Record<string, readonly string[]>> = {
  bench_press: ['push_up'],
  back_squat: ['bodyweight_squat'],
  tall_kneeling_pallof_hold: ['bear_crawl_hold'],
}

// What each Home choice makes available, in the seed's own equipment tags.
const homeOptions = new Map<string, readonly string[]>([
  ['dumbbell', ['dumbbell']],
  ['band', ['band', 'mini_band']],
  ['bench', ['bench']],
  ['kettlebell', ['kettlebell']],
  ['pull_up_bar', ['pull_up_bar']],
  ['box', ['box', 'plyo_box']],
  ['medicine_ball', ['medicine_ball']],
  ['suspension_trainer', ['trx', 'rings']],
])
const seedGear = new Map(EXERCISES.map((exercise) => [exercise.slug, exercise.equipment]))

// A flat equipment list normally means ALL items are required, even alongside
// "bodyweight". Only these movements offer a choice of implement or support.
const freeWeight = ['dumbbell', 'kettlebell']
const barOrDumbbells = ['barbell', 'dumbbell']
const bandOrCable = ['band', 'cable_machine']
const alternatives = new Map<string, string[]>([
  ['goblet_squat', freeWeight],
  ['single_leg_rdl', freeWeight],
  ['kickstand_rdl', freeWeight],
  ['single_leg_deadlift', freeWeight],
  ['goblet_carry', freeWeight],
  ['farmers_carry', freeWeight],
  ['suitcase_carry', freeWeight],
  ['single_arm_overhead_carry', freeWeight],
  ['waiter_carry', freeWeight],
  ['double_overhead_carry', freeWeight],
  ['half_kneeling_press', freeWeight],
  ['front_rack_carry', ['kettlebell', 'barbell']],
  ['romanian_deadlift', barOrDumbbells],
  ['overhead_press', barOrDumbbells],
  ['push_press', barOrDumbbells],
  ['face_pull', bandOrCable],
  ['pallof_press', bandOrCable],
  ['pallof_press_march', bandOrCable],
  ['single_leg_squat_box', ['box', 'bench']],
  ['inverted_row', ['rings', 'barbell_and_rack']],
  ['assisted_pistol_squat', ['trx', 'support_stick']],
  ['shoulder_pass_through', ['band', 'dowel']],
  // The load on these four can be left off.
  ['reverse_lunge', ['bodyweight', 'dumbbell']],
  ['walking_lunge', ['bodyweight', 'dumbbell']],
  ['lateral_lunge', ['bodyweight', 'dumbbell']],
  ['cossack_squat', ['bodyweight', 'dumbbell']],
])

// The seed's tags alone miss equipment explicitly required by the instructions.
const requirements = new Map<string, string[]>([
  ['assisted_squat', ['sturdy_support']],
  ['nordic_curl', ['ankle_anchor']],
  ['band_assisted_nordic_curl', ['band', 'ankle_anchor', 'overhead_anchor']],
  ['overhead_plate_carry', ['weight_plate']],
  ['landmine_press', ['barbell', 'landmine_attachment']],
  ['hamstring_curl', ['leg_curl_machine']],
])

const names = new Map([
  ['dumbbell', 'dumbbells'],
  ['band', 'resistance band'],
  ['mini_band', 'mini band'],
  ['pull_up_bar', 'pull-up bar'],
  ['plyo_box', 'plyometric box'],
  ['ez_bar', 'EZ curl bar'],
  ['trx', 'TRX straps'],
  ['bar', 'fixed bar'],
  ['tank', 'push-pull sled'],
  ['ankle_anchor', 'ankle anchor or partner'],
  ['overhead_anchor', 'overhead band anchor'],
])

function gearName(item: string) {
  return names.get(item) ?? item.replaceAll('_', ' ')
}

function availableAt(setup: { gear: string[] }) {
  const available = new Set(['bodyweight', 'floor', 'wall'])
  for (const item of setup.gear) {
    for (const tag of homeOptions.get(item) ?? []) available.add(tag)
  }
  return available
}

/** A lift that can be done with a weight or without. */
export const loadIsOptional = (slug: string) => !!alternatives.get(slug)?.includes('bodyweight')

/** A lift whose load is optional, done at Home without that load. */
export function unloadedAtHome(slug: string, setup: { mode: 'gym' | 'home'; gear: string[] }) {
  const options = alternatives.get(slug)
  if (setup.mode !== 'home' || !options?.includes('bodyweight')) return false
  const available = availableAt(setup)
  return !options.some((item) => item !== 'bodyweight' && available.has(item))
}

/** Whether a lift done with a bar or dumbbells is done with dumbbells here. */
export function lacksBarbell(setup: { mode: 'gym' | 'home'; gear: string[] }) {
  return setup.mode === 'home' && !availableAt(setup).has('barbell')
}

/** The seed tags a movement is done with, whether all are needed or any one. */
function gearTags(slug: string) {
  return requirements.get(slug) ?? alternatives.get(slug) ?? seedGear.get(slug) ?? []
}

/** The gear an athlete can save their own weights for. */
export type WeightKind = 'dumbbell' | 'kettlebell'

/** Which of them a lift can be done with, dumbbells first. */
export function weightKindsFor(slug: string): WeightKind[] {
  const tags = gearTags(slug)
  return (['dumbbell', 'kettlebell'] as const).filter((kind) => tags.includes(kind))
}

/**
 * The Home options worth offering for one workout: those a lift in it needs,
 * or that one of its replacements needs. An option no row can use is left out.
 * Each row gives its original slug and the stored gear of the exercise it
 * shows, which can name a prop the seed doesn't (see `missingGear`).
 */
export function relevantHomeGear(
  rows: readonly { slug: string; equipment?: readonly string[] }[],
  swaps: Readonly<Record<string, readonly string[]>>
): string[] {
  const tags = new Set<string>()
  for (const { slug, equipment = [] } of rows) {
    const source = [...gearTags(slug), ...equipment]
    if (source.every((tag) => tag === 'bodyweight' || tag === 'floor' || tag === 'wall')) continue
    for (const tag of source) tags.add(tag)
    for (const target of swaps[slug] ?? []) for (const tag of gearTags(target)) tags.add(tag)
  }
  return [...homeOptions]
    .filter(([, granted]) => granted.some((tag) => tags.has(tag)))
    .map(([option]) => option)
}

/** One readable entry per missing requirement. Alternatives share one entry. */
export function missingGear(
  exercise: { slug: string; equipment?: string[] },
  setup: { mode: 'gym' | 'home'; gear: string[] }
): string[] {
  if (setup.mode === 'gym') return []

  const available = availableAt(setup)

  // An older row may omit support gear or name an extra prop. Apply the
  // exception only to the seed's items and keep any additional requirement.
  const seeded = seedGear.get(exercise.slug) ?? []
  const options = alternatives.get(exercise.slug)
  const required = new Set(requirements.get(exercise.slug) ?? (options ? [] : seeded))
  for (const item of exercise.equipment ?? []) {
    if (!seeded.includes(item)) required.add(item)
  }
  const missing = [...required].filter((item) => !available.has(item)).map(gearName)
  if (options && !options.some((item) => available.has(item))) {
    missing.unshift(options.map(gearName).join(' or '))
  }
  return missing
}
