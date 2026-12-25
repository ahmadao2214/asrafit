/** Which finish a workout gets. The rules and words are in DESIGN.md, "Finish". */

import type { SportSlug } from '../sportTokens'

/** The fist bump, a jar that won't open, the loaded bar breaking the floor, or the cooler going over. */
export type FinishKind = 'bump' | 'jar' | 'drop' | 'pour'

/** What was true before this workout (`workoutFinish.getBeforeFinish`). */
export interface BeforeFinish {
  /** The planned week this workout is the last open one of. */
  week: { week: number; workouts: number } | null
  /** The most weight ever logged on each of its exercises that had any. */
  heaviest: readonly {
    exerciseId: string
    weight: number
    /** A heavier one, but it doesn't say if it was for one dumbbell or both. */
    unsure?: number
  }[]
}

/** An exercise done with more weight than ever before. */
export interface HeavierLift {
  name: string
  weight: number
  /** The most before. */
  before: number
}

/**
 * The exercise whose heaviest logged set beat everything logged on it before.
 * The same weight for more reps doesn't, and neither does a first time. When
 * several did, the one with the most weight. Null when none did.
 */
export function heavierLift(
  exercises: readonly { exerciseId: string; name: string }[],
  /** The heaviest logged set of each, in the same order. 0 when none had a weight. */
  weights: readonly number[],
  heaviest: BeforeFinish['heaviest']
): HeavierLift | null {
  let best: HeavierLift | null = null
  exercises.forEach(({ exerciseId, name }, i) => {
    const { weight: before, unsure = 0 } =
      heaviest.find((lift) => lift.exerciseId === exerciseId) ?? {}
    const weight = weights[i] ?? 0
    if (!before || weight <= Math.max(before, unsure) || (best && weight <= best.weight)) return
    best = { name, weight, before }
  })
  return best
}

/**
 * The week comes first, then the lift. Not known yet is an ordinary day: the
 * Bump, and in General Fitness the Jar.
 */
export function chooseFinish(
  before: BeforeFinish | null | undefined,
  lift: HeavierLift | null,
  sport: SportSlug
): FinishKind {
  if (before?.week) return 'pour'
  if (before && lift) return 'drop'
  return sport === 'general-fitness' ? 'jar' : 'bump'
}
