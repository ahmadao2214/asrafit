/**
 * Weeks 1-4 of a block differ in sets the way their names promise (intro,
 * build, peak, deload), and the deload cuts sets only (#275). These run over
 * every main exercise of every generated plan, for every age group and
 * training age.
 */
import { generateTemplate, PHASES, SKILL_LEVELS, WEEKS, DAYS } from '../generateTemplates'
import { EXERCISES } from '../seedData'
import {
  CURRENT_DOSE_VERSION,
  prescribeTemplateExercise,
  type AgeGroup,
  type CategoryId,
  type DoseProfile,
  type PrescribedFields,
} from '../intensityScaling'
import {
  WEEK_VOLUME_MULTIPLIERS,
  generateWeekMapping,
  getWeekVolumeMultiplier,
  weekSets,
} from '../weekMapping'
import { occurrenceSlot, programLayout, slotKey, type LayoutSlot } from '../blockCompletion'

const BY_SLUG = new Map(EXERCISES.map((e) => [e.slug, e]))
const CATEGORIES: CategoryId[] = [1, 2, 3, 4, 5, 6, 7]
const AGES: AgeGroup[] = ['14-17', '18-35', '36+']
/** 0, half a year and one year are novices (one year included). */
const YEARS = [0, 0.5, 1, 2, 3, 8]

const profileFor = (
  categoryId: CategoryId,
  phase: string,
  ageGroup: AgeGroup,
  yearsOfExperience: number,
  templateWeek?: number
): DoseProfile => ({
  categoryId,
  phase,
  ageGroup,
  yearsOfExperience,
  doseVersion: CURRENT_DOSE_VERSION,
  templateWeek,
})

type Row = ReturnType<typeof generateTemplate>['exercises'][number]

const prescribe = (row: Row, profile: DoseProfile, oneRepMax?: number) =>
  prescribeTemplateExercise({ row, exercise: BY_SLUG.get(row.exerciseSlug), profile, oneRepMax })

/** Every field the athlete sees except sets. */
const notSets = ({ scaledSets: _sets, ...rest }: PrescribedFields) => rest

describe('weekSets: the rounding', () => {
  it('follows the table Greg is asked to approve', () => {
    const table = [1, 2, 3, 4, 5, 6].map((peak) => [1, 2, 3, 4].map((w) => weekSets(peak, w)))
    expect(table).toEqual([
      [1, 1, 1, 1],
      [1, 2, 2, 1],
      [2, 3, 3, 2],
      [3, 3, 4, 2],
      [4, 4, 5, 3],
      [4, 5, 6, 4],
    ])
  })

  it('keeps the full sets without a week, and never goes below 1 or above the peak', () => {
    for (let peak = 1; peak <= 12; peak++) {
      expect(weekSets(peak)).toBe(peak)
      expect(weekSets(peak, 3)).toBe(peak)
      for (const week of WEEKS) {
        const sets = weekSets(peak, week)
        expect(sets >= 1 && sets <= peak).toBe(true)
      }
      if (peak >= 2) expect(weekSets(peak, 4)).toBeLessThan(peak)
    }
  })

  it('is the table the template generator uses', () => {
    expect(WEEK_VOLUME_MULTIPLIERS).toEqual({ 1: 0.7, 2: 0.85, 3: 1.0, 4: 0.6 })
    expect(WEEKS.map(getWeekVolumeMultiplier)).toEqual([0.7, 0.85, 1.0, 0.6])
  })
})

