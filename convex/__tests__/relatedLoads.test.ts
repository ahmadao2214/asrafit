/** The rules behind a suggested weight (docs/RELATED_LIFT_WEIGHTS.md). */
import {
  BARBELL_FLOOR,
  CORE_LIFTS,
  DUMBBELL_CEILING,
  LIGHTER_START,
  RELATED_LIFTS,
  carriedWeight,
  convertLoad,
  estimateLoad,
  keepsPlan,
  loadFloor,
  raiseLimit,
  rescaleLoad,
  shareOfMax,
  weightIsEachHand,
  type LoadDose,
} from '../relatedLoads'
import { EXERCISES } from '../seedData'
import { getExerciseDose, type AgeGroup, type CategoryId, type Phase } from '../intensityScaling'

const BY_SLUG = new Map<string, (typeof EXERCISES)[number]>(EXERCISES.map((e) => [e.slug, e]))
const SIX: LoadDose = { reps: '6', rpe: { min: 7, max: 8 } }
const TEN: LoadDose = { reps: '10', rpe: { min: 6, max: 7 } }
const adult = { ageGroup: '18-35', yearsOfExperience: 3 }

const estimate = (slug: string, parentMax: number, extra = {}) =>
  estimateLoad({ slug, parentMax, dose: SIX, ...adult, ...extra })

describe('the ratio table', () => {
  it('names real loaded exercises, each under a lift with a max, and never a main lift', () => {
    const wrong = Object.entries(RELATED_LIFTS).filter(([slug, lift]) => {
      const equipment: readonly string[] = BY_SLUG.get(slug)?.equipment ?? []
      const needs = lift.gear === 'barbell' ? 'barbell' : 'dumbbell'
      return (
        !equipment.includes(needs) ||
        !CORE_LIFTS.includes(lift.parent) ||
        CORE_LIFTS.some((core) => core === slug)
      )
    })
    expect(wrong).toEqual([])
  })

  it('writes a dumbbell ratio for one dumbbell, so two never add up to more than the max', () => {
    const wrong = Object.entries(RELATED_LIFTS).filter(
      ([, lift]) => lift.ratio <= 0 || lift.ratio * (lift.gear === 'pair' ? 2 : 1) > 1
    )
    expect(wrong).toEqual([])
  })
})

describe('shareOfMax', () => {
  it('uses the share the plan sets, whatever the reps', () => {
    expect(shareOfMax({ ...SIX, percent: 65 })).toBe(0.65)
  })

  it('works it out from the reps and the easier end of the effort', () => {
    // 6 reps with 3 left is a weight for 9: 1 / (1 + 9/30)
    expect(shareOfMax(SIX)).toBeCloseTo(0.769, 3)
    expect(shareOfMax({ reps: '8 each side', rpe: { min: 7, max: 8 } })).toBeCloseTo(0.732, 3)
    // 16 steps is 8 a leg
    expect(shareOfMax({ reps: '16 steps', rpe: { min: 7, max: 8 } })).toBeCloseTo(0.732, 3)
  })

  it('has none for a hold, a distance or a dose with no effort', () => {
    expect(
      [{ ...SIX, reps: '30s' }, { ...SIX, reps: '20 m' }, { reps: '6' }].map(shareOfMax)
    ).toEqual([null, null, null])
  })
})

