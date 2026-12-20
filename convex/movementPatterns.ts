/**
 * Movement pattern of every exercise a workout can show as main work.
 *
 * One explicit list, not a guess from tags: tags mix pattern, equipment and
 * intent (a kettlebell swing is tagged `hinge` and `power`, a sled push
 * `strength`), so reading a pattern off them gives different answers depending
 * on which tag a caller checks first. `movementPatterns.test.ts` checks that
 * every exercise a pool lists, and every easier or harder version the runtime
 * can swap in, has a pattern here.
 *
 * Balance checks count working sets per pattern:
 * - knee vs hip: knee-dominant (squats, lunges, step-ups) against hip-dominant
 *   (hinges, bridges and thrusts, Nordic curls, kettlebell swings);
 * - push vs pull: horizontal and vertical pushes against horizontal and
 *   vertical pulls (face pulls included).
 * A med ball chest pass counts as a horizontal push: it is the same pattern as
 * a press, thrown. Slams and rotational throws are not pushes or pulls.
 * Jumps, throws, loaded rotation, carries, sprints, conditioning, core and mobility count in
 * neither ratio.
 */

export type MovementPattern =
  | 'knee'
  | 'hip'
  | 'horizontal_push'
  | 'vertical_push'
  | 'horizontal_pull'
  | 'vertical_pull'
  | 'jump'
  | 'throw'
  | 'rotation'
  | 'carry'
  | 'sprint'
  | 'conditioning'
  | 'core'
  | 'mobility'

export const PUSH_PATTERNS: readonly MovementPattern[] = ['horizontal_push', 'vertical_push']
export const PULL_PATTERNS: readonly MovementPattern[] = ['horizontal_pull', 'vertical_pull']

