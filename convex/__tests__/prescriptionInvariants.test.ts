/**
 * Invariants on every dose an athlete can see (Greg's audit, #187 / #275).
 * They run over every main exercise of every generated template, for every
 * category, phase, age group and training age, so a new exercise or a pool
 * change can't slip past them.
 */
import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import { convexModules } from '../../jest/convexModules'
import type { Id } from '../_generated/dataModel'
import { generateTemplate, PHASES, SKILL_LEVELS, WEEKS, DAYS } from '../generateTemplates'
import { EXERCISES } from '../seedData'
import { parseDose } from '../doseUnits'
// What Training Science's worked example computes its load with
import { workingLoad as exampleLoad } from '../../lib/intensityScaling'
import { startErrorMessage } from '../../lib/startWorkout'
import { WORKOUT_CHANGED_MESSAGE } from '../../lib/workoutDraft'
import {
  CATEGORY_PHASE_CONFIG,
  CONDITIONING_NOTE,
  CURRENT_DOSE_VERSION,
  HEAVY_AND_EXPLOSIVE_MIN_REST_SECONDS,
  NOVICE_MAX_SETS,
  PERCENT_1RM_LIFTS,
  estimateSessionMinutes,
  formatTempo,
  getCategoryExerciseParameters,
  getDoseKind,
  getExerciseDose,
  getExerciseFocus,
  parseRepsString,
  prescribeTemplateExercise,
  primaryLiftExample,
  scaleRepsOrDuration,
  type AgeGroup,
  type CategoryId,
  type Phase,
} from '../intensityScaling'

type Library = (typeof EXERCISES)[number]
const BY_SLUG = new Map<string, Library>(EXERCISES.map((e) => [e.slug, e]))
const CATEGORIES: CategoryId[] = [1, 2, 3, 4, 5, 6, 7]
const AGES: AgeGroup[] = ['14-17', '18-35', '36+']
/** 0, half a year and one year are all novices (one year included). */
const YEARS = [0, 0.5, 1, 3, 8]
const NOVICE_YEARS = [0, 0.5, 1]

/** NSCA Essentials %1RM → max reps (Nuzzo et al. 2024, Table 1). */
const RM_TABLE: [number, number][] = [
  [100, 1],
  [95, 2],
  [93, 3],
  [90, 4],
  [87, 5],
  [85, 6],
  [83, 7],
  [80, 8],
  [77, 9],
  [75, 10],
  [70, 11],
  [67, 12],
  [65, 15],
]
function maxRepsAt(percent: number): number {
  if (percent <= 65) return 15
  for (let i = 0; i < RM_TABLE.length - 1; i++) {
    const [p1, r1] = RM_TABLE[i]
    const [p2, r2] = RM_TABLE[i + 1]
    if (percent <= p1 && percent >= p2) return r1 + ((p1 - percent) / (p1 - p2)) * (r2 - r1)
  }
  return 1
}

interface MainRow {
  category: CategoryId
  phase: Phase
  slug: string
  reps: string
  /** On the power day's conditioning block, where crawls and sled pushes are timed. */
  conditioningBlock: boolean
}

/** Every distinct (category, phase, main exercise) the generator can produce. */
const MAIN_ROWS: MainRow[] = (() => {
  const seen = new Map<string, MainRow>()
  for (const category of CATEGORIES)
    for (const phase of PHASES)
      for (const skill of SKILL_LEVELS)
        for (const week of WEEKS)
          for (const day of DAYS)
            for (const row of generateTemplate(category, phase, skill, week, day).exercises) {
              if (row.section === 'warmup') continue
              const key = `${category}|${phase}|${row.exerciseSlug}|${row.reps}`
              if (!seen.has(key))
                seen.set(key, {
                  category,
                  phase,
                  slug: row.exerciseSlug,
                  reps: row.reps,
                  conditioningBlock: row.notes === CONDITIONING_NOTE,
                })
            }
  return [...seen.values()]
})()

function* everyDose() {
  for (const row of MAIN_ROWS)
    for (const ageGroup of AGES)
      for (const yearsOfExperience of YEARS) {
        const exercise = BY_SLUG.get(row.slug)!
        yield {
          row,
          ageGroup,
          yearsOfExperience,
          dose: getExerciseDose({
            categoryId: row.category,
            phase: row.phase,
            ageGroup,
            yearsOfExperience,
            exercise,
            conditioningBlock: row.conditioningBlock,
          }),
        }
      }
}

const doseFor = (
  slug: string,
  phase: Phase = 'GPP',
  yearsOfExperience = 3,
  category: CategoryId = 1
) =>
  getExerciseDose({
    categoryId: category,
    phase,
    ageGroup: '18-35',
    yearsOfExperience,
    exercise: BY_SLUG.get(slug)!,
  })

