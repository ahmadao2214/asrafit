import type { Doc, Id } from '../_generated/dataModel'
import { dosedRows } from '../doses'
import { HOME_SWAPS, missingGear } from '../equipmentCatalog'
import { DAYS, generateTemplate, PHASES, SKILL_LEVELS, WEEKS } from '../generateTemplates'
import {
  CONDITIONING_NOTE,
  countsLiftedReps,
  CURRENT_DOSE_VERSION,
  getDoseKind,
  prescribeTemplateExercise,
} from '../intensityScaling'
import { ALL_VALID_TAGS, EQUIPMENT_GLOSSARY, EXERCISES } from '../seedData'
import { weekSets } from '../weekMapping'
import { BODYWEIGHT_SETUP, GYM_SETUP, HOME_GEAR } from '../../lib/trainingEquipment'
import { exerciseDetailData, setEditData } from '../../lib/workoutScreens'

const machines = ['air_bike', 'rower', 'ski_erg']
// Endurance crawls before it rows, Speed and Defense push the sled (#499)
const gymOnly = [...machines, 'sled_push']
const conditioning = [...gymOnly, 'bear_crawl']
const exercises = new Map<string, Doc<'exercises'>>(
  EXERCISES.map((e) => [e.slug, { ...e, _id: e.slug as Id<'exercises'>, _creationTime: 0 }])
)
const setups = [
  GYM_SETUP,
  BODYWEIGHT_SETUP,
  { mode: 'home' as const, gear: ['dumbbell', 'band', 'box'] },
  { mode: 'home' as const, gear: [...HOME_GEAR] },
]

function* templates(day = 3) {
  for (const category of [1, 2, 3, 4, 5, 6, 7] as const)
    for (const phase of PHASES)
      for (const level of SKILL_LEVELS)
        for (const week of WEEKS) yield generateTemplate(category, phase, level, week, day)
}

