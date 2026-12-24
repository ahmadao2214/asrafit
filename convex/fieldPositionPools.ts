/**
 * Workout pools for the categories written for field positions (#499):
 * Endurance (reworked), Speed, Defense and Keeper.
 *
 * Same shape as the pools in `generateTemplates.ts`, plus two that these
 * categories set for themselves:
 * - `upper_finish` closes an upper body day where the other categories repeat
 *   their lower body core.
 * - `conditioning` closes the power day, by level.
 *
 * Within a phase a level is the easier or harder version of the same workout.
 * Build shares most exercises between categories; Train and Sharpen share half
 * or less (`__tests__/fieldPositionPools.test.ts`). Greg approved the Train,
 * Moderate days 1-3 on 2026-12-23.
 */
import type { CategoryPools, ExerciseComplexityPool } from './generateTemplates'

/** Shared by every phase and category, like the other pools' recovery days. */
const RECOVERY: ExerciseComplexityPool = {
  basic: ['cat_cow', 'worlds_greatest_stretch', '90_90_hip_stretch', 'hip_flexor_stretch'],
  moderate: [
    'cat_cow',
    'worlds_greatest_stretch',
    '90_90_hip_stretch',
    'thoracic_rotation',
    'dead_bug',
  ],
  advanced: [
    'cat_cow',
    'worlds_greatest_stretch',
    '90_90_hip_stretch',
    'thoracic_rotation',
    'bird_dog',
  ],
}

export type FieldCategoryId = 1 | 5 | 6 | 7

