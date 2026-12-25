/**
 * Which muscle regions the Chalk-Cel exercise figure lights for an exercise, by the exercise's
 * slug (`convex/seedData.ts`, the same keys as `FIGURE_CLIP_BY_SLUG` in `../clips.ts`).
 *
 * Every mapped slug points at one named movement profile below, so a reviewer reads a short
 * list of profiles and a flat slug table; nothing is inferred from slug text. The seed has no
 * muscle field, so profiles come from each exercise's seed tags (`quad_dominant`, `hamstring`,
 * `glute`, `hip_flexor`, `chest`, `shoulder`, `rear_delt`, `back`, `grip_endurance`, ...), its
 * instructions, and standard strength-coaching descriptions of the movement. The ten reference
 * exercises of the approved figure spec (goblet squat, bench press, Romanian deadlift, pull-up,
 * reverse lunge, box jump, DB bench press, world's greatest stretch, overhead press, plank) are
 * matched exactly.
 *
 * Conservative by design: `primary` is what the movement is trained for, `supporting` is only
 * what clearly works alongside it. An exercise whose movement the seed leaves ambiguous, or that
 * loads no listed region (foam rolling, ankle circles, sport drills), maps to empty lists so the
 * figure lights nothing rather than guessing.
 */

export const CHALK_MUSCLE_REGIONS = [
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
] as const

export type ChalkMuscleRegion = (typeof CHALK_MUSCLE_REGIONS)[number]

export interface ExerciseMuscles {
  readonly primary: readonly ChalkMuscleRegion[]
  readonly supporting: readonly ChalkMuscleRegion[]
}

function profile(
  primary: readonly ChalkMuscleRegion[],
  supporting: readonly ChalkMuscleRegion[] = []
): ExerciseMuscles {
  return Object.freeze({
    primary: Object.freeze([...primary]),
    supporting: Object.freeze([...supporting]),
  })
}

/** Lights nothing: the movement is ambiguous in the seed, or loads no listed region. */
const NONE = profile([])