describe('Power & Conditioning', () => {
  it('uses only real machines, progressions and no-gear timed alternatives', () => {
    for (const slug of machines) {
      const machine = exercises.get(slug)!
      expect(machine.equipment).toEqual([slug])
      expect(EQUIPMENT_GLOSSARY).toContain(slug)
      expect(machine.tags.filter((tag) => !ALL_VALID_TAGS.includes(tag))).toEqual([])
      expect(machine.tags).toContain('conditioning')
      for (const link of [machine.progressions?.easier, machine.progressions?.harder]) {
        expect(getDoseKind(exercises.get(link!)!)).toBe('conditioning')
      }
      for (const target of HOME_SWAPS[slug]) {
        expect(missingGear(exercises.get(target)!, BODYWEIGHT_SETUP)).toEqual([])
      }
      for (const name of [slug, ...HOME_SWAPS[slug]]) {
        const exercise = exercises.get(name)!
        expect(countsLiftedReps(exercise)).toBe(false)
        expect(exercise.instructions).toMatch(/seconds.*RPE.*phrase/)
      }
    }
  })

  it('schedules one ordered block on day 3 only, across every template', () => {
    const scheduled = new Set<string>()
    for (const day of DAYS) {
      for (const template of templates(day)) {
        const rows = template.exercises.filter((row) => row.section === 'main')
        const block = rows.filter((row) => row.notes === CONDITIONING_NOTE)
        if (day !== 3) {
          expect(block).toEqual([])
          continue
        }
        const crawlsFirst = block[0].exerciseSlug === 'bear_crawl'
        expect(block).toHaveLength(template.skillLevel === 'Novice' ? 1 : crawlsFirst ? 3 : 2)
        expect(rows.slice(-block.length - 1, -1)).toEqual(block)
        expect(rows.at(-1)?.notes).toBe('Cooldown')
        for (const row of block) scheduled.add(row.exerciseSlug)
      }
    }
    expect([...scheduled].sort()).toEqual([...conditioning].sort())
  })

  it('keeps 3–5 power movements first and preserves interval doses after selection and swaps', () => {
    const failures: string[] = []
    for (const template of templates()) {
      const { phase, week, skillLevel, gppCategoryId: categoryId } = template
      const dbTemplate = {
        skillLevel,
        exercises: template.exercises.map(({ exerciseSlug, ...row }) => ({
          ...row,
          exerciseId: exercises.get(exerciseSlug)!._id,
        })),
      }
      for (const [ageGroup, yearsOfExperience] of [
        ['14-17', 0],
        ['18-35', 1],
        ['18-35', 3],
        ['36+', 6],
      ] as const) {
        const profile = {
          categoryId,
          phase,
          skillLevel,
          ageGroup,
          yearsOfExperience,
          templateWeek: week,
          doseVersion: CURRENT_DOSE_VERSION,
        }
        const cap = ageGroup === '14-17' && phase === 'GPP' ? 2 : yearsOfExperience <= 1 ? 3 : 4
        const seconds = { GPP: 30, SPP: 20, SSP: 15 }[phase]
        for (const setup of setups) {
          const label = `C${categoryId} ${phase} ${skillLevel} W${week} ${yearsOfExperience}y ${setup.mode} ${setup.gear}`
          const rows = dosedRows(
            dbTemplate,
            exercises,
            profile,
            {},
            { setup, swaps: HOME_SWAPS, restored: new Set() }
          ).filter((row) => row.section === 'main' && row.notes !== 'Cooldown')
          const split = rows.findIndex((row) => row.notes === CONDITIONING_NOTE)
          if (
            split < 3 ||
            split > 5 ||
            new Set(rows.map((row) => row.exerciseId)).size !== rows.length
          )
            failures.push(`${label}: count or duplicate`)
          for (const [index, row] of rows.entries()) {
            const exercise = row.exercise!
            const kind = getDoseKind(exercise)
            if (missingGear(exercise, setup).length || !exercise.instructions?.trim())
              failures.push(`${label}: missing equipment or instructions for ${exercise.slug}`)
            if (index < split) {
              if (!['explosive', 'sprint'].includes(kind) || row.scaledRestSeconds < 120)
                failures.push(
                  `${label}: ${exercise.slug} is ${kind}, ${row.scaledRestSeconds}s rest`
                )
              continue
            }
            if (
              kind !== 'conditioning' ||
              (setup.mode === 'gym'
                ? !conditioning.includes(exercise.slug)
                : gymOnly.includes(exercise.slug)) ||
              row.scaledSets !== weekSets(cap, week) ||
              row.scaledReps !== `${seconds}s` ||
              row.scaledRestSeconds !== row.restSeconds ||
              row.scaledRestSeconds < 60 ||
              !row.rpeTarget ||
              row.rpeTarget.min < 6 ||
              row.rpeTarget.max > (yearsOfExperience <= 1 ? 7 : 8) ||
              row.targetWeight ||
              row.percentOf1RM ||
              row.tempo
            )
              failures.push(`${label}: ${exercise.slug} ${row.scaledSets} x ${row.scaledReps}`)
          }
        }
      }
    }
    expect(failures).toEqual([])
  })

  it('shows work seconds, effort and rest in the existing exercise detail and set editor', () => {
    for (const slug of [...machines, 'high_knees', 'mountain_climbers']) {
      const exercise = exercises.get(slug)!
      const row = {
        exerciseId: exercise._id,
        sets: 2,
        reps: '15s',
        restSeconds: 120,
        notes: CONDITIONING_NOTE,
      }
      const profile = {
        categoryId: 2,
        phase: 'SSP',
        ageGroup: '18-35',
        yearsOfExperience: 3,
        doseVersion: CURRENT_DOSE_VERSION,
      }
      const shown = { ...row, exercise, ...prescribeTemplateExercise({ row, exercise, profile }) }
      const detail = exerciseDetailData({
        exercise: shown,
        workoutName: 'Power & Conditioning',
        primaryLabel: null,
      })
      expect(detail.terms.map((term) => term.text)).toEqual(['RPE 7–8', 'Rest 2:00'])
      expect(detail.cues.join(' ')).toContain('few words')
      expect(setEditData({ exercise: shown, sets: [], setIndex: 0 })).toMatchObject({
        countLabel: 'seconds',
        reps: 15,
        usesConditioningRpe: true,
      })
      if (slug === 'mountain_climbers') {
        const otherDay = prescribeTemplateExercise({
          row: { ...row, notes: undefined },
          exercise,
          profile,
        })
        expect(otherDay.scaledReps).toBe('30s')
      }
    }
  })
})
