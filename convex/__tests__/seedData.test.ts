import {
  GPP_CATEGORIES,
  SPORTS,
  TAGS_GLOSSARY,
  ALL_VALID_TAGS,
  EQUIPMENT_GLOSSARY,
  EXERCISES,
  SAMPLE_TEMPLATE,
  EXAMPLE_INTAKE,
} from '../seedData'

it('keeps the training categories associated with their persisted IDs', () => {
  expect(GPP_CATEGORIES.map(({ categoryId, shortName }) => [categoryId, shortName])).toEqual([
    [1, 'Endurance'],
    [2, 'Power'],
    [3, 'Rotation'],
    [4, 'Strength'],
    [5, 'Speed'],
    [6, 'Defense'],
    [7, 'Keeper'],
  ])
})

it('maps each sport to one valid category', () => {
  const bySport = new Map(SPORTS.map((sport) => [sport.name, sport.gppCategoryId]))
  expect(bySport.size).toBe(SPORTS.length)
  const ids = GPP_CATEGORIES.map((c) => c.categoryId)
  for (const [name, id] of bySport) {
    expect(name.trim()).not.toBe('')
    expect(ids).toContain(id)
  }
  expect(Object.fromEntries(bySport)).toMatchObject({
    Soccer: 1,
    'Field Hockey': 1,
    Lacrosse: 1,
    Basketball: 2,
    Volleyball: 2,
    Gymnastics: 2,
    Baseball: 3,
    Tennis: 3,
    Pickleball: 3,
    Golf: 3,
    Football: 4,
    Wrestling: 4,
    Swimming: 4,
  })
})

describe('TAGS_GLOSSARY', () => {
  it('should have all required tag categories', () => {
    expect(TAGS_GLOSSARY).toHaveProperty('bodyPart')
    expect(TAGS_GLOSSARY).toHaveProperty('movementPattern')
    expect(TAGS_GLOSSARY).toHaveProperty('laterality')
    expect(TAGS_GLOSSARY).toHaveProperty('purpose')
    expect(TAGS_GLOSSARY).toHaveProperty('muscleEmphasis')
    expect(TAGS_GLOSSARY).toHaveProperty('plane')
    expect(TAGS_GLOSSARY).toHaveProperty('trainingQuality')
    expect(TAGS_GLOSSARY).toHaveProperty('equipmentContext')
  })

  it('bodyPart should include core tag types', () => {
    expect(TAGS_GLOSSARY.bodyPart).toContain('lower_body')
    expect(TAGS_GLOSSARY.bodyPart).toContain('upper_body')
    expect(TAGS_GLOSSARY.bodyPart).toContain('core')
    expect(TAGS_GLOSSARY.bodyPart).toContain('full_body')
  })

  it('movementPattern should include fundamental patterns', () => {
    expect(TAGS_GLOSSARY.movementPattern).toContain('squat')
    expect(TAGS_GLOSSARY.movementPattern).toContain('hinge')
    expect(TAGS_GLOSSARY.movementPattern).toContain('lunge')
    expect(TAGS_GLOSSARY.movementPattern).toContain('push')
    expect(TAGS_GLOSSARY.movementPattern).toContain('pull')
  })

  it('purpose should include training purposes', () => {
    expect(TAGS_GLOSSARY.purpose).toContain('warmup')
    expect(TAGS_GLOSSARY.purpose).toContain('strength')
    expect(TAGS_GLOSSARY.purpose).toContain('power')
    expect(TAGS_GLOSSARY.purpose).toContain('conditioning')
    expect(TAGS_GLOSSARY.purpose).toContain('plyometric')
  })
})

describe('ALL_VALID_TAGS', () => {
  it('should have no duplicates', () => {
    const uniqueTags = new Set(ALL_VALID_TAGS)
    expect(uniqueTags.size).toBe(ALL_VALID_TAGS.length)
  })
})

