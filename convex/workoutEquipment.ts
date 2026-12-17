import { restricted } from './exerciseSelection'
import type { Doc } from './_generated/dataModel'
import { APPROVED_SWAPS, TEST_SWAPS, missingGear } from './equipmentCatalog'
import { isEquipmentFixture } from './equipmentFixture'
import { normalizeEquipmentSetup, type EquipmentSetup } from '../lib/trainingEquipment'

export function workoutEquipment(
  user: Doc<'users'>,
  setup?: EquipmentSetup,
  restoreIndices: readonly number[] = []
) {
  return {
    setup: normalizeEquipmentSetup(setup),
    swaps: isEquipmentFixture(user) ? TEST_SWAPS : APPROVED_SWAPS,
    restored: new Set(restoreIndices),
  }
}

export type WorkoutEquipment = ReturnType<typeof workoutEquipment>
type Exercise = Doc<'exercises'>

/** The starting point is the athlete's eligible exercise, even when they restore it. */
export function equipmentChoices(
  selected: Exercise[],
  exercises: ReadonlyMap<string, Exercise>,
  plan?: WorkoutEquipment
) {
  const used = new Set(selected.map((exercise) => exercise._id))
  return selected.map((source, index) => {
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
