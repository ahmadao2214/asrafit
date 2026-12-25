import type { Pen, Point } from '../boardInk'

export interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

/** Nothing seen yet. */
export const NOWHERE: Bounds = {
  left: Infinity,
  top: Infinity,
  right: -Infinity,
  bottom: -Infinity,
}

const around = (a: Bounds, b: Bounds): Bounds => ({
  left: Math.min(a.left, b.left),
  top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right),
  bottom: Math.max(a.bottom, b.bottom),
})
const within = (a: Bounds, b: Bounds): Bounds => ({
  left: Math.max(a.left, b.left),
  top: Math.max(a.top, b.top),
  right: Math.min(a.right, b.right),
  bottom: Math.min(a.bottom, b.bottom),
})

/** Fainter than this doesn't count: smoke and ash may be cut. */
const SEEN = 0.27

/**
 * How much room a drawing takes, worked out without drawing it. It measures
 * filled shapes, which is all the streak's fire, chalk and water are; `skip`
 * is a colour that is only there to hide something.
 */
export function boundsOf(draw: (pen: Pen) => void, skip: string): Bounds {
  let seen = NOWHERE
  let path = NOWHERE
  let clip: Bounds = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity }
  const clips: Bounds[] = []
  const to = (...points: Point[]) => {
    for (const [x, y] of points) path = around(path, { left: x, right: x, top: y, bottom: y })
  }
  const nothing = () => {}
  const pen: Pen = {
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 1,
    save: () => clips.push(clip),
    restore: () => {
      clip = clips.pop() ?? clip
    },
    beginPath: () => {
      path = NOWHERE
    },
    moveTo: (x, y) => to([x, y]),
    lineTo: (x, y) => to([x, y]),
    quadraticCurveTo: (cx, cy, x, y) => to([cx, cy], [x, y]),
    bezierCurveTo: (ax, ay, bx, by, x, y) => to([ax, ay], [bx, by], [x, y]),
    arc: (x, y, radius) => to([x - radius, y - radius], [x + radius, y + radius]),
    ellipse: (x, y, rx, ry) => to([x - rx, y - ry], [x + rx, y + ry]),
    roundRect: (x, y, width, height) => to([x, y], [x + width, y + height]),
    // The ball is moved and scaled into place; its picture says where it is
    svgPath: () => {
      path = NOWHERE
    },
    clip: () => {
      clip = within(clip, path)
    },
    fill: () => {
      const channels = pen.fillStyle.slice(5, -1).split(',')
      const alpha = Number(channels.pop())
      if (alpha < SEEN || channels.join(',') === skip || path.left > path.right) return
      const shown = within(path, clip)
      if (shown.left <= shown.right && shown.top <= shown.bottom) seen = around(seen, shown)
    },
    stroke: nothing,
    closePath: nothing,
    translate: nothing,
    rotate: nothing,
    scale: nothing,
    setLineDash: nothing,
  }
  draw(pen)
  return seen
}

export function withCircles(
  bounds: Bounds,
  circles: readonly (readonly [number, number, number])[]
): Bounds {
  return circles.reduce(
    (all, [x, y, r]) => around(all, { left: x - r, right: x + r, top: y - r, bottom: y + r }),
    bounds
  )
}
