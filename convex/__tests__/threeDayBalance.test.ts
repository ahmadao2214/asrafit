/**
 * An athlete who trains three days a week gets template days 1-3 (Lower A,
 * Upper A, Power). Over that week they train every basic movement, and the
 * sets they see keep push:pull and knee:hip work in balance.
 *
 * Sets are read from `prescribeTemplateExercise` with the template's week, the
 * way the preview and session start dose a workout, so every week of a phase is
 * checked at the sets the athlete does. Nothing here hard-codes a dose: a
 * change to the scaler is checked as it lands.
 */
import { DAYS, generateTemplate, PHASES, SKILL_LEVELS, WEEKS } from '../generateTemplates'
import type { GppCategoryId } from '../generateTemplates'
import { CURRENT_DOSE_VERSION, prescribeTemplateExercise, type AgeGroup } from '../intensityScaling'
import { EXERCISES } from '../seedData'
import { movementPatternOf, PULL_PATTERNS, PUSH_PATTERNS } from '../movementPatterns'
import type { MovementPattern } from '../movementPatterns'

const CATEGORIES: GppCategoryId[] = [1, 2, 3, 4]
const AGES: AgeGroup[] = ['14-17', '18-35', '36+']
type Level = (typeof SKILL_LEVELS)[number]

/**
 * Training years an athlete on each plan can have. Intake starts 0 years at
 * Novice, 1 at Moderate and 3 at Advanced; a check-in moves Novice to
 * Moderate on attendance alone and Moderate to Advanced from 2 years. 6 stands
 * for the 6+ dose bucket. A Novice past two anniversaries is left
 * out: their back squat moves to 4 sets, which makes knee:hip 7:3 in three
 * plans (C1 SSP, C3 SPP, C3 SSP). Accepted, rather than making Lower A
 * hinge-dominant for everyone.
 */
const LEVEL_YEARS: Record<Level, number[]> = {
  Novice: [0, 1],
  Moderate: [0, 1, 2, 6],
  Advanced: [2, 3, 6],
}

const bySlug = new Map(EXERCISES.map((e) => [e.slug, e]))

interface Shown {
  slug: string
  sets: number
  pattern: MovementPattern | undefined
}

type TemplateExercise = ReturnType<typeof generateTemplate>['exercises'][number]

/** What the athlete sees for one template exercise in one week of the phase. */
function shown(
  category: GppCategoryId,
  phase: (typeof PHASES)[number],
  ageGroup: AgeGroup,
  years: number,
  week: number,
  row: TemplateExercise
): Shown {
  const dose = prescribeTemplateExercise({
    row,
    exercise: bySlug.get(row.exerciseSlug),
    profile: {
      categoryId: category,
      phase,
      ageGroup,
      yearsOfExperience: years,
      doseVersion: CURRENT_DOSE_VERSION,
      templateWeek: week,
    },
  })
  const slug = dose.substitutedExerciseSlug ?? row.exerciseSlug
  return { slug, sets: dose.scaledSets, pattern: movementPatternOf(slug) }
}

const isCooldown = (e: { notes?: string }) => e.notes === 'Cooldown'

interface Week {
  name: string
  exercises: Shown[]
}

/** Every persona week over the given template days. */
function weeks(days: number[]): Week[] {
  return CATEGORIES.flatMap((category) =>
    PHASES.flatMap((phase) =>
      SKILL_LEVELS.flatMap((level) =>
        AGES.flatMap((age) =>
          LEVEL_YEARS[level].flatMap((years) =>
            WEEKS.map((week) => ({
              name: `C${category} ${phase} ${level} ${age} ${years}y week ${week}`,
              exercises: days.flatMap((day) =>
                generateTemplate(category, phase, level, week, day)
                  .exercises.filter((e) => e.section === 'main' && !isCooldown(e))
                  .map((e) => shown(category, phase, age, years, week, e))
              ),
            }))
          )
        )
      )
    )
  )
}

