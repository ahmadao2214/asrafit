import { EXERCISES } from './seedData'

// Ordered, directional pairs only. A progression, a similar tag or a test
// fixture is not coaching approval. See docs/equipment-review.md.
export const APPROVED_SWAPS: Readonly<Record<string, readonly string[]>> = {}

/** For the E2E persona only. Never merge these into APPROVED_SWAPS. */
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

/** One readable entry per missing requirement. Alternatives share one entry. */
export function missingGear(
  exercise: { slug: string; equipment?: string[] },
  setup: { mode: 'gym' | 'home'; gear: string[] }
): string[] {
  if (setup.mode === 'gym') return []

  const available = new Set(['bodyweight', 'floor', 'wall'])
  for (const item of setup.gear) {
    for (const tag of homeOptions.get(item) ?? []) available.add(tag)
  }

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
