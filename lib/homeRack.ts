/**
 * The rack a home athlete taps their dumbbells or kettlebells on: which weights it offers, what a
 * tap or a slide does to the ones they own, and how those read in words. Saved in pounds
 * (docs/RELATED_LIFT_WEIGHTS.md).
 */
import type { WeightKind } from '../convex/equipmentCatalog'
import type { HomeWeights, OwnedWeights } from '../convex/homeWeights'

export type { HomeWeights, OwnedWeights, WeightKind }
export type Count = 1 | 2
/** What the kettlebells say on them. Dumbbells are always in pounds. */
export type RackUnit = 'lb' | 'kg'
export type AdjustableRange = NonNullable<OwnedWeights['adjustable']>

export const WEIGHT_KINDS = ['dumbbell', 'kettlebell'] as const satisfies readonly WeightKind[]
export const NO_WEIGHTS: OwnedWeights = { fixed: [] }

/** How many a tap adds: dumbbells come in pairs, kettlebells one at a time. */
const USUAL: Record<WeightKind, Count> = { dumbbell: 2, kettlebell: 1 }

/** The server's limits (convex/homeWeights.ts). */
const [MIN_LB, MAX_LB, MOST] = [1, 200, 40]
const LB_PER_KG = 2.20462
const MAX_KG = 90

export const PER_SHELF = 5
/** Three shelves to start with. */
const FIRST_SLOTS = 3 * PER_SHELF
const POUNDS = Array.from({ length: 20 }, (_, i) => (i + 1) * 5)
/** Kilogram kettlebells, and the pounds each is sold as. */
const KILOGRAMS: readonly (readonly [kg: number, lb: number])[] = [
  [4, 9],
  [6, 13],
  [8, 18],
  [10, 22],
  [12, 26],
  [14, 31],
  [16, 35],
  [18, 40],
  [20, 44],
  [24, 53],
  [28, 62],
  [32, 70],
  [36, 80],
  [40, 88],
  [48, 106],
]

const half = (n: number) => Math.round(n * 2) / 2
const light = <T extends { lb: number }>(weights: readonly T[]) =>
  [...weights].sort((a, b) => a.lb - b.lb)

export const isEmpty = ({ fixed, adjustable }: OwnedWeights) => fixed.length === 0 && !adjustable

/** How many of a weight they own. */
export const countOf = ({ fixed }: OwnedWeights, lb: number): 0 | Count =>
  fixed.find((weight) => weight.lb === lb)?.count ?? 0

/** Every weight on the rack, lightest first: the usual ones, and any other they own. */
export function rackSlots({ fixed }: OwnedWeights, unit: RackUnit): number[] {
  const usual = unit === 'kg' ? KILOGRAMS.map(([, lb]) => lb) : POUNDS
  const heaviest = Math.max(0, ...fixed.map(({ lb }) => lb))
  // Another shelf once they own the heaviest on the last one
  let shown = FIRST_SLOTS
  while (shown < usual.length && heaviest >= usual[shown - 1]) shown += PER_SHELF
  return [...new Set([...usual.slice(0, shown), ...fixed.map(({ lb }) => lb)])].sort(
    (a, b) => a - b
  )
}

/** A saved weight as the number on it. */
export function weightNumber(lb: number, unit: RackUnit): number {
  if (unit === 'lb') return lb
  return KILOGRAMS.find(([, pounds]) => pounds === lb)?.[0] ?? half(lb / LB_PER_KG)
}

/** A typed weight in pounds, or null when it is none the app can save. */
export function typedWeight(text: string, unit: RackUnit): number | null {
  const trimmed = text.trim().replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null
  const typed = Number(trimmed)
  if (typed !== half(typed)) return null
  const lb =
    unit === 'lb' ? typed : (KILOGRAMS.find(([kg]) => kg === typed)?.[1] ?? half(typed * LB_PER_KG))
  return typed >= MIN_LB && lb <= MAX_LB && (unit === 'lb' || typed <= MAX_KG) ? lb : null
}
export const typedWeightRule = (unit: RackUnit) =>
  `${MIN_LB} to ${unit === 'kg' ? MAX_KG : MAX_LB} ${unit}, in halves.`

