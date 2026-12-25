/** Where a row that is dragged through a list goes. Pure: `MovableRows` measures and draws. */

/** A row in the list, points from the list's top. */
export interface RowBox {
  top: number
  height: number
}

/** How close to the edge of the scroll a held row starts moving it, points. */
const EDGE = 56
/** Points a frame at the edge itself. */
const MOST_SPEED = 10

/**
 * The place a row held at `top` drops into: past another row once it covers that
 * row's middle, so a tall row and a short one both give way at the right moment.
 */
export function dropIndex(boxes: readonly RowBox[], from: number, top: number): number {
  const bottom = top + boxes[from].height
  let to = from
  while (to < boxes.length - 1 && bottom > middle(boxes[to + 1])) to++
  if (to > from) return to
  while (to > 0 && top < middle(boxes[to - 1])) to--
  return to
}

const middle = ({ top, height }: RowBox) => top + height / 2

/** Whether row `i` stands aside: -1 a place up, 1 a place down, 0 where it is. */
export function shiftFor(i: number, { from, to }: { from: number; to: number }): -1 | 0 | 1 {
  if (i > from && i <= to) return -1
  if (i < from && i >= to) return 1
  return 0
}

/** How fast to scroll for a finger near an edge of the scroll, points a frame. */
export function edgeSpeed(y: number, { top, bottom }: { top: number; bottom: number }): number {
  const over = Math.max(0, top + EDGE - y)
  const under = Math.max(0, y - (bottom - EDGE))
  const share = (n: number) => Math.min(1, n / EDGE) * MOST_SPEED
  return under > 0 ? share(under) : over > 0 ? -share(over) : 0
}