/** Named movement profiles. Each slug in the table below uses exactly one. */
export const MUSCLE_PROFILES = {
  none: NONE,

  // Squat and lunge patterns
  gobletSquat: profile(['quads', 'glutes'], ['core', 'upper_back']), // spec reference
  backSquat: profile(['quads', 'glutes'], ['hamstrings', 'lower_back', 'core']),
  frontSquat: profile(['quads', 'glutes'], ['core', 'upper_back']),
  bodyweightSquat: profile(['quads', 'glutes'], ['core']),
  assistedSquat: profile(['quads', 'glutes']),
  singleLegSquat: profile(['quads', 'glutes'], ['core']),
  splitSquat: profile(['quads', 'glutes'], ['hamstrings', 'core']),
  lunge: profile(['quads', 'glutes'], ['hamstrings', 'calves', 'core']), // spec reference
  stepUp: profile(['quads', 'glutes'], ['hamstrings', 'calves']),
  lateralSquat: profile(['quads', 'glutes'], ['hamstrings', 'core']),

  // Hinge and bridge patterns
  romanianDeadlift: profile(['hamstrings', 'glutes'], ['lower_back', 'upper_back']), // spec reference
  singleLegHinge: profile(['hamstrings', 'glutes'], ['lower_back', 'core']),
  walkingHingeReach: profile(['hamstrings', 'glutes'], ['core']),
  conventionalDeadlift: profile(
    ['glutes', 'hamstrings'],
    ['quads', 'lower_back', 'upper_back', 'forearms']
  ),
  trapBarDeadlift: profile(
    ['glutes', 'hamstrings', 'quads'],
    ['lower_back', 'upper_back', 'forearms']
  ),
  hipThrust: profile(['glutes'], ['hamstrings', 'core']),
  bridgeMarch: profile(['glutes'], ['hamstrings', 'core', 'hip_flexors']),
  kettlebellSwing: profile(['glutes', 'hamstrings'], ['core', 'lower_back', 'forearms']),
  hamstringCurl: profile(['hamstrings'], ['calves']),
  nordicCurl: profile(['hamstrings'], ['glutes']),

  // Jumps and bounds
  jump: profile(['quads', 'glutes', 'calves'], ['hamstrings', 'core']), // spec reference (box jump)
  lateralBound: profile(['glutes', 'quads'], ['calves', 'hamstrings', 'core']),
  pogo: profile(['calves'], ['quads']),
  // Snap down: an absorbed drop into a stuck quarter squat, no take-off, so no calves.
  landing: profile(['quads', 'glutes'], ['hamstrings', 'core']),
  lateralShuffle: profile(['quads', 'glutes'], ['calves']),

  // Vertical and horizontal pulls
  verticalPull: profile(['lats'], ['biceps', 'upper_back', 'rear_delts']), // spec reference (pull-up)
  scapularPull: profile(['upper_back'], ['lats', 'forearms']),
  straightArmPulldown: profile(['lats'], ['triceps', 'core']),
  row: profile(['upper_back', 'lats'], ['biceps', 'rear_delts']),
  bodyweightRow: profile(['upper_back', 'lats'], ['biceps', 'rear_delts', 'core']),
  heavySingleArmRow: profile(['upper_back', 'lats'], ['biceps', 'rear_delts', 'forearms']),
  singleArmCableRow: profile(['upper_back', 'lats'], ['biceps', 'rear_delts', 'core']),
  facePull: profile(['rear_delts', 'upper_back']),

  // Horizontal pushes
  benchPress: profile(['chest'], ['triceps', 'front_delts']), // spec reference
  inclinePress: profile(['chest', 'front_delts'], ['triceps']),
  closeGripPress: profile(['triceps', 'chest'], ['front_delts']),
  singleArmPress: profile(['chest'], ['triceps', 'front_delts', 'core']),
  pushUp: profile(['chest'], ['triceps', 'front_delts', 'core']),
  diamondPushUp: profile(['triceps', 'chest'], ['front_delts', 'core']),
  chestPass: profile(['chest', 'triceps'], ['front_delts', 'core']),
  skullcrusher: profile(['triceps']),

  // Vertical pushes and shoulder work
  overheadPress: profile(['front_delts', 'side_delts'], ['triceps', 'upper_back', 'core']), // spec reference
  pushPress: profile(
    ['front_delts', 'side_delts'],
    ['triceps', 'upper_back', 'core', 'quads', 'glutes']
  ),
  halfKneelingPress: profile(['front_delts'], ['triceps', 'side_delts', 'core']),
  landminePress: profile(['front_delts', 'chest'], ['triceps', 'core']),
  pikePushUp: profile(['front_delts'], ['triceps', 'side_delts']),
  handstandPushUp: profile(['front_delts', 'side_delts'], ['triceps', 'upper_back', 'core']),
  lateralRaise: profile(['side_delts']),

  // Core: anti-extension, anti-lateral-flexion, anti-rotation, flexion, rotation
  plank: profile(['core'], ['front_delts', 'glutes', 'quads']), // spec reference
  kneePlank: profile(['core'], ['front_delts']),
  dynamicPlank: profile(['core'], ['front_delts', 'glutes']),
  sidePlank: profile(['core'], ['glutes']),
  reversePlank: profile(['glutes'], ['hamstrings', 'lower_back']),
  deadBug: profile(['core'], ['hip_flexors']),
  hangingLegRaise: profile(['core', 'hip_flexors'], ['lats', 'forearms']),
  lyingLegRaise: profile(['core', 'hip_flexors']),
  bicycleCrunch: profile(['core'], ['hip_flexors']),
  quadrupedHold: profile(['core'], ['front_delts', 'quads']),
  mountainClimber: profile(['core'], ['hip_flexors', 'front_delts']),
  birdDog: profile(['core'], ['glutes', 'lower_back']),
  pallofPress: profile(['core']),
  pallofMarch: profile(['core'], ['hip_flexors']),
  kneelingPallofHold: profile(['core'], ['glutes']),
  woodchop: profile(['core'], ['glutes']),
  rotationalThrow: profile(['core'], ['glutes']),
  kneelingRotation: profile(['core']),
  slam: profile(['core', 'lats'], ['triceps']),
  overheadThrow: profile(['core'], ['lats', 'triceps', 'front_delts']),

  // Full-body conditioning
  burpee: profile(['quads', 'glutes', 'chest'], ['core', 'triceps']),
  squatThrust: profile(['core', 'quads'], ['front_delts', 'hip_flexors']),
  inchworm: profile(['hamstrings', 'core'], ['front_delts']),
  sledPush: profile(['quads', 'glutes'], ['calves', 'core']),
  // Walking backward: the instructions name the quads and nothing else.
  sledPull: profile(['quads'], []),

  // Carries
  farmersCarry: profile(['forearms', 'upper_back'], ['core']),
  suitcaseCarry: profile(['core', 'forearms'], ['upper_back']),
  gobletCarry: profile(['core'], ['upper_back', 'forearms']),
  frontRackCarry: profile(['core', 'upper_back'], ['front_delts']),
  zercherCarry: profile(['core', 'upper_back'], ['biceps']),
  overheadCarry: profile(['core', 'front_delts'], ['upper_back', 'triceps']),

  // Gait, skips and sprints
  highKnees: profile(['hip_flexors', 'calves'], ['quads', 'core']),
  bSkip: profile(['hamstrings', 'hip_flexors'], ['calves', 'glutes']),
  buttKicks: profile(['hamstrings'], ['calves']),
  skip: profile(['calves'], ['quads', 'hip_flexors']),
  powerSkip: profile(['glutes', 'calves'], ['quads', 'hip_flexors']),
  lateralSkip: profile(['calves', 'glutes'], ['quads']),
  carioca: profile(['hip_flexors', 'glutes'], ['core', 'calves']),
  jog: profile(['quads', 'calves'], ['hamstrings', 'glutes']),
  sprint: profile(['glutes', 'hamstrings', 'quads'], ['calves', 'hip_flexors', 'core']),
  heelToeWalk: profile(['calves']),
  jumpingJacks: profile(['calves'], ['side_delts']),

  // Conditioning machines
  rower: profile(['quads', 'glutes', 'upper_back'], ['hamstrings', 'lats', 'lower_back']),
  skiErg: profile(['lats', 'core'], ['triceps', 'glutes', 'hamstrings']),
  airBike: profile(['quads', 'glutes'], ['hamstrings', 'chest', 'upper_back']),

  // Mobility and stretches (the stretched or mobilised region)
  worldsGreatestStretch: profile(
    ['hip_flexors', 'hamstrings', 'upper_back'],
    ['glutes', 'front_delts']
  ), // spec reference
  spidermanLunge: profile(['hip_flexors'], ['hamstrings', 'glutes', 'upper_back']),
  hip9090: profile(['glutes'], ['hip_flexors']),
  hipFlexorStretch: profile(['hip_flexors']),
  quadStretch: profile(['quads', 'hip_flexors']),
  glutePullStretch: profile(['glutes']),
  scorpionStretch: profile(['hip_flexors'], ['lower_back']),
  thoracicRotation: profile(['upper_back'], ['core']),
  catCow: profile(['lower_back', 'upper_back'], ['core']),
  hipCircles: profile(['hip_flexors', 'glutes']),
  armCircles: profile(['side_delts'], ['front_delts', 'rear_delts']),
  crossBodyStretch: profile(['rear_delts'], ['upper_back']),
  shoulderPassThrough: profile(['front_delts', 'chest']),
} as const satisfies Record<string, ExerciseMuscles>

