/**
 * GPP Seed Data (MVP)
 *
 * This file contains the reference data for:
 * - GPP Categories (4)
 * - Sports (mapped to categories)
 * - Core Exercises (foundational movement library)
 *
 * Run via Convex dashboard: seed.seedAll({})
 *
 * ═══════════════════════════════════════════════════════════════════════════════
 * ARCHITECTURE DECISIONS (Confirmed)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 * 1. Workout Access Model: HYBRID
 *    - "Suggested next workout" displayed prominently
 *    - Athletes can browse any workout within unlocked phases
 *
 * 2. Phase Accessibility: SEQUENTIAL
 *    - Must complete GPP (4 weeks) → unlocks SPP
 *    - Must complete SPP (4 weeks) → unlocks SSP
 *
 * 3. Skill Level: AUTO-CALCULATED + MANUAL OVERRIDE
 *    - Initially calculated from intake assessment
 *    - Can be manually changed by athlete
 *    - Advances upon training block completion
 *
 * ═══════════════════════════════════════════════════════════════════════════════
 * FUTURE ITERATION: Re-Assessment Intake
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 * After completing a training block, athletes should have the option to
 * re-take assessment questions to evaluate skill level advancement.
 *
 * Example (from co-founder):
 * - Initial intake: "Can you hold a plank for 2 minutes?" → Novice
 * - After training block: "Try around-the-worlds plank" → If successful → Moderate
 *
 * This allows the intake to serve dual purposes:
 * 1. Initial assignment (sport → category, experience → skill level)
 * 2. Progression assessment (re-evaluate after training block completion)
 *
 * Questions to think through:
 * - When should re-assessment be triggered? (After phase? After X workouts?)
 * - Should it be automatic prompt or user-initiated?
 * - How to design assessment exercises for each skill level transition?
 *
 * ═══════════════════════════════════════════════════════════════════════════════
 */

// ═══════════════════════════════════════════════════════════════════════════════
// GPP CATEGORIES
// ═══════════════════════════════════════════════════════════════════════════════

export const GPP_CATEGORIES = [
  {
    categoryId: 1,
    name: 'Continuous/Directional',
    shortName: 'Endurance',
    description:
      'Sports requiring sustained running with directional changes. Focus on endurance, single-leg stability, and rotational core strength.',
    tags: ['high_rep_ranges', 'single_leg_stability', 'rotational_core', 'aerobic_capacity'],
  },
  {
    categoryId: 2,
    name: 'Explosive/Vertical',
    shortName: 'Power',
    description:
      'Sports requiring explosive vertical movements and rapid deceleration. Focus on jump mechanics, landing tolerance, and vertical power.',
    tags: ['deceleration_mechanics', 'vertical_power', 'landing_tolerance', 'reactive_strength'],
  },
  {
    categoryId: 3,
    name: 'Rotational/Unilateral',
    shortName: 'Rotation',
    description:
      'Sports requiring powerful rotation and asymmetric movement patterns. Focus on anti-rotation, thoracic mobility, and hip power.',
    tags: ['anti_rotation', 'thoracic_mobility', 'hip_power', 'unilateral_strength'],
  },
  {
    categoryId: 4,
    name: 'General Strength',
    shortName: 'Strength',
    description:
      'Sports requiring overall strength, grappling, and work capacity. Focus on absolute strength, grip endurance, and general conditioning.',
    tags: ['absolute_strength', 'grip_endurance', 'work_capacity', 'bilateral_power'],
  },
]

// ═══════════════════════════════════════════════════════════════════════════════
// SPORTS
// ═══════════════════════════════════════════════════════════════════════════════

export const SPORTS = [
  // Category 1: Continuous/Directional
  { name: 'Soccer', gppCategoryId: 1 },
  { name: 'Field Hockey', gppCategoryId: 1 },
  { name: 'Lacrosse', gppCategoryId: 1 },
  { name: 'Rugby', gppCategoryId: 1 },
  { name: 'Ultimate Frisbee', gppCategoryId: 1 },
  { name: 'Cross Country', gppCategoryId: 1 },
  { name: 'Track (Distance)', gppCategoryId: 1 },

  // Category 2: Explosive/Vertical
  { name: 'Basketball', gppCategoryId: 2 },
  { name: 'Volleyball', gppCategoryId: 2 },
  { name: 'Track (Sprints/Jumps)', gppCategoryId: 2 },
  { name: 'Gymnastics', gppCategoryId: 2 },
  { name: 'Cheerleading', gppCategoryId: 2 },
  { name: 'Diving', gppCategoryId: 2 },

  // Category 3: Rotational/Unilateral
  { name: 'Baseball', gppCategoryId: 3 },
  { name: 'Softball', gppCategoryId: 3 },
  { name: 'Tennis', gppCategoryId: 3 },
  { name: 'Golf', gppCategoryId: 3 },
  { name: 'Badminton', gppCategoryId: 3 },
  { name: 'Racquetball', gppCategoryId: 3 },
  { name: 'Pickleball', gppCategoryId: 3 },
  { name: 'Cricket', gppCategoryId: 3 },

  // Category 4: General Strength
  { name: 'Football', gppCategoryId: 4 },
  { name: 'Wrestling', gppCategoryId: 4 },
  { name: 'Ice Hockey', gppCategoryId: 4 },
  { name: 'Swimming', gppCategoryId: 4 },
  { name: 'Martial Arts', gppCategoryId: 4 },
  { name: 'Weightlifting', gppCategoryId: 4 },
  { name: 'General Fitness', gppCategoryId: 4 },
]

// ═══════════════════════════════════════════════════════════════════════════════
// TAGS GLOSSARY
//
// This is the reference list of valid tags for exercises.
// Keep this updated as new exercises are added.
// ═══════════════════════════════════════════════════════════════════════════════

export const TAGS_GLOSSARY = {
  // Body Part (where the exercise primarily targets)
  bodyPart: ['lower_body', 'upper_body', 'core', 'full_body'],

  // Movement Pattern (the type of movement)
  movementPattern: [
    'squat',
    'hinge',
    'lunge',
    'push',
    'pull',
    'carry',
    'rotation',
    'anti_rotation',
    'anti_extension',
    'anti_lateral_flexion',
  ],

  // Laterality (bilateral vs unilateral)
  laterality: ['bilateral', 'unilateral', 'single_leg', 'single_arm'],

  // Purpose (what the exercise is used for)
  purpose: [
    'warmup',
    'cooldown',
    'mobility',
    'strength',
    'power',
    'conditioning',
    'plyometric',
    'stability',
    'isometric',
    'agility', // Quick directional change movements
    'isolation', // Single-joint/muscle exercises
    'foam_rolling', // Self-myofascial release
    'activation', // Muscle activation / movement prep
  ],

  // Muscle Emphasis (specific muscle focus)
  muscleEmphasis: [
    'quad_dominant',
    'hamstring',
    'glute',
    'posterior_chain',
    'chest',
    'back',
    'shoulder',
    'rear_delt',
    'hip_flexor',
    'thoracic',
    'hip',
    'spine',
  ],

  // Plane of Motion
  plane: [
    'sagittal', // Forward/backward
    'frontal', // Side to side
    'transverse', // Rotational
    'horizontal', // Horizontal pushing/pulling
    'vertical', // Vertical pushing/pulling
    'incline',
  ],

  // Training Quality
  trainingQuality: [
    'explosive',
    'reactive',
    'dynamic',
    'static',
    'compound',
    'functional',
    'balance',
    'coordination',
    'shoulder_health',
    'deceleration_mechanics', // Landing/braking emphasis
    'eccentric', // Lowering phase focus
    'grip_endurance', // Grip strength emphasis
  ],

  // Equipment Context
  equipmentContext: [
    'bodyweight', // No equipment needed
  ],

  // Sport-Specific
  sportSpecific: [
    'sport_specific', // Sport-specific skill drills
    'basketball', // Basketball-specific exercises
  ],
}

// Flat list of all valid tags (for validation)
export const ALL_VALID_TAGS = Object.values(TAGS_GLOSSARY).flat()

// ═══════════════════════════════════════════════════════════════════════════════
// EQUIPMENT GLOSSARY
//
// Valid equipment names for exercises.
// ═══════════════════════════════════════════════════════════════════════════════

export const EQUIPMENT_GLOSSARY = [
  // Free Weights
  'dumbbell',
  'kettlebell',
  'barbell',
  'trap_bar',
  'medicine_ball',

  // Benches & Boxes
  'bench',
  'incline_bench',
  'plyo_box',
  'box',

  // Racks & Bars
  'rack',
  'pull_up_bar',

  // Machines & Cables
  'cable_machine',
  'rower', // Rowing machine (erg)
  'ski_erg', // Standing ski machine
  'air_bike', // Fan bike: arms and legs together

  // Accessories
  'band',
  'mini_band',
  'foam_roller',
  'rings',
  'wall',

  // Specialty Equipment
  'stability_ball',

  // Bodyweight (no equipment)
  'bodyweight',

  // Basketball program additions
  'sled', // Weighted sled for push/pull conditioning
  'ez_bar', // EZ curl bar for isolation exercises
  'trx', // TRX suspension trainer
  'tank', // Tank/prowler push-pull device
  'basketball', // Basketball for sport-specific drills
  'bar', // Fixed bar for inverted rows
]

// ═══════════════════════════════════════════════════════════════════════════════
// EXERCISES
//
// Tags should use values from TAGS_GLOSSARY above.
// Equipment should use values from EQUIPMENT_GLOSSARY above.
// ═══════════════════════════════════════════════════════════════════════════════

// Limit the one-time instruction backfill (#393, #394, #450) to the existing rows
// reviewed for dose neutrality. Future library additions do not expand it.
export const INSTRUCTION_BACKFILL_SLUGS = [
  '90_90_hip_stretch',
  'ab_bicycle',
  'aggressive_dribble',
  'arm_circles',
  'bar_row',
  'bear_crawl',
  'bird_dog',
  'box_jump',
  'broad_jump',
  'burpee',
  'cable_woodchop',
  'cat_cow',
  'db_bench_press',
  'db_lateral_raise',
  'db_row',
  'db_shoulder_press',
  'dead_bug',
  'depth_jump',
  'diamond_pushup',
  'elbow_side_plank',
  'explosive_pushup',
  'ez_curl_skullcrusher',
  'face_pull',
  'front_squat',
  'hanging_leg_raise',
  'high_knees',
  'hip_flexor_stretch',
  'hip_thrust',
  'incline_db_press',
  'inverted_row',
  'jumping_jacks',
  'kettlebell_swing',
  'lat_pulldown',
  'lateral_lean',
  'lateral_lunge',
  'lateral_skip',
  'med_ball_chest_pass',
  'med_ball_overhead_pass',
  'med_ball_rotational_throw',
  'med_ball_slam',
  'mountain_climbers',
  'overhead_press',
  'pallof_press',
  'pike_pushup',
  'plank',
  'pull_up',
  'push_up',
  'reverse_bear_crawl',
  'reverse_lunge',
  'reverse_plank',
  'side_plank',
  'single_leg_rdl',
  'single_leg_squat_box',
  'skater_hops',
  'skater_jump',
  'sled_pull',
  'sled_push',
  'sprint',
  'tank_pull',
  'tank_push',
  'thoracic_rotation',
  'trap_bar_deadlift',
  'trx_row',
  'walking_lunge',
  'worlds_greatest_stretch',
]

// The text each of these exercises had before #450 rewrote it. The backfill
// replaces a live row only while it still says exactly this, so a coach's edit stays.
export const REPLACED_INSTRUCTIONS: Record<string, string> = {
  alternating_lunge_jump:
    'From lunge position, jump and switch legs mid-air, landing in opposite lunge. Continuous alternating jumps.',
  ascending_skater_jumps:
    'Lateral bounds where each jump travels slightly forward and up, like skating uphill. Introduction to lateral plyometrics.',
  assisted_pull_up:
    'Use a resistance band or assisted pull-up machine to help complete the movement. Easier than standard pull-up.',
  b_skip:
    'Like A-skip but extend the leg out at the top, then paw it back to the ground. Develops hamstring activation and sprint mechanics.',
  bird_dog_band:
    'Standard bird dog but with band around working foot or hand for added resistance. Progresses basic bird dog.',
  bird_dog_crunch:
    'From bird dog position (opposite arm and leg extended), bring elbow and knee together under your body, then extend back out. Alternate sides.',
  bodyweight_squat:
    'Stand with feet shoulder-width apart. Squat down until thighs are parallel to ground, then stand.',
  deceleration_skater_jump:
    'Lateral bound with focus on controlled landing - stick each landing for 2 seconds before next jump. Trains deceleration/landing mechanics.',
  feet_elevated_inverted_row:
    'Standard inverted row but with feet elevated on box. Increases difficulty by changing body angle.',
  front_rack_carry:
    'Hold kettlebells in front rack position (resting on forearms at shoulders). Walk while maintaining upright posture against the forward load.',
  goblet_carry:
    'Hold a dumbbell or kettlebell at chest height (goblet position). Walk with controlled steps, keeping torso upright and core engaged.',
  half_kneeling_press:
    'From half-kneeling position (one knee down), press weight overhead. The position challenges hip stability while pressing.',
  jog: 'Light jog at conversational pace. Focus on relaxed shoulders, quick turnover, and landing softly.',
  jump_squat: 'Perform a squat, then explode upward into a jump. Land softly and repeat.',
  knee_plank: 'Hold plank position with knees on the ground. Easier than standard plank.',
  lateral_single_leg_bounds:
    'Explosive lateral bounds, maximizing distance on each jump. Full power lateral plyometric movement.',
  pallof_press_march:
    'From Pallof press position, march in place while maintaining anti-rotation. Adds dynamic stability challenge.',
  plank_shoulder_taps:
    'From plank position, alternate tapping each shoulder while maintaining stable hips. Harder than standard plank.',
  push_press:
    'From front rack, dip knees slightly then drive up explosively while pressing weight overhead. Uses leg drive for heavier loads.',
  sa_rotational_bench_press:
    'Single arm bench press with intentional rotation through the pressing motion. Incorporates rotational power for throwing athletes.',
  side_plank_hip_dip:
    'From side plank, lower hip toward floor and lift back up. Adds dynamic movement to static side plank.',
  squat_thrust:
    'From standing, squat down, place hands on floor, jump feet back to plank, jump feet forward, stand. Burpee without the jump and push-up.',
  walking_rdl_reach:
    'Walk forward performing a single-leg RDL with each step, reaching toward the ground with opposite hand. Stand tall between reps.',
  walking_spiderman:
    'Step into a deep lunge position, place both hands on the ground, then rotate the lead-side arm toward the ceiling. Step through and repeat on the other side.',
  weighted_pull_up:
    'Perform pull-ups with additional weight (dumbbell between feet or weight belt). Harder than standard pull-up.',
  zercher_carry:
    'Cradle barbell in the crooks of your elbows. Walk with controlled steps, keeping torso upright against the challenging front load.',
}

const INTERVAL_CUE =
  ' Log the seconds you work each set, then rest. At RPE 6-7 you can say a short phrase. At 8 you can say only a few words.'