describe('prescription invariants', () => {
  it('covers the whole generated library', () => {
    expect(MAIN_ROWS.length).toBeGreaterThan(100)
    const missing = MAIN_ROWS.filter((row) => !BY_SLUG.has(row.slug)).map((row) => row.slug)
    expect(missing).toEqual([])
  })

  it('1. novices (0–1 year, one year included) get at most 3 sets of anything', () => {
    const over = new Set<string>()
    for (const { row, ageGroup, yearsOfExperience, dose } of everyDose()) {
      if (NOVICE_YEARS.includes(yearsOfExperience) && dose.sets > NOVICE_MAX_SETS)
        over.add(`C${row.category} ${row.phase} ${ageGroup} ${row.slug} ${dose.sets}`)
    }
    expect([...over]).toEqual([])
    expect(doseFor('goblet_squat', 'GPP', 0).sets).toBe(3)
  })

  it('1b. a 14–17 novice does at most 2 sets in GPP, main lifts at 60%, and the novice dose after', () => {
    const wrong = new Set<string>()
    for (const { row, ageGroup, yearsOfExperience, dose } of everyDose()) {
      if (ageGroup !== '14-17' || !NOVICE_YEARS.includes(yearsOfExperience)) continue
      const label = `C${row.category} ${row.phase} ${row.slug} ${dose.sets} @ ${dose.oneRepMaxPercent}`
      if (row.phase === 'GPP') {
        if (dose.sets > 2) wrong.add(label)
        if (dose.oneRepMaxPercent !== null && dose.oneRepMaxPercent !== 0.6) wrong.add(label)
      } else {
        const adult = getExerciseDose({
          categoryId: row.category,
          phase: row.phase,
          ageGroup: '18-35',
          yearsOfExperience,
          exercise: BY_SLUG.get(row.slug)!,
        })
        if (dose.sets !== adult.sets || dose.oneRepMaxPercent !== adult.oneRepMaxPercent)
          wrong.add(label)
      }
    }
    expect([...wrong]).toEqual([])
  })

  it('1c. the lighter start is only for 14–17 athletes with a year or less', () => {
    const squat = (ageGroup: AgeGroup, yearsOfExperience: number) => {
      const { sets, oneRepMaxPercent } = getExerciseDose({
        categoryId: 1,
        phase: 'GPP',
        ageGroup,
        yearsOfExperience,
        exercise: BY_SLUG.get('back_squat')!,
      })
      return [sets, oneRepMaxPercent]
    }
    expect(squat('14-17', 1)).toEqual([2, 0.6])
    expect(squat('14-17', 2)).toEqual([4, 0.65])
    expect(squat('18-35', 0)).toEqual([3, 0.65])
    expect(squat('36+', 0)).toEqual([3, 0.65])
  })

  it('1d. Nordic curls are 3 × 6 with a full rest at every level, 2 sets in a 14–17 novice start', () => {
    const wrong = new Set<string>()
    for (const slug of ['nordic_curl', 'band_assisted_nordic_curl'])
      for (const categoryId of CATEGORIES)
        for (const phase of PHASES)
          for (const ageGroup of AGES)
            for (const yearsOfExperience of YEARS) {
              const dose = getExerciseDose({
                categoryId,
                phase,
                ageGroup,
                yearsOfExperience,
                exercise: BY_SLUG.get(slug)!,
              })
              const lighter = ageGroup === '14-17' && yearsOfExperience <= 1 && phase === 'GPP'
              const got = `${dose.sets} × ${dose.reps}, ${dose.restSeconds >= 120 ? 'full' : 'short'} rest`
              if (got !== `${lighter ? 2 : 3} × 6, full rest`)
                wrong.add(
                  `${slug} C${categoryId} ${phase} ${ageGroup} ${yearsOfExperience}: ${got}`
                )
            }
    expect([...wrong]).toEqual([])
  })

  it('2. primary lifts and explosive work rest at least 120 s; carries and conditioning keep their short rest', () => {
    const short = new Set<string>()
    const changed = new Set<string>()
    for (const { row, dose } of everyDose()) {
      const config = CATEGORY_PHASE_CONFIG[row.category][row.phase]
      if (
        ['primary_lift', 'loaded_lift', 'explosive', 'sprint'].includes(dose.kind) &&
        dose.restSeconds < HEAVY_AND_EXPLOSIVE_MIN_REST_SECONDS
      )
        short.add(`${row.phase} ${row.slug} ${dose.restSeconds}`)
      if (
        ['carry', 'conditioning'].includes(dose.kind) &&
        dose.restSeconds !== config.restSeconds.power
      )
        changed.add(`${row.phase} ${row.slug} ${dose.restSeconds}`)
    }
    expect([...short]).toEqual([])
    expect([...changed]).toEqual([])
    expect(doseFor('back_squat', 'GPP').restSeconds).toBe(120)
    expect(doseFor('pogo_hops', 'GPP').restSeconds).toBe(120)
    expect(doseFor('farmers_carry', 'GPP').restSeconds).toBe(60)
  })

  it('3. %1RM and a target load appear only on the 12 barbell lifts', () => {
    const labelled = new Set<string>()
    for (const { row, dose } of everyDose()) {
      if (dose.oneRepMaxPercent !== null && !PERCENT_1RM_LIFTS.has(row.slug)) labelled.add(row.slug)
      if (PERCENT_1RM_LIFTS.has(row.slug) && !(dose.oneRepMaxPercent! > 0))
        labelled.add(`${row.slug} has no %`)
    }
    expect([...labelled]).toEqual([])

    const profile = {
      categoryId: 4,
      phase: 'SSP',
      ageGroup: '18-35',
      yearsOfExperience: 8,
      doseVersion: CURRENT_DOSE_VERSION,
    }
    const row = { sets: 3, reps: '8', restSeconds: 60, section: 'main' }
    const pullUp = prescribeTemplateExercise({
      row,
      exercise: BY_SLUG.get('weighted_pull_up'),
      profile,
      oneRepMax: 200,
    })
    expect(pullUp.percentOf1RM).toBeUndefined()
    expect(pullUp.targetWeight).toBeUndefined()
    expect(pullUp.rpeTarget).toEqual({ min: 8, max: 9 })
    const squat = prescribeTemplateExercise({
      row,
      exercise: BY_SLUG.get('back_squat'),
      profile,
      oneRepMax: 200,
    })
    expect(squat).toMatchObject({ percentOf1RM: 80, targetWeight: 160, hasOneRepMax: true })
  })

  it('no displayed reps × %1RM exceeds the rep-max table', () => {
    const infeasible = new Set<string>()
    for (const { row, ageGroup, dose } of everyDose()) {
      if (dose.oneRepMaxPercent === null) continue
      const percent = Math.round(dose.oneRepMaxPercent * 100)
      const reps = Number(dose.reps)
      if (!(reps <= maxRepsAt(percent)))
        infeasible.add(`C${row.category} ${row.phase} ${ageGroup} ${row.slug} ${reps}@${percent}`)
    }
    expect([...infeasible]).toEqual([])
  })

  it('4. holds stay in seconds, carries and sprints in meters, steps only for walking drills', () => {
    const wrong = new Set<string>()
    for (const { row, dose } of everyDose()) {
      const unit = parseDose(dose.reps)?.unit
      const exercise = BY_SLUG.get(row.slug)!
      const timedTemplate = /\d+\s*s\b|min/.test(row.reps)
      if (timedTemplate && dose.kind !== 'per_side' && unit !== 'seconds')
        wrong.add(`${row.slug}: ${row.reps} -> ${dose.reps}`)
      if (exercise.tags.includes('isometric') && unit !== 'seconds')
        wrong.add(`${row.slug} hold -> ${dose.reps}`)
      if ((exercise.tags.includes('carry') || row.slug.includes('sprint')) && unit !== 'meters')
        wrong.add(`${row.slug} -> ${dose.reps}`)
      if (unit === 'steps' && !row.slug.startsWith('walking_')) wrong.add(`${row.slug} steps`)
    }
    expect([...wrong]).toEqual([])
    expect(doseFor('plank').reps).toBe('30s')
    expect(doseFor('side_plank').reps).toBe('30s each side')
    // Dips down and back up: reps each side, not a hold
    expect(doseFor('side_plank_hip_dip').reps).toBe('8 each side')
    expect(doseFor('farmers_carry').reps).toBe('20 m')
    expect(doseFor('sprint').reps).toBe('20 m')
    expect(doseFor('pallof_press').reps).toBe('8 each side')
    expect(doseFor('plank_shoulder_taps').reps).toBe('8 each side')
    expect(doseFor('walking_lunge').reps).toBe('16 steps')
  })

  it('5. explosive exercises carry an explosive tempo, never 2.1.2', () => {
    const slow = new Set<string>()
    for (const { row, dose } of everyDose()) {
      const tags = BY_SLUG.get(row.slug)!.tags
      const explosive =
        dose.kind === 'explosive' ||
        dose.kind === 'sprint' ||
        tags.includes('plyometric') ||
        tags.includes('explosive')
      if (explosive && dose.tempo !== null && dose.tempo.concentric !== 'x')
        slow.add(`${row.phase} ${row.slug} ${formatTempo(dose.tempo)}`)
      if (dose.kind === 'explosive' && dose.tempo !== null && dose.tempo.concentric !== 'x')
        slow.add(row.slug)
    }
    expect([...slow]).toEqual([])
    expect(formatTempo(doseFor('pogo_hops', 'GPP').tempo!)).toBe('x.x.x')
    expect(formatTempo(doseFor('push_press', 'GPP').tempo!)).toBe('x.x.x')
  })

  it('6. strength and core moves tagged mobility get a working dose as main work', () => {
    for (const slug of ['lateral_lunge', 'cossack_squat', 'dead_bug']) {
      const dose = doseFor(slug, 'SPP')
      expect({ slug, kind: dose.kind === 'mobility', sets: dose.sets >= 3 }).toEqual({
        slug,
        kind: false,
        sets: true,
      })
      expect(dose.reps).not.toMatch(/30s/)
    }
    expect(doseFor('dead_bug').reps).toBe('8 each side')

    // Library audit: no exercise that main work can use and that trains
    // strength or core gets the one-easy-set mobility dose
    const mobilityByMistake = MAIN_ROWS.filter((row) => {
      const exercise = BY_SLUG.get(row.slug)!
      return (
        getDoseKind(exercise) === 'mobility' &&
        (exercise.tags.includes('strength') || exercise.tags.includes('core'))
      )
    }).map((row) => row.slug)
    expect([...new Set(mobilityByMistake)]).toEqual([])
  })

  it('5b. each kind matches what the instructions ask for (regression)', () => {
    // A two-leg squat holding a support: reps, not a 30 s hold each side
    const assisted = doseFor('assisted_squat', 'SPP')
    expect({ kind: assisted.kind, plainReps: /^\d+$/.test(assisted.reps) }).toEqual({
      kind: 'bodyweight',
      plainReps: true,
    })
    // "Rotate torso side to side with control": a controlled tempo, each side
    const rotation = doseFor('kneeling_med_ball_rotation')
    expect({ reps: rotation.reps, tempo: formatTempo(rotation.tempo!) }).toEqual({
      reps: '8 each side',
      tempo: '2.1.2',
    })
    // Throws and jumps drilled in the warm-up are throws and jumps as main work
    for (const slug of [
      'med_ball_chest_pass_warmup',
      'box_jump_warmup',
      'med_ball_rotational_pass',
    ]) {
      const dose = doseFor(slug)
      expect({ slug, kind: dose.kind, tempo: formatTempo(dose.tempo!) }).toEqual({
        slug,
        kind: 'explosive',
        tempo: 'x.x.x',
      })
    }
    // Every exercise in the library: nothing with a strength, explosive or
    // plyometric tag gets the one-easy-set mobility dose
    const mobilityByMistake = EXERCISES.filter(
      (exercise) =>
        getDoseKind(exercise) === 'mobility' &&
        exercise.tags.some((tag) => ['strength', 'explosive', 'plyometric'].includes(tag))
    ).map((exercise) => exercise.slug)
    expect(mobilityByMistake).toEqual([])
  })

  it('5c. no generic tempo where the instructions time the movement themselves (regression)', () => {
    // Stick the landing for 2 seconds; lower for 3-5 seconds; lower slowly
    for (const slug of [
      'snap_down',
      'drop_landing',
      'deceleration_skater_jump',
      'nordic_curl',
      'band_assisted_nordic_curl',
      'negative_pull_up',
      'glute_bridge',
    ])
      for (const phase of PHASES)
        expect({ slug, phase, tempo: doseFor(slug, phase).tempo }).toEqual({
          slug,
          phase,
          tempo: null,
        })
    // "Lower with control" against an as-fast-as-possible lowering: the cue stands
    expect(doseFor('bench_press', 'SSP').tempo).toBeNull()
    expect(formatTempo(doseFor('bench_press', 'GPP').tempo!)).toBe('2.1.2')
    // "Controlled body English" is about momentum, not the lowering
    expect(doseFor('kroc_row', 'SSP').tempo).not.toBeNull()
    // Jumps whose instructions don't time them keep x.x.x
    expect(formatTempo(doseFor('jump_squat', 'SSP').tempo!)).toBe('x.x.x')
    // Across the library: a tempo is never shown beside a written timing
    const both = EXERCISES.filter((exercise) =>
      PHASES.some(
        (phase) =>
          doseFor(exercise.slug, phase).tempo !== null &&
          /\d+\s*(-\s*\d+)?\s*seconds?\b|\bstick it\b/i.test(exercise.instructions ?? '')
      )
    ).map((exercise) => exercise.slug)
    expect(both).toEqual([])
  })

  it('7d. a mobility drill that works both sides at once is plain seconds (regression)', () => {
    expect(doseFor('cat_cow').reps).toBe('30s')
    expect(doseFor('foam_roll_quads').reps).toBe('30s')
    expect(doseFor('walking_knee_hug').reps).toBe('30s')
    // Alternates every rep; both legs on the roller, one crossed over as an option
    for (const slug of ['scorpion_stretch', 'foam_roll_hamstrings', 'foam_roll_calves'])
      expect({ slug, reps: doseFor(slug).reps }).toEqual({ slug, reps: '30s' })
    expect(doseFor('worlds_greatest_stretch').reps).toBe('30s each side')
    expect(doseFor('arm_cross_body_stretch').reps).toBe('30s each side')
    // So Cat-Cow's minutes count 30 s a set, not 60: 4 sets are 2 min, not 4, + setup
    expect(
      estimateSessionMinutes([{ sets: 4, reps: doseFor('cat_cow').reps, restSeconds: 0 }])
    ).toBe(3)
  })

  it('6b. warm-ups keep their template values', () => {
    const profile = {
      categoryId: 2,
      phase: 'SPP',
      ageGroup: '18-35',
      yearsOfExperience: 3,
      doseVersion: CURRENT_DOSE_VERSION,
    }
    const warmup = prescribeTemplateExercise({
      row: { sets: 1, reps: '30s each side', restSeconds: 0, section: 'warmup' },
      exercise: BY_SLUG.get('dead_bug'),
      profile,
    })
    expect(warmup).toMatchObject({
      scaledSets: 1,
      scaledReps: '30s each side',
      scaledRestSeconds: 0,
    })
    expect(warmup.percentOf1RM).toBeUndefined()
  })

  it('a session started before dose version 2 keeps exactly the dose it started with', () => {
    const changed = new Set<string>()
    for (const row of MAIN_ROWS)
      for (const ageGroup of AGES)
        for (const yearsOfExperience of YEARS) {
          const exercise = BY_SLUG.get(row.slug)!
          const focus = getExerciseFocus(exercise.tags, exercise.equipment)
          const legacy = getCategoryExerciseParameters(
            row.category,
            row.phase,
            ageGroup,
            yearsOfExperience,
            focus,
            exercise.tags,
            exercise.equipment
          )
          const shown = prescribeTemplateExercise({
            row: { sets: 9, reps: row.reps, restSeconds: 9, section: 'main' },
            exercise,
            profile: { categoryId: row.category, phase: row.phase, ageGroup, yearsOfExperience },
          })
          const percent = Math.round(
            ((legacy.oneRepMaxPercent.min + legacy.oneRepMaxPercent.max) / 2) * 100
          )
          const same =
            shown.scaledSets === legacy.sets &&
            shown.scaledReps === String(legacy.reps) &&
            shown.scaledRestSeconds === legacy.restSeconds &&
            shown.tempo === formatTempo(legacy.tempo) &&
            shown.percentOf1RM === (focus === 'bodyweight' ? undefined : percent)
          if (!same) changed.add(row.slug)
        }
    expect([...changed]).toEqual([])
  })

  it('7. the estimated duration comes from the dose shown', () => {
    const rows = [
      {
        sets: 2,
        reps: '10',
        restSeconds: 30,
        scaledSets: 4,
        scaledReps: '10',
        scaledRestSeconds: 120,
      },
      {
        sets: 3,
        reps: '6',
        restSeconds: 60,
        scaledSets: 3,
        scaledReps: '30s',
        scaledRestSeconds: 30,
      },
      {
        sets: 3,
        reps: '6',
        restSeconds: 60,
        scaledSets: 3,
        scaledReps: '20 m',
        scaledRestSeconds: 60,
      },
    ]
    // Rest only between sets, as Execute runs it:
    // 30 × 4 + 120 × 3 + 30 × 3 + 30 × 2 + 20 × 3 + 60 × 2 = 810 s, + 75 s of setup each
    expect(estimateSessionMinutes(rows)).toBe(17)
    // Each side counts twice
    expect(estimateSessionMinutes([{ sets: 1, reps: '30s each side', restSeconds: 0 }])).toBe(2)
    // A row dropped from the workout takes no time
    expect(estimateSessionMinutes([...rows, { ...rows[0], dropped: true }])).toBe(17)
  })

  it('7b. no rest after the last set of an exercise, and yards are distance, not reps', () => {
    const minutes = (reps: string, sets: number, restSeconds: number) =>
      estimateSessionMinutes([{ sets, reps, restSeconds }])
    // One set: no rest at all. 10 min of rest after it would have made it 12.
    expect(minutes('60s', 1, 600)).toBe(2)
    // 20 yards is 20 s of work, not 20 reps of 3 s (60 s)
    expect(minutes('20 yards', 6, 0)).toBe(minutes('20 m', 6, 0))
    expect(minutes('20 yards', 30, 0)).toBe(11)
  })

  it("7c. Training Science's worked example and the workout round a load the same way", () => {
    // The example: 4 × 10 at 65% of a 135 lb max is 85 lb; the workout said 88 lb
    const example = primaryLiftExample('GPP')
    const dose = prescribeTemplateExercise({
      row: { sets: 4, reps: '10', restSeconds: 90, section: 'main' },
      exercise: BY_SLUG.get('back_squat'),
      profile: {
        categoryId: 2,
        phase: 'GPP',
        ageGroup: '18-35',
        yearsOfExperience: 3,
        doseVersion: CURRENT_DOSE_VERSION,
      },
      oneRepMax: 135,
    })
    const percent = Math.round(example.percent * 100)
    expect(dose.percentOf1RM).toBe(percent)
    expect(dose.targetWeight).toBe(exampleLoad(135, percent))
    expect(dose.targetWeight).toBe(85)
  })

  it('1. a session without a scaling snapshot reads its rep strings as it always has', () => {
    // The Low/Moderate/High fallback scales bodyweight work with this parser
    expect(scaleRepsOrDuration('30s each side', 0.67)).toBe('30s each side')
    expect(scaleRepsOrDuration('20 m', 0.67)).toBe('20 m')
    expect(scaleRepsOrDuration('16 steps', 0.67)).toBe('16 steps')
    expect(scaleRepsOrDuration('30s', 0.67)).toBe('20s')
    expect(scaleRepsOrDuration('10', 1.3)).toBe('13')
    expect(parseRepsString('30s each side')).toBeNull()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Preview, execution and Today agree (convex-test)
// ─────────────────────────────────────────────────────────────────────────────

const SLUGS = ['back_squat', 'plank', 'farmers_carry', 'pogo_hops', 'pallof_press', 'dead_bug']

async function athleteWithWorkout() {
  const t = convexTest(schema, convexModules())
  const ids = await t.run(async (ctx) => {
    const now = Date.now()
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const exerciseIds: Record<string, Id<'exercises'>> = {}
    for (const slug of SLUGS) {
      const e = BY_SLUG.get(slug)!
      exerciseIds[slug] = await ctx.db.insert('exercises', {
        name: e.name,
        slug,
        tags: e.tags,
        equipment: e.equipment,
        ...(e.progressions ? { progressions: e.progressions } : {}),
      })
    }
    const row = (slug: string, orderIndex: number, section: 'warmup' | 'main') => ({
      exerciseId: exerciseIds[slug],
      sets: 2,
      reps: section === 'warmup' ? '30s each side' : '10',
      restSeconds: section === 'warmup' ? 0 : 45,
      orderIndex,
      section,
    })
    const templateId = await ctx.db.insert('program_templates', {
      gppCategoryId: 2,
      phase: 'GPP',
      skillLevel: 'Novice',
      // The peak week, where the athlete gets the full dose (weekSets)
      week: 3,
      day: 1,
      name: 'Lower Body Foundation',
      // A stored estimate no dose would give: the screens must not show it
      estimatedDurationMinutes: 99,
      exercises: [
        row('dead_bug', 0, 'warmup'),
        ...SLUGS.map((slug, index) => row(slug, index + 1, 'main')),
      ],
    })
    const userId = await ctx.db.insert('users', {
      email: 'athlete@example.com',
      name: 'Athlete',
      clerkId: 'clerk_dose',
      role: 'client',
      createdAt: now,
      intakeCompletedAt: now,
    })
    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId,
      sportId,
      yearsOfExperience: 0,
      preferredTrainingDaysPerWeek: 3,
      assignedGppCategoryId: 2,
      assignedSkillLevel: 'Novice',
      intakeType: 'initial',
      completedAt: now,
    })
    const userProgramId = await ctx.db.insert('user_programs', {
      userId,
      intakeResponseId,
      gppCategoryId: 2,
      skillLevel: 'Novice',
      ageGroup: '18-35',
      currentPhase: 'GPP',
      currentWeek: 1,
      currentDay: 1,
      phaseStartDate: now,
      createdAt: now,
      updatedAt: now,
    })
    await ctx.db.insert('user_maxes', {
      userId,
      exerciseId: exerciseIds.back_squat,
      oneRepMax: 200,
      source: 'user_input',
      recordedAt: now,
    })
    return { templateId, userId, userProgramId, exerciseIds }
  })
  return { t, ids, asMe: t.withIdentity({ subject: 'clerk_dose', email: 'athlete@example.com' }) }
}

const DOSE_FIELDS = [
  'scaledSets',
  'scaledReps',
  'scaledRestSeconds',
  'tempo',
  'rpeTarget',
  'percentOf1RM',
  'targetWeight',
  'isSubstituted',
  'substitutedExerciseSlug',
] as const
const doseOf = (row: Record<string, unknown>) =>
  Object.fromEntries(DOSE_FIELDS.map((field) => [field, row[field]]))

describe('preview, execution and Today show one dose', () => {
  it('retains an unavailable lift, skips only on request, and locks Home across pause and resume', async () => {
    const { t, ids, asMe } = await athleteWithWorkout()
    const templateId = ids.templateId
    const equipmentSetup = { mode: 'home' as const, gear: [] }
    const preview = await asMe.query(api.programTemplates.getWorkoutWithScaling, {
      templateId,
      equipmentSetup,
    })
    const previewExerciseIds = preview!.exercises.map((row) => row.exerciseId)
    const carry = preview!.exercises[3]
    expect(carry).toMatchObject({
      exerciseId: ids.exerciseIds.farmers_carry,
      equipmentChange: { sourceSlug: 'farmers_carry' },
    })
    const args = { templateId, equipmentSetup, previewExerciseIds, skipCascade: true }
    const stale = await asMe
      .mutation(api.gppWorkoutSessions.startSession, {
        ...args,
        previewExerciseIds: previewExerciseIds.slice(1),
      })
      .catch((error: unknown) => error)
    // The app knows this refusal by its words: they have to stay the same on both sides
    expect(startErrorMessage(stale)).toBe(WORKOUT_CHANGED_MESSAGE)
    await expect(
      asMe.mutation(api.gppWorkoutSessions.startSession, {
        ...args,
        skipEquipmentIndices: [2],
      })
    ).rejects.toThrow('This workout changed')
    const { sessionId } = await asMe.mutation(api.gppWorkoutSessions.startSession, {
      ...args,
      skipEquipmentIndices: [3],
    })
    expect((await t.run((ctx) => ctx.db.get(ids.userProgramId)))?.equipmentSetup).toBeUndefined()
    await asMe.mutation(api.gppWorkoutSessions.pauseSession, { sessionId })
    const gym = { mode: 'gym' as const, gear: [] }
    await t.run((ctx) => ctx.db.patch(ids.userProgramId, { equipmentSetup: gym }))
    const paused = await asMe.query(api.programTemplates.getWorkoutWithScaling, {
      templateId,
      equipmentSetup: gym,
    })
    expect(paused?.equipmentSetup).toEqual(equipmentSetup)
    expect(paused?.exercises.map(doseOf)).toEqual(preview?.exercises.map(doseOf))
    expect(
      await asMe.mutation(api.gppWorkoutSessions.startSession, { templateId, equipmentSetup: gym })
    ).toMatchObject({ sessionId, isExisting: true })
    await asMe.mutation(api.gppWorkoutSessions.resumeSession, { sessionId })
    const loaded = await asMe.query(api.gppWorkoutSessions.getById, { sessionId })
    expect(loaded?.equipmentSetup).toEqual(equipmentSetup)
    expect(loaded?.exercises[3].sets.every((set) => set.skipped && !set.completed)).toBe(true)
    expect(loaded?.template?.exercises[3]).toMatchObject({
      equipmentSkipped: true,
      scaledReps: '20 m',
    })
    expect(loaded?.template?.exercises[1]).toMatchObject({ targetWeight: 130 })
  })

  it('agree field by field, warm-ups at their template values', async () => {
    const { t, ids, asMe } = await athleteWithWorkout()
    const preview = await asMe.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: ids.templateId,
    })
    const { sessionId } = await asMe.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.templateId,
      skipCascade: true,
    })
    const execute = await asMe.query(api.gppWorkoutSessions.getById, { sessionId })
    const today = await asMe.query(api.scheduleOverrides.getTodayWorkout, {})

    const previewDoses = preview!.exercises.map(doseOf)
    expect(execute!.template!.exercises.map(doseOf)).toEqual(previewDoses)
    expect(today!.exercises.map(doseOf)).toEqual(previewDoses)
    expect(today!.estimatedDurationMinutes).toBe(preview!.estimatedDurationMinutes)

    // The session allocated the sets the athlete sees
    const session = await t.run((ctx) => ctx.db.get(sessionId))
    expect(session!.scalingSnapshot!.doseVersion).toBe(CURRENT_DOSE_VERSION)
    expect(session!.exercises.map((e) => e.sets.length)).toEqual(
      preview!.exercises.map((e) => e.scaledSets)
    )

    const bySlug = Object.fromEntries(preview!.exercises.slice(1).map((e) => [e.exercise!.slug, e]))
    // A novice: at most 3 sets; the warm-up keeps its template values
    expect(preview!.exercises[0]).toMatchObject({ scaledSets: 2, scaledReps: '30s each side' })
    expect(bySlug.back_squat).toMatchObject({
      scaledSets: 3,
      scaledReps: '10',
      scaledRestSeconds: 120,
      percentOf1RM: 65,
      targetWeight: 130,
    })
    expect(bySlug.plank).toMatchObject({ scaledReps: '30s' })
    expect(bySlug.farmers_carry).toMatchObject({ scaledReps: '20 m' })
    expect(bySlug.farmers_carry.percentOf1RM).toBeUndefined()
    expect(bySlug.pogo_hops).toMatchObject({ tempo: 'x.x.x', scaledRestSeconds: 120 })
    expect(bySlug.pallof_press).toMatchObject({ scaledReps: '8 each side' })
    // The card's minutes are the shown dose's minutes
    expect(preview!.estimatedDurationMinutes).toBe(estimateSessionMinutes(preview!.exercises))
    expect(preview!.estimatedDurationMinutes).not.toBe(99)
    // Execute's length is the same dose's length, not the stored template estimate
    expect(execute!.template!.estimatedDurationMinutes).toBe(preview!.estimatedDurationMinutes)
  })

  it('a session started before dose version 2 keeps its old dose', async () => {
    const { t, ids, asMe } = await athleteWithWorkout()
    const sessionId = await t.run((ctx) =>
      ctx.db.insert('gpp_workout_sessions', {
        userId: ids.userId,
        templateId: ids.templateId,
        userProgramId: ids.userProgramId,
        startedAt: Date.now(),
        status: 'in_progress',
        exercises: [],
        scalingSnapshot: { categoryId: 2, phase: 'GPP', ageGroup: '18-35', yearsOfExperience: 0 },
      })
    )
    const execute = await asMe.query(api.gppWorkoutSessions.getById, { sessionId })
    const plank = execute!.template!.exercises.find((e) => e.exercise?.slug === 'plank')
    const carry = execute!.template!.exercises.find((e) => e.exercise?.slug === 'farmers_carry')
    // Version 1 numbers: plank as reps, the carry as reps at a %
    expect(plank).toMatchObject({ scaledReps: '8' })
    expect(carry).toMatchObject({ scaledReps: '6', percentOf1RM: 35 })
  })

  it('a session with no scaling snapshot keeps its old dose, in Execute and on Today', async () => {
    const { t, ids, asMe } = await athleteWithWorkout()
    // The plank prescribed as a timed hold each side, as an old template could
    await t.run(async (ctx) => {
      const template = (await ctx.db.get(ids.templateId))!
      await ctx.db.patch(ids.templateId, {
        exercises: template.exercises.map((row) =>
          row.exerciseId === ids.exerciseIds.plank ? { ...row, reps: '30s each side' } : row
        ),
      })
    })
    const sessionId = await t.run((ctx) =>
      ctx.db.insert('gpp_workout_sessions', {
        userId: ids.userId,
        templateId: ids.templateId,
        userProgramId: ids.userProgramId,
        startedAt: Date.now(),
        status: 'in_progress',
        exercises: [],
        targetIntensity: 'Low',
      })
    )
    const execute = await asMe.query(api.gppWorkoutSessions.getById, { sessionId })
    const plank = execute!.template!.exercises.find((e) => e.exercise?.slug === 'plank')
    // Low intensity scaled "30s" to "20s", and never read "30s each side": it stays
    expect(plank).toMatchObject({ scaledReps: '30s each side' })
    // Today's paused card reads the session's dose, field by field
    const today = await asMe.query(api.scheduleOverrides.getTodayWorkout, {})
    expect(today!.exercises.map(doseOf)).toEqual(execute!.template!.exercises.map(doseOf))
    expect(today!.estimatedDurationMinutes).toBe(execute!.template!.estimatedDurationMinutes)
  })
})

