/**
 * The dumbbells and kettlebells a home athlete owns, and the one of them a
 * suggested weight becomes. `suggestedLoads.ts` fits its weights
 * here last. The rule: docs/RELATED_LIFT_WEIGHTS.md. All in pounds.
 */
import { ConvexError, type Infer } from 'convex/values'
import type { Doc } from './_generated/dataModel'
import type { MutationCtx } from './_generated/server'
import type { homeWeightsValidator, ownedFitValidator } from './equipmentValidators'
import { weightKindsFor, type WeightKind } from './equipmentCatalog'
import type { EquipmentSetup } from '../lib/trainingEquipment'

/** As saved, with the exercises they swapped back to (`keep`). */
export type HomeWeights = Infer<typeof homeWeightsValidator>
export type OwnedWeights = NonNullable<HomeWeights[WeightKind]>

export const MIN_OWNED_LB = 1
export const MAX_OWNED_LB = 200
export const MAX_OWNED_PER_KIND = 40

const NONE: OwnedWeights = { fixed: [] }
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

/** One kind's saved weights with only what differs between `from` and `to` made to them. */
function withChange(
  saved: OwnedWeights = NONE,
  from: OwnedWeights = NONE,
  to: OwnedWeights
): OwnedWeights {
  const countIn = ({ fixed }: OwnedWeights, lb: number) => fixed.find((w) => w.lb === lb)?.count
  const isChanged = ({ lb }: { lb: number }) => countIn(from, lb) !== countIn(to, lb)
  const adjustable = isSameRange(from.adjustable, to.adjustable) ? saved.adjustable : to.adjustable
  return {
    fixed: [...saved.fixed.filter((weight) => !isChanged(weight)), ...to.fixed.filter(isChanged)],
    ...(adjustable && { adjustable }),
  }
}

/**
 * The saved weights with `change` made to them. A kind left out stays as it
 * was, and an empty one is removed. With `from`, what the phone changed them
 * from, only the difference is made: what another phone saved since stays. Undefined when nothing is left. The
 * exercises they kept despite the old weights are forgotten once the weights
 * are others.
 */
export function changeHomeWeights(
  saved: HomeWeights | undefined,
  change: HomeWeights,
  from?: HomeWeights
): HomeWeights | undefined {
  const next: HomeWeights = {}
  for (const kind of ['dumbbell', 'kettlebell'] as const) {
    const to = change[kind]
    const owned = to
      ? checked(from ? withChange(saved?.[kind], from[kind], to) : to)
      : saved?.[kind]
    if (owned && !isEmpty(owned)) next[kind] = owned
  }
  if (!next.dumbbell && !next.kettlebell) return undefined
  const isSame =
    isSameRack(next.dumbbell, saved?.dumbbell) && isSameRack(next.kettlebell, saved?.kettlebell)
  return { ...next, ...(isSame && saved?.keep && { keep: saved.keep }) }
}

/** Far more exercises than anyone goes back to. */
const MOST_KEPT = 50

/**
 * The weights with the exercises a phone says they had gone back to, those that
 * exist. The phone sends them with every kind of weight they go with. Where
 * another phone changed those meanwhile, they don't come back.
 */
export async function withKept(
  ctx: MutationCtx,
  homeWeights: HomeWeights,
  { homeWeights: sent, keep: slugs = [] }: { homeWeights: HomeWeights; keep?: readonly string[] }
): Promise<HomeWeights> {
  if (slugs.length > MOST_KEPT) {
    throw new ConvexError(`You can go back to up to ${MOST_KEPT} exercises.`)
  }
  if (homeWeights.keep || slugs.length === 0) return homeWeights
  const isAsSent = (['dumbbell', 'kettlebell'] as const).every((kind) =>
    isSameRack(homeWeights[kind] ?? NONE, checked(sent[kind] ?? NONE))
  )
  if (!isAsSent) return homeWeights
  const found = await Promise.all(
    [...new Set(slugs)].map((slug) =>
      ctx.db
        .query('exercises')
        .withIndex('by_slug', (q) => q.eq('slug', slug))
        .first()
    )
  )
  const keep = found.flatMap((exercise) => (exercise ? [exercise.slug] : []))
  return { ...homeWeights, ...(keep.length > 0 && { keep }) }
}

/**
 * Saves which exercises the athlete went back to after the app changed them for
 * their weights, and which of those they left again.
 */
export async function rememberKept(
  ctx: MutationCtx,
  program: Pick<Doc<'user_programs'>, '_id' | 'homeWeights'>,
  { add = [], remove = [] }: { add?: readonly string[]; remove?: readonly string[] }
) {
  const { homeWeights } = program
  if (!homeWeights) return
  const { keep: before = [], ...weights } = homeWeights
  const keep = [...new Set([...before, ...add])].filter((slug) => !remove.includes(slug))
  if (keep.length === before.length && keep.every((slug) => before.includes(slug))) return
  await ctx.db.patch(program._id, {
    homeWeights: { ...weights, ...(keep.length > 0 && { keep }) },
  })
}