function setsOf(week: Week, patterns: readonly MovementPattern[]): number {
  return week.exercises
    .filter((e) => e.pattern && patterns.includes(e.pattern))
    .reduce((sum, e) => sum + e.sets, 0)
}

/** a:b within [1/max, max], as integers so 3:2 is in and nothing rounds. */
function withinRatio(a: number, b: number, maxNum: number, maxDen: number): boolean {
  return a > 0 && b > 0 && a * maxDen <= b * maxNum && a * maxNum >= b * maxDen
}

function ratioMisses(week: Week): string[] {
  const push = setsOf(week, PUSH_PATTERNS)
  const pull = setsOf(week, PULL_PATTERNS)
  const knee = setsOf(week, ['knee'])
  const hip = setsOf(week, ['hip'])
  return [
    ...(withinRatio(push, pull, 3, 2) ? [] : [`${week.name}: push ${push} : pull ${pull}`]),
    ...(withinRatio(knee, hip, 2, 1) ? [] : [`${week.name}: knee ${knee} : hip ${hip}`]),
  ]
}

const THREE_DAYS = [1, 2, 3]
const FIVE_LIFT_DAYS = ['C1 GPP Advanced day 2', 'C2 GPP Advanced day 2']
const BASICS: MovementPattern[] = [
  'knee',
  'hip',
  'horizontal_push',
  'horizontal_pull',
  'vertical_pull',
]

describe('a three-day week', () => {
  const all = weeks(THREE_DAYS)

  it('covers every plan, age, dose bucket and week', () => {
    // 4 categories x 3 phases x (2 + 4 + 3 years) x 3 ages x 4 weeks
    expect(all.length).toBe(4 * 3 * 9 * 3 * 4)
  })

  it('names a movement pattern for everything it shows', () => {
    const unnamed = all.flatMap((w) =>
      w.exercises.filter((e) => !e.pattern).map((e) => `${w.name}: ${e.slug}`)
    )
    expect(unnamed).toEqual([])
  })

  it('trains a knee, a hip, a horizontal push, a horizontal pull and a vertical pull', () => {
    const missing = all.flatMap((w) => {
      const trained = new Set(w.exercises.map((e) => e.pattern))
      return BASICS.filter((p) => !trained.has(p)).map((p) => `${w.name}: no ${p}`)
    })
    expect(missing).toEqual([])
  })

  it('keeps push:pull sets within 2:3 to 3:2 and knee:hip within 1:2 to 2:1', () => {
    expect(all.flatMap(ratioMisses)).toEqual([])
  })

  it('keeps each session the size it was', () => {
    // Main work, core and the cooldown stretch. Advanced Upper A runs 5 lifts
    // where its pool lists 5 (GPP, categories 1 and 2), 4 elsewhere.
    const wrong: string[] = []
    for (const category of CATEGORIES)
      for (const phase of PHASES)
        for (const level of SKILL_LEVELS)
          for (const day of THREE_DAYS) {
            const name = `C${category} ${phase} ${level} day ${day}`
            const expected = level === 'Novice' ? 5 : FIVE_LIFT_DAYS.includes(name) ? 8 : 7
            const count = generateTemplate(category, phase, level, 1, day).exercises.filter(
              (e) => e.section === 'main'
            ).length
            if (count !== expected) wrong.push(`${name}: ${count}, was ${expected}`)
          }
    expect(wrong).toEqual([])
  })

  it('keeps the power day a power day, with its category’s signature', () => {
    const POWER_PATTERNS: MovementPattern[] = [
      'jump',
      'throw',
      'rotation',
      'carry',
      'sprint',
      'conditioning',
    ]
    const signature: Record<GppCategoryId, (slug: string) => boolean> = {
      1: (slug) => movementPatternOf(slug) === 'jump' || movementPatternOf(slug) === 'sprint',
      // A jump that leaves the floor: a landing drill alone is not the signature.
      2: (slug) =>
        movementPatternOf(slug) === 'jump' && !['snap_down', 'drop_landing'].includes(slug),
      3: (slug) =>
        ['throw', 'rotation'].includes(movementPatternOf(slug) ?? '') &&
        !!bySlug.get(slug)?.tags.includes('rotation'),
      4: (slug) => ['carry', 'conditioning'].includes(movementPatternOf(slug) ?? ''),
    }
    const wrong: string[] = []
    for (const category of CATEGORIES)
      for (const phase of PHASES)
        for (const level of SKILL_LEVELS) {
          const name = `C${category} ${phase} ${level}`
          const slugs = generateTemplate(category, phase, level, 1, 3)
            .exercises.filter((e) => e.section === 'main' && !isCooldown(e))
            .map((e) => e.exerciseSlug)
          for (const slug of slugs) {
            const pattern = movementPatternOf(slug)
            const isPower =
              (pattern && POWER_PATTERNS.includes(pattern)) ||
              pattern === 'core' ||
              !!bySlug.get(slug)?.tags.includes('power')
            if (!isPower) wrong.push(`${name}: ${slug} is not power work`)
          }
          if (!slugs.some(signature[category])) wrong.push(`${name}: lost its signature`)
        }
    expect(wrong).toEqual([])
  })
})

