import { restricted } from './exerciseSelection'
import type { Doc } from './_generated/dataModel'
import { HOME_SWAPS, TEST_SWAPS, missingGear } from './equipmentCatalog'
import { isEquipmentFixture } from './equipmentFixture'
import type { Misfit } from './fitRows'
import { BAR_PULLS } from './gearFit'
import { rackAt, type Rack } from './suggestedLoads'
import {
  BODYWEIGHT_SETUP,
  normalizeEquipmentSetup,
  type EquipmentSetup,
} from '../lib/trainingEquipment'

export function workoutEquipment(
  user: Doc<'users'>,
  setup?: EquipmentSetup,
  restoreIndices: readonly number[] = [],
  rack?: Rack
): WorkoutEquipment {
  return {
    setup: normalizeEquipmentSetup(setup),
    swaps: isEquipmentFixture(user) ? TEST_SWAPS : HOME_SWAPS,
    restored: new Set(restoreIndices),
    rack,
  }
}

/** Where a workout is done, and with what. */
export interface WorkoutEquipment {
  setup: EquipmentSetup
  swaps: Readonly<Record<string, readonly string[]>>
  restored: ReadonlySet<number>
  /** The weights they own (`loadRack`). None saved: undefined, and no weight changes an exercise. */
  rack?: Rack
}

/** What the app put in another exercise's place, and why. */
export interface EquipmentChange {
  sourceSlug: string
  sourceName: string
  /** Gear they don't have. Empty when only a weight is the reason. */
  missing: string[]
  why: 'missing' | Misfit
  replacementName?: string
  /** The athlete took the first exercise back. */
  restored: boolean
}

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
  const rack = plan && rackAt(plan)
  const keep = new Set(rack?.homeWeights.keep)
  return selected.map((source, index) => {
    const used = warmup[index] ? usedBy.warmup : usedBy.main
    if (!plan || plan.setup.mode === 'gym') return { exercise: source }
    const missing = missingGear(source, plan.setup)
    if (!missing.length) return { exercise: source }
    const listed = plan.swaps[source.slug] ?? []
    // A row with their own dumbbells is still a pull
    const isPull = rack?.homeWeights.dumbbell && BAR_PULLS.has(source.slug)
    const at = isPull ? listed.indexOf('reverse_plank') : -1
    const alternatives = at < 0 ? listed : [...listed.slice(0, at), 'db_row', ...listed.slice(at)]
    const replacement = alternatives
      .map((slug) => exercises.get(slug))
      .find(
        (candidate) =>
          candidate &&
          !used.has(candidate._id) &&
          !restricted(candidate) &&
          missingGear(candidate, plan.setup).length === 0
      )
    const restored = !!replacement && (plan.restored.has(index) || keep.has(source.slug))
    const exercise = restored ? source : (replacement ?? source)
    used.add(exercise._id)
    const equipmentChange: EquipmentChange = {
      sourceSlug: source.slug,
      sourceName: source.name,
      missing,
      why: 'missing',
      replacementName: replacement?.name,
      restored,
    }
    return { exercise, equipmentChange }
  })
}