export const EXERCISES = [
  // ─────────────────────────────────────────────────────────────────────────────
  // LOWER BODY - SQUAT PATTERNS
  // ─────────────────────────────────────────────────────────────────────────────
  {
    name: 'Goblet Squat',
    slug: 'goblet_squat',
    tags: ['lower_body', 'squat', 'bilateral', 'strength', 'quad_dominant'],
    equipment: ['dumbbell', 'kettlebell'],
    difficulty: 'beginner' as const,
    instructions:
      'Hold a dumbbell or kettlebell at chest height with both hands. Squat down keeping your torso upright, elbows tracking inside your knees. Drive through your whole foot to stand.',
    progressions: {
      harder: 'back_squat',
    },
  },
  {
    name: 'Back Squat',
    slug: 'back_squat',
    tags: ['lower_body', 'squat', 'bilateral', 'strength', 'compound'],
    equipment: ['barbell', 'rack'],
    difficulty: 'intermediate' as const,
    instructions:
      'Position barbell on upper back. Unrack and step back. Squat down until hip crease passes below knee level. Drive up maintaining neutral spine.',
    progressions: {
      easier: 'goblet_squat',
      harder: 'front_squat',
    },
  },
  {
    name: 'Front Squat',
    slug: 'front_squat',
    tags: ['lower_body', 'squat', 'bilateral', 'strength', 'quad_dominant'],
    equipment: ['barbell', 'rack'],
    difficulty: 'advanced' as const,
    instructions:
      'Set the bar across the front of your shoulders, high on your chest, fingertips under the bar and elbows high, then unrack it and step back. Stand with feet about shoulder-width apart, toes turned slightly out. Squat down between your heels, elbows up and torso upright, as far as you can keep your heels down and back steady. Drive up through your whole foot. Feel it in your quads, glutes and upper back; the common fault is the elbows dropping, so the chest falls forward and the bar rolls.',
    progressions: {
      easier: 'back_squat',
    },
  },
  {
    name: 'Bulgarian Split Squat',
    slug: 'bulgarian_split_squat',
    tags: ['lower_body', 'squat', 'unilateral', 'strength', 'single_leg'],
    equipment: ['dumbbell', 'bench'],
    difficulty: 'intermediate' as const,
    instructions:
      'Place rear foot on a bench behind you. Hold dumbbells at sides. Lower until front thigh is parallel to ground. Drive through front foot to stand.',
    progressions: {
      easier: 'single_leg_squat_box',
      harder: 'assisted_pistol_squat',
    },
  },
  {
    name: 'Single Leg Squat to Box',
    slug: 'single_leg_squat_box',
    tags: ['lower_body', 'squat', 'unilateral', 'strength', 'single_leg', 'balance'],
    equipment: ['box', 'bench'],
    difficulty: 'intermediate' as const,
    progressions: {
      harder: 'bulgarian_split_squat',
    },
    instructions:
      'Stand on one leg with a box or bench behind you, the other leg held straight out in front of you, arms forward for balance. Sit your hips back and down until you touch the box, knee in line with your toes. Push through your whole foot to stand back up. Finish your reps, then change legs. Feel it in the thigh and glute of the standing leg. The common fault is the knee caving in or dropping onto the box: use a higher box if that happens.',
  },

  // ─────────────────────────────────────────────────────────────────────────────
  // LOWER BODY - HINGE PATTERNS
  // ─────────────────────────────────────────────────────────────────────────────
  {
    name: 'Romanian Deadlift',
    slug: 'romanian_deadlift',
    tags: ['lower_body', 'hinge', 'bilateral', 'strength', 'hamstring', 'posterior_chain'],
    equipment: ['barbell', 'dumbbell'],
    difficulty: 'intermediate' as const,
    instructions:
      'Hold barbell at hip level. Push hips back while maintaining slight knee bend. Lower until you feel hamstring stretch. Drive hips forward to return.',
    progressions: {
      harder: 'trap_bar_deadlift',
    },
  },
  {
    name: 'Single Leg RDL',
    slug: 'single_leg_rdl',
    tags: ['lower_body', 'hinge', 'unilateral', 'strength', 'balance', 'hamstring'],
    equipment: ['dumbbell', 'kettlebell'],
    difficulty: 'intermediate' as const,
    instructions:
      "Stand on one leg with a soft knee, holding a dumbbell or kettlebell in the opposite hand. Hinge at the hip and reach the weight toward the floor as your free leg extends straight behind you, until your torso is close to parallel with the floor. Keep your back flat and your hips square to the floor. Drive the hip forward to stand. Feel it in the standing leg's hamstring and glute; the common fault is the free leg's hip turning open toward the ceiling.",
    progressions: {
      easier: 'kickstand_rdl',
      harder: 'single_leg_deadlift',
    },
  },
  {
    name: 'Trap Bar Deadlift',
    slug: 'trap_bar_deadlift',
    tags: ['lower_body', 'hinge', 'bilateral', 'strength', 'compound', 'power'],
    equipment: ['trap_bar'],
    difficulty: 'intermediate' as const,
    instructions:
      'Stand in the middle of the trap bar, feet hip-width apart. Hinge and bend your knees to grip the handles, arms straight, chest up and back flat. Breathe in, brace your abs and push the floor away until you stand tall with hips and knees locked out. Lower the bar by sending your hips back and bending your knees, back still flat. Feel it in your glutes, quads and hamstrings; the common fault is rounding the back or letting the hips rise before the chest.',
    progressions: {
      easier: 'romanian_deadlift',
      harder: 'conventional_deadlift',
    },
  },
  {
    name: 'Hip Thrust',
    slug: 'hip_thrust',
    tags: ['lower_body', 'hinge', 'bilateral', 'strength', 'glute'],
    equipment: ['barbell', 'bench'],
    difficulty: 'beginner' as const,
    instructions:
      'Sit on the floor with your upper back against the edge of a bench, a padded barbell across your hip crease, feet flat and hip-width apart. Tuck your chin and keep your ribs down. Drive through your heels to lift your hips until your torso and thighs form a straight line, shins vertical at the top. Squeeze your glutes hard at the top, then lower. Feel it in your glutes; the common fault is arching the low back to finish instead of squeezing the glutes.',
    progressions: {
      easier: 'glute_bridge',
      harder: 'single_leg_hip_thrust',
    },
  },
  {
    name: 'Kettlebell Swing',
    slug: 'kettlebell_swing',
    tags: ['lower_body', 'hinge', 'bilateral', 'power', 'conditioning'],
    equipment: ['kettlebell'],
    difficulty: 'intermediate' as const,
    instructions:
      'Set the kettlebell about 1 ft (30 cm) in front of you, feet a little wider than shoulder-width. Hinge at the hips with a flat back, grip the handle and hike the bell back between your thighs. Snap your hips forward and squeeze your glutes to float the bell to chest height, arms straight and relaxed. Let it swing back between your legs as you hinge into the next rep. Feel it in your glutes and hamstrings; the common fault is squatting the bell or lifting it with your arms instead of driving with the hips.',
  },

  // ─────────────────────────────────────────────────────────────────────────────
  // LOWER BODY - LUNGE PATTERNS
  // ─────────────────────────────────────────────────────────────────────────────
  {
    name: 'Bodyweight Squat',
    slug: 'bodyweight_squat',
    tags: ['lower_body', 'squat', 'bilateral', 'strength', 'bodyweight'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand with your feet shoulder-width apart, toes turned out slightly. Sit your hips back and down until your thighs are parallel to the floor, chest up. Push through your whole foot to stand tall. Feel it in your thighs and glutes. The common fault is the knees caving in or the heels lifting: push your knees out over your toes.',
    progressions: {
      easier: 'assisted_squat',
      harder: 'jump_squat',
    },
  },
  {
    name: 'Assisted Squat',
    slug: 'assisted_squat',
    tags: ['lower_body', 'squat', 'bilateral', 'mobility', 'bodyweight'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Hold onto a sturdy support (door frame, rack) while squatting. Easier than standard squat.',
    progressions: {
      harder: 'bodyweight_squat',
    },
  },
  {
    name: 'Jump Squat',
    slug: 'jump_squat',
    tags: ['lower_body', 'squat', 'bilateral', 'plyometric', 'power', 'explosive'],
    equipment: ['bodyweight'],
    difficulty: 'intermediate' as const,
    instructions:
      'Stand with your feet shoulder-width apart. Squat down with your chest up, then jump as high as you can, swinging your arms overhead. Land softly with your knees bent and go straight into the next squat. Feel it in your thighs, glutes and calves. The common fault is landing on stiff legs or letting the knees cave in: jump lower if that happens.',
    progressions: {
      easier: 'bodyweight_squat',
    },
  },
  {
    name: 'Reverse Lunge',
    slug: 'reverse_lunge',
    tags: ['lower_body', 'lunge', 'unilateral', 'strength', 'single_leg'],
    equipment: ['dumbbell', 'bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      "Stand tall with feet hip-width apart, dumbbells at your sides or hands on your hips. Take a comfortable step back and lower until the back knee hovers just above the floor, both knees near 90 degrees. Drive through the front heel to stand back up to the start. Feel it in the front leg's glute and quad. Keep your chest up; the common fault is the front knee caving inward.",
    progressions: {
      harder: 'walking_lunge',
    },
  },
  {
    name: 'Walking Lunge',
    slug: 'walking_lunge',
    tags: ['lower_body', 'lunge', 'unilateral', 'strength', 'conditioning'],
    equipment: ['dumbbell', 'bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand tall with dumbbells at your sides or hands on your hips. Step forward into a lunge and lower until the back knee hovers just above the floor, both knees near 90 degrees. Drive through the front heel and bring the back foot through into the next step. Feel it in your glutes and quads. Keep your torso upright; the common fault is the front knee caving inward or the chest folding forward.',
    progressions: {
      easier: 'reverse_lunge',
      harder: 'deficit_reverse_lunge',
    },
  },
  {
    name: 'Lateral Lunge',
    slug: 'lateral_lunge',
    tags: ['lower_body', 'lunge', 'unilateral', 'mobility', 'frontal'],
    equipment: ['dumbbell', 'bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand with feet together, holding a dumbbell at your chest or with hands clasped. Take a wide step out to the side and sit your hips back over that foot, the other leg straight, both feet flat and pointing forward. Push off the bent leg to return to the start. Feel it in the glute and inner thigh of the bent leg, and a stretch along the inner thigh of the straight leg. Keep your chest up; the common fault is the bent knee caving inward or the heel lifting.',
    progressions: {
      easier: 'lateral_step_up',
      harder: 'cossack_squat',
    },
  },

  // ─────────────────────────────────────────────────────────────────────────────
  // UPPER BODY - PUSH
  // ─────────────────────────────────────────────────────────────────────────────
  {
    name: 'Incline Push-Up',
    slug: 'incline_push_up',
    tags: ['upper_body', 'push', 'horizontal', 'strength', 'chest', 'bodyweight'],
    equipment: ['bodyweight', 'bench'],
    difficulty: 'beginner' as const,
    instructions:
      'Place hands on an elevated surface (bench, box). Perform push-up with body at an incline. Easier than standard push-up.',
    progressions: {
      easier: 'wall_push_up',
      harder: 'push_up',
    },
  },
  {
    name: 'Push-Up',
    slug: 'push_up',
    tags: ['upper_body', 'push', 'horizontal', 'strength', 'chest', 'bodyweight'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      "Place your hands on the floor slightly wider than your shoulders, legs straight behind you, body in one line from head to heels. Lower your chest to about a fist's height from the floor, elbows angled about 45 degrees from your body. Press the floor away to straight arms. Feel it in your chest, shoulders and triceps, with your abs holding the line. The common fault is the hips sagging or the elbows flaring straight out to the sides.",
    progressions: {
      easier: 'incline_push_up',
      harder: 'decline_push_up',
    },
  },
  {
    name: 'Decline Push-Up',
    slug: 'decline_push_up',
    tags: ['upper_body', 'push', 'horizontal', 'strength', 'chest', 'bodyweight'],
    equipment: ['bodyweight', 'bench'],
    difficulty: 'intermediate' as const,
    instructions:
      'Place feet on an elevated surface. Perform push-up with feet higher than hands. Harder than standard push-up.',
    progressions: {
      easier: 'push_up',
    },
  },
  {
    name: 'Dumbbell Bench Press',
    slug: 'db_bench_press',
    tags: ['upper_body', 'push', 'horizontal', 'strength', 'chest', 'bilateral'],
    equipment: ['dumbbell', 'bench'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie on a flat bench with a dumbbell in each hand, feet flat on the floor and shoulder blades pulled back and down. Start with the dumbbells over your chest, arms straight. Lower them to the sides of your chest, elbows about 45 degrees from your body. Press back up until your arms are straight. Feel it in your chest, shoulders and triceps; the common fault is flaring the elbows out wide or bouncing the dumbbells at the bottom.',
    progressions: {
      harder: 'bench_press',
    },
  },
  {
    name: 'Bench Press',
    slug: 'bench_press',
    tags: ['upper_body', 'push', 'horizontal', 'strength', 'chest', 'bilateral', 'compound'],
    equipment: ['barbell', 'bench', 'rack'],
    difficulty: 'intermediate' as const,
    instructions:
      'Lie on bench with feet flat on floor. Grip bar slightly wider than shoulder-width. Lower bar to chest with control, then press up to full lockout.',
    progressions: {
      easier: 'db_bench_press',
      harder: 'incline_bench_press',
    },
  },
  {
    name: 'Incline Dumbbell Press',
    slug: 'incline_db_press',
    tags: ['upper_body', 'push', 'incline', 'strength', 'chest'],
    equipment: ['dumbbell', 'incline_bench'],
    difficulty: 'beginner' as const,
    instructions:
      'Set a bench to 30-45 degrees and lie back with a dumbbell in each hand at your shoulders, feet flat and shoulder blades pulled back and down. Press the dumbbells up over your upper chest until your arms are straight. Lower them to the sides of your upper chest, elbows about 45 degrees from your body. Feel it in your upper chest and the front of your shoulders. The common fault is arching your back off the bench or flaring the elbows straight out.',
  },
  {
    name: 'Overhead Press',
    slug: 'overhead_press',
    tags: ['upper_body', 'push', 'vertical', 'strength', 'shoulder'],
    equipment: ['barbell', 'dumbbell'],
    difficulty: 'intermediate' as const,
    instructions:
      'Stand with feet hip-width apart, the bar (or a dumbbell in each hand) at the front of your shoulders, hands just wider than shoulder-width. Squeeze your glutes and brace your abs. Press straight up, moving your head back to clear the bar, then bring your head through once the bar passes your forehead. Finish with arms locked out over the middle of your foot, then lower back to your shoulders. Feel it in your shoulders and triceps; the common fault is leaning back and arching the low back to finish the press.',
    progressions: {
      easier: 'db_shoulder_press',
      harder: 'push_press',
    },
  },
  {
    name: 'Dumbbell Shoulder Press',
    slug: 'db_shoulder_press',
    tags: ['upper_body', 'push', 'vertical', 'strength', 'shoulder'],
    equipment: ['dumbbell'],
    difficulty: 'beginner' as const,
    progressions: {
      easier: 'half_kneeling_press',
      harder: 'overhead_press',
    },
    instructions:
      "Stand with your feet hip-width apart, a dumbbell in each hand at shoulder height. Squeeze your glutes and brace your abs. Press the dumbbells up until your arms are straight over your shoulders, then lower them back to shoulder height. Feel it in your shoulders and triceps. The common fault is leaning back and arching the low back: use lighter dumbbells if you can't stay tall.",
  },

  // ─────────────────────────────────────────────────────────────────────────────
  // UPPER BODY - PULL
  // ─────────────────────────────────────────────────────────────────────────────
  {
    name: 'Assisted Pull-Up',
    slug: 'assisted_pull_up',
    tags: ['upper_body', 'pull', 'vertical', 'strength', 'back'],
    equipment: ['pull_up_bar', 'band'],
    difficulty: 'beginner' as const,
    instructions:
      'Loop a band over the bar and put a foot or knee in it, or use an assisted pull-up machine. Hang with straight arms, hands a little wider than your shoulders. Pull your elbows down toward your ribs until your chin is over the bar, then lower to straight arms. Feel it in your lats and biceps. The common fault is bouncing out of the band or stopping short of straight arms: use a thicker band if you need to.',
    progressions: {
      easier: 'negative_pull_up',
      harder: 'pull_up',
    },
  },
  {
    name: 'Pull-Up',
    slug: 'pull_up',
    tags: ['upper_body', 'pull', 'vertical', 'strength', 'back', 'bodyweight'],
    equipment: ['pull_up_bar'],
    difficulty: 'intermediate' as const,
    instructions:
      'Hang from a bar with an overhand grip a little wider than shoulder-width, arms straight. Pull your shoulder blades down and back. Then pull your chest toward the bar until your chin clears it. Lower all the way to straight arms. Feel it in your lats, upper back and biceps; the common fault is kicking, swinging or cutting the range short, so start every rep from a dead hang.',
    progressions: {
      easier: 'assisted_pull_up',
      harder: 'weighted_pull_up',
    },
  },
  {
    name: 'Weighted Pull-Up',
    slug: 'weighted_pull_up',
    tags: ['upper_body', 'pull', 'vertical', 'strength', 'back'],
    equipment: ['pull_up_bar', 'dumbbell'],
    difficulty: 'advanced' as const,
    instructions:
      "Hang from the bar with straight arms, with a dumbbell held between your feet or a weight belt on. Pull your elbows down toward your ribs until your chin is over the bar. Lower yourself until your arms are straight again. Feel it in your lats and biceps. The common fault is swinging or cutting the bottom short: use less weight if you can't reach straight arms.",
    progressions: {
      easier: 'pull_up',
    },
  },
  {
    name: 'Inverted Row',
    slug: 'inverted_row',
    tags: ['upper_body', 'pull', 'horizontal', 'strength', 'back', 'bodyweight'],
    equipment: ['barbell', 'rack', 'rings'],
    difficulty: 'beginner' as const,
    instructions:
      'Secure a bar in a rack at about waist height, or use anchored rings, and hang underneath with an overhand grip a little wider than shoulder-width. Straighten your body from head to heels, heels on the floor. Pull your chest to the bar, squeezing your shoulder blades together, then lower to straight arms. Feel it in your upper back, lats and biceps. The common fault is the hips sagging or the chin reaching for the bar: keep your body in one straight line.',
    progressions: {
      easier: 'elevated_inverted_row',
      harder: 'feet_elevated_inverted_row',
    },
  },
  {
    name: 'Dumbbell Row',
    slug: 'db_row',
    tags: ['upper_body', 'pull', 'horizontal', 'strength', 'back', 'unilateral'],
    equipment: ['dumbbell', 'bench'],
    difficulty: 'beginner' as const,
    instructions:
      'Place one knee and the same-side hand on a bench, back flat and parallel to the floor, the other foot on the floor and a dumbbell in your free hand. Let the dumbbell hang straight down. Pull it toward your hip, driving the elbow back close to your side, then lower to a straight arm. Feel it in your lat and upper back. The common fault is twisting your torso to swing the weight up: keep your shoulders square to the floor.',
  },
  {
    name: 'Lat Pulldown',
    slug: 'lat_pulldown',
    tags: ['upper_body', 'pull', 'vertical', 'strength', 'back'],
    equipment: ['cable_machine'],
    difficulty: 'beginner' as const,
    instructions:
      'Sit at the pulldown machine with your thighs snug under the pad and feet flat. Take an overhand grip a little wider than shoulder-width and sit tall, leaning back only slightly. Pull the bar to your upper chest, driving your elbows down toward your back pockets and squeezing your shoulder blades down and together. Let the bar rise until your arms are straight. Feel it in your lats and upper back; the common fault is leaning far back and swinging the weight down, or pulling the bar behind your neck.',
  },
  {
    name: 'Face Pull',
    slug: 'face_pull',
    tags: ['upper_body', 'pull', 'horizontal', 'shoulder_health', 'rear_delt'],
    equipment: ['cable_machine', 'band'],
    difficulty: 'beginner' as const,
    instructions:
      'Set a cable rope or band at face height. Hold the ends with an overhand grip, step back until there is tension, and stand tall. Pull the rope toward your face, separating your hands and driving your elbows high and wide, until your fists finish beside your ears. Feel it in the back of your shoulders and between your shoulder blades. Use a light load; the common fault is leaning back and yanking with the low back instead of the shoulders.',
  },

  // ─────────────────────────────────────────────────────────────────────────────
  // CORE
  // ─────────────────────────────────────────────────────────────────────────────
  {
    name: 'Knee Plank',
    slug: 'knee_plank',
    tags: ['core', 'anti_extension', 'stability', 'isometric'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Put your forearms on the floor with your elbows under your shoulders, and your knees on the ground. Make a straight line from your head to your knees and brace your abs. Hold that line and keep breathing. Feel it in your abs. The common fault is the hips sagging or sticking up: squeeze your glutes to stay in line.',
    progressions: {
      harder: 'plank',
    },
  },
  {
    name: 'Plank',
    slug: 'plank',
    tags: ['core', 'anti_extension', 'stability', 'isometric'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Set your forearms on the floor, elbows under your shoulders, legs straight behind you and up on your toes. Squeeze your glutes and brace your abs so your body forms one straight line from head to heels. Hold that line and breathe steadily. Feel it across your abs and the front of your hips. The common fault is the hips sagging or piking up: end the set when you can no longer hold the line.',
    progressions: {
      easier: 'knee_plank',
      harder: 'plank_shoulder_taps',
    },
  },
  {
    name: 'Plank with Shoulder Taps',
    slug: 'plank_shoulder_taps',
    tags: ['core', 'anti_extension', 'anti_rotation', 'stability', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'intermediate' as const,
    instructions:
      'Start in a push-up position, hands under your shoulders and feet a little wider than your hips. Lift one hand, tap the opposite shoulder, and put it back. Switch hands every tap. Feel it in your abs and shoulders. The common fault is the hips rocking from side to side: widen your feet until they stay level.',
    progressions: {
      easier: 'plank',
    },
  },
  {
    name: 'Dead Bug',
    slug: 'dead_bug',
    tags: ['core', 'anti_extension', 'stability', 'coordination', 'warmup'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie on your back with arms straight up over your shoulders and hips and knees bent to 90 degrees. Press your low back gently into the floor and brace your abs. Reach an arm overhead as you straighten the opposite leg toward the floor, both hovering just above it. Return to the start and alternate sides. Feel it in your abs; the common fault is the low back arching off the floor, so reach only as far as you can keep it down.',
    progressions: {
      harder: 'pallof_press',
    },
  },
  {
    name: 'Pallof Press',
    slug: 'pallof_press',
    tags: ['core', 'anti_rotation', 'stability'],
    equipment: ['cable_machine', 'band'],
    difficulty: 'beginner' as const,
    instructions:
      "Set a cable or band at chest height and stand side-on to the anchor, feet shoulder-width apart, holding the handle at your chest with both hands. Step out until there is tension and brace your abs. Press the handle straight out from your chest, then bring it back in. Your hips and shoulders stay square the whole time; don't let the pull turn you toward the anchor. Feel it in your abs and obliques; the common fault is twisting or leaning away to fight the pull. Finish your reps, then turn to face the other way.",
    progressions: {
      easier: 'dead_bug',
      harder: 'pallof_press_march',
    },
  },
  {
    name: 'Bird Dog',
    slug: 'bird_dog',
    tags: ['core', 'anti_rotation', 'stability', 'coordination', 'warmup'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Start on hands and knees, hands under your shoulders and knees under your hips, back flat. Brace your abs, then reach an arm forward and the opposite leg back until both are in line with your body. Hold briefly without your hips tilting, return and alternate sides. Feel it in your abs, glutes and back. The common fault is the low back arching or the hips rotating as the leg rises: reach only as far as you can stay level.',
    progressions: {
      harder: 'bird_dog_band',
    },
  },
  {
    name: 'Cable Woodchop',
    slug: 'cable_woodchop',
    tags: ['core', 'rotation', 'power', 'functional'],
    equipment: ['cable_machine'],
    difficulty: 'intermediate' as const,
    instructions:
      'Set a cable handle high and stand side-on to the machine, feet wider than shoulder-width, both hands on the handle above your near shoulder. Pull the handle down and across your body to the outside of your far knee, turning your hips and pivoting on your back foot. Keep your arms long and let your trunk and hips drive the movement. Return along the same path. Feel it in your obliques and abs; the common fault is pulling with the arms or rounding the back at the bottom.',
    progressions: {
      easier: 'band_woodchop',
      harder: 'low_high_woodchop',
    },
  },
  {
    name: 'Hanging Leg Raise',
    slug: 'hanging_leg_raise',
    tags: ['core', 'anti_extension', 'strength', 'hip_flexor'],
    equipment: ['pull_up_bar'],
    difficulty: 'intermediate' as const,
    instructions:
      'Hang from a pull-up bar with an overhand grip, arms straight and shoulders pulled down away from your ears. Brace your abs and raise your legs in front of you, straight or bent, to hip height or higher, curling your pelvis up at the top. Lower without swinging. Feel it in your abs and hip flexors. The common fault is swinging to raise the legs: if you swing, pause at the bottom before the next rep.',
    progressions: {
      easier: 'lying_leg_raise',
      harder: 'toes_to_bar',
    },
  },
  {
    name: 'Side Plank',
    slug: 'side_plank',
    tags: ['core', 'anti_lateral_flexion', 'stability', 'isometric'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    progressions: {
      easier: 'knee_side_plank',
      harder: 'side_plank_hip_dip',
    },
    instructions:
      "Lie on your side with your elbow under your shoulder, forearm on the floor, legs straight and feet stacked. Lift your hips until your body makes one straight line from head to feet. Hold that line and keep breathing, then do the same on the other side. Feel it along the side of your waist nearest the floor. The common fault is the hips dropping or rolling forward: rest your bottom knee on the floor if you can't hold the line.",
  },

  // ─────────────────────────────────────────────────────────────────────────────
  // PLYOMETRICS / POWER
  // ─────────────────────────────────────────────────────────────────────────────
  {
    name: 'Box Jump',
    slug: 'box_jump',
    tags: ['lower_body', 'plyometric', 'power', 'explosive'],
    equipment: ['plyo_box'],
    difficulty: 'intermediate' as const,
    instructions:
      'Stand close to a stable, non-slip box, 6-12 in (15-30 cm) or lower. Swing your arms back as you dip into a quarter squat, then swing them up and jump. Land quietly with both feet fully on the box and knees tracking over your toes. Feel your hips and legs absorb the landing. Stand tall, then step down one foot at a time. Lower the box if you have to tuck your knees or land in a deep squat.',
    progressions: {
      easier: 'drop_landing',
      harder: 'depth_jump',
    },
  },
  {
    name: 'Broad Jump',
    slug: 'broad_jump',
    tags: ['lower_body', 'plyometric', 'power', 'horizontal', 'explosive'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand with feet hip-width apart. Swing your arms back as you hinge and bend your knees. Swing them forward and jump forward as far as you can land steadily, extending your hips, knees and ankles. Land on both feet at once in a quarter squat, knees out over your toes, and hold the landing before you stand. Feel the power come from your hips and legs; the common fault is landing with straight legs or knees caving in, so reset fully between jumps.',
    progressions: {
      easier: 'pogo_hops',
      harder: 'consecutive_broad_jumps',
    },
  },
  {
    name: 'Depth Jump',
    slug: 'depth_jump',
    tags: ['lower_body', 'plyometric', 'power', 'reactive'],
    equipment: ['plyo_box'],
    difficulty: 'advanced' as const,
    instructions:
      'Only try this once you can land quietly from a step down. Stand on a stable, low box, 6-12 in (15-30 cm) or lower. Step off, without jumping, and land on both feet at once. As soon as your feet touch, jump straight up as high as you can, spending as little time on the ground as possible. Land softly in a quarter squat, knees out over your toes. If you sink deep or your heels slam down on the first landing, the box is too high: lower it.',
    progressions: {
      easier: 'drop_landing',
      harder: 'drop_jump',
    },
  },
  {
    name: 'Skater Jump',
    slug: 'skater_jump',
    tags: ['lower_body', 'plyometric', 'power', 'frontal', 'single_leg'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Start on one leg with your hip and knee slightly bent. Bound a short distance sideways and land softly on the other foot, keeping the knee in line with the toes. Feel the outside of your hip steady you before returning. Shorten the jump if your knee turns inward.',
    progressions: {
      easier: 'lateral_lunge',
      harder: 'skater_hops',
    },
  },
  {
    name: 'Medicine Ball Slam',
    slug: 'med_ball_slam',
    tags: ['full_body', 'power', 'upper_body', 'core', 'conditioning'],
    equipment: ['medicine_ball'],
    difficulty: 'beginner' as const,
    instructions:
      "Stand with feet shoulder-width apart, holding a slam ball (one that doesn't bounce) at your waist. Reach it overhead, rising onto your toes. Slam it into the floor just in front of your feet as hard as you can, hinging at the hips and following through with your whole body. Squat down to pick it up with a flat back, and repeat. Feel the power come from your abs, lats and hips; the common fault is rounding the back to pick the ball up.",
  },
  {
    name: 'Medicine Ball Rotational Throw',
    slug: 'med_ball_rotational_throw',
    tags: ['core', 'power', 'rotation', 'explosive'],
    equipment: ['medicine_ball', 'wall'],
    difficulty: 'intermediate' as const,
    instructions:
      'Stand side-on to a wall rated for throws, about 3-6 ft (1-2 m) away, holding a light medicine ball at hip height with both hands. Turn away from the wall, loading your back hip. Drive from your back foot and turn your hips, then your shoulders, toward the wall, releasing the ball hard into it. Let the ball drop before you retrieve it and reset. Feel the power come from your hips and core; the common fault is throwing with the arms while the hips stay still.',
    progressions: {
      easier: 'kneeling_med_ball_rotation',
      harder: 'rotational_med_ball_slam',
    },
  },

  // ─────────────────────────────────────────────────────────────────────────────
  // MOBILITY / WARMUP
  // ─────────────────────────────────────────────────────────────────────────────
  {
    name: "World's Greatest Stretch",
    slug: 'worlds_greatest_stretch',
    tags: ['mobility', 'warmup', 'hip', 'thoracic', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Step into a long lunge and place both hands on the floor inside your front foot, back leg straight and back knee off the floor. Drop your inside elbow toward the front instep. Then turn your chest and reach that arm to the ceiling, eyes following your hand. Feel the stretch at the front of the back hip, in the groin and through your upper back. The common fault is the front knee caving inward: keep it over the middle of the foot, then repeat on the other side.',
  },
  {
    name: '90/90 Hip Stretch',
    slug: '90_90_hip_stretch',
    tags: ['mobility', 'hip', 'rotation', 'cooldown'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Sit on the floor with both knees bent to 90 degrees: front shin across your body, back shin out to the side behind you. Sit tall with your hands on the floor beside you. Hinge from the hips and lean your chest forward over the front shin. Feel it deep in the outside of the front hip and glute. Keep your spine long; the common fault is rounding the back to get lower, which takes the stretch away from the hip. Breathe and hold, then turn your knees to face the other side.',
  },
  {
    name: 'Cat-Cow',
    slug: 'cat_cow',
    tags: ['mobility', 'warmup', 'spine', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Start on hands and knees, hands under your shoulders and knees under your hips. Breathe in as you let your belly drop and lift your chest and tailbone (cow). Breathe out as you round your back toward the ceiling, tuck your tailbone and let your head drop (cat). Move at an easy pace with your breath. Feel your whole spine loosen; the common fault is moving only at the low back or neck instead of through the whole back.',
  },
  {
    name: 'Hip Flexor Stretch',
    slug: 'hip_flexor_stretch',
    tags: ['mobility', 'hip', 'cooldown'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Kneel on one knee with the other foot flat in front, both knees at 90 degrees; put a pad under the back knee if needed. Squeeze the glute of the back leg to tuck your pelvis under. Then shift your hips forward 2-3 in (5-8 cm). Feel the stretch at the front of the back hip and thigh. Keep your torso upright and ribs down; the common fault is arching the low back to go further, which takes the stretch away. Hold, breathe, then switch sides.',
  },
  {
    name: 'Thoracic Rotation',
    slug: 'thoracic_rotation',
    tags: ['mobility', 'thoracic', 'rotation', 'warmup'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Start on hands and knees with your knees under your hips. Keep your left hand on the floor and rest your right hand behind your head. Bring your right elbow toward your left wrist. Breathe out as you turn your chest and lift your elbow toward the ceiling. Keep your hips still and let the movement come from your upper back. Return slowly, then repeat on the other side.',
  },

  // ─────────────────────────────────────────────────────────────────────────────
  // WARMUP PROTOCOL EXERCISES
  // Organized by warmup phase: foam rolling → mobility → core → walking → movement prep → power
  // ─────────────────────────────────────────────────────────────────────────────

  // --- Foam Rolling (8 exercises) ---
  {
    name: 'Foam Roll Quads',
    slug: 'foam_roll_quads',
    tags: ['lower_body', 'foam_rolling', 'warmup', 'quad_dominant'],
    equipment: ['foam_roller'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie face down with foam roller under your thighs. Roll from just above the knee to the hip flexor, pausing on tender spots for 10-15 seconds.',
  },
  {
    name: 'Foam Roll Hamstrings',
    slug: 'foam_roll_hamstrings',
    tags: ['lower_body', 'foam_rolling', 'warmup', 'hamstring'],
    equipment: ['foam_roller'],
    difficulty: 'beginner' as const,
    instructions:
      'Sit with foam roller under the back of your thighs. Roll from just above the knee to the glute. Cross one leg over the other for more pressure.',
  },
  {
    name: 'Foam Roll IT Band',
    slug: 'foam_roll_it_band',
    tags: ['lower_body', 'foam_rolling', 'warmup', 'frontal'],
    equipment: ['foam_roller'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie on your side with foam roller under your outer thigh. Roll from just above the knee to the hip. Support yourself with your top leg to control pressure.',
  },
  {
    name: 'Foam Roll Calves',
    slug: 'foam_roll_calves',
    tags: ['lower_body', 'foam_rolling', 'warmup'],
    equipment: ['foam_roller'],
    difficulty: 'beginner' as const,
    instructions:
      'Sit with foam roller under your calves. Roll from the ankle to just below the knee. Cross one leg over the other for more pressure.',
  },
  {
    name: 'Foam Roll Glutes',
    slug: 'foam_roll_glutes',
    tags: ['lower_body', 'foam_rolling', 'warmup', 'glute'],
    equipment: ['foam_roller'],
    difficulty: 'beginner' as const,
    instructions:
      'Sit on the foam roller with one ankle crossed over the opposite knee. Lean toward the crossed side and roll through the glute.',
  },
  {
    name: 'Foam Roll Thoracic Spine',
    slug: 'foam_roll_thoracic',
    tags: ['upper_body', 'foam_rolling', 'warmup', 'thoracic'],
    equipment: ['foam_roller'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie on your back with foam roller under your upper back. Cross arms over chest. Slowly roll from mid-back to upper back, extending over the roller at tight spots.',
  },
  {
    name: 'Foam Roll Lats',
    slug: 'foam_roll_lats',
    tags: ['upper_body', 'foam_rolling', 'warmup', 'back'],
    equipment: ['foam_roller'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie on your side with foam roller under your armpit area. Roll from mid-rib to armpit along the lat muscle. Keep thumb pointing up.',
  },
  {
    name: 'Foam Roll Adductors',
    slug: 'foam_roll_adductors',
    tags: ['lower_body', 'foam_rolling', 'warmup', 'hip'],
    equipment: ['foam_roller'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie face down with one leg out to the side. Place foam roller under the inner thigh. Roll from knee to groin, pausing on tight spots.',
  },

  // --- Mobility (6 new exercises, plus existing: worlds_greatest_stretch, 90_90_hip_stretch, cat_cow, hip_flexor_stretch, thoracic_rotation) ---
  {
    name: 'Ankle Circles',
    slug: 'ankle_circles',
    tags: ['lower_body', 'mobility', 'warmup', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand on one foot (hold wall for balance). Circle the raised ankle slowly in both directions. 10 circles each direction per ankle.',
  },
  {
    name: 'Hip Circles',
    slug: 'hip_circles',
    tags: ['lower_body', 'mobility', 'warmup', 'hip', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand on one foot. Lift the opposite knee and draw large circles with the knee. 10 circles each direction per leg.',
  },
  {
    name: 'Arm Cross-Body Stretch',
    slug: 'arm_cross_body_stretch',
    tags: ['upper_body', 'mobility', 'warmup', 'shoulder'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Pull one arm across your body at chest height using the opposite hand. Hold briefly, then switch. Dynamic version: sweep arm across and back.',
  },
  {
    name: 'Shoulder Pass-Through',
    slug: 'shoulder_pass_through',
    tags: ['upper_body', 'mobility', 'warmup', 'shoulder', 'shoulder_health'],
    equipment: ['band'],
    difficulty: 'beginner' as const,
    instructions:
      'Hold a band or dowel with a wide grip. Keeping arms straight, slowly arc it from front to behind your back and return. Narrow grip as mobility improves.',
  },
  {
    name: 'Inchworm',
    slug: 'inchworm',
    tags: ['full_body', 'mobility', 'warmup', 'dynamic', 'hamstring'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'From standing, fold forward and walk hands out to a plank position. Pause, then walk feet up to hands. Stand and repeat.',
  },
  {
    name: 'Scorpion Stretch',
    slug: 'scorpion_stretch',
    tags: ['full_body', 'mobility', 'warmup', 'hip', 'thoracic', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie face down with arms out to the sides. Lift one leg and rotate it across your body toward the opposite hand. Alternate sides.',
  },

  // --- Core Isometric (4 new exercises, plus existing: dead_bug, plank, bird_dog) ---
  {
    name: 'Hollow Body Hold',
    slug: 'hollow_body_hold',
    tags: ['core', 'isometric', 'warmup', 'anti_extension', 'stability'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie on your back. Press lower back into the floor. Lift shoulders and legs slightly off the ground, arms by ears. Hold with core tight.',
  },
  {
    name: 'Bear Crawl Hold',
    slug: 'bear_crawl_hold',
    tags: ['core', 'isometric', 'warmup', 'stability', 'full_body'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Start on all fours. Lift knees 1-2 inches off the ground. Hold this position keeping back flat and core braced. Breathe steadily.',
  },
  {
    name: 'Tall Kneeling Pallof Hold',
    slug: 'tall_kneeling_pallof_hold',
    tags: ['core', 'isometric', 'warmup', 'anti_rotation', 'stability'],
    equipment: ['band'],
    difficulty: 'beginner' as const,
    instructions:
      'Kneel tall with a band anchored to the side. Press hands out at chest height and hold. Resist the band pulling you into rotation.',
  },
  {
    name: 'Quadruped Belly Lift',
    slug: 'quadruped_belly_lift',
    tags: ['core', 'isometric', 'warmup', 'stability'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Start on all fours. Exhale fully, drawing belly button in. Lift knees slightly off the floor. Hold for 5 breaths. Focus on deep core activation.',
  },

  // --- Core Dynamic (4 exercises) ---
  {
    name: 'Bicycle Crunch',
    slug: 'core_bicycle',
    tags: ['core', 'warmup', 'rotation', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie on your back with hands behind head. Alternate bringing elbow to opposite knee while extending the other leg. Controlled, not fast.',
  },
  {
    name: 'Bird Dog Crunch',
    slug: 'bird_dog_crunch',
    tags: ['core', 'warmup', 'anti_rotation', 'dynamic', 'coordination'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Start on your hands and knees and reach one arm forward and the opposite leg back. Bring that elbow and knee together under your body, then extend back out. Alternate sides. Feel it in your abs, glutes and low back. The common fault is the hips tipping or the low back arching as you reach: only reach as far as you can stay level.',
  },
  {
    name: 'Glute Bridge March',
    slug: 'glute_bridge_march',
    tags: ['core', 'warmup', 'glute', 'activation', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Hold a glute bridge position. Lift one foot off the ground bringing knee toward chest, then set it down and switch. Maintain level hips throughout.',
  },
  {
    name: 'Dead Bug with Reach',
    slug: 'dead_bug_with_reach',
    tags: ['core', 'warmup', 'anti_extension', 'dynamic', 'coordination'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie on your back with arms reaching to ceiling, knees at 90°. Extend opposite arm overhead and opposite leg out. Return and switch sides.',
  },

  // --- Walking Drills (8 exercises) ---
  {
    name: 'Heel-Toe Walk',
    slug: 'heel_toe_walk',
    tags: ['lower_body', 'warmup', 'activation', 'balance', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Walk forward placing heel directly in front of toes with each step, like walking on a balance beam. Arms out for balance.',
  },
  {
    name: 'Walking Knee Hug',
    slug: 'walking_knee_hug',
    tags: ['lower_body', 'warmup', 'mobility', 'hip', 'dynamic', 'glute'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Walk forward, pulling each knee to chest with both hands. Rise onto the ball of your standing foot. Alternate legs with each step.',
  },
  {
    name: 'Walking Quad Stretch',
    slug: 'walking_quad_stretch',
    tags: ['lower_body', 'warmup', 'mobility', 'quad_dominant', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Walk forward, grabbing your ankle behind you to stretch the quad with each step. Rise onto toes of standing foot. Alternate legs.',
  },
  {
    name: 'Walking Cradle Stretch',
    slug: 'walking_cradle_stretch',
    tags: ['lower_body', 'warmup', 'mobility', 'hip', 'glute', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Walk forward, lifting one shin and cradling it with both hands at shin and ankle. Pull gently toward chest. Alternate sides.',
  },
  {
    name: 'Walking RDL Reach',
    slug: 'walking_rdl_reach',
    tags: ['lower_body', 'warmup', 'hinge', 'hamstring', 'balance', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand tall, then step forward onto one leg with a soft knee. Push your hips back and reach toward the floor with the opposite hand as your back leg lifts behind you. Stand tall again, then step through onto the other leg. Feel a stretch down the back of the standing leg. The common fault is rounding your back or opening your hips to the side: reach only as low as you can with a flat back.',
  },
  {
    name: 'Walking Spiderman',
    slug: 'walking_spiderman',
    tags: ['full_body', 'warmup', 'mobility', 'hip', 'thoracic', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Step into a deep lunge and place both hands on the floor inside your front foot. Rotate the arm on the lead-leg side toward the ceiling and follow your hand with your eyes. Bring the hand down, step through and repeat on the other side. Feel it in the front of your back hip and through your upper back. The common fault is the back knee and hips sagging: keep the back leg long.',
  },
  {
    name: 'Lateral Shuffle',
    slug: 'lateral_shuffle',
    tags: ['lower_body', 'warmup', 'agility', 'frontal', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      "In an athletic stance, shuffle sideways keeping feet wide and hips low. Don't let feet touch. Reverse direction at the end.",
  },
  {
    name: 'Walking Lunge with Rotation',
    slug: 'walking_lunge_rotation',
    tags: ['full_body', 'warmup', 'mobility', 'lunge', 'rotation', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Step into a walking lunge. At the bottom, rotate your torso over the front leg. Return to center, stand, and step with the other leg.',
  },

  // --- Movement Prep (8 exercises) ---
  {
    name: 'Jog',
    slug: 'jog',
    tags: ['full_body', 'warmup', 'conditioning', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      "Light jog at conversational pace. Focus on relaxed shoulders, quick turnover, and landing softly. Swing your arms front to back, not across your body. The common fault is going too fast: slow down if you can't talk in full sentences.",
  },
  {
    name: 'Carioca',
    slug: 'carioca',
    tags: ['full_body', 'warmup', 'agility', 'frontal', 'coordination', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Move sideways crossing one foot in front, then behind. Rotate hips while keeping shoulders square. Arms swing naturally.',
  },
  {
    name: 'Skip',
    slug: 'skip',
    tags: ['full_body', 'warmup', 'dynamic', 'coordination'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Basic skipping motion emphasizing height and arm swing. Drive knee up with each skip. Stay light on your feet.',
  },
  {
    name: 'Power Skip',
    slug: 'power_skip',
    tags: ['full_body', 'warmup', 'power', 'explosive', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Exaggerated skipping for maximum height. Drive knee explosively upward while swinging opposite arm. Focus on triple extension.',
  },
  {
    name: 'A-Skip',
    slug: 'a_skip',
    tags: ['full_body', 'warmup', 'dynamic', 'coordination', 'activation'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Skip forward driving one knee up to hip height with each bound. Quick ground contact. Arms pump in opposition. Maintain upright posture.',
  },
  {
    name: 'B-Skip',
    slug: 'b_skip',
    tags: ['full_body', 'warmup', 'dynamic', 'coordination', 'hamstring', 'activation'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Skip forward, driving one knee up to hip height with your toes pulled up. Extend that leg out in front, then paw it back to the ground under your hips. Swing your arms and keep a quick rhythm from leg to leg. Feel it in your hip flexors and hamstrings. The common fault is leaning back as the leg extends: stay tall.',
  },
  {
    name: 'High Knees Drill',
    slug: 'high_knees_drill',
    tags: ['full_body', 'warmup', 'dynamic', 'conditioning', 'activation'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Run in place driving knees to hip height with each step. Stay on balls of feet. Quick arm pump. Maintain tall posture.',
  },
  {
    name: 'Butt Kicks',
    slug: 'butt_kicks',
    tags: ['lower_body', 'warmup', 'dynamic', 'hamstring', 'activation'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Jog forward kicking heels up to touch your glutes with each stride. Quick cadence. Arms pump naturally.',
  },

  // --- Power Primer (7 exercises) ---
  {
    name: 'Med Ball Chest Pass',
    slug: 'med_ball_chest_pass_warmup',
    tags: ['upper_body', 'warmup', 'power', 'explosive', 'push', 'chest'],
    equipment: ['medicine_ball', 'wall'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand facing a wall. Hold med ball at chest. Explosively push the ball into the wall, catch on return. Focus on quick release.',
  },
  {
    name: 'Med Ball Overhead Throw',
    slug: 'med_ball_overhead_throw_warmup',
    tags: ['full_body', 'warmup', 'power', 'explosive', 'shoulder'],
    equipment: ['medicine_ball'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand tall holding med ball overhead. Slam it down to the ground with full-body extension. Pick up and repeat.',
  },
  {
    name: 'Med Ball Rotational Pass',
    slug: 'med_ball_rotational_pass',
    tags: ['core', 'warmup', 'power', 'rotation', 'explosive'],
    equipment: ['medicine_ball', 'wall'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand sideways to a wall. Rotate and throw the med ball into the wall explosively. Catch and repeat. Switch sides.',
  },
  {
    name: 'Broad Jump (Warmup)',
    slug: 'broad_jump_warmup',
    tags: ['lower_body', 'warmup', 'power', 'explosive', 'plyometric', 'horizontal'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'From standing, swing arms and jump forward for distance. Land softly with bent knees. Walk back and repeat. Keep volume low — this is activation, not training.',
  },
  {
    name: 'Vertical Jump (Warmup)',
    slug: 'vertical_jump_warmup',
    tags: ['lower_body', 'warmup', 'power', 'explosive', 'plyometric', 'vertical'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'From standing, dip and jump straight up for maximum height. Land softly. Reset fully between reps. Focus on explosive intent.',
  },
  {
    name: 'Box Jump (Warmup)',
    slug: 'box_jump_warmup',
    tags: ['lower_body', 'warmup', 'power', 'explosive', 'plyometric'],
    equipment: ['plyo_box'],
    difficulty: 'beginner' as const,
    instructions:
      "Face a box at moderate height. Swing arms and jump onto the box landing softly. Step down (don't jump). Reset between reps.",
  },
  {
    name: 'Explosive Push-Up (Warmup)',
    slug: 'explosive_pushup_warmup',
    tags: ['upper_body', 'warmup', 'power', 'explosive', 'push', 'chest'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Perform a push-up with enough force that your hands leave the ground at the top. Land softly and immediately lower into the next rep. Scale to knees if needed.',
  },

  // ─────────────────────────────────────────────────────────────────────────────
  // BASKETBALL PROGRAM EXERCISES
  // Added for trial user (Category 2: Explosive/Vertical)
  // ─────────────────────────────────────────────────────────────────────────────

  // Mobility / Warmup
  {
    name: 'Lateral Lean',
    slug: 'lateral_lean',
    tags: ['lower_body', 'mobility', 'frontal', 'hip', 'warmup'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      "Stand with your feet wide apart and flat on the floor, toes pointing forward. Bend one knee and sit your hips over that foot, keeping the opposite leg straight. Push back to the middle and lean the opposite way, alternating every rep. Feel a stretch along the inner thigh of the straight leg. The common fault is the heel lifting or the bent knee caving in: don't lean as far if that happens.",
  },
  {
    name: 'Lateral Skip',
    slug: 'lateral_skip',
    tags: ['lower_body', 'warmup', 'agility', 'frontal', 'conditioning'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      "Stand sideways to the direction you're going, knees soft and chest up. Skip sideways, lifting your knee to hip height with each hop and swinging your arms. Land softly on the balls of your feet. Face the same way on the trip back, so both legs get to lead. Feel it in your calves and the outside of your hips. The common fault is turning your hips toward the direction of travel.",
  },
  {
    name: 'Jumping Jacks',
    slug: 'jumping_jacks',
    tags: ['full_body', 'warmup', 'conditioning', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand tall with your feet together and your arms by your sides. Jump your feet out wider than your shoulders as you swing your arms overhead. Jump back to the start and keep a steady rhythm. Feel your calves and shoulders warm up. The common fault is landing flat-footed with stiff knees: stay on the balls of your feet and keep your knees soft.',
  },

  // Plyometric / Power
  {
    name: 'Skater Hops',
    slug: 'skater_hops',
    tags: ['lower_body', 'plyometric', 'explosive', 'frontal', 'conditioning', 'agility'],
    equipment: ['bodyweight'],
    difficulty: 'intermediate' as const,
    progressions: {
      easier: 'skater_jump',
    },
    instructions:
      'Stand on one leg with your hip and knee bent, chest over your thigh. Push off hard and hop sideways to the other foot, swinging your arms across your body. Land softly on a bent knee and go straight into the next hop. Feel it in your glutes and the outside of your hips. The common fault is the landing knee caving in: shorten the hop until it stays in line with your toes.',
  },
  {
    name: 'Sprint',
    slug: 'sprint',
    tags: ['full_body', 'conditioning', 'explosive', 'power'],
    equipment: ['bodyweight'],
    difficulty: 'intermediate' as const,
    instructions:
      'Start in a staggered stance, front foot just behind the line. Drive hard for the first steps with a forward lean, pushing the ground back behind you. Rise gradually to upright running, arms pumping front to back from the shoulder. Build speed with smooth strides, leave room to slow down past the line and rest fully between reps. The common fault is reaching out with the foot and landing on the heel: land under your hips on the balls of your feet.',
  },

  // Conditioning Equipment
  {
    name: 'Sled Push',
    slug: 'sled_push',
    tags: ['full_body', 'conditioning', 'strength', 'posterior_chain'],
    equipment: ['sled'],
    difficulty: 'intermediate' as const,
    instructions:
      'Load the sled and grip the poles with arms straight or slightly bent, hands at chest to shoulder height. Lean in so your body forms a straight line from head to back foot, at about 45 degrees. Drive the sled forward with short, powerful steps, pushing through the balls of your feet. Keep a steady pace for the whole distance. Feel it in your quads, glutes and calves; the common fault is standing too upright or letting the hips sag.',
    progressions: {
      easier: 'bear_crawl',
    },
  },
  {
    name: 'Sled Pull',
    slug: 'sled_pull',
    tags: ['full_body', 'conditioning', 'pull', 'posterior_chain'],
    equipment: ['sled'],
    difficulty: 'intermediate' as const,
    instructions:
      'Attach a strap or rope to the sled, face it and hold the handles with straight arms. Sit into a quarter squat, chest up and back flat. Walk backward with short steps, pushing through the front of each foot to keep tension on the strap. Keep your arms straight: the pull comes from your legs, not your back. Feel it in your quads; the common fault is rounding the back or rocking onto your heels.',
    progressions: {
      easier: 'reverse_bear_crawl',
    },
  },
  {
    name: 'Tank Push',
    slug: 'tank_push',
    tags: ['full_body', 'conditioning', 'strength', 'posterior_chain'],
    equipment: ['tank'],
    difficulty: 'intermediate' as const,
    progressions: {
      easier: 'bear_crawl',
    },
    instructions:
      'Stand behind the tank and grip the handles, arms straight or slightly bent. Lean in so your body makes a straight line from your head to your back foot. Drive it forward with short, strong steps, pushing through the balls of your feet. Feel it in your quads, glutes and calves. The common fault is standing too upright or letting your hips sag.',
  },
  {
    name: 'Tank Pull',
    slug: 'tank_pull',
    tags: ['full_body', 'conditioning', 'pull', 'posterior_chain'],
    equipment: ['tank'],
    difficulty: 'intermediate' as const,
    progressions: {
      easier: 'reverse_bear_crawl',
    },
    instructions:
      'Face the tank and hold the strap or handles in front of you, elbows a little bent. Sit into a quarter squat, chest up and back flat. Walk backward with short steps, pushing through the front of each foot. Keep your elbows still, so the pull comes from your legs. Feel it in your quads. The common fault is rounding your back or yanking with your arms.',
  },

  // Conditioning machines (#394): done as timed intervals in the power day's
  // conditioning block. The interval (work seconds and RPE) comes from
  // CONDITIONING_INTERVALS in intensityScaling.ts; Home swaps them for
  // bodyweight intervals (HOME_SWAPS in equipmentCatalog.ts).
  {
    name: 'Air Bike',
    slug: 'air_bike',
    tags: ['full_body', 'conditioning', 'dynamic'],
    equipment: ['air_bike'],
    difficulty: 'beginner' as const,
    instructions:
      'Set the seat so your knee stays slightly bent at the bottom of the stroke. Push and pull the handles while you pedal, sharing the work between your arms and legs. Build to a steady pace without rocking your hips.' +
      INTERVAL_CUE,
    progressions: {
      easier: 'high_knees',
      harder: 'rower',
    },
  },
  {
    name: 'Rower',
    slug: 'rower',
    tags: ['full_body', 'conditioning', 'posterior_chain', 'dynamic'],
    equipment: ['rower'],
    difficulty: 'beginner' as const,
    instructions:
      'Strap in across the widest part of each foot and keep your back long. Drive with your legs, open your hips, then draw the handle to your lower ribs. Reach your arms forward, hinge at the hips and bend your knees to return without rushing.' +
      INTERVAL_CUE,
    progressions: {
      easier: 'air_bike',
      harder: 'ski_erg',
    },
  },
  {
    name: 'Ski Erg',
    slug: 'ski_erg',
    tags: ['full_body', 'conditioning', 'posterior_chain', 'dynamic'],
    equipment: ['ski_erg'],
    difficulty: 'beginner' as const,
    instructions:
      'Face the machine with feet hip-width apart and both handles overhead. Hinge at the hips with soft knees and pull the handles past your thighs, feeling your trunk and lats work together. Stand tall as the handles rise and avoid pulling with your arms alone.' +
      INTERVAL_CUE,
    progressions: {
      easier: 'rower',
      harder: 'mountain_climbers',
    },
  },

  // Upper Body - Power
  {
    name: 'Medicine Ball Chest Pass',
    slug: 'med_ball_chest_pass',
    tags: ['upper_body', 'power', 'push', 'explosive', 'chest'],
    equipment: ['medicine_ball'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand facing a wall rated for throws about 10 ft (3 m) away, feet shoulder-width apart, a light medicine ball held at your chest with both hands. Dip slightly, then drive through your legs and push the ball out as fast as you can, arms finishing straight. Feel it in your chest, shoulders and triceps. Let the ball drop, retrieve it and reset your stance. A common fault is pushing with the arms alone and losing the drive from your legs.',
  },
  {
    name: 'Medicine Ball Overhead Pass',
    slug: 'med_ball_overhead_pass',
    tags: ['full_body', 'power', 'explosive', 'shoulder'],
    equipment: ['medicine_ball'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand facing a wall rated for throws about 10 ft (3 m) away, feet shoulder-width apart, a light medicine ball held above your head with both hands. Brace your abs and take the ball just behind your head. Throw it hard into the wall, following through with your arms. Let the ball drop, then pick it up and reset your stance. Feel it in your lats, abs and shoulders. The common fault is arching your low back as the ball goes behind you: keep your ribs down.',
  },

  // Upper Body - Isolation
  {
    name: 'EZ Curl Skullcrusher',
    slug: 'ez_curl_skullcrusher',
    tags: ['upper_body', 'push', 'isolation'],
    equipment: ['ez_bar'],
    difficulty: 'intermediate' as const,
    progressions: {
      easier: 'diamond_pushup',
    },
    instructions:
      'Lie on your back, on a bench if you have one, and hold the EZ bar over your shoulders with straight arms, hands on the angled grips. Keep your upper arms still and bend your elbows to lower the bar just past the top of your head. Straighten your arms to press it back up. Feel it in the back of your upper arms. The common fault is the elbows flaring out or drifting: use less weight if they move.',
  },
  {
    name: 'Dumbbell Lateral Raise',
    slug: 'db_lateral_raise',
    tags: ['upper_body', 'shoulder', 'isolation', 'frontal'],
    equipment: ['dumbbell'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand tall with a dumbbell in each hand by your sides, elbows slightly bent. Raise your arms out to the sides until your hands reach shoulder height. Lower the dumbbells back to your sides without letting them drop. Feel it in the sides of your shoulders. The common fault is swinging the weight or shrugging: use lighter dumbbells if you do.',
  },
  {
    name: 'Pike Push-Up',
    slug: 'pike_pushup',
    tags: ['upper_body', 'push', 'shoulder', 'bodyweight'],
    equipment: ['bodyweight'],
    difficulty: 'intermediate' as const,
    progressions: {
      easier: 'push_up',
      harder: 'wall_handstand_push_up',
    },
    instructions:
      'Start in a push-up position, then walk your feet in and lift your hips until your body makes an upside-down V. Bend your elbows and lower the top of your head toward the floor, just in front of your hands. Press the floor away to straight arms, hips still high. Feel it in your shoulders and triceps. The common fault is the hips dropping, which turns it into a regular push-up.',
  },

  // Upper Body - Pull
  {
    name: 'TRX Row',
    slug: 'trx_row',
    tags: ['upper_body', 'pull', 'back', 'horizontal'],
    equipment: ['trx'],
    difficulty: 'beginner' as const,
    progressions: {
      easier: 'inverted_row',
    },
    instructions:
      'Hold the TRX handles and lean back with straight arms, body in one line from head to heels. Pull your chest to the handles, elbows close to your sides, and squeeze your shoulder blades together. Lower yourself until your arms are straight again. Feel it in your upper back, lats and biceps. Walk your feet forward to make it harder, or back to make it easier. The common fault is the hips sagging or the shoulders shrugging.',
  },
  {
    name: 'Inverted Bar Row',
    slug: 'bar_row',
    tags: ['upper_body', 'pull', 'back', 'horizontal'],
    equipment: ['bar'],
    difficulty: 'beginner' as const,
    progressions: {
      easier: 'inverted_row',
    },
    instructions:
      'Hang under a fixed bar at about waist height, hands a little wider than your shoulders, heels on the floor. Straighten your body from head to heels. Pull your chest to the bar and squeeze your shoulder blades together, then lower to straight arms. Feel it in your upper back, lats and biceps. The common fault is the hips sagging or the chin reaching for the bar.',
  },

  // Core
  {
    name: 'Reverse Plank',
    slug: 'reverse_plank',
    tags: ['core', 'isometric', 'posterior_chain', 'glute'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      "Sit with your legs straight and your hands on the floor just behind your hips. Press through your hands and heels to lift your hips until your body makes one straight line. Hold that line and keep breathing. Feel it in your glutes, hamstrings and the back of your shoulders. The common fault is the hips sagging: bend your knees and put your feet flat if you can't hold the line.",
  },
  {
    name: 'Elbow Side Plank',
    slug: 'elbow_side_plank',
    tags: ['core', 'isometric', 'anti_lateral_flexion', 'frontal'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie on your side, propped on one forearm with your elbow under your shoulder, feet stacked. Press your forearm into the floor and lift your hips until your body is in one straight line. Hold it and keep breathing, then do the same on the other side. Feel it along the side of your waist nearest the floor. The common fault is sinking into the bottom shoulder or letting the hips drop: push the floor away.',
  },
  {
    name: 'Mountain Climbers',
    slug: 'mountain_climbers',
    tags: ['core', 'conditioning', 'dynamic', 'full_body'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Start in a high plank with your hands under your shoulders. Bring one knee toward your chest, step back and alternate legs. Brace your abs and ease the pace if your hips start to sag.' +
      INTERVAL_CUE,
    progressions: {
      easier: 'high_knees',
      harder: 'squat_thrust',
    },
  },
  {
    name: 'Ab Bicycle',
    slug: 'ab_bicycle',
    tags: ['core', 'dynamic', 'rotation'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie on your back with your knees over your hips, hands lightly behind your head, shoulders off the floor. Bring one elbow toward the opposite knee as you straighten the other leg. Twist to the other side and keep a smooth rhythm, low back pressed into the floor. Feel it in your abs and the sides of your waist. The common fault is pulling on your neck: turn your ribs, not just your elbows.',
  },

  // Sport-Specific
  {
    name: 'Aggressive Dribble',
    slug: 'aggressive_dribble',
    tags: ['conditioning', 'basketball', 'sport_specific', 'agility'],
    equipment: ['basketball'],
    difficulty: 'beginner' as const,
    instructions:
      'Get low: feet wide, knees bent, hips back, chest and eyes up. Pound the ball hard with your fingertips and keep it below your waist. Use your free arm to shield the ball. Do the same work with each hand. Feel it in your legs and forearms. The common fault is standing up or looking down at the ball.',
  },

  // ─────────────────────────────────────────────────────────────────────────────
  // BODYWEIGHT ALTERNATIVES
  // For athletes without specialized equipment
  // ─────────────────────────────────────────────────────────────────────────────
  {
    name: 'Bear Crawl',
    slug: 'bear_crawl',
    tags: ['full_body', 'conditioning', 'strength', 'dynamic', 'core'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    progressions: {
      harder: 'sled_push',
    },
    instructions:
      'Start on your hands and knees, hands under your shoulders, then lift your knees just off the floor. Crawl forward in small steps, moving your opposite hand and foot together. Keep your back flat and your hips low and level. Feel it in your abs, shoulders and thighs. The common fault is the hips rocking or rising: take smaller steps.',
  },
  {
    name: 'Reverse Bear Crawl',
    slug: 'reverse_bear_crawl',
    tags: ['full_body', 'conditioning', 'pull', 'dynamic', 'core'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    progressions: {
      harder: 'sled_pull',
    },
    instructions:
      'Start on your hands and knees, hands under your shoulders, then lift your knees just off the floor. Crawl backward in small steps, pushing the floor away with your hands as your opposite hand and foot move together. Keep your back flat and your hips low and level. Feel it in your shoulders, abs and thighs. The common fault is the hips shooting up: take smaller steps.',
  },
  {
    name: 'Explosive Push-Up',
    slug: 'explosive_pushup',
    tags: ['upper_body', 'power', 'push', 'explosive', 'chest', 'plyometric'],
    equipment: ['bodyweight'],
    difficulty: 'intermediate' as const,
    instructions:
      "Set up as for a push-up: hands slightly wider than your shoulders, body in one line from head to heels. Lower your chest toward the floor. Push the floor away as hard as you can so your hands leave the ground. Land with soft elbows and reset before the next rep. Feel it in your chest, shoulders and triceps; the common fault is the hips sagging, so end the set when you can't keep the line.",
    progressions: {
      easier: 'push_up',
      harder: 'plyo_push_up',
    },
  },
  {
    name: 'Burpee',
    slug: 'burpee',
    tags: ['full_body', 'conditioning', 'explosive', 'power', 'plyometric'],
    equipment: ['bodyweight'],
    difficulty: 'intermediate' as const,
    progressions: {
      easier: 'squat_thrust',
    },
    instructions:
      'Stand with your feet shoulder-width apart. Squat down, put your hands on the floor and jump your feet back to a push-up position. Jump your feet back to your hands, then jump up with your arms overhead and land softly. Feel it in your legs, shoulders and lungs. The common fault is the hips sagging as your feet land back: brace your abs first.',
  },
  {
    name: 'Diamond Push-Up',
    slug: 'diamond_pushup',
    tags: ['upper_body', 'push', 'chest', 'isolation'],
    equipment: ['bodyweight'],
    difficulty: 'intermediate' as const,
    progressions: {
      easier: 'push_up',
      harder: 'ez_curl_skullcrusher',
    },
    instructions:
      "Start in a push-up position with your hands together under your chest, thumbs and index fingers touching to make a diamond. Hold your body in one line from head to heels. Lower your chest to your hands with your elbows close to your sides, then press back to straight arms. Feel it in your triceps and chest. The common fault is the elbows flaring or the hips sagging: do them on your knees if you can't hold the line.",
  },
  {
    name: 'Arm Circles',
    slug: 'arm_circles',
    tags: ['upper_body', 'warmup', 'shoulder', 'mobility'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand tall with your arms straight out to the sides at shoulder height. Make small circles, and let them grow bigger as your shoulders loosen up. Do half of your circles forward and half backward. Feel your shoulders and upper back warm up. The common fault is shrugging or arching your back: keep your shoulders down and your ribs still.',
  },
  {
    name: 'High Knees',
    slug: 'high_knees',
    tags: ['full_body', 'conditioning', 'warmup', 'dynamic', 'agility'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand tall with your feet under your hips. March briskly in place, lifting one knee at a time and swinging the opposite arm. Keep your steps quiet and avoid leaning back to raise the knee.' +
      INTERVAL_CUE,
    progressions: {
      harder: 'mountain_climbers',
    },
  },

  // ─────────────────────────────────────────────────────────────────────────────
  // ADDITIONAL EXERCISES (From Spreadsheet)
  // ─────────────────────────────────────────────────────────────────────────────
  {
    name: 'Glute Bridge',
    slug: 'glute_bridge',
    tags: ['lower_body', 'hinge', 'bilateral', 'glute', 'strength'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie on your back with knees bent and feet flat. Drive through heels to lift hips until body forms a straight line. Hold at top for 2 seconds, then lower with control.',
    progressions: {
      harder: 'hip_thrust',
    },
  },
  {
    name: 'Bicycle Crunch',
    slug: 'bicycle_crunch',
    tags: ['core', 'rotation', 'conditioning', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie on back with hands behind head. Bring opposite elbow to opposite knee while extending the other leg. Alternate sides in a pedaling motion.',
  },
  {
    name: 'Hamstring Curl',
    slug: 'hamstring_curl',
    tags: ['lower_body', 'isolation', 'hamstring', 'strength'],
    equipment: ['cable_machine'],
    difficulty: 'beginner' as const,
    instructions:
      'Using a leg curl machine, curl heels toward glutes while keeping hips pressed down. Control the weight on the way back.',
    progressions: {
      harder: 'band_assisted_nordic_curl',
    },
  },
  {
    name: 'Single Arm Plank',
    slug: 'single_arm_plank',
    tags: ['core', 'anti_rotation', 'stability', 'isometric'],
    equipment: ['bodyweight'],
    difficulty: 'intermediate' as const,
    instructions:
      'From a standard plank position, lift one arm off the ground and hold. Keep hips level and avoid rotation. Alternate sides.',
    progressions: {
      easier: 'plank',
    },
  },
  {
    name: 'Shuttle Sprint',
    slug: 'shuttle_sprint',
    tags: ['conditioning', 'power', 'agility', 'lower_body'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Set up cones 10-25 yards apart. Sprint to the far cone, touch the ground, sprint back. Focus on quick direction changes and acceleration.',
  },
  {
    name: 'Stability Ball Plank',
    slug: 'stability_ball_plank',
    tags: ['core', 'anti_extension', 'stability', 'isometric'],
    equipment: ['stability_ball'],
    difficulty: 'intermediate' as const,
    instructions:
      'Place forearms on a stability ball and extend legs behind you in a plank position. Hold while keeping the ball stable and core engaged.',
    progressions: {
      easier: 'plank',
    },
  },
  {
    name: 'Band Woodchop',
    slug: 'band_woodchop',
    tags: ['core', 'rotation', 'functional', 'power'],
    equipment: ['band'],
    difficulty: 'beginner' as const,
    instructions:
      'Anchor band at shoulder height. Stand perpendicular, grip with both hands. Rotate torso to pull band diagonally across body. Control the return.',
    progressions: {
      harder: 'cable_woodchop',
    },
  },
  {
    name: 'Plyometric Push-Up',
    slug: 'plyo_push_up',
    tags: ['upper_body', 'push', 'plyometric', 'power', 'explosive', 'chest'],
    equipment: ['bodyweight'],
    difficulty: 'intermediate' as const,
    instructions:
      'Perform a push-up but explode up so hands leave the ground. Land softly and immediately go into the next rep. Can clap hands at the top.',
    progressions: {
      easier: 'explosive_pushup',
    },
  },

  // ─────────────────────────────────────────────────────────────────────────────
  // NEW EXERCISES - PHASE II EXPANSION
  // Added for category-specific intensity programming
  // ─────────────────────────────────────────────────────────────────────────────

  // ═══════════════════════════════════════════════════════════════════════════
  // CARRY EXERCISES (NEW MOVEMENT PATTERN)
  // ═══════════════════════════════════════════════════════════════════════════
  {
    name: 'Goblet Carry',
    slug: 'goblet_carry',
    tags: ['full_body', 'carry', 'core', 'strength', 'grip_endurance'],
    equipment: ['dumbbell', 'kettlebell'],
    difficulty: 'beginner' as const,
    instructions:
      "Hold a dumbbell or kettlebell against your chest with both hands, elbows close to your sides. Brace your abs and stand tall. Walk with short, even steps. Feel it in your abs, upper back and arms. The common fault is leaning back or letting the weight pull your shoulders forward: use less weight if you can't stay tall.",
    progressions: {
      harder: 'farmers_carry',
    },
  },
  {
    name: "Farmer's Carry",
    slug: 'farmers_carry',
    tags: ['full_body', 'carry', 'bilateral', 'strength', 'grip_endurance'],
    equipment: ['dumbbell', 'kettlebell'],
    difficulty: 'beginner' as const,
    instructions:
      'Hold heavy weights at your sides. Walk with controlled steps, keeping shoulders back and core engaged. Maintain grip throughout.',
    progressions: {
      easier: 'goblet_carry',
      harder: 'trap_bar_carry',
    },
  },
  {
    name: 'Trap Bar Carry',
    slug: 'trap_bar_carry',
    tags: ['full_body', 'carry', 'bilateral', 'strength', 'grip_endurance'],
    equipment: ['trap_bar'],
    difficulty: 'intermediate' as const,
    instructions:
      'Load trap bar heavily. Stand inside, grip handles, and walk with controlled steps. Allows for heavier loads than dumbbells.',
    progressions: {
      easier: 'farmers_carry',
    },
  },
  {
    name: 'Suitcase Carry',
    slug: 'suitcase_carry',
    tags: ['full_body', 'carry', 'unilateral', 'single_arm', 'anti_lateral_flexion', 'core'],
    equipment: ['dumbbell', 'kettlebell'],
    difficulty: 'beginner' as const,
    instructions:
      'Hold a weight on one side only. Walk without leaning, keeping torso perfectly vertical. The offset load challenges anti-lateral flexion.',
    progressions: {
      harder: 'single_arm_overhead_carry',
    },
  },
  {
    name: 'Single Arm Overhead Carry',
    slug: 'single_arm_overhead_carry',
    tags: ['full_body', 'carry', 'unilateral', 'single_arm', 'shoulder', 'stability'],
    equipment: ['dumbbell', 'kettlebell'],
    difficulty: 'intermediate' as const,
    instructions:
      'Press weight overhead and lock out arm. Walk with control, keeping weight directly over shoulder. Challenges shoulder stability.',
    progressions: {
      easier: 'suitcase_carry',
    },
  },
  {
    name: 'Waiter Carry',
    slug: 'waiter_carry',
    tags: ['full_body', 'carry', 'unilateral', 'single_arm', 'balance', 'shoulder'],
    equipment: ['dumbbell', 'kettlebell'],
    difficulty: 'intermediate' as const,
    instructions:
      "Hold weight overhead with palm facing up (like a waiter's tray). Walk with control, maintaining balance throughout.",
    progressions: {
      harder: 'double_overhead_carry',
    },
  },
  {
    name: 'Double Overhead Carry',
    slug: 'double_overhead_carry',
    tags: ['full_body', 'carry', 'bilateral', 'shoulder', 'stability', 'core'],
    equipment: ['dumbbell', 'kettlebell'],
    difficulty: 'advanced' as const,
    instructions:
      'Press two weights overhead. Walk with both arms locked out, maintaining stable shoulder position throughout.',
    progressions: {
      easier: 'waiter_carry',
    },
  },
  {
    name: 'Overhead Plate Carry',
    slug: 'overhead_plate_carry',
    tags: ['full_body', 'carry', 'bilateral', 'shoulder', 'core', 'stability'],
    equipment: ['dumbbell'],
    difficulty: 'intermediate' as const,
    instructions:
      'Hold weight plate overhead with both hands. Walk while keeping arms extended and core braced.',
  },
  {
    name: 'Front Rack Carry',
    slug: 'front_rack_carry',
    tags: ['full_body', 'carry', 'bilateral', 'core', 'anti_extension'],
    equipment: ['kettlebell', 'barbell'],
    difficulty: 'intermediate' as const,
    instructions:
      "Hold the weight at the front of your shoulders, elbows up and in front of you. Brace your abs and stand tall. Walk with short, even steps, keeping your ribs down. Feel it in your abs and upper back. The common fault is leaning back or letting your elbows drop: use less weight if you can't stay tall.",
    progressions: {
      harder: 'zercher_carry',
    },
  },
  {
    name: 'Zercher Carry',
    slug: 'zercher_carry',
    tags: ['full_body', 'carry', 'bilateral', 'core', 'strength'],
    equipment: ['barbell'],
    difficulty: 'advanced' as const,
    instructions:
      "Cradle the barbell in the crooks of your elbows, hands together in front of your chest. Brace your abs and stand tall. Walk with short, controlled steps, keeping the bar close to your body. Feel it in your abs, upper back and arms. The common fault is leaning back or rounding your upper back: use less weight if you can't stay upright.",
    progressions: {
      easier: 'front_rack_carry',
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // UNILATERAL PRESS EXERCISES (Greg's Feedback)
  // ═══════════════════════════════════════════════════════════════════════════
  {
    name: 'Single Arm DB Floor Press',
    slug: 'sa_db_floor_press',
    tags: [
      'upper_body',
      'push',
      'horizontal',
      'unilateral',
      'single_arm',
      'chest',
      'anti_rotation',
    ],
    equipment: ['dumbbell'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie on floor with one dumbbell. Press up while resisting rotation. Floor limits range of motion, making it easier on shoulders.',
    progressions: {
      harder: 'sa_db_bench_press',
    },
  },
  {
    name: 'Single Arm DB Bench Press',
    slug: 'sa_db_bench_press',
    tags: [
      'upper_body',
      'push',
      'horizontal',
      'unilateral',
      'single_arm',
      'chest',
      'anti_rotation',
    ],
    equipment: ['dumbbell', 'bench'],
    difficulty: 'intermediate' as const,
    instructions:
      'Lie on bench with one dumbbell. Press up while keeping hips level and resisting rotation. Full range of motion challenge.',
    progressions: {
      easier: 'sa_db_floor_press',
      harder: 'sa_rotational_bench_press',
    },
  },
  {
    name: 'Single Arm Rotational Bench Press',
    slug: 'sa_rotational_bench_press',
    tags: [
      'upper_body',
      'push',
      'horizontal',
      'unilateral',
      'single_arm',
      'chest',
      'rotation',
      'power',
    ],
    equipment: ['dumbbell', 'bench'],
    difficulty: 'advanced' as const,
    instructions:
      'Lie on a bench with one dumbbell at your chest and your feet flat on the floor. Press it up and let your shoulder and ribs rotate toward the opposite side as your arm straightens. Turn back as you lower the dumbbell to your chest. Finish your reps, then change arms. Feel it in your chest, triceps and the sides of your waist. The common fault is the hips lifting off the bench: keep them down and turn from your ribs.',
    progressions: {
      easier: 'sa_db_bench_press',
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // UPPER BODY PUSH - VERTICAL
  // ═══════════════════════════════════════════════════════════════════════════
  {
    name: 'Wall Push-Up',
    slug: 'wall_push_up',
    tags: ['upper_body', 'push', 'bodyweight', 'strength', 'chest'],
    equipment: ['bodyweight', 'wall'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand facing wall, place hands on wall at shoulder height. Perform push-up movement against wall. Easiest push variation.',
    progressions: {
      harder: 'incline_push_up',
    },
  },
  {
    name: 'Wall Handstand Push-Up',
    slug: 'wall_handstand_push_up',
    tags: ['upper_body', 'push', 'vertical', 'bodyweight', 'shoulder', 'strength'],
    equipment: ['bodyweight', 'wall'],
    difficulty: 'advanced' as const,
    instructions:
      'Kick up into handstand against wall. Lower head toward floor and press back up. Advanced vertical pressing movement.',
    progressions: {
      easier: 'pike_pushup',
    },
  },
  {
    name: 'Half-Kneeling Press',
    slug: 'half_kneeling_press',
    tags: ['upper_body', 'push', 'vertical', 'unilateral', 'shoulder', 'stability'],
    equipment: ['dumbbell', 'kettlebell'],
    difficulty: 'beginner' as const,
    instructions:
      "Kneel on one knee with the other foot flat in front of you, holding the weight at your shoulder. Squeeze the glute of the kneeling leg and brace your abs. Press the weight up until your arm is straight, then lower it back to your shoulder. Finish your reps, then change sides. Feel it in your shoulder, triceps and abs. The common fault is leaning back or arching your low back: use less weight if you can't stay tall.",
    progressions: {
      harder: 'db_shoulder_press',
    },
  },
  {
    name: 'Landmine Press',
    slug: 'landmine_press',
    tags: ['upper_body', 'push', 'vertical', 'shoulder', 'strength'],
    equipment: ['barbell'],
    difficulty: 'intermediate' as const,
    instructions:
      'Stand facing landmine attachment. Press barbell at an angle from shoulder. Angled pressing is shoulder-friendly.',
  },
  {
    name: 'Push Press',
    slug: 'push_press',
    tags: ['upper_body', 'push', 'vertical', 'power', 'explosive', 'shoulder', 'full_body'],
    equipment: ['barbell', 'dumbbell'],
    difficulty: 'intermediate' as const,
    instructions:
      'Hold the weight at the front of your shoulders, feet hip-width apart, abs braced. Dip your knees slightly with your chest tall, then drive up explosively and press the weight overhead until your arms are straight. Lower it back to your shoulders and reset before the next rep. Feel it in your legs, shoulders and triceps. The common fault is leaning forward in the dip or arching your back at the top.',
    progressions: {
      easier: 'overhead_press',
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // UPPER BODY PUSH - HORIZONTAL
  // ═══════════════════════════════════════════════════════════════════════════
  {
    name: 'Close-Grip Bench Press',
    slug: 'close_grip_bench_press',
    tags: ['upper_body', 'push', 'horizontal', 'strength', 'compound'],
    equipment: ['barbell', 'bench', 'rack'],
    difficulty: 'intermediate' as const,
    instructions:
      'Bench press with hands closer together (shoulder-width or narrower). Emphasizes triceps more than standard grip.',
  },
  {
    name: 'Incline Barbell Press',
    slug: 'incline_bench_press',
    tags: ['upper_body', 'push', 'incline', 'strength', 'compound', 'chest', 'shoulder'],
    equipment: ['barbell', 'incline_bench', 'rack'],
    difficulty: 'intermediate' as const,
    instructions:
      'Set bench to 30-45 degree incline. Press barbell from upper chest to lockout. Targets upper chest and front deltoids.',
    progressions: {
      easier: 'bench_press',
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // UPPER BODY PULL - VERTICAL
  // ═══════════════════════════════════════════════════════════════════════════
  {
    name: 'Straight Arm Pulldown',
    slug: 'straight_arm_pulldown',
    tags: ['upper_body', 'pull', 'vertical', 'back', 'isolation'],
    equipment: ['cable_machine'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand facing cable machine with high pulley. Keep arms straight and pull bar down to thighs using lats only.',
  },
  {
    name: 'Close-Grip Lat Pulldown',
    slug: 'close_grip_lat_pulldown',
    tags: ['upper_body', 'pull', 'vertical', 'back', 'strength'],
    equipment: ['cable_machine'],
    difficulty: 'beginner' as const,
    instructions:
      'Use close/neutral grip attachment. Pull bar to chest, focusing on squeezing lats at bottom of movement.',
  },
  {
    name: 'Scapular Pull-Up',
    slug: 'scapular_pull_up',
    tags: ['upper_body', 'pull', 'vertical', 'back', 'bodyweight', 'stability'],
    equipment: ['pull_up_bar'],
    difficulty: 'beginner' as const,
    instructions:
      'Hang from bar with straight arms. Without bending elbows, pull shoulder blades down and together, lifting body slightly. Foundation for pull-ups.',
    progressions: {
      harder: 'negative_pull_up',
    },
  },
  {
    name: 'Negative Pull-Up',
    slug: 'negative_pull_up',
    tags: ['upper_body', 'pull', 'vertical', 'back', 'bodyweight', 'eccentric'],
    equipment: ['pull_up_bar'],
    difficulty: 'beginner' as const,
    instructions:
      'Jump or step to top of pull-up position. Lower yourself as slowly as possible (3-5 seconds). Builds strength for full pull-ups.',
    progressions: {
      easier: 'scapular_pull_up',
      harder: 'assisted_pull_up',
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // UPPER BODY PULL - HORIZONTAL
  // ═══════════════════════════════════════════════════════════════════════════
  {
    name: 'Chest-Supported Row',
    slug: 'chest_supported_row',
    tags: ['upper_body', 'pull', 'horizontal', 'back', 'bilateral', 'strength'],
    equipment: ['dumbbell', 'incline_bench'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie face down on incline bench. Row dumbbells up to sides, squeezing shoulder blades. Chest support removes lower back stress.',
  },
  {
    name: 'Kroc Row',
    slug: 'kroc_row',
    tags: ['upper_body', 'pull', 'horizontal', 'back', 'unilateral', 'power', 'grip_endurance'],
    equipment: ['dumbbell'],
    difficulty: 'intermediate' as const,
    instructions:
      'Heavy single-arm row with controlled body English. Use momentum to lift heavy weights for high reps. Builds grip and back strength.',
  },
  {
    name: 'Elevated Inverted Row',
    slug: 'elevated_inverted_row',
    tags: ['upper_body', 'pull', 'horizontal', 'back', 'bodyweight', 'strength'],
    equipment: ['barbell', 'rack'],
    difficulty: 'beginner' as const,
    instructions:
      'Set bar at waist height. Grip bar and walk feet forward. Body at steep angle makes it easier than standard inverted row.',
    progressions: {
      harder: 'inverted_row',
    },
  },
  {
    name: 'Feet-Elevated Inverted Row',
    slug: 'feet_elevated_inverted_row',
    tags: ['upper_body', 'pull', 'horizontal', 'back', 'bodyweight', 'strength'],
    equipment: ['barbell', 'rack', 'box'],
    difficulty: 'intermediate' as const,
    instructions:
      "Hang under a racked bar with your heels on a box, hands a little wider than your shoulders, body in one straight line. Pull your chest to the bar and squeeze your shoulder blades together. Lower yourself until your arms are straight again. Feel it in your upper back, lats and biceps. The common fault is the hips sagging: put your feet back on the floor if you can't hold the line.",
    progressions: {
      easier: 'inverted_row',
    },
  },
  {
    name: 'Seated Cable Row',
    slug: 'cable_row',
    tags: ['upper_body', 'pull', 'horizontal', 'back', 'bilateral', 'strength'],
    equipment: ['cable_machine'],
    difficulty: 'beginner' as const,
    instructions:
      'Sit at cable row station. Pull handle to torso, squeezing shoulder blades together. Keep torso upright throughout.',
  },
  {
    name: 'Single Arm Cable Row',
    slug: 'single_arm_cable_row',
    tags: ['upper_body', 'pull', 'horizontal', 'back', 'unilateral', 'single_arm', 'anti_rotation'],
    equipment: ['cable_machine'],
    difficulty: 'intermediate' as const,
    instructions:
      'Stand sideways to cable machine. Pull handle with one arm while resisting rotation. Combines pulling with anti-rotation challenge.',
  },
  {
    name: 'Band Row',
    slug: 'band_row',
    tags: ['upper_body', 'pull', 'horizontal', 'back', 'bilateral'],
    equipment: ['band'],
    difficulty: 'beginner' as const,
    instructions:
      'Anchor band at chest height or loop around feet. Pull band to torso, squeezing shoulder blades. Equipment-free pulling option.',
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // LOWER BODY PUSH - SQUAT
  // ═══════════════════════════════════════════════════════════════════════════
  {
    name: 'Assisted Pistol Squat',
    slug: 'assisted_pistol_squat',
    tags: ['lower_body', 'squat', 'unilateral', 'single_leg', 'strength', 'balance'],
    equipment: ['trx', 'bodyweight'],
    difficulty: 'advanced' as const,
    instructions:
      'Hold TRX or stick for balance. Perform single-leg squat to full depth while other leg extends forward. Use assistance as needed.',
    progressions: {
      easier: 'bulgarian_split_squat',
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // LOWER BODY PULL/HINGE
  // ═══════════════════════════════════════════════════════════════════════════
  {
    name: 'Conventional Deadlift',
    slug: 'conventional_deadlift',
    tags: ['lower_body', 'hinge', 'bilateral', 'strength', 'compound', 'posterior_chain'],
    equipment: ['barbell'],
    difficulty: 'intermediate' as const,
    instructions:
      'Stand with feet hip-width, bar over mid-foot. Hinge and grip bar, then drive through floor to stand. The foundational hinge pattern.',
    progressions: {
      easier: 'trap_bar_deadlift',
    },
  },
  {
    name: 'Kickstand RDL',
    slug: 'kickstand_rdl',
    tags: ['lower_body', 'hinge', 'unilateral', 'hamstring', 'glute', 'balance'],
    equipment: ['dumbbell', 'kettlebell'],
    difficulty: 'beginner' as const,
    instructions:
      'Stagger stance with back foot on toe for balance only. Hinge on front leg. Transition between bilateral and single-leg RDL.',
    progressions: {
      harder: 'single_leg_rdl',
    },
  },
  {
    name: 'Single Leg Deadlift',
    slug: 'single_leg_deadlift',
    tags: ['lower_body', 'hinge', 'unilateral', 'single_leg', 'hamstring', 'balance'],
    equipment: ['dumbbell', 'kettlebell'],
    difficulty: 'advanced' as const,
    instructions:
      'Stand on one leg. Hinge forward as back leg extends behind. Touch weights to floor and return. Maximum single-leg hinge challenge.',
    progressions: {
      easier: 'single_leg_rdl',
    },
  },
  {
    name: 'Single Leg Glute Bridge',
    slug: 'single_leg_glute_bridge',
    tags: ['lower_body', 'hinge', 'unilateral', 'single_leg', 'glute', 'strength'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie on back, one foot flat, other leg extended. Drive through planted foot to lift hips. Progress from standard glute bridge.',
    progressions: {
      easier: 'glute_bridge',
      harder: 'hip_thrust',
    },
  },
  {
    name: 'Single Leg Hip Thrust',
    slug: 'single_leg_hip_thrust',
    tags: ['lower_body', 'hinge', 'unilateral', 'single_leg', 'glute', 'strength'],
    equipment: ['bench', 'bodyweight'],
    difficulty: 'intermediate' as const,
    instructions:
      'Upper back on bench, one foot on floor, other leg extended. Drive through planted foot to lift hips. Advanced glute isolation.',
    progressions: {
      easier: 'hip_thrust',
    },
  },
  {
    name: 'Band-Assisted Nordic Curl',
    slug: 'band_assisted_nordic_curl',
    tags: ['lower_body', 'hamstring', 'eccentric', 'strength'],
    equipment: ['band'],
    difficulty: 'intermediate' as const,
    instructions:
      'Kneel on a pad with your ankles locked under something fixed or held by a partner. Anchor a heavy band overhead and slightly behind you, then loop it across your chest and under your arms so it holds you back as you lean. Test the anchor with a small lean before the first rep. Keep a straight line from knees to head, hips locked, and lower for 3-5 seconds. Catch yourself with your hands and push back to the start. Use a lighter band once you can control the whole way down.',
    progressions: {
      easier: 'hamstring_curl',
      harder: 'nordic_curl',
    },
  },
  {
    name: 'Nordic Curl',
    slug: 'nordic_curl',
    tags: ['lower_body', 'hamstring', 'eccentric', 'strength'],
    equipment: ['bodyweight'],
    difficulty: 'advanced' as const,
    instructions:
      'Kneel with ankles anchored. Slowly lower torso toward floor using hamstring control. Use hands to catch yourself if needed. Advanced hamstring eccentric.',
    progressions: {
      easier: 'band_assisted_nordic_curl',
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // ROTATION EXERCISES
  // ═══════════════════════════════════════════════════════════════════════════
  {
    name: 'Kneeling Med Ball Rotation',
    slug: 'kneeling_med_ball_rotation',
    tags: ['core', 'rotation', 'power', 'transverse'],
    equipment: ['medicine_ball'],
    difficulty: 'beginner' as const,
    instructions:
      'Kneel tall holding med ball. Rotate torso side to side with control. The kneeling position isolates core rotation from hip movement.',
    progressions: {
      harder: 'med_ball_rotational_throw',
    },
  },
  {
    name: 'Rotational Med Ball Slam',
    slug: 'rotational_med_ball_slam',
    tags: ['core', 'rotation', 'power', 'explosive', 'conditioning'],
    equipment: ['medicine_ball'],
    difficulty: 'intermediate' as const,
    instructions:
      'Stand with med ball. Rotate and slam ball diagonally across body to floor. Combines rotation with power and conditioning.',
    progressions: {
      easier: 'med_ball_rotational_throw',
    },
  },
  {
    name: 'Low-to-High Woodchop',
    slug: 'low_high_woodchop',
    tags: ['core', 'rotation', 'functional', 'power'],
    equipment: ['cable_machine'],
    difficulty: 'intermediate' as const,
    instructions:
      'Set cable low. Rotate and pull diagonally from low to high across body. Reverse motion of high-to-low woodchop.',
    progressions: {
      easier: 'cable_woodchop',
    },
  },
  {
    name: 'Standing Rotation Reach',
    slug: 'standing_rotation_reach',
    tags: ['core', 'rotation', 'mobility', 'warmup', 'thoracic'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand with feet wide. Rotate torso and reach one hand toward opposite foot, then reverse. Dynamic thoracic mobility drill.',
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // CORE - ANTI-ROTATION / ANTI-LATERAL FLEXION
  // ═══════════════════════════════════════════════════════════════════════════
  {
    name: 'Knee Side Plank',
    slug: 'knee_side_plank',
    tags: ['core', 'anti_lateral_flexion', 'stability', 'isometric'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Side plank position but with bottom knee bent and on floor. Easier entry point to side plank progression.',
    progressions: {
      harder: 'side_plank',
    },
  },
  {
    name: 'Side Plank Hip Dip',
    slug: 'side_plank_hip_dip',
    tags: ['core', 'anti_lateral_flexion', 'stability', 'dynamic'],
    equipment: ['bodyweight'],
    difficulty: 'intermediate' as const,
    instructions:
      'Set up in a side plank with your elbow under your shoulder and your hips lifted. Lower your bottom hip toward the floor, then lift it back up. Finish your reps, then change sides. Feel it along the side of your waist nearest the floor. The common fault is rolling forward or sinking into the shoulder: make the dip smaller if you do.',
    progressions: {
      easier: 'side_plank',
    },
  },
  {
    name: 'Pallof Press March',
    slug: 'pallof_press_march',
    tags: ['core', 'anti_rotation', 'stability', 'dynamic'],
    equipment: ['cable_machine', 'band'],
    difficulty: 'intermediate' as const,
    instructions:
      'Stand side-on to the cable or band, holding it at your chest, then press it straight out in front of you. Keep your arms out and march in place, lifting one knee at a time to hip height. Finish your reps, then turn around and do the other side. Feel it in your abs and the sides of your waist. The common fault is twisting toward the cable or leaning as the knee lifts: use less weight if you do.',
    progressions: {
      easier: 'pallof_press',
    },
  },
  {
    name: 'Bird Dog with Band',
    slug: 'bird_dog_band',
    tags: ['core', 'anti_rotation', 'stability', 'strength'],
    equipment: ['band', 'bodyweight'],
    difficulty: 'intermediate' as const,
    instructions:
      'Start on your hands and knees with the band looped around one foot and held under the hand on that same side. Reach the other arm forward and push the banded foot straight back until your body is in one line. Bring them back in under you, and do the same work on each side. Feel it in your glutes and abs. The common fault is arching your low back as the leg goes out: use a lighter band if you do.',
    progressions: {
      easier: 'bird_dog',
    },
  },
  {
    name: 'Lying Leg Raise',
    slug: 'lying_leg_raise',
    tags: ['core', 'anti_extension', 'strength', 'hip_flexor'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Lie flat on back, hands under hips for support. Lift legs to vertical, lower with control. Keep lower back pressed to floor.',
    progressions: {
      harder: 'hanging_leg_raise',
    },
  },
  {
    name: 'Toes to Bar',
    slug: 'toes_to_bar',
    tags: ['core', 'anti_extension', 'strength', 'hip_flexor'],
    equipment: ['pull_up_bar'],
    difficulty: 'advanced' as const,
    instructions:
      'Hang from bar. Lift legs all the way up until toes touch the bar. Requires significant core and hip flexor strength.',
    progressions: {
      easier: 'hanging_leg_raise',
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // LUNGE EXERCISES
  // ═══════════════════════════════════════════════════════════════════════════
  {
    name: 'Deficit Reverse Lunge',
    slug: 'deficit_reverse_lunge',
    tags: ['lower_body', 'lunge', 'unilateral', 'single_leg', 'strength'],
    equipment: ['dumbbell', 'box'],
    difficulty: 'intermediate' as const,
    instructions:
      'Stand on small platform. Step back into reverse lunge, going deeper due to elevated front foot. Increases range of motion.',
    progressions: {
      easier: 'walking_lunge',
    },
  },
  {
    name: 'Lateral Step-Up',
    slug: 'lateral_step_up',
    tags: ['lower_body', 'lunge', 'unilateral', 'single_leg', 'frontal', 'strength'],
    equipment: ['box', 'dumbbell'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand beside box. Step sideways onto box, driving through that leg to stand. Lower with control. Frontal plane strength.',
    progressions: {
      harder: 'lateral_lunge',
    },
  },
  {
    name: 'Cossack Squat',
    slug: 'cossack_squat',
    tags: ['lower_body', 'lunge', 'unilateral', 'frontal', 'mobility', 'strength'],
    equipment: ['bodyweight', 'dumbbell'],
    difficulty: 'intermediate' as const,
    instructions:
      'Wide stance. Shift weight to one leg, squatting deep while other leg stays straight. Alternates sides. Deep frontal plane mobility.',
    progressions: {
      easier: 'lateral_lunge',
    },
  },
  {
    name: 'Split Squat Jump',
    slug: 'split_squat_jump',
    tags: ['lower_body', 'lunge', 'plyometric', 'power', 'explosive'],
    equipment: ['bodyweight'],
    difficulty: 'intermediate' as const,
    instructions:
      "Start in split squat position. Jump explosively and land in same position. Don't switch legs mid-air.",
    progressions: {
      harder: 'alternating_lunge_jump',
    },
  },
  {
    name: 'Alternating Lunge Jump',
    slug: 'alternating_lunge_jump',
    tags: ['lower_body', 'lunge', 'plyometric', 'power', 'explosive', 'reactive'],
    equipment: ['bodyweight'],
    difficulty: 'advanced' as const,
    instructions:
      'Start in a lunge with both knees bent and your chest tall. Jump up and switch legs in the air, landing in a lunge on the other side. Land softly and go straight into the next jump, alternating every rep. Feel it in your quads and glutes. The common fault is the front knee caving in or the chest dropping: jump lower if that happens.',
    progressions: {
      easier: 'split_squat_jump',
    },
  },
  {
    name: 'Low Box Step-Up',
    slug: 'low_box_step_up',
    tags: ['lower_body', 'lunge', 'unilateral', 'single_leg', 'strength'],
    equipment: ['box'],
    difficulty: 'beginner' as const,
    instructions:
      'Step onto low box (6-12 inches). Focus on driving through stepping leg without pushing off back foot. Foundation step pattern.',
    progressions: {
      harder: 'step_up',
    },
  },
  {
    name: 'Step-Up',
    slug: 'step_up',
    tags: ['lower_body', 'lunge', 'unilateral', 'single_leg', 'strength'],
    equipment: ['box', 'dumbbell'],
    difficulty: 'beginner' as const,
    instructions:
      'Step onto box at knee height or higher. Drive through stepping leg to stand on box. Step down with control.',
    progressions: {
      easier: 'low_box_step_up',
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // JUMP / PLYOMETRIC EXERCISES
  // ═══════════════════════════════════════════════════════════════════════════
  {
    name: 'Pogo Hops',
    slug: 'pogo_hops',
    tags: ['lower_body', 'plyometric', 'reactive', 'power'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand tall. Hop continuously using mainly ankle stiffness, minimal knee bend. Teaches reactive stiffness for plyometrics.',
    progressions: {
      harder: 'broad_jump',
    },
  },
  {
    name: 'Consecutive Broad Jumps',
    slug: 'consecutive_broad_jumps',
    tags: ['lower_body', 'plyometric', 'reactive', 'horizontal', 'power'],
    equipment: ['bodyweight'],
    difficulty: 'intermediate' as const,
    instructions:
      'Perform broad jumps in sequence without pausing. Land and immediately transition into next jump. Builds reactive horizontal power.',
    progressions: {
      easier: 'broad_jump',
    },
  },
  {
    name: 'Ascending Skater Jumps',
    slug: 'ascending_skater_jumps',
    tags: ['lower_body', 'plyometric', 'frontal', 'single_leg', 'power'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand on one leg with your hip and knee bent. Bound sideways and slightly forward onto the other foot, like skating uphill. Start small and make each jump a little bigger than the last. Land softly on a bent knee. Feel it in your glutes and thighs. The common fault is the landing knee caving in: keep the jumps small until it stays in line with your toes.',
    progressions: {
      harder: 'deceleration_skater_jump',
    },
  },
  {
    name: 'Deceleration Skater Jump',
    slug: 'deceleration_skater_jump',
    tags: ['lower_body', 'plyometric', 'frontal', 'single_leg', 'deceleration_mechanics'],
    equipment: ['bodyweight'],
    difficulty: 'intermediate' as const,
    instructions:
      'Lateral bound with focus on controlled landing - stick each landing for 2 seconds before next jump. Land on one bent leg with your hips back and your chest over your knee. Feel it in the glute and thigh of the landing leg. The common fault is the knee caving in or wobbling: jump a shorter distance until you can stick it.',
    progressions: {
      easier: 'ascending_skater_jumps',
      harder: 'lateral_single_leg_bounds',
    },
  },
  {
    name: 'Lateral Single Leg Bounds',
    slug: 'lateral_single_leg_bounds',
    tags: ['lower_body', 'plyometric', 'frontal', 'single_leg', 'power', 'reactive'],
    equipment: ['bodyweight'],
    difficulty: 'advanced' as const,
    instructions:
      'Stand on one leg with your hip and knee bent. Push off hard and bound sideways as far as you can, landing on the other foot. Land softly on a bent knee with your hips back, then bound back the other way. Feel it in your glutes and thighs. The common fault is the landing knee caving in: shorten the jump until it stays in line with your toes.',
    progressions: {
      easier: 'deceleration_skater_jump',
    },
  },
  {
    name: 'Snap Down',
    slug: 'snap_down',
    tags: ['lower_body', 'plyometric', 'bilateral', 'deceleration_mechanics'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      "Stand tall on your toes with arms reaching overhead. Snap your arms down and drop fast into a quarter squat, finishing with both feet flat on the floor. Don't jump. Stick it for 2 seconds: knees pushed out over the toes and never caving in, hips back, chest over the knees, quiet feet. Stand up and reset before the next rep.",
    progressions: {
      harder: 'drop_landing',
    },
  },
  {
    name: 'Drop Landing',
    slug: 'drop_landing',
    tags: ['lower_body', 'plyometric', 'bilateral', 'vertical', 'deceleration_mechanics'],
    equipment: ['plyo_box'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand on a low box, 6-12 in (15-30 cm). Step off, without jumping, and land on both feet at once in a quarter squat. Stick it for 2 seconds: knees pushed out over the toes and never caving in, hips back, chest up, quiet feet. No rebound: step back up and reset. Raise the box only when every landing is quiet and still.',
    progressions: {
      easier: 'snap_down',
      harder: 'box_jump',
    },
  },
  {
    name: 'Drop Jump',
    slug: 'drop_jump',
    tags: ['lower_body', 'plyometric', 'reactive', 'power', 'vertical'],
    equipment: ['plyo_box'],
    difficulty: 'advanced' as const,
    instructions:
      "Step off box (don't jump), land and immediately rebound as high as possible. Minimize ground contact time. True reactive plyometric.",
    progressions: {
      easier: 'drop_landing',
    },
  },
  {
    name: 'Standing Long Jump',
    slug: 'standing_long_jump',
    tags: ['lower_body', 'plyometric', 'horizontal', 'power'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'From standing, swing arms and jump forward for maximum distance. Land softly with bent knees. Basic horizontal jump test.',
  },
  {
    name: 'Squat Thrust',
    slug: 'squat_thrust',
    tags: ['full_body', 'conditioning', 'dynamic', 'core'],
    equipment: ['bodyweight'],
    difficulty: 'beginner' as const,
    instructions:
      'Stand with your feet shoulder-width apart. Squat down and put your hands on the floor, then jump your feet back to a push-up position. Jump your feet back to your hands and stand up tall. Feel it in your legs, abs and shoulders. The common fault is the hips sagging as your feet land back: brace your abs first.',
    progressions: {
      easier: 'mountain_climbers',
      harder: 'burpee',
    },
  },
]

// ═══════════════════════════════════════════════════════════════════════════════
// SAMPLE PROGRAM TEMPLATE
// Example of how templates will be structured (uses exercise slugs)
// ═══════════════════════════════════════════════════════════════════════════════

export const SAMPLE_TEMPLATE = {
  gppCategoryId: 1,
  phase: 'GPP' as const,
  skillLevel: 'Novice' as const,
  week: 1,
  day: 1,
  name: 'Lower Body Foundation',
  description:
    'Introduction to fundamental lower body movement patterns with emphasis on form and control.',
  estimatedDurationMinutes: 45,
  exercises: [
    // Warmup exercises (tagged as warmup)
    {
      exerciseSlug: 'cat_cow',
      sets: 1,
      reps: '10',
      restSeconds: 0,
      notes: 'Warmup: slow, controlled',
      orderIndex: 0,
    },
    {
      exerciseSlug: 'worlds_greatest_stretch',
      sets: 1,
      reps: '5 each side',
      restSeconds: 0,
      orderIndex: 1,
    },
    // Main workout
    {
      exerciseSlug: 'goblet_squat',
      sets: 3,
      reps: '12-15',
      tempo: '3010',
      restSeconds: 60,
      notes: 'Focus on depth and control',
      orderIndex: 2,
    },
    {
      exerciseSlug: 'romanian_deadlift',
      sets: 3,
      reps: '10-12',
      tempo: '3010',
      restSeconds: 60,
      notes: 'Feel the hamstring stretch',
      orderIndex: 3,
    },
    {
      exerciseSlug: 'reverse_lunge',
      sets: 2,
      reps: '10 each',
      tempo: '2010',
      restSeconds: 45,
      orderIndex: 4,
    },
    {
      exerciseSlug: 'plank',
      sets: 3,
      reps: '30s',
      restSeconds: 30,
      notes: 'Maintain neutral spine',
      orderIndex: 5,
    },
    // Cooldown (tagged as cooldown)
    {
      exerciseSlug: '90_90_hip_stretch',
      sets: 1,
      reps: '30s each side',
      restSeconds: 0,
      notes: 'Cooldown',
      orderIndex: 6,
    },
  ],
}

// ═══════════════════════════════════════════════════════════════════════════════
// EXAMPLE USER PROGRAM (for testing)
// This demonstrates the data structure for an active athlete's program
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Example intake response from a soccer player
 */
export const EXAMPLE_INTAKE = {
  // User answers
  sportName: 'Soccer', // Maps to gppCategoryId: 1
  yearsOfExperience: 2,
  preferredTrainingDaysPerWeek: 4,
  weeksUntilSeason: 12,

  // Calculated results
  assignedGppCategoryId: 1, // Continuous/Directional (from Soccer)
  assignedSkillLevel: 'Novice' as const, // 2 years → Novice
  intakeType: 'initial' as const,
}

/**
 * Example user program state after completing intake
 */
export const EXAMPLE_USER_PROGRAM = {
  // From intake
  gppCategoryId: 1,
  skillLevel: 'Novice' as const,

  // Scheduled workout pointer
  currentPhase: 'GPP' as const,
  currentWeek: 1,
  currentDay: 1,

  // Phase unlocking (GPP always unlocked)
  sppUnlockedAt: undefined, // Not yet completed GPP
  sspUnlockedAt: undefined, // Not yet completed SPP
}

/**
 * What this athlete's dashboard would show:
 *
 * ┌─────────────────────────────────────────────────────────────┐
 * │  🎯 TODAY'S WORKOUT                                         │
 * │  "Lower Body Foundation - Day 1"                            │
 * │  GPP Week 1 • ~45 min                                       │
 * │  [Start Workout]                                            │
 * └─────────────────────────────────────────────────────────────┘
 * │                                                             │
 * │  📚 BROWSE TRAINING BLOCK                                   │
 * │  ┌──────────┐ ┌──────────┐ ┌──────────┐                    │
 * │  │   GPP    │ │   SPP    │ │   SSP    │                    │
 * │  │    ✓     │ │    🔒    │ │    🔒    │                    │
 * │  │ unlocked │ │  locked  │ │  locked  │                    │
 * │  └──────────┘ └──────────┘ └──────────┘                    │
 * │                                                             │
 * │  📊 PROGRESS                                                │
 * │  Week 1 of 4 • Day 1 of 4                                   │
 * │  [░░░░░░░░░░] 0% of GPP complete                            │
 * └─────────────────────────────────────────────────────────────┘
 */