export const MOVEMENT_PATTERNS: Readonly<Record<string, MovementPattern>> = {
  // Knee-dominant: squats, lunges, step-ups, single-leg squats
  goblet_squat: 'knee',
  back_squat: 'knee',
  front_squat: 'knee',
  bodyweight_squat: 'knee',
  bulgarian_split_squat: 'knee',
  reverse_lunge: 'knee',
  walking_lunge: 'knee',
  deficit_reverse_lunge: 'knee',
  lateral_lunge: 'knee',
  cossack_squat: 'knee',
  step_up: 'knee',
  lateral_step_up: 'knee',
  low_box_step_up: 'knee',
  single_leg_squat_box: 'knee',
  assisted_pistol_squat: 'knee',

  // Hip-dominant: hinges, bridges and thrusts, knee-flexion eccentrics, swings
  romanian_deadlift: 'hip',
  conventional_deadlift: 'hip',
  trap_bar_deadlift: 'hip',
  single_leg_rdl: 'hip',
  kickstand_rdl: 'hip',
  single_leg_deadlift: 'hip',
  hip_thrust: 'hip',
  single_leg_hip_thrust: 'hip',
  glute_bridge: 'hip',
  single_leg_glute_bridge: 'hip',
  nordic_curl: 'hip',
  band_assisted_nordic_curl: 'hip',
  hamstring_curl: 'hip',
  kettlebell_swing: 'hip',

  // Horizontal push. Incline presses count here, and so do the ballistic
  // pushes (plyometric push-ups, the med ball chest pass): same pattern, done fast.
  push_up: 'horizontal_push',
  incline_push_up: 'horizontal_push',
  wall_push_up: 'horizontal_push',
  decline_push_up: 'horizontal_push',
  diamond_pushup: 'horizontal_push',
  explosive_pushup: 'horizontal_push',
  plyo_push_up: 'horizontal_push',
  med_ball_chest_pass: 'horizontal_push',
  db_bench_press: 'horizontal_push',
  bench_press: 'horizontal_push',
  incline_db_press: 'horizontal_push',
  incline_bench_press: 'horizontal_push',
  sa_db_bench_press: 'horizontal_push',
  sa_db_floor_press: 'horizontal_push',
  sa_rotational_bench_press: 'horizontal_push',

  // Vertical push
  db_shoulder_press: 'vertical_push',
  overhead_press: 'vertical_push',
  push_press: 'vertical_push',
  landmine_press: 'vertical_push',
  half_kneeling_press: 'vertical_push',
  pike_pushup: 'vertical_push',

  // Horizontal pull
  inverted_row: 'horizontal_pull',
  elevated_inverted_row: 'horizontal_pull',
  feet_elevated_inverted_row: 'horizontal_pull',
  db_row: 'horizontal_pull',
  kroc_row: 'horizontal_pull',
  chest_supported_row: 'horizontal_pull',
  band_row: 'horizontal_pull',
  cable_row: 'horizontal_pull',
  face_pull: 'horizontal_pull',

  // Vertical pull
  pull_up: 'vertical_pull',
  assisted_pull_up: 'vertical_pull',
  negative_pull_up: 'vertical_pull',
  scapular_pull_up: 'vertical_pull',
  weighted_pull_up: 'vertical_pull',
  lat_pulldown: 'vertical_pull',

  // Jumps, hops, bounds and landings
  snap_down: 'jump',
  drop_landing: 'jump',
  pogo_hops: 'jump',
  broad_jump: 'jump',
  standing_long_jump: 'jump',
  consecutive_broad_jumps: 'jump',
  box_jump: 'jump',
  jump_squat: 'jump',
  split_squat_jump: 'jump',
  alternating_lunge_jump: 'jump',
  depth_jump: 'jump',
  drop_jump: 'jump',
  skater_jump: 'jump',
  skater_hops: 'jump',
  ascending_skater_jumps: 'jump',
  deceleration_skater_jump: 'jump',
  lateral_single_leg_bounds: 'jump',

  // Throws and slams
  med_ball_slam: 'throw',
  rotational_med_ball_slam: 'throw',
  med_ball_rotational_throw: 'throw',
  med_ball_overhead_pass: 'throw',

  // Loaded rotation under control: the ball is never let go
  kneeling_med_ball_rotation: 'rotation',

  // Carries
  farmers_carry: 'carry',
  suitcase_carry: 'carry',
  goblet_carry: 'carry',
  trap_bar_carry: 'carry',
  zercher_carry: 'carry',
  front_rack_carry: 'carry',
  single_arm_overhead_carry: 'carry',

  // Sprints
  sprint: 'sprint',
  shuttle_sprint: 'sprint',

  // Conditioning: sleds, crawls, machines and their Home intervals. The rower
  // and ski erg pull, but as conditioning: their intervals count in neither ratio.
  sled_push: 'conditioning',
  sled_pull: 'conditioning',
  bear_crawl: 'conditioning',
  reverse_bear_crawl: 'conditioning',
  air_bike: 'conditioning',
  rower: 'conditioning',
  ski_erg: 'conditioning',
  high_knees: 'conditioning',
  mountain_climbers: 'conditioning',
  squat_thrust: 'conditioning',

  // Core: anti-extension, anti-rotation, anti-lateral-flexion, rotation
  plank: 'core',
  knee_plank: 'core',
  plank_shoulder_taps: 'core',
  dead_bug: 'core',
  bird_dog: 'core',
  bird_dog_band: 'core',
  side_plank: 'core',
  knee_side_plank: 'core',
  side_plank_hip_dip: 'core',
  pallof_press: 'core',
  pallof_press_march: 'core',
  lying_leg_raise: 'core',
  hanging_leg_raise: 'core',
  toes_to_bar: 'core',
  band_woodchop: 'core',
  cable_woodchop: 'core',
  low_high_woodchop: 'core',

  // Mobility and cooldown
  cat_cow: 'mobility',
  worlds_greatest_stretch: 'mobility',
  '90_90_hip_stretch': 'mobility',
  hip_flexor_stretch: 'mobility',
  thoracic_rotation: 'mobility',
}

/** The pattern of an exercise, or undefined when the list does not name it. */
export function movementPatternOf(slug: string): MovementPattern | undefined {
  return MOVEMENT_PATTERNS[slug]
}