describe('every main exercise of every plan, week by week', () => {
  it('changes sets only: week 4 below week 3 from 2 sets up, no week above week 3', () => {
    const problems: string[] = []
    let checked = 0
    for (const category of CATEGORIES)
      for (const phase of PHASES)
        for (const skill of SKILL_LEVELS)
          for (const day of DAYS) {
            const rows = generateTemplate(category, phase, skill, 3, day).exercises
            for (const row of rows) {
              if (row.section === 'warmup') continue
              for (const age of AGES)
                for (const years of YEARS) {
                  const byWeek = WEEKS.map((w) =>
                    prescribe(row, profileFor(category, phase, age, years, w), 100)
                  )
                  const peak = byWeek[2].scaledSets
                  const label = `C${category} ${phase} ${skill} D${day} ${age} ${years}y ${row.exerciseSlug}`
                  checked++
                  if (peak >= 2 && byWeek[3].scaledSets >= peak)
                    problems.push(`${label}: no deload`)
                  for (const dose of byWeek) {
                    if (dose.scaledSets < 1 || dose.scaledSets > peak)
                      problems.push(`${label}: ${dose.scaledSets} sets vs peak ${peak}`)
                    expect({ label, fields: notSets(dose) }).toEqual({
                      label,
                      fields: notSets(byWeek[2]),
                    })
                  }
                }
            }
          }
    expect(checked).toBeGreaterThan(10_000)
    expect(problems).toEqual([])
  })

  it('gives every persona lighter weeks 1 and 4 than week 3, and week 4 under 75% of it', () => {
    const flat: string[] = []
    for (const category of CATEGORIES)
      for (const phase of PHASES)
        for (const skill of SKILL_LEVELS)
          for (const age of AGES)
            for (const years of YEARS) {
              // A 5-day week, each week's own templates, as the calendar picks them
              const total = WEEKS.map((week) =>
                DAYS.slice(0, 5)
                  .flatMap((day) => generateTemplate(category, phase, skill, week, day).exercises)
                  .filter((row) => row.section !== 'warmup')
                  .reduce(
                    (sum, row) =>
                      sum +
                      prescribe(row, profileFor(category, phase, age, years, week)).scaledSets,
                    0
                  )
              )
              const [w1, w2, w3, w4] = total
              if (!(w1 < w3 && w2 <= w3 && w4 < 0.75 * w3))
                flat.push(`C${category} ${phase} ${skill} ${age} ${years}y: ${total.join('/')}`)
            }
    expect(flat).toEqual([])
  })

  it('leaves warm-ups at their template values in every week', () => {
    const rows = generateTemplate(2, 'GPP', 'Novice', 3, 1).exercises.filter(
      (row) => row.section === 'warmup'
    )
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows)
      for (const week of WEEKS) {
        const dose = prescribe(row, profileFor(2, 'GPP', '18-35', 3, week))
        expect(dose).toMatchObject({ scaledSets: row.sets, scaledReps: row.reps })
      }
  })

  it('treats one year as a novice and 36+ as 18-35 in every week', () => {
    const rows = generateTemplate(2, 'SPP', 'Moderate', 3, 1).exercises.filter(
      (row) => row.section !== 'warmup'
    )
    for (const row of rows)
      for (const week of WEEKS) {
        const novice = prescribe(row, profileFor(2, 'SPP', '18-35', 0, week), 100)
        expect(prescribe(row, profileFor(2, 'SPP', '18-35', 1, week), 100)).toEqual(novice)
        expect(prescribe(row, profileFor(2, 'SPP', '36+', 1, week), 100)).toEqual(novice)
        const trained = prescribe(row, profileFor(2, 'SPP', '18-35', 3, week), 100)
        expect(prescribe(row, profileFor(2, 'SPP', '36+', 3, week), 100)).toEqual(trained)
      }
  })

  it('goblet squat (#275): novice 2/3/3/2 x 12, 2–5 years x 13, 6+ x 14, rest and effort fixed', () => {
    const row = { sets: 3, reps: '10', restSeconds: 60, section: 'main' }
    const goblet = BY_SLUG.get('goblet_squat')
    const weeks = (years: number, age: AgeGroup = '18-35') =>
      WEEKS.map((w) => {
        const dose = prescribeTemplateExercise({
          row,
          exercise: goblet,
          profile: profileFor(1, 'GPP', age, years, w),
        })
        return `${dose.scaledSets}x${dose.scaledReps} ${dose.scaledRestSeconds}s RPE ${dose.rpeTarget?.min}-${dose.rpeTarget?.max}`
      })
    expect(weeks(0)).toEqual([
      '2x12 30s RPE 6-7',
      '3x12 30s RPE 6-7',
      '3x12 30s RPE 6-7',
      '2x12 30s RPE 6-7',
    ])
    expect(weeks(1, '36+')).toEqual(weeks(0))
    expect(weeks(2)).toEqual(weeks(5))
    expect(weeks(6)).toEqual(weeks(5).map((dose) => dose.replace('x13', 'x14')))
    expect(weeks(2)).toEqual([
      '4x13 30s RPE 6-7',
      '5x13 30s RPE 6-7',
      '6x13 30s RPE 6-7',
      '4x13 30s RPE 6-7',
    ])
  })

  it('keeps the version 1 dose of an old session whatever the week', () => {
    const row = generateTemplate(2, 'GPP', 'Moderate', 3, 1).exercises.find(
      (r) => r.section !== 'warmup'
    )!
    const v1 = { categoryId: 2, phase: 'GPP', ageGroup: '18-35', yearsOfExperience: 3 }
    const before = prescribe(row, v1)
    for (const week of WEEKS) expect(prescribe(row, { ...v1, templateWeek: week })).toEqual(before)
  })
})