it('recognizes the equipment used in training plans', () => {
  expect(EQUIPMENT_GLOSSARY).toEqual(
    expect.arrayContaining([
      'dumbbell',
      'kettlebell',
      'barbell',
      'medicine_ball',
      'bench',
      'plyo_box',
      'box',
      'bodyweight',
      'sled',
      'ez_bar',
      'trx',
      'tank',
      'basketball',
      'bar',
      'stability_ball',
      'foam_roller',
      'mini_band',
    ])
  )
})

describe('EXERCISES', () => {
  it('covers the core body regions and movement patterns', () => {
    const tags = new Set(EXERCISES.flatMap((exercise) => exercise.tags))
    for (const tag of ['lower_body', 'upper_body', 'core', 'squat', 'hinge', 'push', 'pull']) {
      expect(tags).toContain(tag)
    }
  })

  it('all slugs should be unique and every exercise named', () => {
    const slugs = EXERCISES.map((e) => e.slug)
    expect(EXERCISES.filter((e) => !e.name.trim() || !e.slug.trim())).toEqual([])
    const uniqueSlugs = new Set(slugs)
    expect(uniqueSlugs.size).toBe(slugs.length)
  })

  it('difficulty should be valid values', () => {
    const validDifficulties = ['beginner', 'intermediate', 'advanced']
    for (const exercise of EXERCISES) {
      expect(validDifficulties).toContain(exercise.difficulty)
    }
  })

  it('all exercise tags should be valid', () => {
    for (const exercise of EXERCISES) {
      expect(exercise.tags.length).toBeGreaterThan(0)
      for (const tag of exercise.tags) {
        expect(ALL_VALID_TAGS).toContain(tag)
      }
    }
  })

  it('all exercise equipment should be valid', () => {
    for (const exercise of EXERCISES) {
      for (const equip of exercise.equipment) {
        expect(EQUIPMENT_GLOSSARY).toContain(equip)
      }
    }
  })

  it.each([
    ['lateral_lean', 'mobility'],
    ['lateral_skip', 'warmup'],
    ['skater_hops', 'plyometric'],
    ['sled_push', 'conditioning'],
    ['med_ball_chest_pass', 'power'],
    ['aggressive_dribble', 'basketball'],
    ['glute_bridge', 'glute'],
    ['bicycle_crunch', 'core'],
    ['hamstring_curl', 'hamstring'],
    ['single_arm_plank', 'anti_rotation'],
    ['shuttle_sprint', 'agility'],
    ['band_woodchop', 'rotation'],
    ['plyo_push_up', 'plyometric'],
  ])('includes %s in the %s pool', (slug, tag) => {
    expect(EXERCISES.find((e) => e.slug === slug)?.tags).toContain(tag)
  })

  it.each([
    ['sled_push', 'sled'],
    ['sled_pull', 'sled'],
    ['ez_curl_skullcrusher', 'ez_bar'],
    ['trx_row', 'trx'],
    ['aggressive_dribble', 'basketball'],
    ['stability_ball_plank', 'stability_ball'],
  ])('requires %s to have %s equipment', (slug, gear) => {
    expect(EXERCISES.find((e) => e.slug === slug)?.equipment).toContain(gear)
  })

  it('keeps the bodyweight alternatives available', () => {
    expect(EXERCISES.map((e) => e.slug)).toEqual(
      expect.arrayContaining(['explosive_pushup', 'burpee'])
    )
  })

  // Exercise progressions
  describe('Exercise Progressions', () => {
    it('sled_push should have bear_crawl as easier progression', () => {
      const exercise = EXERCISES.find((e) => e.slug === 'sled_push')
      expect(exercise?.progressions?.easier).toBe('bear_crawl')
    })

    it('sled_pull should have reverse_bear_crawl as easier progression', () => {
      const exercise = EXERCISES.find((e) => e.slug === 'sled_pull')
      expect(exercise?.progressions?.easier).toBe('reverse_bear_crawl')
    })

    it('aggressive_dribble has no easier link: high knees are a warm-up, not an easier dribble', () => {
      const exercise = EXERCISES.find((e) => e.slug === 'aggressive_dribble')
      expect(exercise?.progressions?.easier).toBeUndefined()
    })

    it('bear crawls lead back up to the sled', () => {
      const bySlug = (slug: string) => EXERCISES.find((e) => e.slug === slug)
      expect(bySlug('bear_crawl')?.progressions?.harder).toBe('sled_push')
      expect(bySlug('reverse_bear_crawl')?.progressions?.harder).toBe('sled_pull')
    })

    it('single_arm_plank should have plank as easier progression', () => {
      const exercise = EXERCISES.find((e) => e.slug === 'single_arm_plank')
      expect(exercise?.progressions?.easier).toBe('plank')
    })
  })
})