const BUILD: Record<FieldCategoryId, CategoryPools> = {
  // Endurance: soccer, lacrosse and field hockey midfielders, distance running and swimming.
  // One leg at a time, and a trunk that holds its shape late in a match.
  1: {
    lower_a: {
      basic: ['goblet_squat', 'romanian_deadlift', 'reverse_lunge'],
      moderate: ['back_squat', 'romanian_deadlift', 'walking_lunge', 'single_leg_rdl'],
      advanced: [
        'back_squat',
        'single_leg_deadlift',
        'deficit_reverse_lunge',
        'single_leg_hip_thrust',
      ],
    },
    lower_b: {
      basic: ['romanian_deadlift', 'goblet_squat', 'hip_thrust'],
      moderate: ['romanian_deadlift', 'back_squat', 'single_leg_hip_thrust', 'reverse_lunge'],
      advanced: ['trap_bar_deadlift', 'back_squat', 'single_leg_rdl', 'walking_lunge'],
    },
    upper_a: {
      basic: ['push_up', 'elevated_inverted_row', 'assisted_pull_up'],
      moderate: ['db_bench_press', 'inverted_row', 'half_kneeling_press', 'assisted_pull_up'],
      advanced: [
        'db_bench_press',
        'feet_elevated_inverted_row',
        'half_kneeling_press',
        'weighted_pull_up',
      ],
    },
    upper_b: {
      basic: ['inverted_row', 'push_up', 'face_pull'],
      moderate: ['db_row', 'db_bench_press', 'pull_up', 'half_kneeling_press'],
      advanced: ['weighted_pull_up', 'incline_db_press', 'db_row', 'half_kneeling_press'],
    },
    power: {
      basic: ['snap_down', 'skater_jump', 'shuttle_sprint'],
      moderate: ['broad_jump', 'skater_jump', 'med_ball_slam', 'shuttle_sprint'],
      advanced: ['consecutive_broad_jumps', 'skater_hops', 'med_ball_slam', 'shuttle_sprint'],
    },
    full_body: {
      basic: ['goblet_squat', 'push_up', 'romanian_deadlift', 'inverted_row'],
      moderate: ['back_squat', 'db_bench_press', 'romanian_deadlift', 'db_row', 'skater_jump'],
      advanced: ['back_squat', 'db_bench_press', 'trap_bar_deadlift', 'pull_up', 'broad_jump'],
    },
    recovery: RECOVERY,
    core: {
      basic: ['plank'],
      moderate: ['side_plank', 'plank_shoulder_taps'],
      advanced: ['side_plank_hip_dip', 'plank_shoulder_taps'],
    },
    upper_finish: {
      basic: ['half_kneeling_press'],
      moderate: ['pallof_press', 'plank_shoulder_taps'],
      advanced: ['pallof_press_march', 'plank_shoulder_taps'],
    },
    conditioning: {
      basic: ['rower'],
      moderate: ['rower', 'air_bike'],
      advanced: ['rower', 'air_bike'],
    },
  },
  // Speed: strikers, wide receivers, sprinters, setters, fielders.
  // Hamstrings, long jumps and sprints.
  5: {
    lower_a: {
      basic: ['goblet_squat', 'romanian_deadlift', 'hamstring_curl'],
      moderate: ['back_squat', 'romanian_deadlift', 'reverse_lunge', 'hamstring_curl'],
      advanced: ['back_squat', 'nordic_curl', 'deficit_reverse_lunge', 'trap_bar_deadlift'],
    },
    lower_b: {
      basic: ['romanian_deadlift', 'goblet_squat', 'hip_thrust'],
      moderate: ['trap_bar_deadlift', 'back_squat', 'hip_thrust', 'reverse_lunge'],
      advanced: [
        'trap_bar_deadlift',
        'back_squat',
        'single_leg_hip_thrust',
        'bulgarian_split_squat',
      ],
    },
    upper_a: {
      basic: ['push_up', 'elevated_inverted_row', 'assisted_pull_up'],
      moderate: ['db_bench_press', 'inverted_row', 'landmine_press', 'assisted_pull_up'],
      advanced: [
        'db_bench_press',
        'feet_elevated_inverted_row',
        'landmine_press',
        'weighted_pull_up',
      ],
    },
    upper_b: {
      basic: ['inverted_row', 'push_up', 'face_pull'],
      moderate: ['db_row', 'db_bench_press', 'pull_up', 'landmine_press'],
      advanced: ['weighted_pull_up', 'incline_db_press', 'db_row', 'landmine_press'],
    },
    power: {
      basic: ['snap_down', 'broad_jump', 'ascending_skater_jumps'],
      moderate: ['sprint', 'broad_jump', 'deceleration_skater_jump', 'med_ball_rotational_throw'],
      advanced: [
        'sprint',
        'consecutive_broad_jumps',
        'lateral_single_leg_bounds',
        'med_ball_rotational_throw',
      ],
    },
    full_body: {
      basic: ['goblet_squat', 'push_up', 'romanian_deadlift', 'inverted_row'],
      moderate: ['back_squat', 'db_bench_press', 'romanian_deadlift', 'db_row', 'broad_jump'],
      advanced: [
        'back_squat',
        'db_bench_press',
        'trap_bar_deadlift',
        'pull_up',
        'consecutive_broad_jumps',
      ],
    },
    recovery: RECOVERY,
    core: {
      basic: ['dead_bug'],
      moderate: ['pallof_press', 'lying_leg_raise'],
      advanced: ['pallof_press_march', 'hanging_leg_raise'],
    },
    upper_finish: {
      basic: ['half_kneeling_press'],
      moderate: ['pallof_press', 'lying_leg_raise'],
      advanced: ['pallof_press_march', 'hanging_leg_raise'],
    },
    conditioning: {
      basic: ['air_bike'],
      moderate: ['air_bike', 'rower'],
      advanced: ['sled_push', 'air_bike'],
    },
  },
  // Defense: defenders and linebackers.
  // Two-leg strength, carries, and stopping hard to change direction.
  6: {
    lower_a: {
      basic: ['goblet_squat', 'romanian_deadlift', 'hip_thrust'],
      moderate: ['back_squat', 'romanian_deadlift', 'lateral_step_up', 'hip_thrust'],
      advanced: ['back_squat', 'trap_bar_deadlift', 'lateral_lunge', 'nordic_curl'],
    },
    lower_b: {
      basic: ['romanian_deadlift', 'goblet_squat', 'glute_bridge'],
      moderate: ['trap_bar_deadlift', 'back_squat', 'hip_thrust', 'lateral_lunge'],
      advanced: ['trap_bar_deadlift', 'front_squat', 'hip_thrust', 'bulgarian_split_squat'],
    },
    upper_a: {
      basic: ['push_up', 'elevated_inverted_row', 'assisted_pull_up'],
      moderate: ['db_bench_press', 'inverted_row', 'overhead_press', 'assisted_pull_up'],
      advanced: ['bench_press', 'feet_elevated_inverted_row', 'push_press', 'weighted_pull_up'],
    },
    upper_b: {
      basic: ['inverted_row', 'push_up', 'face_pull'],
      moderate: ['db_row', 'db_bench_press', 'pull_up', 'overhead_press'],
      advanced: ['weighted_pull_up', 'incline_db_press', 'kroc_row', 'push_press'],
    },
    power: {
      basic: ['snap_down', 'med_ball_chest_pass', 'med_ball_slam'],
      moderate: ['broad_jump', 'deceleration_skater_jump', 'med_ball_slam', 'shuttle_sprint'],
      advanced: ['box_jump', 'lateral_single_leg_bounds', 'med_ball_slam', 'shuttle_sprint'],
    },
    full_body: {
      basic: ['goblet_squat', 'push_up', 'romanian_deadlift', 'inverted_row'],
      moderate: ['back_squat', 'db_bench_press', 'trap_bar_deadlift', 'db_row', 'med_ball_slam'],
      advanced: ['back_squat', 'bench_press', 'trap_bar_deadlift', 'pull_up', 'box_jump'],
    },
    recovery: RECOVERY,
    core: {
      basic: ['suitcase_carry'],
      moderate: ['suitcase_carry', 'side_plank'],
      advanced: ['suitcase_carry', 'side_plank_hip_dip'],
    },
    upper_finish: {
      basic: ['farmers_carry'],
      moderate: ['farmers_carry', 'side_plank'],
      advanced: ['trap_bar_carry', 'side_plank_hip_dip'],
    },
    conditioning: {
      basic: ['rower'],
      moderate: ['rower', 'air_bike'],
      advanced: ['sled_push', 'rower'],
    },
  },
  // Keeper: goalkeepers, goalies, catchers, wicketkeepers and liberos.
  // Side-to-side legs, the shoulders and upper back, and one explosive effort at a time.
  7: {
    lower_a: {
      basic: ['goblet_squat', 'romanian_deadlift', 'lateral_lunge'],
      moderate: ['back_squat', 'romanian_deadlift', 'lateral_lunge', 'single_leg_rdl'],
      advanced: ['back_squat', 'single_leg_deadlift', 'cossack_squat', 'trap_bar_deadlift'],
    },
    lower_b: {
      basic: ['romanian_deadlift', 'goblet_squat', 'hip_thrust'],
      moderate: ['romanian_deadlift', 'back_squat', 'hip_thrust', 'lateral_step_up'],
      advanced: ['trap_bar_deadlift', 'front_squat', 'single_leg_hip_thrust', 'lateral_lunge'],
    },
    upper_a: {
      basic: ['push_up', 'elevated_inverted_row', 'assisted_pull_up'],
      moderate: ['db_bench_press', 'inverted_row', 'db_shoulder_press', 'assisted_pull_up'],
      advanced: [
        'db_bench_press',
        'feet_elevated_inverted_row',
        'db_shoulder_press',
        'weighted_pull_up',
      ],
    },
    upper_b: {
      basic: ['inverted_row', 'push_up', 'face_pull'],
      moderate: ['db_row', 'db_bench_press', 'pull_up', 'db_shoulder_press'],
      advanced: ['weighted_pull_up', 'incline_db_press', 'db_row', 'overhead_press'],
    },
    power: {
      basic: ['snap_down', 'ascending_skater_jumps', 'med_ball_overhead_pass'],
      moderate: [
        'broad_jump',
        'deceleration_skater_jump',
        'med_ball_overhead_pass',
        'med_ball_slam',
      ],
      advanced: ['box_jump', 'lateral_single_leg_bounds', 'med_ball_overhead_pass', 'sprint'],
    },
    full_body: {
      basic: ['goblet_squat', 'push_up', 'romanian_deadlift', 'inverted_row'],
      moderate: [
        'back_squat',
        'db_bench_press',
        'romanian_deadlift',
        'db_row',
        'deceleration_skater_jump',
      ],
      advanced: ['back_squat', 'db_bench_press', 'trap_bar_deadlift', 'pull_up', 'box_jump'],
    },
    recovery: RECOVERY,
    core: {
      basic: ['side_plank'],
      moderate: ['pallof_press', 'side_plank'],
      advanced: ['pallof_press_march', 'side_plank_hip_dip'],
    },
    upper_finish: {
      basic: ['db_shoulder_press'],
      moderate: ['face_pull', 'pallof_press'],
      advanced: ['face_pull', 'pallof_press_march'],
    },
    conditioning: {
      basic: ['air_bike'],
      moderate: ['air_bike', 'rower'],
      advanced: ['air_bike', 'ski_erg'],
    },
  },
}

