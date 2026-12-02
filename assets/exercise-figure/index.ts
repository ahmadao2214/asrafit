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
}
