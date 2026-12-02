/**
 * Which exercises have a figure motion, by the exercise's slug (`convex/seedData.ts`) and the
 * motion's name in `assets/exercise-figure`.
 */
export const FIGURE_CLIP_BY_SLUG: Readonly<Record<string, string>> = {
  // Pilot 5
  goblet_squat: 'goblet',
  reverse_lunge: 'lunge',
  romanian_deadlift: 'rdl',
  plank: 'plank',
  worlds_greatest_stretch: 'wgs',
  // Wave 1 (30 clips covering 35 additional active program slugs)
  back_squat: 'back_squat',
  pull_up: 'pull_up',
  weighted_pull_up: 'pull_up',
  push_press: 'push_press',
  front_squat: 'front_squat',
  jump_squat: 'jump_squat',
  '90_90_hip_stretch': 'hip_90_90',
  hip_thrust: 'hip_thrust',
  trap_bar_deadlift: 'trap_bar_deadlift',
  single_leg_glute_bridge: 'single_leg_glute_bridge',
  bench_press: 'bench_press',
  kroc_row: 'kroc_row',
  single_leg_deadlift: 'single_leg_rdl',
  single_leg_rdl: 'single_leg_rdl',
  cable_woodchop: 'woodchop',
  low_high_woodchop: 'woodchop',
  band_woodchop: 'woodchop',
  inverted_row: 'inverted_row',
  elevated_inverted_row: 'inverted_row',
  toes_to_bar: 'toes_to_bar',
  push_up: 'push_up',
  dead_bug: 'dead_bug',
  side_plank_hip_dip: 'side_plank_hip_dip',
  overhead_press: 'overhead_press',
  box_jump: 'box_jump',
  bulgarian_split_squat: 'bulgarian_split_squat',
  cossack_squat: 'cossack_squat',
  conventional_deadlift: 'conventional_deadlift',
  hanging_leg_raise: 'hanging_leg_raise',
  kettlebell_swing: 'kettlebell_swing',
  db_shoulder_press: 'db_shoulder_press',
  kickstand_rdl: 'kickstand_rdl',
  step_up: 'step_up',
  glute_bridge: 'glute_bridge',
  plank_shoulder_taps: 'plank_shoulder_taps',
}

/** The motion for an exercise, or null when it has none. */
export function figureClipForSlug(slug: string | null | undefined): string | null {
  if (!slug || !Object.hasOwn(FIGURE_CLIP_BY_SLUG, slug)) return null
  return FIGURE_CLIP_BY_SLUG[slug]
}

/**
 * Normalized loop phase (0..1) of the clearest teaching pose per clip: the frame held with
 * Reduce Motion on or while paused. (The figure is drawn on the athlete's board colour,
 * `sportTheme(sport, scheme).instrumentBackground`, through its palette.)
 */
export const FIGURE_KEY_PHASE: Readonly<Record<string, number>> = {
  goblet: 0,
  lunge: 0.5,
  rdl: 0.5,
  plank: 0.25,
  wgs: 0.25,
  back_squat: 0.557,
  pull_up: 0.396,
  push_press: 0.357,
  front_squat: 0.346,
  jump_squat: 0.547,
  hip_90_90: 0.496,
  hip_thrust: 0.292,
  trap_bar_deadlift: 0.458,
  single_leg_glute_bridge: 0.588,
  bench_press: 0.291,
  kroc_row: 0.343,
  single_leg_rdl: 0.582,
  woodchop: 0.586,
  inverted_row: 0.346,
  toes_to_bar: 0.441,
  push_up: 0.485,
  dead_bug: 0.732,
  side_plank_hip_dip: 0.441,
  overhead_press: 0.323,
  box_jump: 0.167,
  bulgarian_split_squat: 0.51,
  cossack_squat: 0.736,
  conventional_deadlift: 0.269,
  hanging_leg_raise: 0.456,
  kettlebell_swing: 0.396,
  db_shoulder_press: 0.324,
  kickstand_rdl: 0.49,
  step_up: 0.342,
  glute_bridge: 0.25,
  plank_shoulder_taps: 0.255,
}
