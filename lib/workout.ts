export interface TrackableSetData {
  repsCompleted?: number
  durationSeconds?: number
  weight?: number
  rpe?: number
  completed: boolean
  skipped: boolean
}

/**
 * Align a set-tracking array with the current prescribed set count.
 *
 * This is used when session data was initialized from the unscaled template,
 * but the UI is rendering a scaled prescription. It preserves existing set data
 * and pads or trims the array so the number of set pills matches the current
 * prescription. Sets the athlete logged or skipped are never trimmed.
 */
export function normalizeTrackedSets<T extends TrackableSetData>(
  sets: T[],
  prescribedSets: number
): T[] {
  const targetCount = Math.max(1, prescribedSets)

  if (sets.length === targetCount) {
    return sets
  }

  if (sets.length > targetCount) {
    // Trim only trailing sets that hold nothing, as the server does
    // (`normalizeSetCompletions`): a lift prescribed fewer sets since the
    // session started keeps every set the athlete logged or skipped
    let keep = targetCount
    sets.forEach((set, index) => {
      if (set.completed || set.skipped) keep = Math.max(keep, index + 1)
    })
    return sets.slice(0, keep)
  }

  return [
    ...sets,
    ...Array.from(
      { length: targetCount - sets.length },
      () =>
        ({
          completed: false,
          skipped: false,
        }) as T
    ),
  ]
}

/** Equipment values that mean "nothing to bring". */
const NO_EQUIPMENT = new Set(['bodyweight', 'none'])

/**
 * The equipment worth showing for an exercise: everything except
 * "bodyweight"/"none", which tell the athlete nothing they need to act on.
 */
export function visibleEquipment(equipment: string[] | undefined): string[] {
  if (!equipment) return []
  return equipment.filter((item) => !NO_EQUIPMENT.has(item.trim().toLowerCase()))
}

/** Index of the set to log next: the first neither completed nor skipped, or -1. */
export function nextSetIndex(sets: readonly { completed: boolean; skipped: boolean }[]): number {
  return sets.findIndex((set) => !set.completed && !set.skipped)
}