const TRAIN: Record<FieldCategoryId, CategoryPools> = {
  // Endurance
  1: {
    lower_a: {
      basic: ['goblet_squat', 'kickstand_rdl', 'walking_lunge'],
      moderate: ['back_squat', 'single_leg_rdl', 'walking_lunge', 'single_leg_hip_thrust'],
      advanced: [
        'back_squat',
        'single_leg_deadlift',
        'bulgarian_split_squat',
        'single_leg_hip_thrust',
      ],
    },
    lower_b: {
      basic: ['romanian_deadlift', 'goblet_squat', 'single_leg_glute_bridge'],
      moderate: ['single_leg_rdl', 'back_squat', 'hip_thrust', 'step_up'],
      advanced: ['trap_bar_deadlift', 'back_squat', 'single_leg_hip_thrust', 'step_up'],
    },
    upper_a: {
      basic: ['push_up', 'inverted_row', 'assisted_pull_up'],
      moderate: ['db_bench_press', 'pull_up', 'half_kneeling_press', 'db_row'],
      advanced: ['db_bench_press', 'weighted_pull_up', 'half_kneeling_press', 'db_row'],
    },
    upper_b: {
      basic: ['inverted_row', 'push_up', 'face_pull'],
      moderate: ['db_row', 'db_bench_press', 'pull_up', 'half_kneeling_press'],
      advanced: ['weighted_pull_up', 'db_bench_press', 'db_row', 'half_kneeling_press'],
    },
    power: {
      basic: ['broad_jump', 'skater_jump', 'shuttle_sprint'],
      moderate: ['box_jump', 'skater_jump', 'shuttle_sprint'],
      advanced: ['box_jump', 'skater_hops', 'shuttle_sprint'],
    },
    full_body: {
      basic: ['goblet_squat', 'push_up', 'kickstand_rdl', 'inverted_row'],
      moderate: ['back_squat', 'db_bench_press', 'single_leg_rdl', 'pull_up', 'skater_jump'],
      advanced: [
        'back_squat',
        'db_bench_press',
        'single_leg_deadlift',
        'weighted_pull_up',
        'skater_hops',
      ],
    },
    recovery: RECOVERY,
    core: {
      basic: ['side_plank'],
      moderate: ['side_plank_hip_dip', 'plank_shoulder_taps'],
      advanced: ['side_plank_hip_dip', 'plank_shoulder_taps'],
    },
    upper_finish: {
      basic: ['half_kneeling_press'],
      moderate: ['pallof_press_march', 'plank_shoulder_taps'],
      advanced: ['pallof_press_march', 'plank_shoulder_taps'],
    },
    conditioning: {
      basic: ['rower'],
      moderate: ['bear_crawl', 'rower', 'ski_erg'],
      advanced: ['bear_crawl', 'rower', 'ski_erg'],
    },
  },
  // Speed
  5: {
    lower_a: {
      basic: ['back_squat', 'hamstring_curl', 'reverse_lunge'],
      moderate: [
        'back_squat',
        'band_assisted_nordic_curl',
        'deficit_reverse_lunge',
        'single_leg_hip_thrust',
      ],
      advanced: ['back_squat', 'nordic_curl', 'deficit_reverse_lunge', 'single_leg_hip_thrust'],
    },
    lower_b: {
      basic: ['romanian_deadlift', 'back_squat', 'hip_thrust'],
      moderate: ['trap_bar_deadlift', 'back_squat', 'hip_thrust', 'step_up'],
      advanced: [
        'trap_bar_deadlift',
        'front_squat',
        'single_leg_hip_thrust',
        'bulgarian_split_squat',
      ],
    },
    upper_a: {
      basic: ['push_up', 'inverted_row', 'assisted_pull_up'],
      moderate: ['db_bench_press', 'pull_up', 'landmine_press', 'db_row'],
      advanced: ['bench_press', 'weighted_pull_up', 'landmine_press', 'kroc_row'],
    },
    upper_b: {
      basic: ['inverted_row', 'push_up', 'face_pull'],
      moderate: ['db_row', 'db_bench_press', 'pull_up', 'landmine_press'],
      advanced: ['weighted_pull_up', 'bench_press', 'kroc_row', 'landmine_press'],
    },
    power: {
      basic: ['sprint', 'broad_jump', 'deceleration_skater_jump'],
      moderate: ['broad_jump', 'deceleration_skater_jump', 'split_squat_jump', 'sprint'],
      advanced: [
        'consecutive_broad_jumps',
        'lateral_single_leg_bounds',
        'alternating_lunge_jump',
        'sprint',
      ],
    },
    full_body: {
      basic: ['back_squat', 'push_up', 'romanian_deadlift', 'inverted_row'],
      moderate: ['back_squat', 'db_bench_press', 'trap_bar_deadlift', 'pull_up', 'broad_jump'],
      advanced: [
        'back_squat',
        'bench_press',
        'trap_bar_deadlift',
        'weighted_pull_up',
        'consecutive_broad_jumps',
      ],
    },
    recovery: RECOVERY,
    core: {
      basic: ['pallof_press'],
      moderate: ['pallof_press_march', 'hanging_leg_raise'],
      advanced: ['pallof_press_march', 'toes_to_bar'],
    },
    upper_finish: {
      basic: ['landmine_press'],
      moderate: ['med_ball_rotational_throw', 'hanging_leg_raise'],
      advanced: ['med_ball_rotational_throw', 'toes_to_bar'],
    },
    conditioning: {
      basic: ['sled_push'],
      moderate: ['sled_push', 'air_bike'],
      advanced: ['sled_push', 'air_bike'],
    },
  },
  // Defense
  6: {
    lower_a: {
      basic: ['back_squat', 'trap_bar_deadlift', 'hip_thrust'],
      moderate: ['back_squat', 'trap_bar_deadlift', 'lateral_step_up', 'hip_thrust'],
      advanced: ['back_squat', 'conventional_deadlift', 'lateral_lunge', 'nordic_curl'],
    },
    lower_b: {
      basic: ['romanian_deadlift', 'back_squat', 'hip_thrust'],
      moderate: ['trap_bar_deadlift', 'back_squat', 'band_assisted_nordic_curl', 'lateral_lunge'],
      advanced: ['trap_bar_deadlift', 'front_squat', 'hip_thrust', 'bulgarian_split_squat'],
    },
    upper_a: {
      basic: ['db_bench_press', 'db_row', 'assisted_pull_up'],
      moderate: ['db_bench_press', 'pull_up', 'push_press', 'db_row'],
      advanced: ['bench_press', 'weighted_pull_up', 'push_press', 'kroc_row'],
    },
    upper_b: {
      basic: ['db_row', 'db_bench_press', 'face_pull'],
      moderate: ['db_row', 'db_bench_press', 'pull_up', 'push_press'],
      advanced: ['weighted_pull_up', 'bench_press', 'kroc_row', 'push_press'],
    },
    power: {
      basic: ['broad_jump', 'med_ball_slam', 'med_ball_chest_pass'],
      moderate: ['box_jump', 'deceleration_skater_jump', 'med_ball_slam', 'shuttle_sprint'],
      advanced: ['depth_jump', 'lateral_single_leg_bounds', 'med_ball_slam', 'shuttle_sprint'],
    },
    full_body: {
      basic: ['back_squat', 'db_bench_press', 'romanian_deadlift', 'db_row'],
      moderate: ['back_squat', 'db_bench_press', 'trap_bar_deadlift', 'pull_up', 'med_ball_slam'],
      advanced: [
        'back_squat',
        'bench_press',
        'conventional_deadlift',
        'weighted_pull_up',
        'box_jump',
      ],
    },
    recovery: RECOVERY,
    core: {
      basic: ['suitcase_carry'],
      moderate: ['suitcase_carry', 'side_plank_hip_dip'],
      advanced: ['front_rack_carry', 'side_plank_hip_dip'],
    },
    upper_finish: {
      basic: ['farmers_carry'],
      moderate: ['farmers_carry', 'side_plank_hip_dip'],
      advanced: ['trap_bar_carry', 'side_plank_hip_dip'],
    },
    conditioning: {
      basic: ['sled_push'],
      moderate: ['sled_push', 'rower'],
      advanced: ['sled_push', 'rower'],
    },
  },
  // Keeper
  7: {
    lower_a: {
      basic: ['goblet_squat', 'kickstand_rdl', 'lateral_lunge'],
      moderate: ['back_squat', 'single_leg_rdl', 'cossack_squat', 'single_leg_hip_thrust'],
      advanced: ['front_squat', 'single_leg_deadlift', 'cossack_squat', 'single_leg_hip_thrust'],
    },
    lower_b: {
      basic: ['romanian_deadlift', 'goblet_squat', 'hip_thrust'],
      moderate: ['trap_bar_deadlift', 'back_squat', 'hip_thrust', 'lateral_lunge'],
      advanced: ['trap_bar_deadlift', 'front_squat', 'single_leg_hip_thrust', 'lateral_step_up'],
    },
    upper_a: {
      basic: ['push_up', 'inverted_row', 'assisted_pull_up'],
      moderate: ['db_bench_press', 'pull_up', 'db_shoulder_press', 'db_row'],
      advanced: ['db_bench_press', 'weighted_pull_up', 'overhead_press', 'kroc_row'],
    },
    upper_b: {
      basic: ['inverted_row', 'push_up', 'face_pull'],
      moderate: ['db_row', 'db_bench_press', 'pull_up', 'db_shoulder_press'],
      advanced: ['weighted_pull_up', 'db_bench_press', 'db_row', 'overhead_press'],
    },
    power: {
      basic: ['broad_jump', 'ascending_skater_jumps', 'med_ball_overhead_pass'],
      moderate: ['box_jump', 'deceleration_skater_jump', 'med_ball_overhead_pass', 'sprint'],
      advanced: ['depth_jump', 'lateral_single_leg_bounds', 'med_ball_overhead_pass', 'sprint'],
    },
    full_body: {
      basic: ['goblet_squat', 'push_up', 'kickstand_rdl', 'inverted_row'],
      moderate: ['back_squat', 'db_bench_press', 'single_leg_rdl', 'pull_up', 'box_jump'],
      advanced: [
        'front_squat',
        'db_bench_press',
        'trap_bar_deadlift',
        'weighted_pull_up',
        'depth_jump',
      ],
    },
    recovery: RECOVERY,
    core: {
      basic: ['side_plank'],
      moderate: ['pallof_press_march', 'side_plank_hip_dip'],
      advanced: ['pallof_press_march', 'side_plank_hip_dip'],
    },
    upper_finish: {
      basic: ['db_shoulder_press'],
      moderate: ['face_pull', 'pallof_press_march'],
      advanced: ['face_pull', 'pallof_press_march'],
    },
    conditioning: {
      basic: ['air_bike'],
      moderate: ['air_bike', 'ski_erg'],
      advanced: ['air_bike', 'ski_erg'],
    },
  },
}

