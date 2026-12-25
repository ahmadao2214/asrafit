/**
 * The dumbbells and kettlebells a home athlete owns, and the one of them a
 * suggested weight becomes. No database. `suggestedLoads.ts` fits its weights
 * here last. The rule: docs/RELATED_LIFT_WEIGHTS.md. All in pounds.
 */
import { ConvexError, type Infer } from 'convex/values'
import type { homeWeightsValidator } from './equipmentValidators'
import { weightKindsFor, type WeightKind } from './equipmentCatalog'
import type { EquipmentSetup } from '../lib/trainingEquipment'

export type HomeWeights = Infer<typeof homeWeightsValidator>
export type OwnedWeights = NonNullable<HomeWeights[WeightKind]>

export const MIN_OWNED_LB = 1
export const MAX_OWNED_LB = 200
export const MAX_OWNED_PER_KIND = 40

const isEmpty = (owned: OwnedWeights | undefined) =>
  !owned || (owned.fixed.length === 0 && !owned.adjustable)

/** One kind's weights, lightest first. Throws on any the app doesn't allow. */
function checked({ fixed, adjustable }: OwnedWeights): OwnedWeights {
  const allowed = (lb: number) =>
    lb >= MIN_OWNED_LB && lb <= MAX_OWNED_LB && Number.isInteger(lb * 2)
  const all = [
    ...fixed.map(({ lb }) => lb),
    ...(adjustable ? [adjustable.from, adjustable.to] : []),
  ]
  if (!all.every(allowed)) {
    throw new ConvexError(`Weights go from ${MIN_OWNED_LB} to ${MAX_OWNED_LB} lb, in half pounds.`)
  }
  if (fixed.length > MAX_OWNED_PER_KIND) {
    throw new ConvexError(`You can save up to ${MAX_OWNED_PER_KIND} weights of a kind.`)
  }
  if (new Set(fixed.map(({ lb }) => lb)).size < fixed.length) {
    throw new ConvexError('Each weight can be saved once, as a pair or as one.')
  }
  if (adjustable && adjustable.from > adjustable.to) {
    throw new ConvexError('The lightest weight must be under the heaviest.')
  }
  return { fixed: [...fixed].sort((a, b) => a.lb - b.lb), ...(adjustable && { adjustable }) }
}

/**
 * The saved weights with `change` made to them. A kind left out stays as it
 * was, and an empty one is removed. Undefined when nothing is left.
 */
export function changeHomeWeights(
  saved: HomeWeights | undefined,
  change: HomeWeights
): HomeWeights | undefined {
  const next: HomeWeights = {}
  for (const kind of ['dumbbell', 'kettlebell'] as const) {
    const owned = change[kind] ? checked(change[kind]) : saved?.[kind]
    if (owned && !isEmpty(owned)) next[kind] = owned
  }
  return next.dumbbell || next.kettlebell ? next : undefined
}

/** What the weights an athlete owns made of a suggestion. */
export interface OwnedFit {
  /** The weight suggested before it was fitted. Heavier than the row's, or equal to it. */
  suggested: number
  /** What the row's weight is. Absent when nothing they own can be used, so the row has none. */
  gear?: WeightKind
}

/** The heaviest weight at or under `most`, with `hands` of it to hold. */
function heaviestUnder(owned: OwnedWeights, most: number, hands: 1 | 2): number | undefined {
  const usable = owned.fixed.filter(({ lb, count }) => count >= hands && lb <= most)
  const weights = usable.map(({ lb }) => lb)
  const range = owned.adjustable
  if (range && range.count >= hands && range.from <= most) weights.push(Math.min(most, range.to))
  return weights.length > 0 ? Math.max(...weights) : undefined
}

/**
 * A suggested weight as one the athlete owns: the heaviest at or under it, and
 * never one over it. No `weight` when all they own is too heavy, or they have
 * one and the lift needs two. Null leaves the suggestion alone: at the gym, for
 * a lift done without dumbbells or kettlebells, or where they haven't said what
 * they own.
 */
export function fitToOwned(input: {
  slug: string
  suggested: number
  eachHand: boolean
  setup: EquipmentSetup
  homeWeights: HomeWeights | undefined
}): { weight?: number; fit: OwnedFit } | null {
  const { slug, suggested, setup, homeWeights } = input
  if (setup.mode !== 'home' || !homeWeights) return null
  // Weights of a kind they no longer pick stay saved, unused
  const kinds = weightKindsFor(slug).filter((kind) => setup.gear.includes(kind))
  let best: { weight: number; gear: WeightKind } | undefined
  for (const gear of kinds) {
    const owned = homeWeights[gear]
    const weight = owned && heaviestUnder(owned, suggested, input.eachHand ? 2 : 1)
    // Dumbbells come first, and keep a tie
    if (weight !== undefined && (!best || weight > best.weight)) best = { weight, gear }
  }
  if (best) return { weight: best.weight, fit: { suggested, gear: best.gear } }
  // One they picked and haven't filled in may be the right weight
  if (kinds.some((kind) => isEmpty(homeWeights[kind])) || kinds.length === 0) return null
  return { fit: { suggested } }
}