describe('the week of a scheduled occurrence', () => {
  const templates = WEEKS.flatMap((week) =>
    [1, 2].map((day) => ({ _id: `W${week}D${day}`, phase: 'GPP', week, day }))
  )
  const position = { currentPhase: 'GPP', currentWeek: 1 }
  const gpp = (layout: LayoutSlot[]) => layout.filter((s) => s.phase === 'GPP')

  it('runs 1,2,2,2,3,3,3,4 in an 8-week phase and ends every shortened phase on a deload', () => {
    expect(generateWeekMapping(8)).toEqual([1, 2, 2, 2, 3, 3, 3, 4])
    expect(generateWeekMapping(2)).toEqual([1, 4])
    expect(generateWeekMapping(3)).toEqual([1, 2, 4])
    for (let weeks = 2; weeks <= 8; weeks++) {
      const mapping = generateWeekMapping(weeks)
      expect(mapping[mapping.length - 1]).toBe(4)
      // Weeks never get lighter before the deload
      expect(mapping.slice(0, -1)).toEqual(mapping.slice(0, -1).sort())
    }
  })

  it('is the first slot not done: a repeated workout moves on as it is done', () => {
    const layout = programLayout(templates, [], { weeksPerPhase: 8 })
    expect(occurrenceSlot(layout, new Map(), 'W2D1', position, false)).toMatchObject({ week: 2 })
    const done = new Map([[slotKey({ phase: 'GPP', week: 2, day: 1 }), 's1']])
    expect(occurrenceSlot(layout, done, 'W2D1', position, false)).toMatchObject({ week: 3 })
  })

  it('follows a workout moved into another week', () => {
    // The week-4 (deload) workout swapped with week 5's peak workout
    const overrides = [
      { phase: 'GPP', week: 5, day: 1, templateId: 'W4D1' },
      { phase: 'GPP', week: 8, day: 1, templateId: 'W3D1' },
    ]
    const layout = gpp(programLayout(templates, overrides, { weeksPerPhase: 8 }))
    expect(occurrenceSlot(layout, new Map(), 'W4D1', position, false)).toMatchObject({ week: 5 })
    expect(occurrenceSlot(layout, new Map(), 'W3D1', position, false)).toMatchObject({ week: 6 })
  })

  it('takes the latest slot due for a Redo, and nothing for a workout no slot holds', () => {
    const layout = gpp(programLayout(templates, [], { weeksPerPhase: 8 }))
    const done = new Map(
      layout.filter((s) => s.templateId === 'W2D1').map((s) => [slotKey(s), 'done'])
    )
    expect(
      occurrenceSlot(layout, done, 'W2D1', { currentPhase: 'GPP', currentWeek: 3 }, true)
    ).toMatchObject({ week: 3 })
    expect(occurrenceSlot(layout, done, 'other', position, false)).toBeUndefined()
  })
})
