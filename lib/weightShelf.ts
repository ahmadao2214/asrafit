/**
 * How big a weight is drawn, and where each stands on the shelf of an open row.
 * One scale for all of them: the area follows the pounds. In points.
 */
import type { OwnedWeights, WeightKind } from './homeRack'

/** The box each kind's paths are drawn in. */
export const WEIGHT_BOX: Record<WeightKind, { width: number; height: number }> = {
  dumbbell: { width: 227, height: 112 },
  kettlebell: { width: 88, height: 112 },
}
/** Room for a 75 lb one, which is 34 high. */
export const SHELF_HEIGHT = 40
/** The second of a pair starts here, in widths of the first. */
export const PAIR_STEP = 1.08

/** A kettlebell is one ball where a dumbbell is two, so it stands taller for the same pounds. */
const TALLER: Record<WeightKind, number> = { dumbbell: 1, kettlebell: 1.3 }

export const heightOf = (kind: WeightKind, lb: number) =>
  Math.min(SHELF_HEIGHT, 34 * Math.sqrt(lb / 75) * TALLER[kind])
export const widthOf = (kind: WeightKind, height: number) =>
  (height * WEIGHT_BOX[kind].width) / WEIGHT_BOX[kind].height

export const groupWidth = (kind: WeightKind, lb: number, isPair: boolean) =>
  widthOf(kind, heightOf(kind, lb)) * (isPair ? 1 + PAIR_STEP : 1)

/** How much bigger the outline behind a small one is: enough to see, never the true size. */
export const outlineScale = (lb: number, plan: number) =>
  Math.min(1.3, Math.max(1.22, Math.sqrt(plan / lb)))

export interface OnShelf {
  lb: number
  x: number
  height: number
  /** The one to take, turned to its side and in colour. */
  isTaken: boolean
}

const END_WIDTH = 0.93
const END_GAP = 1.5
const TAKEN_GAP = 2

/**
 * Their weights in order, with the one to take among them. As many as fit in
 * `room`, the nearest to it first, so the one to take is always there.
 */
export function shelfOf(
  kind: WeightKind,
  { fixed }: OwnedWeights,
  taken: { lb: number; isPair: boolean },
  room: number
): { weights: OnShelf[]; width: number; takenX: number } {
  // An adjustable one is set to the weight, so it is on the shelf at that weight only
  const all = [...new Set([...fixed.map(({ lb }) => lb), taken.lb])].sort((a, b) => a - b)
  const at = all.indexOf(taken.lb)
  const sizeOf = (lb: number) =>
    lb === taken.lb
      ? groupWidth(kind, lb, taken.isPair) + 2 * TAKEN_GAP
      : heightOf(kind, lb) * END_WIDTH + END_GAP
  const nearest = all
    .map((lb, i) => ({ lb, away: Math.abs(i - at) }))
    .sort((a, b) => a.away - b.away || a.lb - b.lb)
  const shown = new Set([taken.lb])
  let left = room - sizeOf(taken.lb)
  for (const { lb, away } of nearest) {
    if (away === 0) continue
    left -= sizeOf(lb)
    if (left < 0) break
    shown.add(lb)
  }
  let x = 0
  let takenX = 0
  const weights = all
    .filter((lb) => shown.has(lb))
    .map((lb): OnShelf => {
      const isTaken = lb === taken.lb
      const start = x + (isTaken ? TAKEN_GAP : 0)
      if (isTaken) takenX = start
      x += sizeOf(lb)
      return { lb, x: start, height: heightOf(kind, lb), isTaken }
    })
  return { weights, width: x, takenX }
}