/** With these added, as many of each as usual. One they have keeps its count. */
export function addWeights(
  owned: OwnedWeights,
  weights: readonly number[],
  kind: WeightKind
): OwnedWeights {
  const fresh = weights.filter((lb) => !countOf(owned, lb))
  const room = Math.max(0, MOST - owned.fixed.length)
  return {
    ...owned,
    fixed: light([
      ...owned.fixed,
      ...fresh.slice(0, room).map((lb) => ({ lb, count: USUAL[kind] })),
    ]),
  }
}
/** How many of a weight to add for a lift: two where it takes two, else as many as usual. */
export const countFor = (owned: OwnedWeights, lb: number, kind: WeightKind, isPair: boolean) =>
  isPair ? 2 : countOf(owned, lb) || USUAL[kind]
/** With this many of one weight. 0 takes it out. */
export const withCount = (owned: OwnedWeights, lb: number, count: 0 | Count): OwnedWeights => ({
  ...owned,
  fixed: light([
    ...owned.fixed.filter((one) => one.lb !== lb),
    ...(count === 0 ? [] : [{ lb, count }]),
  ]),
})
export const removeWeights = (owned: OwnedWeights, weights: readonly number[]): OwnedWeights => ({
  ...owned,
  fixed: owned.fixed.filter(({ lb }) => !weights.includes(lb)),
})
/** No room for another weight. */
export const isFull = ({ fixed }: OwnedWeights) => fixed.length >= MOST
export const FULL_RULE = `${MOST} weights is the most.`

export const setCount = (
  owned: OwnedWeights,
  weights: readonly number[],
  count: Count
): OwnedWeights => ({
  ...owned,
  fixed: owned.fixed.map((weight) => (weights.includes(weight.lb) ? { ...weight, count } : weight)),
})
/** How many they have of all of these, or null when it isn't the same for each. */
export function sharedCount(owned: OwnedWeights, weights: readonly number[]): Count | null {
  const [first, ...others] = weights.map((lb) => countOf(owned, lb))
  return first && others.every((count) => count === first) ? first : null
}
export const setAdjustable = (
  { fixed }: OwnedWeights,
  adjustable: AdjustableRange | undefined
): OwnedWeights => (adjustable ? { fixed, adjustable } : { fixed })

/** A slide across the rack: it adds or takes away every weight between its two ends. */
export interface Slide {
  /** The rack as the slide found it. It never grows under the finger. */
  slots: readonly number[]
  before: OwnedWeights
  from: number
  adds: boolean
}
export const startSlide = (owned: OwnedWeights, slots: readonly number[], from: number): Slide => ({
  slots,
  before: owned,
  from,
  adds: !countOf(owned, from),
})
/** The weights the slide has reached, and what they own with it done to them. */
export function slideTo({ slots, before, from, adds }: Slide, to: number, kind: WeightKind) {
  const [low, high] = [Math.min(from, to), Math.max(from, to)]
  const reached = slots.filter((lb) => lb >= low && lb <= high)
  const owned = adds ? addWeights(before, reached, kind) : removeWeights(before, reached)
  const touched = adds ? reached.filter((lb) => countOf(owned, lb)) : []
  // A full rack takes only the first of them
  return { owned, touched, isShort: adds && touched.length < reached.length }
}

/** Which slot is under a point, from the top left of the first one. Null beside the shelves. */
export function slotAt(
  point: { x: number; y: number },
  cell: { width: number; height: number },
  slots: readonly number[]
): number | null {
  const [column, shelf] = [Math.floor(point.x / cell.width), Math.floor(point.y / cell.height)]
  if (column < 0 || column >= PER_SHELF || shelf < 0) return null
  return slots[shelf * PER_SHELF + column] ?? null
}

/** The weights just touched: "25 lb", "5–50 lb", "8, 16, 24 kg". */
export function touchedWords(
  touched: readonly number[],
  slots: readonly number[],
  unit: RackUnit
): string {
  const weights = [...touched].sort((a, b) => a - b)
  const first = slots.indexOf(weights[0])
  const isRun = weights.every((lb, i) => slots[first + i] === lb)
  const number = (lb: number) => weightNumber(lb, unit)
  if (weights.length > 2 && isRun) {
    return `${number(weights[0])}–${number(weights[weights.length - 1])} ${unit}`
  }
  if (weights.length > 4) return `${weights.length} weights`
  return `${weights.map(number).join(', ')} ${unit}`
}

export const rangeWords = ({ from, to }: AdjustableRange) => `${from}–${to} lb`