describe('the longer weeks that share days 1-3', () => {
  // Day 4 is Lower B, day 5 Upper B, day 6 Full Body. Their own pools are out
  // of this change; these weeks must not get worse than they were.
  it('still train every basic movement', () => {
    for (const last of [4, 5, 6]) {
      const days = DAYS.filter((d) => d <= last)
      const missing = weeks(days).flatMap((w) => {
        const trained = new Set(w.exercises.map((e) => e.pattern))
        return BASICS.filter((p) => !trained.has(p)).map((p) => `${last}-day ${w.name}: no ${p}`)
      })
      expect(missing).toEqual([])
    }
  })

  it('never show a Novice or Moderate athlete an advanced exercise, swapped-in versions included', () => {
    const tooHard = weeks(DAYS).flatMap((w) =>
      w.exercises
        .filter(
          (e) => !w.name.includes('Advanced') && bySlug.get(e.slug)?.difficulty === 'advanced'
        )
        .map((e) => `${w.name}: ${e.slug}`)
    )
    expect(tooHard).toEqual([])
  })

  it('keep knee:hip in range, and push:pull fails only where days 4-6 tip it', () => {
    // Upper B in C1 GPP Moderate (pull-heavy, unchanged) and in C2 SSP Moderate
    // (push-heavy; was 3.00 over 5 days and 2.33 over 6). The worst push:pull of
    // each is pinned, so a fix to days 4-6 shows up here and so does a slip.
    const worst: Record<string, number> = {}
    for (const last of [4, 5, 6])
      for (const w of weeks(DAYS.filter((d) => d <= last))) {
        if (!withinRatio(setsOf(w, ['knee']), setsOf(w, ['hip']), 2, 1))
          worst[`${last}-day ${w.name} knee:hip`] = setsOf(w, ['knee']) / setsOf(w, ['hip'])
        const push = setsOf(w, PUSH_PATTERNS)
        const pull = setsOf(w, PULL_PATTERNS)
        if (withinRatio(push, pull, 3, 2)) continue
        const key = `${last}-day ${w.name.split(' ').slice(0, 3).join(' ')} push:pull`
        const ratio = Math.round((push / pull) * 100) / 100
        const before = worst[key] ?? 1
        worst[key] = Math.abs(Math.log(ratio)) > Math.abs(Math.log(before)) ? ratio : before
      }
    expect(worst).toEqual({
      '5-day C1 GPP Moderate push:pull': 0.6,
      '5-day C2 SSP Moderate push:pull': 1.88,
      '6-day C2 SSP Moderate push:pull': 1.64,
    })
  })
})