describe('estimateLoad', () => {
  it('answers the first example: a 180 lb bench is about 60 lb a hand for 3 × 6 at RPE 7–8', () => {
    expect(estimate('db_bench_press', 180)).toBe(60)
  })

  it('starts one step lighter in the first year, at 14–17 and one-sided, never twice', () => {
    // A heavy lift, so the 5 lb rounding can't hide a second step
    const full = estimate('front_squat', 1000)!
    const lighter = Math.floor((full * LIGHTER_START) / 5) * 5
    const near = (value: number | null) => Math.abs(value! - lighter) <= 5
    expect(near(estimate('front_squat', 1000, { yearsOfExperience: 1 }))).toBe(true)
    expect(near(estimate('front_squat', 1000, { ageGroup: '14-17' }))).toBe(true)
    expect(near(estimate('front_squat', 1000, { ageGroup: '14-17', yearsOfExperience: 0 }))).toBe(
      true
    )
    const oneSided = estimate('bulgarian_split_squat', 400)
    expect(estimate('bulgarian_split_squat', 400, { ageGroup: '14-17' })).toBe(oneSided)
  })

  it('rounds down to 5 lb', () => {
    const wrong = Object.keys(RELATED_LIFTS).flatMap((slug) =>
      [95, 137.5, 212, 305].flatMap((max) => {
        const weight = estimate(slug, max)
        return weight !== null && weight % 5 !== 0 ? [[slug, max, weight]] : []
      })
    )
    expect(wrong).toEqual([])
  })

  it('gives none below an empty bar, and never more than the heaviest dumbbell', () => {
    expect(estimate('front_squat', 60)).toBeNull()
    expect(estimate('front_squat', 100)).toBeGreaterThanOrEqual(BARBELL_FLOOR)
    expect(estimate('lateral_step_up', 20)).toBeNull()
    expect(estimate('db_bench_press', 600)).toBe(DUMBBELL_CEILING)
  })

  it('gives none for a lift outside the three families', () => {
    expect(
      ['back_squat', 'pull_up', 'overhead_press', 'kettlebell_swing'].map((slug) =>
        estimate(slug, 300)
      )
    ).toEqual([null, null, null, null])
  })

  it('halves a bar lift done with dumbbells, a dumbbell in each hand', () => {
    const bar = estimate('romanian_deadlift', 400)!
    const hand = estimate('romanian_deadlift', 400, { noBarbell: true })!
    expect(Math.abs(hand - bar / 2)).toBeLessThanOrEqual(5)
    expect(weightIsEachHand('romanian_deadlift')).toBe(false)
    expect(weightIsEachHand('romanian_deadlift', true)).toBe(true)
    // One dumbbell held in both hands, or in one, is no "each hand"
    expect(['goblet_squat', 'sa_db_bench_press'].map((slug) => weightIsEachHand(slug))).toEqual([
      false,
      false,
    ])
  })
})

describe('carriedWeight', () => {
  const set = (weight: number | undefined, repsCompleted?: number, extra = {}) => ({
    weight,
    repsCompleted,
    completed: true,
    skipped: false,
    ...extra,
  })

  it('takes the heaviest weight where every set got its reps', () => {
    expect(carriedWeight([set(50, 8), set(55, 8), set(60, 5)], '8')).toBe(55)
    // One short set at a weight rules that weight out
    expect(carriedWeight([set(50, 8), set(55, 8), set(55, 6)], '8')).toBe(50)
  })

  it('drops 5 lb under the lightest weight tried when none got its reps', () => {
    expect(carriedWeight([set(60, 4), set(55, 6)], '8')).toBe(50)
    expect(carriedWeight([set(5, 3)], '8')).toBe(0)
  })

  it('counts 5 lb under a miss above a weight fitted to what they own, if that is more', () => {
    const carried = (...sets: ReturnType<typeof set>[]) => [
      carriedWeight(sets, '8'),
      carriedWeight(sets, '8', 5, { shown: 25, planned: 55 }),
    ]
    expect(carried(set(25, 8), set(45, 7))).toEqual([25, 40])
    expect(carried(set(25, 8), set(30, 7))).toEqual([25, 25])
    expect(carried(set(25, 8), set(45, 7), set(60, 2))).toEqual([25, 40])
    // Never over the plan, unless they completed more
    expect(carried(set(25, 8), set(100, 1))).toEqual([25, 55])
    expect(carried(set(60, 8), set(100, 1))).toEqual([60, 60])
    // Not when the weight shown was missed, and never under what they completed
    expect(carried(set(20, 8), set(25, 7), set(45, 7))).toEqual([20, 20])
    expect(carried(set(50, 8), set(45, 7))).toEqual([50, 50])
    expect(carried(set(25, 8))).toEqual([25, 25])
    // Nothing completed: 5 lb under the miss, and still never over the plan
    expect(carried(set(45, 7))).toEqual([40, 40])
    expect(carried(set(25, 7))).toEqual([20, 20])
    expect(carried(set(100, 1))).toEqual([95, 55])
  })

  it('never lets a failed set raise the plan behind a fitted weight', () => {
    const sets = Array.from({ length: 24 }, (_, i) => (i + 1) * 5).flatMap((lb) => [
      set(lb, 8),
      set(lb, 7),
    ])
    const raised: unknown[] = []
    for (const [shown, planned] of [
      [0, 30],
      [25, 55],
      [50, 55],
    ])
      for (const first of sets)
        for (const second of sets) {
          const both = [first, second]
          if (both.every(({ repsCompleted }) => repsCompleted === 8)) continue
          const done = both.flatMap((s) => (s.repsCompleted === 8 ? [s.weight!] : []))
          const next = carriedWeight(both, '8', 5, { shown, planned })!
          if (next > Math.max(planned, ...done) || keepsPlan(both, '8', shown, planned))
            raised.push([shown, planned, both, next])
        }
    expect(raised).toEqual([])
  })

  it('has nothing to offer when a miss would leave less than the empty bar', () => {
    const bar = loadFloor('romanian_deadlift')
    expect(carriedWeight([set(45, 6), set(45, 7)], '8', bar)).toBe(0)
    expect(carriedWeight([set(50, 6)], '8', bar)).toBe(45)
    // They did lift it: a lighter bar is theirs to know about
    expect(carriedWeight([set(35, 8)], '8', bar)).toBe(35)
    // At home it is two dumbbells, which do come lighter
    expect(carriedWeight([set(45, 6)], '8', loadFloor('romanian_deadlift', true))).toBe(40)
  })

  it('reads a count that was never typed as done, and a side as one side', () => {
    expect(carriedWeight([set(40)], '8')).toBe(40)
    expect(carriedWeight([set(40, 8)], '8 each side')).toBe(40)
  })

  it('ignores sets skipped, not done or logged with no weight', () => {
    expect(
      carriedWeight(
        [
          set(undefined, 8),
          set(0, 8),
          set(70, 8, { skipped: true }),
          set(70, 8, { completed: false }),
        ],
        '8'
      )
    ).toBeNull()
  })
})