it('seeds a playable template with ordered prescriptions for known exercises', () => {
  expect([1, 2, 3, 4]).toContain(SAMPLE_TEMPLATE.gppCategoryId)
  expect(['GPP', 'SPP', 'SSP']).toContain(SAMPLE_TEMPLATE.phase)
  expect(['Novice', 'Moderate', 'Advanced']).toContain(SAMPLE_TEMPLATE.skillLevel)
  expect(SAMPLE_TEMPLATE.week).toBeGreaterThanOrEqual(1)
  expect(SAMPLE_TEMPLATE.week).toBeLessThanOrEqual(4)
  expect(SAMPLE_TEMPLATE.day).toBeGreaterThanOrEqual(1)
  expect(SAMPLE_TEMPLATE.day).toBeLessThanOrEqual(7)
  expect(SAMPLE_TEMPLATE.estimatedDurationMinutes).toBeGreaterThan(0)
  const slugs = new Set(EXERCISES.map((e) => e.slug))
  expect(SAMPLE_TEMPLATE.exercises.length).toBeGreaterThan(0)
  for (const [index, exercise] of SAMPLE_TEMPLATE.exercises.entries()) {
    expect(slugs).toContain(exercise.exerciseSlug)
    expect(exercise.orderIndex).toBe(index)
    expect(exercise.sets).toBeGreaterThan(0)
    expect(exercise.reps.trim()).not.toBe('')
    expect(exercise.restSeconds).toBeGreaterThanOrEqual(0)
  }
})

it('seeds an intake that matches the selected sport', () => {
  const sport = SPORTS.find((s) => s.name === EXAMPLE_INTAKE.sportName)
  expect(sport).toBeDefined()
  expect(sport?.gppCategoryId).toBe(EXAMPLE_INTAKE.assignedGppCategoryId)
  expect(EXAMPLE_INTAKE.preferredTrainingDaysPerWeek).toBeGreaterThanOrEqual(1)
  expect(EXAMPLE_INTAKE.preferredTrainingDaysPerWeek).toBeLessThanOrEqual(7)
  expect(['Novice', 'Moderate', 'Advanced']).toContain(EXAMPLE_INTAKE.assignedSkillLevel)
  expect(['initial', 'reassessment']).toContain(EXAMPLE_INTAKE.intakeType)
})

