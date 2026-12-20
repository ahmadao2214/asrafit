import { EXERCISES, TAGS_GLOSSARY } from '../seedData'

const bySlug = new Map(EXERCISES.map((exercise) => [exercise.slug, exercise]))

it.each([
  ['single_leg_glute_bridge', ['glute', 'unilateral']],
  ['lying_leg_raise', ['core']],
  ['knee_side_plank', ['core', 'anti_lateral_flexion']],
  ['side_plank_hip_dip', ['core', 'anti_lateral_flexion']],
  ['pallof_press_march', ['core', 'anti_rotation']],
  ['step_up', ['lunge', 'single_leg']],
  ['pogo_hops', ['plyometric', 'reactive']],
  ['ascending_skater_jumps', ['plyometric', 'frontal']],
  ['deceleration_skater_jump', ['plyometric']],
  ['lateral_single_leg_bounds', ['plyometric', 'power']],
  ['wall_push_up', ['push', 'bodyweight']],
  ['wall_handstand_push_up', ['push', 'bodyweight', 'vertical']],
  ['half_kneeling_press', ['push', 'unilateral', 'vertical']],
  ['landmine_press', ['push', 'vertical']],
  ['push_press', ['push', 'power', 'vertical']],
  ['close_grip_bench_press', ['push', 'horizontal', 'compound']],
  ['incline_bench_press', ['push', 'incline', 'compound']],
  ['straight_arm_pulldown', ['pull', 'back']],
  ['close_grip_lat_pulldown', ['pull', 'back']],
  ['scapular_pull_up', ['pull', 'back', 'bodyweight']],
  ['negative_pull_up', ['pull', 'back', 'bodyweight']],
  ['chest_supported_row', ['pull', 'back', 'horizontal']],
  ['kroc_row', ['pull', 'back', 'unilateral']],
  ['elevated_inverted_row', ['pull', 'back', 'bodyweight']],
  ['feet_elevated_inverted_row', ['pull', 'back', 'bodyweight']],
  ['cable_row', ['pull', 'back', 'horizontal']],
  ['single_arm_cable_row', ['pull', 'back', 'unilateral']],
  ['band_row', ['pull', 'back']],
  ['conventional_deadlift', ['hinge', 'bilateral', 'compound']],
  ['kickstand_rdl', ['hinge', 'unilateral']],
  ['single_leg_deadlift', ['hinge', 'unilateral', 'single_leg']],
  ['single_leg_hip_thrust', ['hinge', 'glute', 'unilateral']],
  ['nordic_curl', ['hamstring']],
  ['kneeling_med_ball_rotation', ['rotation', 'core']],
  ['rotational_med_ball_slam', ['rotation', 'power']],
  ['low_high_woodchop', ['rotation', 'core']],
  ['standing_rotation_reach', ['rotation', 'mobility']],
  ['bird_dog_band', ['core', 'anti_rotation']],
  ['toes_to_bar', ['core', 'hip_flexor']],
  ['deficit_reverse_lunge', ['lunge', 'unilateral']],
  ['lateral_step_up', ['lunge', 'frontal']],
  ['cossack_squat', ['lunge', 'frontal', 'mobility']],
  ['split_squat_jump', ['lunge', 'plyometric', 'power']],
  ['alternating_lunge_jump', ['lunge', 'plyometric', 'power']],
  ['low_box_step_up', ['lunge', 'single_leg']],
  ['consecutive_broad_jumps', ['plyometric', 'reactive', 'horizontal']],
  ['drop_jump', ['plyometric', 'reactive', 'power']],
  ['standing_long_jump', ['plyometric', 'horizontal']],
  ['assisted_pistol_squat', ['squat', 'single_leg', 'unilateral']],
] as const)('includes %s in the intended movement pools', (slug, tags) => {
  expect(bySlug.get(slug)?.tags).toEqual(expect.arrayContaining([...tags]))
})

it.each([
  ['sa_db_floor_press', 'Single Arm DB Floor Press'],
  ['sa_db_bench_press', 'Single Arm DB Bench Press'],
  ['sa_rotational_bench_press', 'Single Arm Rotational Bench Press'],
] as const)('offers %s as a single-arm dumbbell press', (slug, name) => {
  const exercise = bySlug.get(slug)
  expect(exercise?.name).toBe(name)
  expect(exercise?.tags).toEqual(expect.arrayContaining(['unilateral', 'push', 'single_arm']))
  expect(exercise?.equipment).toContain('dumbbell')
})

it.each([
  ['goblet_carry', 'Goblet Carry', ['dumbbell', 'kettlebell']],
  ['farmers_carry', "Farmer's Carry", ['dumbbell', 'kettlebell']],
  ['trap_bar_carry', 'Trap Bar Carry', ['trap_bar']],
  ['suitcase_carry', 'Suitcase Carry', ['dumbbell', 'kettlebell']],
  ['single_arm_overhead_carry', 'Single Arm Overhead Carry', ['dumbbell', 'kettlebell']],
  ['waiter_carry', 'Waiter Carry', ['dumbbell', 'kettlebell']],
  ['double_overhead_carry', 'Double Overhead Carry', ['dumbbell', 'kettlebell']],
  ['overhead_plate_carry', 'Overhead Plate Carry', ['dumbbell']],
  ['front_rack_carry', 'Front Rack Carry', ['kettlebell', 'barbell']],
  ['zercher_carry', 'Zercher Carry', ['barbell']],
] as const)('pairs %s with suitable carry equipment', (slug, name, options) => {
  const exercise = bySlug.get(slug)
  expect(exercise?.name).toBe(name)
  expect(exercise?.tags).toContain('carry')
  expect(options.filter((item) => exercise?.equipment.includes(item))).not.toEqual([])
})

it('classifies carries and training qualities for exercise selection', () => {
  expect(TAGS_GLOSSARY.movementPattern).toContain('carry')
  expect(TAGS_GLOSSARY.trainingQuality).toEqual(
    expect.arrayContaining(['deceleration_mechanics', 'eccentric', 'grip_endurance'])
  )
})