describe('convertLoad', () => {
  it('keeps a weight exactly at the same dose, whatever it is', () => {
    expect(convertLoad(52.5, TEN, TEN)).toBe(52.5)
  })

  it('raises it for a harder dose by 10% at most, or 5 lb where that is more', () => {
    expect(convertLoad(55, TEN, SIX)).toBe(60)
    expect(convertLoad(200, TEN, SIX)).toBe(220)
    expect(convertLoad(20, TEN, SIX)).toBeLessThanOrEqual(25)
  })

  it('has nothing to offer when an easier dose leaves less than the empty bar', () => {
    const bar = loadFloor('front_squat')
    expect(convertLoad(45, SIX, TEN)).toBe(35)
    expect(convertLoad(45, SIX, TEN, bar)).toBe(0)
    expect(convertLoad(100, SIX, TEN, bar)).toBe(convertLoad(100, SIX, TEN))
    expect(convertLoad(45, SIX, TEN, loadFloor('db_bench_press'))).toBe(35)
  })

  it('keeps a weight lifted on a lighter bar when the next dose is the same or harder', () => {
    const bar = loadFloor('romanian_deadlift')
    expect(convertLoad(40, TEN, TEN, bar)).toBe(40)
    expect(convertLoad(40, { ...SIX, reps: '8' }, SIX, bar)).toBe(40)
    expect(convertLoad(40, TEN, SIX, bar)).toBe(45)
  })

  it('never lowers it for a harder dose, nor raises it for an easier one', () => {
    const weights = [5, 12.5, 47.5, 62.5, 100, 315]
    expect(weights.filter((weight) => convertLoad(weight, TEN, SIX) < weight)).toEqual([])
    expect(weights.filter((weight) => convertLoad(weight, SIX, TEN) > weight)).toEqual([])
  })
})

describe('rescaleLoad', () => {
  it('is convertLoad with no limit on a raise', () => {
    expect(rescaleLoad(200, TEN, SIX)).toBe(225)
    expect(rescaleLoad(200, SIX, TEN)).toBe(convertLoad(200, SIX, TEN))
    expect(rescaleLoad(52.5, TEN, TEN)).toBe(52.5)
    expect(rescaleLoad(45, SIX, TEN, BARBELL_FLOOR)).toBe(0)
  })
})

describe('raiseLimit', () => {
  it('is 10% or 5 lb more for a harder dose, and nothing more otherwise', () => {
    expect(raiseLimit(150, TEN, SIX)).toBe(165)
    expect(raiseLimit(20, TEN, SIX)).toBe(25)
    expect(raiseLimit(22.5, TEN, SIX)).toBe(25)
    expect(raiseLimit(150, SIX, SIX)).toBe(150)
    expect(raiseLimit(150, SIX, TEN)).toBe(150)
    expect(raiseLimit(150, { reps: '30s' }, SIX)).toBe(150)
  })
})

/**
 * Sample athletes over every category, phase, age and experience, from a first
 * barbell session to a very strong lifter. Each rule names the odd weights it
 * finds, so a changed ratio that reads wrong to a coach fails here.
 */
