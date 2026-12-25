/**
 * The committed exercise motions, base64 (decode with base64ToBytes + decodeMotion from
 * lib/exerciseFigure/motion). Import them from here: a bare `./goblet.wfm` specifier
 * resolves to the binary file in Metro and Jest, so the modules are required by their
 * full `.wfm.ts` name.
 */
export const MOTION_BASE64: Record<string, string> = {
  // Pilot 5 (v2)
  goblet: require('./goblet.wfm.ts').default,
  lunge: require('./lunge.wfm.ts').default,
  rdl: require('./rdl.wfm.ts').default,
  plank: require('./plank.wfm.ts').default,
  wgs: require('./wgs.wfm.ts').default,
  // Wave 1 (30 top-frequency Direct/Close program exercises, v2/v3)
  back_squat: require('./back_squat.wfm.ts').default,
  pull_up: require('./pull_up.wfm.ts').default,
  push_press: require('./push_press.wfm.ts').default,
  front_squat: require('./front_squat.wfm.ts').default,
  jump_squat: require('./jump_squat.wfm.ts').default,
  hip_90_90: require('./hip_90_90.wfm.ts').default,
  hip_thrust: require('./hip_thrust.wfm.ts').default,
  trap_bar_deadlift: require('./trap_bar_deadlift.wfm.ts').default,
  single_leg_glute_bridge: require('./single_leg_glute_bridge.wfm.ts').default,
  bench_press: require('./bench_press.wfm.ts').default,
  kroc_row: require('./kroc_row.wfm.ts').default,
  single_leg_rdl: require('./single_leg_rdl.wfm.ts').default,
  woodchop: require('./woodchop.wfm.ts').default,
  cable_woodchop: require('./cable_woodchop.wfm.ts').default,
  low_high_woodchop: require('./low_high_woodchop.wfm.ts').default,
  band_woodchop: require('./band_woodchop.wfm.ts').default,
  inverted_row: require('./inverted_row.wfm.ts').default,
  toes_to_bar: require('./toes_to_bar.wfm.ts').default,
  push_up: require('./push_up.wfm.ts').default,
  dead_bug: require('./dead_bug.wfm.ts').default,
  side_plank_hip_dip: require('./side_plank_hip_dip.wfm.ts').default,
  overhead_press: require('./overhead_press.wfm.ts').default,
  box_jump: require('./box_jump.wfm.ts').default,
  bulgarian_split_squat: require('./bulgarian_split_squat.wfm.ts').default,
  cossack_squat: require('./cossack_squat.wfm.ts').default,
  conventional_deadlift: require('./conventional_deadlift.wfm.ts').default,
  hanging_leg_raise: require('./hanging_leg_raise.wfm.ts').default,
  kettlebell_swing: require('./kettlebell_swing.wfm.ts').default,
  db_shoulder_press: require('./db_shoulder_press.wfm.ts').default,
  kickstand_rdl: require('./kickstand_rdl.wfm.ts').default,
  step_up: require('./step_up.wfm.ts').default,
  glute_bridge: require('./glute_bridge.wfm.ts').default,
  plank_shoulder_taps: require('./plank_shoulder_taps.wfm.ts').default,
  // Lower & Plyo (TricksUp) (9)
  skater_jump: require('./skater_jump.wfm.ts').default,
  assisted_pistol_squat: require('./assisted_pistol_squat.wfm.ts').default,
  bodyweight_squat: require('./bodyweight_squat.wfm.ts').default,
  box_jump_warmup: require('./box_jump_warmup.wfm.ts').default,
  deficit_reverse_lunge: require('./deficit_reverse_lunge.wfm.ts').default,
  lateral_lean: require('./lateral_lean.wfm.ts').default,
  low_box_step_up: require('./low_box_step_up.wfm.ts').default,
  split_squat_jump: require('./split_squat_jump.wfm.ts').default,
  vertical_jump_warmup: require('./vertical_jump_warmup.wfm.ts').default,
  // Lower & Plyo (Custom) (13)
  alternating_lunge_jump: require('./alternating_lunge_jump.wfm.ts').default,
  assisted_squat: require('./assisted_squat.wfm.ts').default,
  broad_jump: require('./broad_jump.wfm.ts').default,
  consecutive_broad_jumps: require('./consecutive_broad_jumps.wfm.ts').default,
  deceleration_skater_jump: require('./deceleration_skater_jump.wfm.ts').default,
  depth_jump: require('./depth_jump.wfm.ts').default,
  drop_landing: require('./drop_landing.wfm.ts').default,
  lateral_lunge: require('./lateral_lunge.wfm.ts').default,
  lateral_shuffle: require('./lateral_shuffle.wfm.ts').default,
  lateral_step_up_clean: require('./lateral_step_up_clean.wfm.ts').default,
  pogo_hops: require('./pogo_hops.wfm.ts').default,
  single_leg_hip_thrust: require('./single_leg_hip_thrust.wfm.ts').default,
  single_leg_squat_box_clean: require('./single_leg_squat_box_clean.wfm.ts').default,
  walking_lunge: require('./walking_lunge.wfm.ts').default,
  // Warmups & Core (24)
  bicycle_crunch: require('./bicycle_crunch.wfm.ts').default,
  bear_crawl_hold: require('./bear_crawl_hold.wfm.ts').default,
  burpee: require('./burpee.wfm.ts').default,
  dead_bug_with_reach: require('./dead_bug_with_reach.wfm.ts').default,
  side_plank: require('./side_plank.wfm.ts').default,
  glute_bridge_march: require('./glute_bridge_march.wfm.ts').default,
  high_knees: require('./high_knees.wfm.ts').default,
  hip_circles: require('./hip_circles.wfm.ts').default,
  hollow_body_hold: require('./hollow_body_hold.wfm.ts').default,
  inchworm: require('./inchworm.wfm.ts').default,
  jumping_jacks: require('./jumping_jacks.wfm.ts').default,
  knee_plank: require('./knee_plank.wfm.ts').default,
  snap_down: require('./snap_down.wfm.ts').default,
  knee_side_plank: require('./knee_side_plank.wfm.ts').default,
  lying_leg_raise: require('./lying_leg_raise.wfm.ts').default,
  mountain_climbers: require('./mountain_climbers.wfm.ts').default,
  reverse_plank: require('./reverse_plank.wfm.ts').default,
  single_arm_plank: require('./single_arm_plank.wfm.ts').default,
  squat_thrust: require('./squat_thrust.wfm.ts').default,
  stability_ball_plank: require('./stability_ball_plank.wfm.ts').default,
  standing_rotation_reach: require('./standing_rotation_reach.wfm.ts').default,
  walking_knee_hug: require('./walking_knee_hug.wfm.ts').default,
  walking_lunge_rotation: require('./walking_lunge_rotation.wfm.ts').default,
  walking_rdl_reach: require('./walking_rdl_reach.wfm.ts').default,
  walking_spiderman: require('./walking_spiderman.wfm.ts').default,
  // Upper, MedBall & Carries (35)
  weighted_pull_up: require('./weighted_pull_up.wfm.ts').default,
  assisted_pull_up: require('./assisted_pull_up.wfm.ts').default,
  bar_row: require('./bar_row.wfm.ts').default,
  close_grip_bench_press: require('./close_grip_bench_press.wfm.ts').default,
  db_lateral_raise: require('./db_lateral_raise.wfm.ts').default,
  decline_push_up: require('./decline_push_up.wfm.ts').default,
  diamond_pushup: require('./diamond_pushup.wfm.ts').default,
  double_overhead_carry: require('./double_overhead_carry.wfm.ts').default,
  explosive_pushup: require('./explosive_pushup.wfm.ts').default,
  ez_curl_skullcrusher: require('./ez_curl_skullcrusher.wfm.ts').default,
  farmers_carry: require('./farmers_carry.wfm.ts').default,
  feet_elevated_inverted_row: require('./feet_elevated_inverted_row.wfm.ts').default,
  front_rack_carry: require('./front_rack_carry.wfm.ts').default,
  goblet_carry: require('./goblet_carry.wfm.ts').default,
  half_kneeling_press: require('./half_kneeling_press.wfm.ts').default,
  incline_push_up: require('./incline_push_up.wfm.ts').default,
  kneeling_med_ball_rotation: require('./kneeling_med_ball_rotation.wfm.ts').default,
  landmine_press: require('./landmine_press.wfm.ts').default,
  med_ball_chest_pass: require('./med_ball_chest_pass.wfm.ts').default,
  med_ball_overhead_pass: require('./med_ball_overhead_pass.wfm.ts').default,
  med_ball_overhead_throw_warmup: require('./med_ball_overhead_throw_warmup.wfm.ts').default,
  med_ball_rotational_throw: require('./med_ball_rotational_throw.wfm.ts').default,
  med_ball_slam: require('./med_ball_slam.wfm.ts').default,
  negative_pull_up: require('./negative_pull_up.wfm.ts').default,
  overhead_plate_carry: require('./overhead_plate_carry.wfm.ts').default,
  pike_pushup: require('./pike_pushup.wfm.ts').default,
  rotational_med_ball_slam: require('./rotational_med_ball_slam.wfm.ts').default,
  sa_db_floor_press: require('./sa_db_floor_press.wfm.ts').default,
  scapular_pull_up: require('./scapular_pull_up.wfm.ts').default,
  single_arm_overhead_carry: require('./single_arm_overhead_carry.wfm.ts').default,
  suitcase_carry: require('./suitcase_carry.wfm.ts').default,
  trap_bar_carry: require('./trap_bar_carry.wfm.ts').default,
  trx_row: require('./trx_row.wfm.ts').default,
  wall_handstand_push_up: require('./wall_handstand_push_up.wfm.ts').default,
  wall_push_up: require('./wall_push_up.wfm.ts').default,
  zercher_carry: require('./zercher_carry.wfm.ts').default,
  // Blender Adaptations (Bench / Incline / Pulls) (18)
  adapt_arm_circles: require('./adapt_arm_circles.wfm.ts').default,
  adapt_band_row: require('./adapt_band_row.wfm.ts').default,
  adapt_cable_row: require('./adapt_cable_row.wfm.ts').default,
  adapt_chest_supported_row: require('./adapt_chest_supported_row.wfm.ts').default,
  adapt_close_grip_lat_pulldown: require('./adapt_close_grip_lat_pulldown.wfm.ts').default,
  adapt_db_bench_press: require('./adapt_db_bench_press.wfm.ts').default,
  adapt_db_row: require('./adapt_db_row.wfm.ts').default,
  adapt_face_pull: require('./adapt_face_pull.wfm.ts').default,
  adapt_hamstring_curl: require('./adapt_hamstring_curl.wfm.ts').default,
  adapt_hip_flexor_stretch: require('./adapt_hip_flexor_stretch.wfm.ts').default,
  adapt_incline_bench_press: require('./adapt_incline_bench_press.wfm.ts').default,
  adapt_incline_db_press: require('./adapt_incline_db_press.wfm.ts').default,
  adapt_lat_pulldown: require('./adapt_lat_pulldown.wfm.ts').default,
  adapt_sa_db_bench_press: require('./adapt_sa_db_bench_press.wfm.ts').default,
  adapt_sa_rotational_bench_press: require('./adapt_sa_rotational_bench_press.wfm.ts').default,
  adapt_single_arm_cable_row: require('./adapt_single_arm_cable_row.wfm.ts').default,
  adapt_straight_arm_pulldown: require('./adapt_straight_arm_pulldown.wfm.ts').default,
  adapt_thoracic_rotation: require('./adapt_thoracic_rotation.wfm.ts').default,
  // Procedural Gaps (Foam Roll / Gait / Sled / Mobility) (41)
  a_skip: require('./a_skip.wfm.ts').default,
  aggressive_dribble: require('./aggressive_dribble.wfm.ts').default,
  ankle_circles: require('./ankle_circles.wfm.ts').default,
  arm_cross_body_stretch: require('./arm_cross_body_stretch.wfm.ts').default,
  b_skip: require('./b_skip.wfm.ts').default,
  bear_crawl: require('./bear_crawl.wfm.ts').default,
  bird_dog: require('./bird_dog.wfm.ts').default,
  bird_dog_band: require('./bird_dog_band.wfm.ts').default,
  bird_dog_crunch: require('./bird_dog_crunch.wfm.ts').default,
  butt_kicks: require('./butt_kicks.wfm.ts').default,
  carioca: require('./carioca.wfm.ts').default,
  cat_cow: require('./cat_cow.wfm.ts').default,
  foam_roll_adductors: require('./foam_roll_adductors.wfm.ts').default,
  foam_roll_calves: require('./foam_roll_calves.wfm.ts').default,
  foam_roll_glutes: require('./foam_roll_glutes.wfm.ts').default,
  foam_roll_hamstrings: require('./foam_roll_hamstrings.wfm.ts').default,
  foam_roll_it_band: require('./foam_roll_it_band.wfm.ts').default,
  foam_roll_lats: require('./foam_roll_lats.wfm.ts').default,
  foam_roll_quads: require('./foam_roll_quads.wfm.ts').default,
  foam_roll_thoracic: require('./foam_roll_thoracic.wfm.ts').default,
  heel_toe_walk: require('./heel_toe_walk.wfm.ts').default,
  jog: require('./jog.wfm.ts').default,
  lateral_skip: require('./lateral_skip.wfm.ts').default,
  nordic_curl: require('./nordic_curl.wfm.ts').default,
  band_assisted_nordic_curl: require('./band_assisted_nordic_curl.wfm.ts').default,
  pallof_press: require('./pallof_press.wfm.ts').default,
  pallof_press_march: require('./pallof_press_march.wfm.ts').default,
  power_skip: require('./power_skip.wfm.ts').default,
  quadruped_belly_lift: require('./quadruped_belly_lift.wfm.ts').default,
  reverse_bear_crawl: require('./reverse_bear_crawl.wfm.ts').default,
  scorpion_stretch: require('./scorpion_stretch.wfm.ts').default,
  shoulder_pass_through: require('./shoulder_pass_through.wfm.ts').default,
  shuttle_sprint: require('./shuttle_sprint.wfm.ts').default,
  skip: require('./skip.wfm.ts').default,
  sled_pull: require('./sled_pull.wfm.ts').default,
  sled_push: require('./sled_push.wfm.ts').default,
  sprint: require('./sprint.wfm.ts').default,
  tall_kneeling_pallof_hold: require('./tall_kneeling_pallof_hold.wfm.ts').default,
  tank_pull: require('./tank_pull.wfm.ts').default,
  tank_push: require('./tank_push.wfm.ts').default,
  walking_cradle_stretch: require('./walking_cradle_stretch.wfm.ts').default,
  walking_quad_stretch: require('./walking_quad_stretch.wfm.ts').default,
  // Conditioning machines (scripted: scripts/exercise-figure/build-machines.py)
  rower: require('./rower.wfm.ts').default,
  ski_erg: require('./ski_erg.wfm.ts').default,
  air_bike: require('./air_bike.wfm.ts').default,
}