describe('History reviews a session at its own prescription', () => {
  it('reads a no-snapshot carry in the unit its session prescribed (regression)', async () => {
    const { t, ids, asMe } = await athleteWithWorkout()
    // The template now writes the carry as 20 m; the session from before the
    // scaling snapshot showed, and logged, it as reps at its old intensity
    await t.run(async (ctx) => {
      const template = (await ctx.db.get(ids.templateId))!
      await ctx.db.patch(ids.templateId, {
        exercises: template.exercises.map((row) =>
          row.exerciseId === ids.exerciseIds.farmers_carry ? { ...row, reps: '20 m' } : row
        ),
      })
    })
    const now = Date.now()
    const sessionId = await t.run((ctx) =>
      ctx.db.insert('gpp_workout_sessions', {
        userId: ids.userId,
        templateId: ids.templateId,
        userProgramId: ids.userProgramId,
        startedAt: now - 3600_000,
        completedAt: now,
        status: 'completed',
        targetIntensity: 'Moderate',
        exercises: [
          {
            exerciseId: ids.exerciseIds.farmers_carry,
            completed: true,
            skipped: false,
            sets: [{ repsCompleted: 20, weight: 50, completed: true, skipped: false }],
          },
        ],
      })
    )
    const review = await asMe.query(api.gppWorkoutSessions.getCompletedSessionReview, {
      sessionId,
    })
    const carry = review!.exercises.find((e) => e.exerciseSlug === 'farmers_carry')
    // Not "20 m": the logged 20 was reps, as Execute showed that session
    expect(carry).toMatchObject({ prescribedReps: '20' })
  })

  it('reads each record of an exercise listed twice at its own slot (regression)', async () => {
    const { t, ids, asMe } = await athleteWithWorkout()
    const exerciseId = ids.exerciseIds.plank
    await t.run(async (ctx) => {
      const template = (await ctx.db.get(ids.templateId))!
      const row = template.exercises.find((e) => e.exerciseId === exerciseId)!
      await ctx.db.patch(ids.templateId, {
        exercises: [
          { ...row, reps: '30s' },
          { ...row, reps: '8 each side' },
        ],
      })
    })
    const record = (repsCompleted: number) => ({
      exerciseId,
      completed: true,
      skipped: false,
      sets: [{ repsCompleted, completed: true, skipped: false }],
    })
    const sessionId = await t.run((ctx) =>
      ctx.db.insert('gpp_workout_sessions', {
        userId: ids.userId,
        templateId: ids.templateId,
        userProgramId: ids.userProgramId,
        startedAt: Date.now() - 3600_000,
        completedAt: Date.now(),
        status: 'completed',
        targetIntensity: 'Moderate',
        exercises: [record(30), record(8)],
      })
    )
    const review = await asMe.query(api.gppWorkoutSessions.getCompletedSessionReview, {
      sessionId,
    })
    expect(review!.exercises.map((e) => e.prescribedReps)).toEqual(['30s', '8 each side'])
  })
})

describe('estimated maxes come only from sets counted in reps', () => {
  it('refuses a carry and accepts a squat (regression)', async () => {
    const { ids, asMe } = await athleteWithWorkout()
    // A 20 m carry at 50 lb is not 20 reps: no 83 lb max
    await expect(
      asMe.mutation(api.userMaxes.calculateAndSaveMax, {
        exerciseId: ids.exerciseIds.farmers_carry,
        weight: 50,
        reps: 20,
      })
    ).rejects.toThrow('Only sets counted in reps can estimate a max')
    await expect(
      asMe.mutation(api.userMaxes.calculateAndSaveMax, {
        exerciseId: ids.exerciseIds.plank,
        weight: 25,
        reps: 30,
      })
    ).rejects.toThrow('Only sets counted in reps')
    const squat = await asMe.mutation(api.userMaxes.calculateAndSaveMax, {
      exerciseId: ids.exerciseIds.back_squat,
      weight: 200,
      reps: 5,
    })
    expect(squat).toMatchObject({ oneRepMax: 233 })
  })
})