describe('Warmup Exercises', () => {
  const warmupExercises = EXERCISES.filter((e) => e.tags.includes('warmup'))

  it('should have at least 50 warmup-tagged exercises', () => {
    expect(warmupExercises.length).toBeGreaterThanOrEqual(50)
  })

  describe('Foam Rolling exercises', () => {
    const foamRolling = EXERCISES.filter((e) => e.tags.includes('foam_rolling'))

    it('should have at least 8 foam rolling exercises', () => {
      expect(foamRolling.length).toBeGreaterThanOrEqual(8)
    })

    it('all foam rolling exercises should require foam_roller equipment', () => {
      for (const ex of foamRolling) {
        expect(ex.equipment).toContain('foam_roller')
      }
    })

    it('all foam rolling exercises should be beginner difficulty', () => {
      for (const ex of foamRolling) {
        expect(ex.difficulty).toBe('beginner')
      }
    })
  })

  describe('Mobility exercises', () => {
    const mobilityExercises = EXERCISES.filter(
      (e) => e.tags.includes('mobility') && e.tags.includes('warmup')
    )

    it('should have at least 8 mobility warmup exercises', () => {
      expect(mobilityExercises.length).toBeGreaterThanOrEqual(8)
    })
  })

  describe('Core Isometric exercises', () => {
    const coreIsometric = EXERCISES.filter(
      (e) => e.tags.includes('isometric') && e.tags.includes('warmup')
    )

    it('should have at least 4 isometric warmup exercises', () => {
      expect(coreIsometric.length).toBeGreaterThanOrEqual(4)
    })
  })

  describe('Walking Drills', () => {
    const walkingDrills = EXERCISES.filter(
      (e) =>
        e.slug.startsWith('walking_') || e.slug === 'heel_toe_walk' || e.slug === 'lateral_shuffle'
    )

    it('should have at least 8 walking drill exercises', () => {
      expect(walkingDrills.length).toBeGreaterThanOrEqual(8)
    })

    it('all walking drills should be beginner difficulty', () => {
      for (const ex of walkingDrills) {
        expect(ex.difficulty).toBe('beginner')
      }
    })
  })

  describe('Movement Prep exercises', () => {
    const movementPrep = [
      'jog',
      'carioca',
      'skip',
      'power_skip',
      'a_skip',
      'b_skip',
      'high_knees_drill',
      'butt_kicks',
    ]

    it('should have all movement prep exercises', () => {
      for (const slug of movementPrep) {
        const found = EXERCISES.find((e) => e.slug === slug)
        expect(found).toBeDefined()
        expect(found?.tags).toContain('warmup')
      }
    })
  })

  describe('Power Primer exercises', () => {
    const powerPrimers = EXERCISES.filter(
      (e) => e.tags.includes('warmup') && e.tags.includes('power') && e.tags.includes('explosive')
    )

    it('should have at least 7 power primer exercises', () => {
      expect(powerPrimers.length).toBeGreaterThanOrEqual(7)
    })

    it('all power primer exercises should be beginner difficulty', () => {
      for (const ex of powerPrimers) {
        expect(ex.difficulty).toBe('beginner')
      }
    })
  })

  it('new warmup exercises should all be beginner difficulty', () => {
    const newWarmupSlugs = [
      'foam_roll_quads',
      'foam_roll_hamstrings',
      'foam_roll_it_band',
      'foam_roll_calves',
      'foam_roll_glutes',
      'foam_roll_thoracic',
      'foam_roll_lats',
      'foam_roll_adductors',
      'ankle_circles',
      'hip_circles',
      'arm_cross_body_stretch',
      'shoulder_pass_through',
      'inchworm',
      'scorpion_stretch',
      'hollow_body_hold',
      'bear_crawl_hold',
      'tall_kneeling_pallof_hold',
      'quadruped_belly_lift',
      'core_bicycle',
      'bird_dog_crunch',
      'glute_bridge_march',
      'dead_bug_with_reach',
      'heel_toe_walk',
      'walking_knee_hug',
      'walking_quad_stretch',
      'walking_cradle_stretch',
      'walking_rdl_reach',
      'walking_spiderman',
      'lateral_shuffle',
      'walking_lunge_rotation',
      'jog',
      'carioca',
      'skip',
      'power_skip',
      'a_skip',
      'b_skip',
      'high_knees_drill',
      'butt_kicks',
      'med_ball_chest_pass_warmup',
      'med_ball_overhead_throw_warmup',
      'med_ball_rotational_pass',
      'broad_jump_warmup',
      'vertical_jump_warmup',
      'box_jump_warmup',
      'explosive_pushup_warmup',
    ]

    for (const slug of newWarmupSlugs) {
      const exercise = EXERCISES.find((e) => e.slug === slug)
      expect(exercise).toBeDefined()
      expect(exercise?.difficulty).toBe('beginner')
    }
  })
})

describe('Warmup Tags', () => {
  it('should include foam_rolling in purpose tags', () => {
    expect(TAGS_GLOSSARY.purpose).toContain('foam_rolling')
  })

  it('should include activation in purpose tags', () => {
    expect(TAGS_GLOSSARY.purpose).toContain('activation')
  })
})
