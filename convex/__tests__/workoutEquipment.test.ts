import type { Doc, Id } from '../_generated/dataModel'
import { dosedRows, sessionDosedRows } from '../doses'
import { TEST_SWAPS } from '../equipmentCatalog'
import { CURRENT_DOSE_VERSION } from '../intensityScaling'
import { EXERCISES } from '../seedData'
import { equipmentNeeds, type WorkoutEquipment } from '../workoutEquipment'

const profile = {
  categoryId: 2,
  phase: 'GPP' as const,
  ageGroup: '18-35' as const,
  yearsOfExperience: 1,
  doseVersion: CURRENT_DOSE_VERSION,
  templateWeek: 2,
}
const id = (slug: string) => slug as Id<'exercises'>
const exercises = new Map<string, Doc<'exercises'>>(
  EXERCISES.map((e) => [e.slug, { ...e, _id: id(e.slug), _creationTime: 0 }])
)
const template = {
  skillLevel: 'Moderate' as const,
  exercises: ['tall_kneeling_pallof_hold', 'back_squat', 'bench_press'].map((slug, index) => ({
    exerciseId: id(slug),
    orderIndex: index,
    section: index === 0 ? ('warmup' as const) : ('main' as const),
    sets: index === 0 ? 1 : 3,
    reps: index === 0 ? '20s' : '6',
    restSeconds: 30,
  })),
}
const home: WorkoutEquipment = {
  setup: { mode: 'home', gear: [] },
  swaps: TEST_SWAPS,
  restored: new Set(),
}
const maxes = { bench_press: 200, back_squat: 300 }

describe('equipment and the training prescription', () => {
  it('selects before dosing and keeps separate warm-up and lift snapshots on resume', () => {
    const preview = dosedRows(template, exercises, profile, maxes, home)
    expect(preview.map((row) => row.exerciseId)).toEqual([
      'bear_crawl_hold',
      'bodyweight_squat',
      'push_up',
    ])
    expect(preview[0].scaledReps).toBe('20s')
    expect(preview[2].equipmentChange?.sourceName).toBe('Bench Press')
    expect(preview[2].targetWeight).toBeUndefined()
    const saved = preview.map((row, i) => ({
      sourceId: template.exercises[i].exerciseId,
      exerciseId: row.exerciseId,
    }))
    const resumed = sessionDosedRows(
      {
        scalingSnapshot: {
          ...profile,
          warmupPrescriptions: saved.slice(0, 1),
          prescriptions: saved.slice(1),
        },
      },
      template.exercises,
      exercises,
      { push_up: 400 }
    )
    expect(resumed.map((row) => row.exerciseId)).toEqual(preview.map((row) => row.exerciseId))
    expect(resumed[0].scaledReps).toBe('20s')
    expect(resumed[2]).not.toHaveProperty('targetWeight', expect.any(Number))
  })
  it('reads an optional-load lunge as Bodyweight from preview through resume, unless there are dumbbells', () => {
    const lunge = {
      skillLevel: 'Moderate' as const,
      exercises: [{ ...template.exercises[1], exerciseId: id('reverse_lunge') }],
    }
    const session = (gear: string[]) => ({
      equipmentSetup: { mode: 'home' as const, gear },
      scalingSnapshot: {
        ...profile,
        prescriptions: [{ sourceId: id('reverse_lunge'), exerciseId: id('reverse_lunge') }],
      },
    })
    const label = (rows: { isBodyweight?: boolean }[]) => rows[0].isBodyweight
    expect(label(dosedRows(lunge, exercises, profile, {}, home))).toBe(true)
    expect(label(sessionDosedRows(session([]), lunge.exercises, exercises))).toBe(true)
    const dumbbells = { ...home, setup: { mode: 'home' as const, gear: ['dumbbell'] } }
    expect(label(dosedRows(lunge, exercises, profile, {}, dumbbells))).toBe(false)
    expect(label(sessionDosedRows(session(['dumbbell']), lunge.exercises, exercises))).toBe(false)
    expect(label(dosedRows(lunge, exercises, profile, {}))).toBe(false)
  })
  it('can restore one original without changing the rest, or revert to Gym', () => {
    const restored = dosedRows(template, exercises, profile, maxes, {
      ...home,
      restored: new Set([2]),
    })
    expect(restored.map((row) => row.exerciseId)).toEqual([
      'bear_crawl_hold',
      'bodyweight_squat',
      'bench_press',
    ])
    expect(restored[2].targetWeight).toBeGreaterThan(0)
    expect(restored[2].equipmentChange?.restored).toBe(true)
    expect(
      dosedRows(template, exercises, profile, maxes, { ...home, setup: { mode: 'gym', gear: [] } })
    ).toEqual(dosedRows(template, exercises, profile, maxes))
  })
  it('keeps the gap explicit when an alternative is in use or restricted', () => {
    const rows = dosedRows(template, exercises, profile, maxes, {
      ...home,
      swaps: {
        back_squat: ['depth_jump'],
        bench_press: ['back_squat'],
      },
    })
    expect(rows[1].equipmentChange?.replacementName).toBeUndefined()
    expect(rows[1].exerciseId).toBe('back_squat')
    expect(rows[2].exerciseId).toBe('bench_press')
  })
})

describe('equipmentNeeds', () => {
  it('names what a lift needs beyond bodyweight, with alternatives as one entry', () => {
    expect(equipmentNeeds({ slug: 'goblet_squat', equipment: ['dumbbell', 'kettlebell'] })).toEqual(
      ['dumbbells or kettlebell']
    )
    expect(equipmentNeeds({ slug: 'bodyweight_squat', equipment: ['bodyweight'] })).toEqual([])
    expect(equipmentNeeds(null)).toEqual([])
  })
})