describe('sample athletes', () => {
  const PHASES: Phase[] = ['GPP', 'SPP', 'SSP']
  const CATEGORIES: CategoryId[] = [1, 2, 3, 4]
  const AGES: AgeGroup[] = ['14-17', '18-35', '36+']
  const PROFILES = CATEGORIES.flatMap((categoryId) =>
    PHASES.flatMap((phase) =>
      AGES.flatMap((ageGroup) =>
        [0.5, 3, 8].map((yearsOfExperience) => ({ categoryId, phase, ageGroup, yearsOfExperience }))
      )
    )
  )
  type Profile = (typeof PROFILES)[number]
  const MAXES = [65, 95, 135, 180, 225, 315, 405, 500]

  const suggested = (slug: string, max: number, profile: Profile) => {
    const dose = getExerciseDose({ ...profile, exercise: BY_SLUG.get(slug)! })
    return estimateLoad({
      slug,
      parentMax: max,
      dose: {
        reps: dose.reps,
        rpe: dose.rpe,
        percent: dose.oneRepMaxPercent === null ? undefined : dose.oneRepMaxPercent * 100,
      },
      ...profile,
    })
  }
  const odd = (check: (profile: Profile, max: number) => unknown[]) =>
    PROFILES.flatMap((profile) => MAXES.flatMap((max) => check(profile, max)))

  it('gives the weights set in the coach review, in Build, Train and Sharpen', () => {
    const maxes = { back_squat: 275, bench_press: 180, trap_bar_deadlift: 335 }
    const weights = Object.entries(RELATED_LIFTS).map(([slug, { parent }]) => [
      slug,
      PHASES.map((phase) =>
        suggested(slug, maxes[parent], {
          categoryId: 2,
          phase,
          ageGroup: '18-35',
          yearsOfExperience: 3,
        })
      ),
    ])
    expect(Object.fromEntries(weights)).toEqual({
      db_bench_press: [55, 55, 65],
      incline_bench_press: [95, 100, 110],
      incline_db_press: [45, 45, 50],
      close_grip_bench_press: [105, 110, 120],
      sa_db_bench_press: [45, 50, 55],
      sa_db_floor_press: [40, 45, 45],
      sa_rotational_bench_press: [35, 40, 40],
      front_squat: [125, 135, 145],
      goblet_squat: [55, 60, 70],
      bulgarian_split_squat: [35, 40, 45],
      reverse_lunge: [35, 40, 45],
      walking_lunge: [35, 40, 45],
      deficit_reverse_lunge: [30, 35, 35],
      lateral_lunge: [20, 25, 25],
      step_up: [35, 40, 45],
      lateral_step_up: [20, 20, 20],
      conventional_deadlift: [190, 205, 220],
      romanian_deadlift: [140, 150, 160],
      hip_thrust: [170, 185, 200],
      single_leg_rdl: [35, 35, 40],
      kickstand_rdl: [35, 35, 40],
      single_leg_deadlift: [20, 25, 25],
    })
  })

  it('gives every lift in the table a weight for a strong athlete in every phase', () => {
    expect(
      odd((profile, max) =>
        max < 315 ? [] : Object.keys(RELATED_LIFTS).filter((slug) => !suggested(slug, max, profile))
      )
    ).toEqual([])
  })

  it('never suggests more on a lift than on a harder-to-beat relative', () => {
    const PAIRS = [
      ['incline_bench_press', 'close_grip_bench_press'],
      ['incline_db_press', 'db_bench_press'],
      ['sa_db_bench_press', 'db_bench_press'],
      ['sa_rotational_bench_press', 'sa_db_bench_press'],
      ['deficit_reverse_lunge', 'reverse_lunge'],
      ['lateral_step_up', 'step_up'],
      ['single_leg_deadlift', 'kickstand_rdl'],
      ['romanian_deadlift', 'conventional_deadlift'],
    ]
    expect(
      odd((profile, max) =>
        PAIRS.filter(([lighter, heavier]) => {
          const a = suggested(lighter, max, profile)
          const b = suggested(heavier, max, profile)
          return a !== null && b !== null && a > b
        })
      )
    ).toEqual([])
  })

  it('never goes over three quarters of the max it came from, both dumbbells counted', () => {
    expect(
      odd((profile, max) =>
        Object.entries(RELATED_LIFTS).filter(([slug, lift]) => {
          const weight = suggested(slug, max, profile) ?? 0
          return weight * (lift.gear === 'pair' ? 2 : 1) > max * 0.75
        })
      )
    ).toEqual([])
  })

  it('starts a teenager or a first-year athlete no heavier than an experienced adult', () => {
    expect(
      odd((profile, max) =>
        Object.keys(RELATED_LIFTS).filter(
          (slug) =>
            (suggested(slug, max, profile) ?? 0) >
            (suggested(slug, max, { ...profile, ageGroup: '18-35', yearsOfExperience: 3 }) ?? 0)
        )
      )
    ).toEqual([])
  })
})
