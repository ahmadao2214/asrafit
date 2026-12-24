import type { Doc, Id } from '../_generated/dataModel'
import { dosedRows } from '../doses'
import { HOME_SWAPS } from '../equipmentCatalog'
import { DAYS, generateTemplate, PHASES, SKILL_LEVELS, WEEKS } from '../generateTemplates'
import { CURRENT_DOSE_VERSION } from '../intensityScaling'
import { EXERCISES } from '../seedData'
import type { WorkoutEquipment } from '../workoutEquipment'
import { HOME_GEAR } from '../../lib/trainingEquipment'

const id = (slug: string) => slug as Id<'exercises'>
const exercises = new Map<string, Doc<'exercises'>>(
  EXERCISES.map((e) => [e.slug, { ...e, _id: id(e.slug), _creationTime: 0 }])
)
const bare: WorkoutEquipment = {
  setup: { mode: 'home', gear: [] },
  swaps: HOME_SWAPS,
  restored: new Set(),
}

/** Every generated workout, as young and adult athletes of three training ages get it. */
function sweep(equipment: WorkoutEquipment) {
  const gaps = new Set<string>()
  let gapRows = 0
  let replaced = 0
  for (const yearsOfExperience of [0, 1, 6]) {
    for (const ageGroup of ['14-17', '18-35'] as const) {
      for (const categoryId of [1, 2, 3, 4, 5, 6, 7] as const) {
        for (const phase of PHASES) {
          for (const skillLevel of SKILL_LEVELS) {
            for (const templateWeek of WEEKS) {
              for (const day of DAYS) {
                const generated = generateTemplate(categoryId, phase, skillLevel, templateWeek, day)
                const template = {
                  skillLevel,
                  exercises: generated.exercises.map((row) => ({
                    ...row,
                    exerciseId: id(row.exerciseSlug),
                  })),
                }
                const profile = {
                  categoryId,
                  phase,
                  ageGroup,
                  yearsOfExperience,
                  doseVersion: CURRENT_DOSE_VERSION,
                  templateWeek,
                }
                for (const row of dosedRows(template, exercises, profile, {}, equipment)) {
                  const change = row.equipmentChange
                  if (!change) continue
                  if (change.replacementName) {
                    replaced++
                    // A replacement never carries the barbell lift's load
                    if (row.targetWeight !== undefined) gaps.add(`${row.exerciseId} has a load`)
                  } else {
                    gapRows++
                    gaps.add(change.sourceSlug)
                  }
                }
              }
            }
          }
        }
      }
    }
  }
  return { gaps: [...gaps].sort(), gapRows, replaced }
}

describe('Home with nothing checked, across every generated workout', () => {
  it('replaces every gear-dependent row except a third pull in one workout', () => {
    const { gaps, gapRows, replaced } = sweep(bare)
    // The seed has two no-gear stand-ins for a pull. A workout with three pulls
    // leaves the third visible with its missing gear and a Skip. Keeper has a third
    // pull on every upper body day: Face Pull (#499).
    expect(gaps).toEqual(['assisted_pull_up', 'db_row', 'face_pull', 'weighted_pull_up'])
    expect(gapRows / (gapRows + replaced)).toBeLessThan(0.012)
  })

  it('leaves nothing unreplaced when the athlete has every Home option', () => {
    const all = { ...bare, setup: { mode: 'home' as const, gear: [...HOME_GEAR] } }
    expect(sweep(all).gaps).toEqual([])
  })
})