function isSameRack(a: OwnedWeights | undefined, b: OwnedWeights | undefined): boolean {
  if (!a || !b) return a === b
  return (
    a.fixed.length === b.fixed.length &&
    a.fixed.every(({ lb, count }, i) => lb === b.fixed[i].lb && count === b.fixed[i].count) &&
    isSameRange(a.adjustable, b.adjustable)
  )
}

const isSameRange = (a: OwnedWeights['adjustable'], b: OwnedWeights['adjustable']) =>
  a?.from === b?.from && a?.to === b?.to && a?.count === b?.count

/** Whether they saved weights of a kind they train with in this place. */
export const hasWeightsAt = (setup: EquipmentSetup, homeWeights: HomeWeights | undefined) =>
  setup.mode === 'home' &&
  (['dumbbell', 'kettlebell'] as const).some(
    (kind) => setup.gear.includes(kind) && !isEmpty(homeWeights?.[kind])
  )

/** What the weights an athlete owns made of a suggestion. */
export type OwnedFit = Infer<typeof ownedFitValidator>

/** The heaviest weight at or under `most`, with `hands` of it to hold. */
function heaviestUnder(owned: OwnedWeights, most: number, hands: 1 | 2): number | undefined {
  const usable = owned.fixed.filter(({ lb, count }) => count >= hands && lb <= most)
  const weights = usable.map(({ lb }) => lb)
  const range = owned.adjustable
  if (range && range.count >= hands && range.from <= most) weights.push(Math.min(most, range.to))
  return weights.length > 0 ? Math.max(...weights) : undefined
}

/** The lightest weight over `least`, with `hands` of it to hold. */
function lightestOver(owned: OwnedWeights, least: number, hands: 1 | 2): number | undefined {
  const usable = owned.fixed.filter(({ lb, count }) => count >= hands && lb > least)
  const weights = usable.map(({ lb }) => lb)
  const range = owned.adjustable
  if (range && range.count >= hands && range.from > least) weights.push(range.from)
  return weights.length > 0 ? Math.min(...weights) : undefined
}

/**
 * A suggested weight as one the athlete owns: the heaviest at or under it. When
 * all they own is over it, the lightest, if `mayGoOver` allows that one. No
 * `weight` when it doesn't, or they have one and the lift needs two. Null
 * leaves the suggestion alone: at the gym, for a lift done without dumbbells or
 * kettlebells, or where they haven't said what they own. `isHeaviest`: they own
 * nothing heavier that this lift can use.
 */
export function fitToOwned(input: {
  slug: string
  suggested: number
  eachHand: boolean
  /** Whether a weight over the suggestion may be given. Left out, none may. */
  mayGoOver?: (weight: number) => boolean
  setup: EquipmentSetup
  homeWeights: HomeWeights | undefined
}): { weight?: number; fit: OwnedFit; isHeaviest?: boolean } | null {
  const { slug, suggested, mayGoOver = () => false, setup, homeWeights } = input
  if (setup.mode !== 'home' || !homeWeights) return null
  const hands = input.eachHand ? 2 : 1
  // Weights of a kind they no longer pick stay saved, unused
  const kinds = weightKindsFor(slug).filter((kind) => setup.gear.includes(kind))
  const nearest = (
    find: (owned: OwnedWeights) => number | undefined,
    isNearer: (weight: number, than: number) => boolean
  ) => {
    let best: { weight: number; gear: WeightKind } | undefined
    for (const gear of kinds) {
      const owned = homeWeights[gear]
      const weight = owned && find(owned)
      // Dumbbells come first, and keep a tie
      if (weight !== undefined && (!best || isNearer(weight, best.weight))) best = { weight, gear }
    }
    return best
  }
  const under = nearest(
    (owned) => heaviestUnder(owned, suggested, hands),
    (a, b) => a > b
  )
  if (under) {
    const heaviest = nearest(
      (owned) => heaviestUnder(owned, Infinity, hands),
      (a, b) => a > b
    )
    return {
      weight: under.weight,
      fit: { suggested, gear: under.gear },
      isHeaviest: under.weight === heaviest?.weight,
    }
  }
  // One they picked and haven't filled in may be the right weight
  if (kinds.some((kind) => isEmpty(homeWeights[kind])) || kinds.length === 0) return null
  const over = nearest(
    (owned) => lightestOver(owned, suggested, hands),
    (a, b) => a < b
  )
  if (over && mayGoOver(over.weight)) {
    return { weight: over.weight, fit: { suggested, gear: over.gear } }
  }
  const isOneEnough = (owned: OwnedWeights) => {
    if (heaviestUnder(owned, suggested, 1) !== undefined) return true
    const lightest = lightestOver(owned, suggested, 1)
    return lightest !== undefined && mayGoOver(lightest)
  }
  const needsTwo = hands === 2 && kinds.some((kind) => isOneEnough(homeWeights[kind]!))
  return { fit: { suggested, ...(needsTwo && { needsTwo }) } }
}
