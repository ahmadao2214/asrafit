/**
 * The categories written for field positions (#499). `threeDayBalance.test.ts`
 * checks every category's week for balance; these check what makes the four
 * different from each other, and hold the week Greg approved.
 */
import { generateTemplate, PHASES, SKILL_LEVELS } from '../generateTemplates'
import type { FieldCategoryId } from '../fieldPositionPools'

const FIELD: FieldCategoryId[] = [1, 5, 6, 7]
type Phase = (typeof PHASES)[number]
type Level = (typeof SKILL_LEVELS)[number]

const dayOf = (category: FieldCategoryId, phase: Phase, level: Level, day: number) =>
  generateTemplate(category, phase, level, 1, day)
    .exercises.filter((e) => e.section === 'main' && e.notes !== 'Cooldown')
    .map((e) => e.exerciseSlug)

const weekOf = (category: FieldCategoryId, phase: Phase, level: Level) =>
  new Set([1, 2, 3].flatMap((day) => dayOf(category, phase, level, day)))

/** How much of the smaller week the other week has too, from 0 to 1. */
function shared(a: Set<string>, b: Set<string>): number {
  return [...a].filter((slug) => b.has(slug)).length / Math.min(a.size, b.size)
}

/** Every pair of categories at every level, for one phase. */
const overlaps = (phase: Phase) =>
  SKILL_LEVELS.flatMap((level) =>
    FIELD.flatMap((a, i) =>
      FIELD.slice(i + 1).map((b) => shared(weekOf(a, phase, level), weekOf(b, phase, level)))
    )
  )
const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length

describe('the field position workouts', () => {
  it('keep the Train week Greg approved on 2026-12-23', () => {
    const week = (id: FieldCategoryId) => [1, 2, 3].map((day) => dayOf(id, 'SPP', 'Moderate', day))
    expect({ Endurance: week(1), Speed: week(5), Defense: week(6), Keeper: week(7) }).toEqual({
      Endurance: [
        [
          'back_squat',
          'single_leg_rdl',
          'walking_lunge',
          'single_leg_hip_thrust',
          'side_plank_hip_dip',
          'plank_shoulder_taps',
        ],
        [
          'db_bench_press',
          'pull_up',
          'half_kneeling_press',
          'db_row',
          'pallof_press_march',
          'plank_shoulder_taps',
        ],
        ['box_jump', 'skater_jump', 'shuttle_sprint', 'bear_crawl', 'rower', 'ski_erg'],
      ],
      Speed: [
        [
          'back_squat',
          'band_assisted_nordic_curl',
          'deficit_reverse_lunge',
          'single_leg_hip_thrust',
          'pallof_press_march',
          'hanging_leg_raise',
        ],
        [
          'db_bench_press',
          'pull_up',
          'landmine_press',
          'db_row',
          'med_ball_rotational_throw',
          'hanging_leg_raise',
        ],
        [
          'broad_jump',
          'deceleration_skater_jump',
          'split_squat_jump',
          'sprint',
          'sled_push',
          'air_bike',
        ],
      ],
      Defense: [
        [
          'back_squat',
          'trap_bar_deadlift',
          'lateral_step_up',
          'hip_thrust',
          'suitcase_carry',
          'side_plank_hip_dip',
        ],
        [
          'db_bench_press',
          'pull_up',
          'push_press',
          'db_row',
          'farmers_carry',
          'side_plank_hip_dip',
        ],
        [
          'box_jump',
          'deceleration_skater_jump',
          'med_ball_slam',
          'shuttle_sprint',
          'sled_push',
          'rower',
        ],
      ],
      Keeper: [
        [
          'back_squat',
          'single_leg_rdl',
          'cossack_squat',
          'single_leg_hip_thrust',
          'pallof_press_march',
          'side_plank_hip_dip',
        ],
        [
          'db_bench_press',
          'pull_up',
          'db_shoulder_press',
          'db_row',
          'face_pull',
          'pallof_press_march',
        ],
        [
          'box_jump',
          'deceleration_skater_jump',
          'med_ball_overhead_pass',
          'sprint',
          'air_bike',
          'ski_erg',
        ],
      ],
    })
  })

  it('share more in Build than in Train and Sharpen, where they share under half', () => {
    expect(mean(overlaps('GPP'))).toBeGreaterThan(0.5)
    expect(mean(overlaps('SPP'))).toBeLessThan(0.5)
    expect(mean(overlaps('SSP'))).toBeLessThan(0.5)
  })

  it('never give two categories the same leg day or power day', () => {
    const same: string[] = []
    for (const phase of PHASES)
      for (const level of SKILL_LEVELS)
        for (const day of [1, 3]) {
          const days = FIELD.map((id) => dayOf(id, phase, level, day).sort().join())
          if (new Set(days).size < days.length) same.push(`${phase} ${level} day ${day}`)
        }
    expect(same).toEqual([])
  })
})
