/**
 * Rest timer: the count between two sets. It counts up from the moment a set
 * is logged towards the exercise's prescribed rest, and stops there.
 */

export interface RestClock {
  /** When the rest began, in ms. */
  startedAt: number
  /** The prescribed rest, in seconds. */
  totalSeconds: number
}

export interface RestReading {
  /** Whole seconds rested, never more than the total. */
  elapsedSeconds: number
  totalSeconds: number
  /** 0 to 1, for the bar. */
  fraction: number
  /** The prescribed rest is over. */
  done: boolean
}

/** Where a rest stands at `now`. A rest with no length is done at once. */
export function restReading(clock: RestClock, now: number): RestReading {
  const totalSeconds = Math.max(0, Math.round(clock.totalSeconds))
  const raw = Math.max(0, Math.floor((now - clock.startedAt) / 1000))
  const elapsedSeconds = Math.min(raw, totalSeconds)
  return {
    elapsedSeconds,
    totalSeconds,
    fraction: totalSeconds === 0 ? 1 : elapsedSeconds / totalSeconds,
    done: raw >= totalSeconds,
  }
}

/**
 * A rest starts when a set is logged, unless it was the exercise's last set
 * (the athlete moves on instead) or the exercise prescribes no rest.
 */
export function shouldRestAfter(
  sets: readonly { completed: boolean; skipped: boolean }[],
  restSeconds: number | undefined
): boolean {
  if (!restSeconds || restSeconds <= 0) return false
  return sets.some((set) => !set.completed && !set.skipped)
}
