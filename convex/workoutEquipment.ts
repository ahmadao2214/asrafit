import { restricted } from './exerciseSelection'
import type { Doc } from './_generated/dataModel'
import { HOME_SWAPS, TEST_SWAPS, missingGear } from './equipmentCatalog'
import { isEquipmentFixture } from './equipmentFixture'
import {
  BODYWEIGHT_SETUP,
  normalizeEquipmentSetup,
  type EquipmentSetup,
} from '../lib/trainingEquipment'

export function workoutEquipment(
  user: Doc<'users'>,
  setup?: EquipmentSetup,
  restoreIndices: readonly number[] = []
) {
  return {
    setup: normalizeEquipmentSetup(setup),
    swaps: isEquipmentFixture(user) ? TEST_SWAPS : HOME_SWAPS,
    restored: new Set(restoreIndices),
  }
}

export type WorkoutEquipment = ReturnType<typeof workoutEquipment>

/**
 * What an exercise needs beyond bodyweight, readable ("dumbbells"), so the
 * workout page can say "Needs dumbbells" whether the workout is new or open.
 */
export function equipmentNeeds(
  exercise: { slug: string; equipment?: string[] } | null | undefined
): string[] {
  return exercise ? missingGear(exercise, BODYWEIGHT_SETUP) : []
}
type Exercise = Doc<'exercises'>

/** The starting point is the athlete's eligible exercise, even when they restore it. */
export function equipmentChoices(
  selected: Exercise[],
  exercises: ReadonlyMap<string, Exercise>,
  plan?: WorkoutEquipment,
  warmup: readonly boolean[] = []
) {
  // The warm-up and the lifts each avoid their own repeats, as selection does
  const inUse = (isWarmup: boolean) =>
    new Set(selected.filter((_, i) => !!warmup[i] === isWarmup).map((exercise) => exercise._id))
  const usedBy = { warmup: inUse(true), main: inUse(false) }
  return selected.map((source, index) => {
    const used = warmup[index] ? usedBy.warmup : usedBy.main
    if (!plan || plan.setup.mode === 'gym') return { exercise: source }
    const missing = missingGear(source, plan.setup)
    if (!missing.length) return { exercise: source }
    const alternatives = plan.swaps[source.slug] ?? []
    const replacement = alternatives
      .map((slug) => exercises.get(slug))
      .find(
        (candidate) =>
          candidate &&
          !used.has(candidate._id) &&
          !restricted(candidate) &&
          missingGear(candidate, plan.setup).length === 0
      )
    const restored = !!replacement && plan.restored.has(index)
    const exercise = restored ? source : (replacement ?? source)
    used.add(exercise._id)
    return {
      exercise,
      equipmentChange: {
        sourceSlug: source.slug,
        sourceName: source.name,
        missing,
        replacementName: replacement?.name,
        restored,
      },
    }
  })
}
