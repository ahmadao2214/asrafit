/**
 * Exercise order and set tracking during workout execution.
 *
 * Two arrays describe a session and they must not be confused:
 * - completions are stored in TEMPLATE order (one per template exercise,
 *   warmup included). Reordering never moves them.
 * - exerciseOrder lists the main exercises' TEMPLATE indices in the order the
 *   athlete does them.
 *
 * The execution screen shows template[exerciseOrder[position]] and must read
 * that exercise's sets from the completion at the same template index.
 */

/** Where a row sits in its workout. */
export interface RowPlace {
  exerciseId?: string
  section?: string
  notes?: string
  /** Not in this workout: its time went, or the athlete took it out. Its place is kept. */
  dropped?: boolean
}

export interface SectionedExercise extends RowPlace {
  exerciseId: string
}

/** Warmup by section, or by notes on older templates that have no section. */
export function isWarmupExercise(ex: RowPlace): boolean {
  return ex.section === 'warmup' || (!ex.section && ex.notes === 'Warmup')
}

/** Template indices of the main (non-warmup) exercises in the workout, in template order. */
export function mainTemplateIndices(exercises: readonly RowPlace[]): number[] {
  const indices: number[] = []
  exercises.forEach((ex, index) => {
    if (!isWarmupExercise(ex) && !ex.dropped) indices.push(index)
  })
  return indices
}

/**
 * A complete, valid order of the main exercises as template indices.
 * Keeps the saved order where it is valid, drops warmup, unknown and repeated
 * indices, and appends any main exercise the saved order left out, so a
 * truncated order can never hide an exercise.
 */
export function normalizeExerciseOrder(
  saved: readonly number[] | undefined,
  exercises: readonly SectionedExercise[]
): number[] {
  const main = mainTemplateIndices(exercises)
  const valid = new Set(main)
  const seen = new Set<number>()
  const order: number[] = []
  for (const index of saved ?? []) {
    if (valid.has(index) && !seen.has(index)) {
      seen.add(index)
      order.push(index)
    }
  }
  for (const index of main) {
    if (!seen.has(index)) order.push(index)
  }
  return order
}

/**
 * An order from a phone that didn't know of every exercise yet, such as one
 * another phone added. Each it left out goes in front of the exercise it comes
 * before in the workout's own order: behind the one it follows, it would go
 * along when that one was moved up.
 */
export function mergeExerciseOrder(
  order: readonly number[],
  current: readonly number[] | undefined,
  exercises: readonly SectionedExercise[]
): number[] {
  const main = new Set(mainTemplateIndices(exercises))
  const merged = [...new Set(order)].filter((index) => main.has(index))
  const all = normalizeExerciseOrder(current, exercises)
  for (let i = all.length - 1; i >= 0; i--) {
    if (merged.includes(all[i])) continue
    merged.splice(i + 1 < all.length ? merged.indexOf(all[i + 1]) : merged.length, 0, all[i])
  }
  return merged
}

/**
 * The saved order a workout opens in: its own once it has started, else the
 * one planned for it (by an assistant), else the one a discarded try left.
 */
export function savedOrderOf(
  workout: { plannedOrder?: number[] } | null | undefined,
  session: { status?: string; exerciseOrder?: number[] } | null | undefined
): number[] | undefined {
  if (session?.status === 'in_progress') return session.exerciseOrder
  return workout?.plannedOrder ?? session?.exerciseOrder
}

/**
 * Put saved completions back under the template exercise they belong to,
 * matching by exerciseId. A slot keeps the completion at its own position
 * when the IDs agree; otherwise it takes the first unused completion for its
 * exercise. Earlier builds saved completions in reordered positions, and some
 * saved only the main exercises (those match main slots only, never a warmup
 * with the same exerciseId); both come back aligned. Slots with nothing saved
 * are undefined.
 */
export function alignCompletionsToTemplate<C extends { exerciseId: string }>(
  exercises: readonly SectionedExercise[],
  saved: readonly C[]
): (C | undefined)[] {
  // A main-only save (one record per main exercise, warmups left out) must not
  // hand a main exercise's record to a warmup that shares its exerciseId.
  const main = mainTemplateIndices(exercises)
  const mainIds = new Set(main.map((index) => String(exercises[index].exerciseId)))
  if (
    main.length < exercises.length &&
    saved.length === main.length &&
    saved.every((completion) => mainIds.has(String(completion.exerciseId)))
  ) {
    const alignedMain = alignCompletionsToTemplate(
      main.map((index) => exercises[index]),
      saved
    )
    const aligned: (C | undefined)[] = exercises.map(() => undefined)
    main.forEach((templateIndex, position) => {
      aligned[templateIndex] = alignedMain[position]
    })
    return aligned
  }

  const used = new Set<number>()
  const aligned: (C | undefined)[] = exercises.map((ex, index) => {
    const atPosition = saved[index]
    if (atPosition && String(atPosition.exerciseId) === String(ex.exerciseId)) {
      used.add(index)
      return atPosition
    }
    return undefined
  })
  exercises.forEach((ex, index) => {
    if (aligned[index]) return
    const match = saved.findIndex(
      (completion, savedIndex) =>
        !used.has(savedIndex) && String(completion.exerciseId) === String(ex.exerciseId)
    )
    if (match !== -1) {
      used.add(match)
      aligned[index] = saved[match]
    }
  })
  return aligned
}
