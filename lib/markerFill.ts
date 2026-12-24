import type { Pt } from './sportBoards'

/** The marker spreads over a picked zone in this long, from where the finger landed. */
export const FILL_MS = 420
/** Its curve: the two handles of a cubic bezier. */
export const SPREAD = [0.45, 0, 0.25, 1] as const
/** Board units around a field's drawing, for lines that run a little past it. */
export const PAD_X = 9
export const PAD_Y = 5

/** Everything a fill starts is over by now. */
export const FILL_DONE = FILL_MS + 300

interface Bounds {
  x0: number
  y0: number
  x1: number
  y1: number
}

/** How far the marker has to spread from `center` to cover the zone. */
export function fillReach({ x0, y0, x1, y1 }: Bounds, center: Pt): number {
  return Math.hypot(
    Math.max(center.x - x0, x1 - center.x) + PAD_X,
    Math.max(center.y - y0, y1 - center.y) + PAD_Y
  )
}

/** When the marker has spread this share of its reach, in ms. */
export function whenFilled(share: number): number {
  const [x1, y1, x2, y2] = SPREAD
  const at = (u: number, a: number, b: number) =>
    3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u * u * b + u ** 3
  let [low, high] = [0, 1]
  for (let i = 0; i < 20; i++) {
    const u = (low + high) / 2
    if (at(u, y1, y2) < share) low = u
    else high = u
  }
  return FILL_MS * at(high, x1, x2)
}

type Span = readonly [from: number, to: number]

/** What a name over the field does as the marker comes past it, in ms from the pick. */
export interface FillTimes {
  /** Its patch of the board, which hides the field's lines, clears. */
  clear: Span
  /** Its words turn dark: from when half of them have the marker under them until all do. */
  ink: Span
  /** Its patch comes back in the marker's color. */
  patch: Span
  /** The words under it come in. */
  covers: Span
}

export function fillTimes(
  bounds: Bounds,
  center: Pt,
  name: { x: number; y: number; width: number; height: number }
): FillTimes {
  const reach = fillReach(bounds, center)
  const [dx, dy] = [Math.abs(name.x - center.x), Math.abs(name.y - center.y)]
  const [w, h] = [name.width / 2, name.height / 2]
  const when = (x: number, y: number) => whenFilled(Math.min(1, Math.hypot(x, y) / reach))
  const near = when(Math.max(0, dx - w), Math.max(0, dy - h))
  const middle = when(dx, dy)
  const all = Math.max(when(dx + w, dy + h), middle + 40)
  const covers = Math.max(160, all)
  return {
    clear: [Math.max(0, near - 60), Math.max(60, near)],
    ink: [middle, all],
    patch: [all, all + 100],
    covers: [covers, covers + 200],
  }
}