/** What they own, on one line: "5–50 lb", "25 lb pair", "10, 25 lb + 5–52.5 lb". Empty for nothing. */
export function ownedWords({ fixed, adjustable }: OwnedWeights): string {
  const weights = light(fixed)
  const pounds = weights.map(({ lb }) => lb)
  const isRun = pounds.length > 2 && pounds.every((lb, i) => !i || lb - pounds[i - 1] === 5)
  const some =
    weights.length === 0
      ? ''
      : weights.length === 1
        ? `${pounds[0]} lb${weights[0].count === 2 ? ' pair' : ''}`
        : isRun
          ? `${pounds[0]}–${pounds[pounds.length - 1]} lb`
          : weights.length > 3
            ? `${weights.length} weights`
            : `${pounds.join(', ')} lb`
  return [some, adjustable && rangeWords(adjustable)].filter(Boolean).join(' + ')
}

/** A weight as a screen reader says it. */
export function slotLabel(lb: number, count: 0 | Count, unit: RackUnit): string {
  const weight =
    unit === 'kg' ? `${weightNumber(lb, unit)} kilograms, ${lb} pounds` : `${lb} pounds`
  return count ? `${weight}, ${count === 2 ? 'pair' : 'one'}` : weight
}

export const sameWeights = (a: OwnedWeights = NO_WEIGHTS, b: OwnedWeights = NO_WEIGHTS) =>
  a.fixed.length === b.fixed.length &&
  a.fixed.every(({ lb, count }) => countOf(b, lb) === count) &&
  a.adjustable?.from === b.adjustable?.from &&
  a.adjustable?.to === b.adjustable?.to &&
  a.adjustable?.count === b.adjustable?.count

/** The kinds that differ from what is saved, for `setHomeWeights`. Null when none do. */
export function changedWeights(
  saved: HomeWeights,
  draft: HomeWeights,
  kinds: readonly WeightKind[]
): HomeWeights | null {
  const changed = kinds.filter((kind) => !sameWeights(saved[kind], draft[kind]))
  if (changed.length === 0) return null
  return Object.fromEntries(changed.map((kind) => [kind, draft[kind] ?? NO_WEIGHTS]))
}

/** What `setHomeWeights` is sent: the kinds that changed, and what this phone changed them from. */
export interface WeightsChange {
  homeWeights: HomeWeights
  from: HomeWeights
}

/**
 * The kinds that changed and what they changed from, for `setHomeWeights` to make only that change.
 * `versions`: what was saved when it began, then every draft sent since. Whether those arrived isn't
 * known, so each weight counts as changed from the first version that has it otherwise.
 */
export function changeSince(
  versions: readonly HomeWeights[],
  draft: HomeWeights
): WeightsChange | null {
  const from = Object.fromEntries(
    WEIGHT_KINDS.map((kind): [WeightKind, OwnedWeights] => {
      const to = draft[kind] ?? NO_WEIGHTS
      const before = versions.map((version) => version[kind] ?? NO_WEIGHTS)
      const all = new Set([...before, to].flatMap(({ fixed }) => fixed.map(({ lb }) => lb)))
      const fixed = [...all].flatMap((lb) => {
        const other = before.find((owned) => countOf(owned, lb) !== countOf(to, lb)) ?? to
        const count = countOf(other, lb)
        return count ? [{ lb, count }] : []
      })
      const range = ({ adjustable }: OwnedWeights) => setAdjustable(NO_WEIGHTS, adjustable)
      const other = before.find((owned) => !sameWeights(range(owned), range(to))) ?? to
      return [kind, setAdjustable({ fixed: light(fixed) }, other.adjustable)]
    })
  ) as Record<WeightKind, OwnedWeights>
  const homeWeights = changedWeights(from, draft, WEIGHT_KINDS)
  if (!homeWeights) return null
  const changed = WEIGHT_KINDS.filter((kind) => homeWeights[kind])
  return { homeWeights, from: Object.fromEntries(changed.map((kind) => [kind, from[kind]])) }
}

/** The adjustable dumbbell's two ends, in pounds. */
export const RANGE = { min: 2.5, max: 100, step: 2.5, gap: 5 } as const
export const USUAL_RANGE: AdjustableRange = { from: 5, to: 50, count: 2 }
export type RangeEnd = 'from' | 'to'

/** One end moved to the nearest step, never past the other. */
export function moveEnd(range: AdjustableRange, end: RangeEnd, to: number): AdjustableRange {
  const step = Math.round(to / RANGE.step) * RANGE.step
  const [low, high] =
    end === 'from'
      ? [RANGE.min, range.to - RANGE.gap]
      : [range.from + RANGE.gap, Math.max(RANGE.max, range.to)]
  return { ...range, [end]: Math.min(high, Math.max(low, step)) }
}
/** The end a touch at this weight takes hold of. */
export const nearestEnd = ({ from, to }: AdjustableRange, at: number): RangeEnd =>
  Math.abs(at - from) < Math.abs(at - to) ? 'from' : 'to'