const SHARPEN: Record<FieldCategoryId, CategoryPools> = {
  // Endurance
  1: {
    lower_a: {
      basic: ['back_squat', 'single_leg_rdl', 'step_up'],
      moderate: ['back_squat', 'single_leg_rdl', 'bulgarian_split_squat', 'single_leg_hip_thrust'],
      advanced: ['back_squat', 'single_leg_deadlift', 'bulgarian_split_squat', 'trap_bar_deadlift'],
    },
    lower_b: {
      basic: ['single_leg_rdl', 'back_squat', 'hip_thrust'],
      moderate: ['trap_bar_deadlift', 'back_squat', 'single_leg_hip_thrust', 'step_up'],
      advanced: ['trap_bar_deadlift', 'back_squat', 'single_leg_deadlift', 'step_up'],
    },
    upper_a: {
      basic: ['db_bench_press', 'db_row', 'assisted_pull_up'],
      moderate: ['db_bench_press', 'pull_up', 'half_kneeling_press', 'db_row'],
      advanced: ['db_bench_press', 'weighted_pull_up', 'half_kneeling_press', 'kroc_row'],
    },
    upper_b: {
      basic: ['db_row', 'db_bench_press', 'face_pull'],
      moderate: ['db_row', 'db_bench_press', 'pull_up', 'half_kneeling_press'],
      advanced: ['weighted_pull_up', 'db_bench_press', 'db_row', 'half_kneeling_press'],
    },
    power: {
      basic: ['broad_jump', 'skater_jump', 'shuttle_sprint'],
      moderate: ['box_jump', 'jump_squat', 'skater_hops', 'shuttle_sprint'],
      advanced: ['drop_jump', 'skater_hops', 'consecutive_broad_jumps', 'shuttle_sprint'],
    },
    full_body: {
      basic: ['back_squat', 'db_bench_press', 'single_leg_rdl', 'db_row'],
      moderate: ['back_squat', 'db_bench_press', 'single_leg_rdl', 'pull_up', 'box_jump'],
      advanced: [
        'back_squat',
        'db_bench_press',
        'single_leg_deadlift',
        'weighted_pull_up',
        'skater_hops',
      ],
    },
    recovery: RECOVERY,
    core: {
      basic: ['side_plank_hip_dip'],
      moderate: ['side_plank_hip_dip', 'plank_shoulder_taps'],
      advanced: ['side_plank_hip_dip', 'plank_shoulder_taps'],
    },
    upper_finish: {
      basic: ['half_kneeling_press'],
      moderate: ['pallof_press_march', 'plank_shoulder_taps'],
      advanced: ['pallof_press_march', 'plank_shoulder_taps'],
    },
    conditioning: {
      basic: ['rower'],
      moderate: ['rower', 'air_bike'],
      advanced: ['rower', 'air_bike'],
    },
  },
  // Speed
  5: {
    lower_a: {
      basic: ['back_squat', 'trap_bar_deadlift', 'reverse_lunge'],
      moderate: ['back_squat', 'trap_bar_deadlift', 'step_up', 'band_assisted_nordic_curl'],
      advanced: ['front_squat', 'trap_bar_deadlift', 'bulgarian_split_squat', 'nordic_curl'],
    },
    lower_b: {
      basic: ['trap_bar_deadlift', 'back_squat', 'hamstring_curl'],
      moderate: [
        'trap_bar_deadlift',
        'back_squat',
        'single_leg_hip_thrust',
        'deficit_reverse_lunge',
      ],
      advanced: [
        'trap_bar_deadlift',
        'front_squat',
        'single_leg_hip_thrust',
        'deficit_reverse_lunge',
      ],
    },
    upper_a: {
      basic: ['db_bench_press', 'db_row', 'assisted_pull_up'],
      moderate: ['bench_press', 'pull_up', 'landmine_press', 'db_row'],
      advanced: ['bench_press', 'weighted_pull_up', 'landmine_press', 'kroc_row'],
    },
    upper_b: {
      basic: ['db_row', 'db_bench_press', 'face_pull'],
      moderate: ['chest_supported_row', 'bench_press', 'pull_up', 'landmine_press'],
      advanced: ['weighted_pull_up', 'bench_press', 'kroc_row', 'landmine_press'],
    },
    power: {
      basic: ['sprint', 'standing_long_jump', 'split_squat_jump'],
      moderate: [
        'sprint',
        'consecutive_broad_jumps',
        'deceleration_skater_jump',
        'split_squat_jump',
      ],
      advanced: [
        'sprint',
        'standing_long_jump',
        'lateral_single_leg_bounds',
        'alternating_lunge_jump',
      ],
    },
    full_body: {
      basic: ['back_squat', 'db_bench_press', 'trap_bar_deadlift', 'db_row'],
      moderate: ['back_squat', 'bench_press', 'trap_bar_deadlift', 'pull_up', 'standing_long_jump'],
      advanced: [
        'front_squat',
        'bench_press',
        'trap_bar_deadlift',
        'weighted_pull_up',
        'standing_long_jump',
      ],
    },
    recovery: RECOVERY,
    core: {
      basic: ['pallof_press_march'],
      moderate: ['pallof_press_march', 'hanging_leg_raise'],
      advanced: ['pallof_press_march', 'toes_to_bar'],
    },
    upper_finish: {
      basic: ['landmine_press'],
      moderate: ['med_ball_rotational_throw', 'hanging_leg_raise'],
      advanced: ['rotational_med_ball_slam', 'toes_to_bar'],
    },
    conditioning: {
      basic: ['sled_push'],
      moderate: ['sled_push', 'air_bike'],
      advanced: ['sled_push', 'air_bike'],
    },
  },
  // Defense
  6: {
    lower_a: {
      basic: ['back_squat', 'trap_bar_deadlift', 'hip_thrust'],
      moderate: ['back_squat', 'trap_bar_deadlift', 'lateral_lunge', 'band_assisted_nordic_curl'],
      advanced: ['front_squat', 'conventional_deadlift', 'lateral_lunge', 'nordic_curl'],
    },
    lower_b: {
      basic: ['trap_bar_deadlift', 'back_squat', 'hip_thrust'],
      moderate: ['romanian_deadlift', 'back_squat', 'hip_thrust', 'lateral_step_up'],
      advanced: [
        'trap_bar_deadlift',
        'back_squat',
        'single_leg_hip_thrust',
        'bulgarian_split_squat',
      ],
    },
    upper_a: {
      basic: ['db_bench_press', 'db_row', 'assisted_pull_up'],
      moderate: ['bench_press', 'pull_up', 'push_press', 'chest_supported_row'],
      advanced: ['bench_press', 'weighted_pull_up', 'push_press', 'chest_supported_row'],
    },
    upper_b: {
      basic: ['db_row', 'db_bench_press', 'face_pull'],
      moderate: ['chest_supported_row', 'bench_press', 'pull_up', 'push_press'],
      advanced: ['weighted_pull_up', 'bench_press', 'kroc_row', 'push_press'],
    },
    power: {
      basic: ['box_jump', 'med_ball_slam', 'med_ball_chest_pass'],
      moderate: [
        'box_jump',
        'deceleration_skater_jump',
        'rotational_med_ball_slam',
        'shuttle_sprint',
      ],
      advanced: [
        'drop_jump',
        'lateral_single_leg_bounds',
        'rotational_med_ball_slam',
        'shuttle_sprint',
      ],
    },
    full_body: {
      basic: ['back_squat', 'db_bench_press', 'trap_bar_deadlift', 'db_row'],
      moderate: ['back_squat', 'bench_press', 'trap_bar_deadlift', 'pull_up', 'med_ball_slam'],
      advanced: [
        'back_squat',
        'bench_press',
        'conventional_deadlift',
        'weighted_pull_up',
        'box_jump',
      ],
    },
    recovery: RECOVERY,
    core: {
      basic: ['suitcase_carry'],
      moderate: ['front_rack_carry', 'side_plank_hip_dip'],
      advanced: ['front_rack_carry', 'side_plank_hip_dip'],
    },
    upper_finish: {
      basic: ['farmers_carry'],
      moderate: ['trap_bar_carry', 'side_plank_hip_dip'],
      advanced: ['trap_bar_carry', 'side_plank_hip_dip'],
    },
    conditioning: {
      basic: ['sled_push'],
      moderate: ['sled_push', 'rower'],
      advanced: ['sled_push', 'rower'],
    },
  },
  // Keeper
  7: {
    lower_a: {
      basic: ['back_squat', 'single_leg_rdl', 'lateral_lunge'],
      moderate: ['back_squat', 'trap_bar_deadlift', 'cossack_squat', 'single_leg_rdl'],
      advanced: ['front_squat', 'trap_bar_deadlift', 'cossack_squat', 'single_leg_deadlift'],
    },
    lower_b: {
      basic: ['trap_bar_deadlift', 'back_squat', 'hip_thrust'],
      moderate: ['trap_bar_deadlift', 'back_squat', 'single_leg_hip_thrust', 'lateral_lunge'],
      advanced: ['trap_bar_deadlift', 'front_squat', 'single_leg_hip_thrust', 'lateral_step_up'],
    },
    upper_a: {
      basic: ['db_bench_press', 'db_row', 'assisted_pull_up'],
      moderate: ['db_bench_press', 'pull_up', 'overhead_press', 'chest_supported_row'],
      advanced: ['db_bench_press', 'weighted_pull_up', 'overhead_press', 'chest_supported_row'],
    },
    upper_b: {
      basic: ['db_row', 'db_bench_press', 'face_pull'],
      moderate: ['db_row', 'db_bench_press', 'pull_up', 'overhead_press'],
      advanced: ['weighted_pull_up', 'db_bench_press', 'db_row', 'overhead_press'],
    },
    power: {
      basic: ['box_jump', 'deceleration_skater_jump', 'med_ball_overhead_pass'],
      moderate: ['box_jump', 'skater_hops', 'med_ball_overhead_pass', 'sprint'],
      advanced: ['drop_jump', 'lateral_single_leg_bounds', 'med_ball_overhead_pass', 'sprint'],
    },
    full_body: {
      basic: ['back_squat', 'db_bench_press', 'single_leg_rdl', 'db_row'],
      moderate: ['back_squat', 'db_bench_press', 'trap_bar_deadlift', 'pull_up', 'box_jump'],
      advanced: [
        'front_squat',
        'db_bench_press',
        'trap_bar_deadlift',
        'weighted_pull_up',
        'drop_jump',
      ],
    },
    recovery: RECOVERY,
    core: {
      basic: ['side_plank_hip_dip'],
      moderate: ['cable_woodchop', 'side_plank_hip_dip'],
      advanced: ['cable_woodchop', 'side_plank_hip_dip'],
    },
    upper_finish: {
      basic: ['db_shoulder_press'],
      moderate: ['face_pull', 'cable_woodchop'],
      advanced: ['face_pull', 'cable_woodchop'],
    },
    conditioning: {
      basic: ['air_bike'],
      moderate: ['air_bike', 'ski_erg'],
      advanced: ['air_bike', 'ski_erg'],
    },
  },
}

export const FIELD_POSITION_POOLS = { GPP: BUILD, SPP: TRAIN, SSP: SHARPEN }