/**
 * Performances for the plan payoff (`lib/exerciseFigure/chalk/payoffSequence.ts`). They teach no
 * exercise, so they stay out of MOTION_BASE64, where every motion must belong to one.
 *
 * Each is a getter, so a sport's file is only read when its payoff plays. Every path is written
 * out because Metro resolves `require` calls when it bundles.
 */
export const PAYOFF_MOTION_BASE64 = {
  get basketball_dunk(): string {
    return require('./basketball_dunk.wfm.ts').default
  },
  get badminton_smash(): string {
    return require('./badminton_smash.wfm.ts').default
  },
  get baseball_swing(): string {
    return require('./baseball_swing.wfm.ts').default
  },
  get clean_and_jerk(): string {
    return require('./clean_and_jerk.wfm.ts').default
  },
  get one_trip(): string {
    return require('./one_trip.wfm.ts').default
  },
  get golf_drive(): string {
    return require('./golf_drive.wfm.ts').default
  },
  get lacrosse_shot(): string {
    return require('./lacrosse_shot.wfm.ts').default
  },
  get slap_shot(): string {
    return require('./slap_shot.wfm.ts').default
  },
  get field_hockey_hit(): string {
    return require('./field_hockey_hit.wfm.ts').default
  },
  get course_run(): string {
    return require('./course_run.wfm.ts').default
  },
  get cricket_drive(): string {
    return require('./cricket_drive.wfm.ts').default
  },
  get gridiron_catch(): string {
    return require('./gridiron_catch.wfm.ts').default
  },
  get pickleball_drop(): string {
    return require('./pickleball_drop.wfm.ts').default
  },
  get soccer_strike(): string {
    return require('./soccer_strike.wfm.ts').default
  },
  get softball_swing(): string {
    return require('./softball_swing.wfm.ts').default
  },
  get tennis_forehand(): string {
    return require('./tennis_forehand.wfm.ts').default
  },
  get block_start(): string {
    return require('./block_start.wfm.ts').default
  },
  get back_tuck(): string {
    return require('./back_tuck.wfm.ts').default
  },
  get block_dive(): string {
    return require('./block_dive.wfm.ts').default
  },
  get try_dive(): string {
    return require('./try_dive.wfm.ts').default
  },
  get layout_grab(): string {
    return require('./layout_grab.wfm.ts').default
  },
  get double_leg(): string {
    return require('./double_leg.wfm.ts').default
  },
  get roundhouse(): string {
    return require('./roundhouse.wfm.ts').default
  },
  get toe_touch(): string {
    return require('./toe_touch.wfm.ts').default
  },
  get volleyball_spike(): string {
    return require('./volleyball_spike.wfm.ts').default
  },
}

/** The streak's own motions, from `build-sport-payoffs.py`: a sport whose finish isn't what the fire follows. */
export const STREAK_MOTION_BASE64 = {
  get double_leg_lift(): string {
    return require('./double_leg_lift.wfm.ts').default
  },
  get front_crawl(): string {
    return require('./front_crawl.wfm.ts').default
  },
}