export type MuscleProfileName = keyof typeof MUSCLE_PROFILES

/**
 * The profile each figure slug uses. Keys match `FIGURE_CLIP_BY_SLUG` one for one (a test holds
 * them in step), grouped the same way.
 */
export const MUSCLE_PROFILE_BY_SLUG: Readonly<Record<string, MuscleProfileName>> = {
  // Pilot 5
  goblet_squat: 'gobletSquat',
  reverse_lunge: 'lunge',
  romanian_deadlift: 'romanianDeadlift',
  plank: 'plank',
  worlds_greatest_stretch: 'worldsGreatestStretch',
  // Wave 1
  back_squat: 'backSquat',
  pull_up: 'verticalPull',
  weighted_pull_up: 'verticalPull',
  push_press: 'pushPress',
  front_squat: 'frontSquat',
  jump_squat: 'jump',
  '90_90_hip_stretch': 'hip9090',
  hip_thrust: 'hipThrust',
  trap_bar_deadlift: 'trapBarDeadlift',
  single_leg_glute_bridge: 'hipThrust',
  bench_press: 'benchPress',
  kroc_row: 'heavySingleArmRow',
  single_leg_deadlift: 'singleLegHinge',
  single_leg_rdl: 'singleLegHinge',
  cable_woodchop: 'woodchop',
  low_high_woodchop: 'woodchop',
  band_woodchop: 'woodchop',
  inverted_row: 'bodyweightRow',
  elevated_inverted_row: 'bodyweightRow',
  toes_to_bar: 'hangingLegRaise',
  push_up: 'pushUp',
  dead_bug: 'deadBug',
  side_plank_hip_dip: 'sidePlank',
  overhead_press: 'overheadPress',
  box_jump: 'jump',
  bulgarian_split_squat: 'splitSquat',
  cossack_squat: 'lateralSquat',
  conventional_deadlift: 'conventionalDeadlift',
  hanging_leg_raise: 'hangingLegRaise',
  kettlebell_swing: 'kettlebellSwing',
  db_shoulder_press: 'overheadPress',
  kickstand_rdl: 'singleLegHinge',
  step_up: 'stepUp',
  glute_bridge: 'hipThrust',
  plank_shoulder_taps: 'dynamicPlank',
  // Lower & Plyo (TricksUp)
  ascending_skater_jumps: 'lateralBound',
  assisted_pistol_squat: 'singleLegSquat',
  bodyweight_squat: 'bodyweightSquat',
  box_jump_warmup: 'jump',
  deficit_reverse_lunge: 'lunge',
  lateral_lean: 'none', // seed has no instructions; the movement is ambiguous
  lateral_single_leg_bounds: 'lateralBound',
  low_box_step_up: 'stepUp',
  skater_hops: 'lateralBound',
  skater_jump: 'lateralBound',
  split_squat_jump: 'jump',
  vertical_jump_warmup: 'jump',
  // Lower & Plyo (Custom)
  alternating_lunge_jump: 'jump',
  assisted_squat: 'assistedSquat',
  broad_jump: 'jump',
  broad_jump_warmup: 'jump',
  consecutive_broad_jumps: 'jump',
  deceleration_skater_jump: 'lateralBound',
  depth_jump: 'jump',
  drop_jump: 'jump',
  drop_landing: 'landing',
  lateral_lunge: 'lateralSquat',
  lateral_shuffle: 'lateralShuffle',
  lateral_step_up: 'stepUp',
  pogo_hops: 'pogo',
  snap_down: 'landing',
  single_leg_hip_thrust: 'hipThrust',
  single_leg_squat_box: 'singleLegSquat',
  standing_long_jump: 'jump',
  walking_lunge: 'lunge',
  // Warmups & Core
  ab_bicycle: 'bicycleCrunch',
  bear_crawl_hold: 'quadrupedHold',
  bicycle_crunch: 'bicycleCrunch',
  burpee: 'burpee',
  core_bicycle: 'bicycleCrunch',
  dead_bug_with_reach: 'deadBug',
  elbow_side_plank: 'sidePlank',
  glute_bridge_march: 'bridgeMarch',
  high_knees: 'highKnees',
  high_knees_drill: 'highKnees',
  hip_circles: 'hipCircles',
  hollow_body_hold: 'deadBug',
  inchworm: 'inchworm',
  jumping_jacks: 'jumpingJacks',
  knee_plank: 'kneePlank',
  knee_side_plank: 'sidePlank',
  lying_leg_raise: 'lyingLegRaise',
  mountain_climbers: 'mountainClimber',
  reverse_plank: 'reversePlank',
  side_plank: 'sidePlank',
  single_arm_plank: 'dynamicPlank',
  squat_thrust: 'squatThrust',
  stability_ball_plank: 'plank',
  standing_rotation_reach: 'thoracicRotation',
  walking_knee_hug: 'glutePullStretch',
  walking_lunge_rotation: 'lunge',
  walking_rdl_reach: 'walkingHingeReach',
  walking_spiderman: 'spidermanLunge',
  // Upper, MedBall & Carries
  assisted_pull_up: 'verticalPull',
  bar_row: 'bodyweightRow', // seed name: Inverted Bar Row
  close_grip_bench_press: 'closeGripPress',
  db_lateral_raise: 'lateralRaise',
  decline_push_up: 'pushUp',
  diamond_pushup: 'diamondPushUp',
  double_overhead_carry: 'overheadCarry',
  explosive_pushup: 'pushUp',
  explosive_pushup_warmup: 'pushUp',
  ez_curl_skullcrusher: 'skullcrusher',
  farmers_carry: 'farmersCarry',
  feet_elevated_inverted_row: 'bodyweightRow',
  front_rack_carry: 'frontRackCarry',
  goblet_carry: 'gobletCarry',
  half_kneeling_press: 'halfKneelingPress',
  incline_push_up: 'pushUp',
  kneeling_med_ball_rotation: 'kneelingRotation',
  landmine_press: 'landminePress',
  med_ball_chest_pass: 'chestPass',
  med_ball_chest_pass_warmup: 'chestPass',
  med_ball_overhead_pass: 'overheadThrow',
  med_ball_overhead_throw_warmup: 'slam', // seed instructions: slam it down with full-body extension
  med_ball_rotational_pass: 'rotationalThrow',
  med_ball_rotational_throw: 'rotationalThrow',
  med_ball_slam: 'slam',
  negative_pull_up: 'verticalPull',
  overhead_plate_carry: 'overheadCarry',
  pike_pushup: 'pikePushUp',
  plyo_push_up: 'pushUp',
  rotational_med_ball_slam: 'rotationalThrow',
  sa_db_floor_press: 'singleArmPress',
  scapular_pull_up: 'scapularPull',
  single_arm_overhead_carry: 'overheadCarry',
  suitcase_carry: 'suitcaseCarry',
  trap_bar_carry: 'farmersCarry',
  trx_row: 'bodyweightRow',
  waiter_carry: 'overheadCarry',
  wall_handstand_push_up: 'handstandPushUp',
  wall_push_up: 'pushUp',
  zercher_carry: 'zercherCarry',
  // Blender Adaptations (Bench / Incline / Pulls)
  arm_circles: 'armCircles',
  band_row: 'row',
  cable_row: 'row',
  chest_supported_row: 'row',
  close_grip_lat_pulldown: 'verticalPull',
  db_bench_press: 'benchPress',
  db_row: 'row',
  face_pull: 'facePull',
  hamstring_curl: 'hamstringCurl',
  hip_flexor_stretch: 'hipFlexorStretch',
  incline_bench_press: 'inclinePress',
  incline_db_press: 'inclinePress',
  lat_pulldown: 'verticalPull',
  sa_db_bench_press: 'singleArmPress',
  sa_rotational_bench_press: 'singleArmPress',
  single_arm_cable_row: 'singleArmCableRow',
  straight_arm_pulldown: 'straightArmPulldown',
  thoracic_rotation: 'thoracicRotation',
  // Procedural Gaps (Foam Roll / Gait / Sled / Mobility)
  a_skip: 'highKnees',
  aggressive_dribble: 'none', // sport drill; no evidence of a trained region
  ankle_circles: 'none', // ankle mobility; no listed region
  arm_cross_body_stretch: 'crossBodyStretch',
  b_skip: 'bSkip',
  bear_crawl: 'quadrupedHold',
  bird_dog: 'birdDog',
  bird_dog_band: 'birdDog',
  bird_dog_crunch: 'birdDog',
  butt_kicks: 'buttKicks',
  carioca: 'carioca',
  cat_cow: 'catCow',
  // Foam rolling releases tissue rather than training it: light nothing.
  foam_roll_adductors: 'none',
  foam_roll_calves: 'none',
  foam_roll_glutes: 'none',
  foam_roll_hamstrings: 'none',
  foam_roll_it_band: 'none',
  foam_roll_lats: 'none',
  foam_roll_quads: 'none',
  foam_roll_thoracic: 'none',
  heel_toe_walk: 'heelToeWalk',
  jog: 'jog',
  lateral_skip: 'lateralSkip',
  band_assisted_nordic_curl: 'nordicCurl',
  nordic_curl: 'nordicCurl',
  pallof_press: 'pallofPress',
  pallof_press_march: 'pallofMarch',
  power_skip: 'powerSkip',
  quadruped_belly_lift: 'quadrupedHold',
  reverse_bear_crawl: 'quadrupedHold',
  scorpion_stretch: 'scorpionStretch',
  shoulder_pass_through: 'shoulderPassThrough',
  shuttle_sprint: 'sprint',
  skip: 'skip',
  sled_pull: 'sledPull',
  sled_push: 'sledPush',
  sprint: 'sprint',
  tall_kneeling_pallof_hold: 'kneelingPallofHold',
  tank_pull: 'sledPull',
  tank_push: 'sledPush',
  walking_cradle_stretch: 'glutePullStretch',
  walking_quad_stretch: 'quadStretch',
  // Conditioning machines
  rower: 'rower',
  ski_erg: 'skiErg',
  air_bike: 'airBike',
}

/** The regions the figure lights for an exercise; empty lists for an unknown slug. */
export function musclesForExercise(slug: string): {
  primary: readonly string[]
  supporting: readonly string[]
} {
  if (!Object.hasOwn(MUSCLE_PROFILE_BY_SLUG, slug)) return NONE
  return MUSCLE_PROFILES[MUSCLE_PROFILE_BY_SLUG[slug]]
}
