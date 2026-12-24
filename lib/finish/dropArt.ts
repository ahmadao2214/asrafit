/**
 * The Drop: a loaded bar on a floor it has just broken. Solid shapes are worked
 * out in space and drawn flat, back to front. Zero is the middle of the floor
 * at the back plates' height on screen; `drop.ts` says how the bar lies.
 */
import type { Pen } from '../boardInk'
import type { Scheme } from '../sportTokens'
import {
  FINISH_COLORS,
  TURN,
  clamp,
  easeOut,
  hull,
  mix,
  oval,
  polygon,
  seeded,
  type FinishColors,
  type Point,
} from './shapes'

type Space = readonly [number, number, number]
/** Where a point in space is on screen, and how many units one step in space is there. */
type Seen = readonly [x: number, y: number, size: number]

/** How far away the eye is and how high. A plate is 1 from its middle to its rim. */
const EYE = { away: 6.4, high: 1.7, zoom: 632 }
/** One step in space, on screen, where the bar lies. */
export const UNIT = EYE.zoom / EYE.away

const see = (x: number, y: number, z: number): Seen => {
  const size = EYE.zoom / (EYE.away - z)
  return [(x + 0.2) * size, (EYE.high - y) * size - EYE.high * UNIT, size]
}
const flat = (points: readonly Seen[]): Point[] => points.map(([x, y]) => [x, y])

/** How the bar lies: its height, its tilt and turn, and how far the plates have rolled. */
export interface BarPose {
  height: number
  tilt: number
  sway: number
  roll: number
}

const BAR_TURN = 0.86
/** The middle of the bar on the floor. */
const MIDDLE: Space = [0.06, 0.93, -0.45]
/** The plates' place on the bar. */
const PLATES = [1.5, 1.7, 1.9]
const PLATE_WIDTH = 0.17

function axes({ tilt, sway }: Pick<BarPose, 'tilt' | 'sway'>) {
  const turn = BAR_TURN + sway * 0.22
  const lean = Math.sin(tilt + sway * 0.3) * 0.6
  const length = Math.hypot(1, lean)
  const along: Space = [-Math.cos(turn) / length, lean / length, Math.sin(turn) / length]
  const flatLength = Math.hypot(along[0], along[2])
  const across: Space = [along[2] / flatLength, 0, -along[0] / flatLength]
  const up: Space = [
    along[1] * across[2],
    along[2] * across[0] - along[0] * across[2],
    -along[1] * across[0],
  ]
  return { along, across, up }
}

/** Where each end's plates hit the floor: the near one first. */
const ENDS = (() => {
  const { along } = axes({ tilt: 0, sway: 0 })
  return [1.9, -1.9].map((s) => [MIDDLE[0] + along[0] * s, MIDDLE[2] + along[2] * s] as const)
})()
export const FLOOR_ENDS = ENDS.map(([x, z]) => {
  const [sx, sy, size] = see(x, 0, z)
  return { x: sx, y: sy, scale: size / UNIT }
})

/** Round shapes on the bar: a ring this far along it, or a curved band on a plate's face. */
function barShapes(pose: BarPose) {
  const { along, across, up } = axes(pose)
  const at = (s: number, angle: number, r: number) => {
    const c = Math.cos(angle) * r
    const d = Math.sin(angle) * r
    return see(
      MIDDLE[0] + along[0] * s + across[0] * c + up[0] * d,
      MIDDLE[1] + pose.height + along[1] * s + up[1] * d,
      MIDDLE[2] + along[2] * s + across[2] * c + up[2] * d
    )
  }
  const ring = (s: number, r: number, count = 44): Point[] =>
    flat(Array.from({ length: count }, (_, i) => at(s, (i / count) * TURN, r)))
  const tube = (from: number, to: number, r: number, count = 20) =>
    hull([...ring(from, r, count), ...ring(to, r, count)])
  const band = (s: number, r: number, from: number, to: number, width: number, taper: number) => {
    const outer: Seen[] = []
    const inner: Seen[] = []
    for (let i = 0; i <= 24; i++) {
      const angle = mix(from, to, i / 24)
      const half = (width / 2) * Math.sin((i / 24) * Math.PI) ** taper
      outer.push(at(s, angle, r + half))
      inner.push(at(s, angle, r - half))
    }
    return flat([...outer, ...inner.reverse()])
  }
  return { ring, tube, band }
}

function drawPlates(
  pen: Pen,
  { ring, tube }: ReturnType<typeof barShapes>,
  { ember }: FinishColors,
  side: 1 | -1
) {
  const starts = side > 0 ? PLATES : PLATES.map((s) => -s - PLATE_WIDTH).reverse()
  for (const s of starts) {
    polygon(pen, tube(s, s + PLATE_WIDTH, 1, 44), ember[0])
    polygon(pen, ring(s + PLATE_WIDTH, 1), ember[1])
  }
  // The rim's groove shows only on the plate in front
  const face = starts[starts.length - 1] + PLATE_WIDTH
  polygon(pen, ring(face, 0.9), ember[0])
  polygon(pen, ring(face, 0.84), ember[1])
}

/** The far plates and the bar between. */
export function drawFarEnd(pen: Pen, scheme: Scheme, pose: BarPose) {
  const colors = FINISH_COLORS[scheme]
  const shapes = barShapes(pose)
  drawPlates(pen, shapes, colors, -1)
  polygon(pen, shapes.tube(-1.5, 1.5, 0.075), colors.ink[0])
}

/** The near plates, with the face's cut-outs, and the end of the bar. */
export function drawNearEnd(pen: Pen, scheme: Scheme, pose: BarPose) {
  const colors = FINISH_COLORS[scheme]
  const { ember, ink, ground } = colors
  const shapes = barShapes(pose)
  const { ring, tube, band } = shapes
  const face = PLATES[2] + PLATE_WIDTH
  drawPlates(pen, shapes, colors, 1)
  polygon(pen, band(face, 0.95, 1.9, 3.5, 0.06, 0.5), ember[2])
  for (let i = 0; i < 3; i++) {
    const from = 1.7 + pose.roll + (TURN * i) / 3
    polygon(pen, band(face, 0.62, from, from + 1.3, 0.2, 0.22), ember[0])
  }
  polygon(pen, ring(face, 0.3), ground)
  polygon(pen, ring(face, 0.24), ink[0])
  polygon(pen, tube(face, 2.42, 0.13), ink[1])
  polygon(pen, ring(2.42, 0.13, 24), ink[0])
  polygon(pen, ring(2.42, 0.055, 20), ground)
}

/** Slabs of floor pushed up around an end of the bar. `broken` goes from 0 to 1 as it hits. */
function drawSlabs(
  pen: Pen,
  { ink }: FinishColors,
  [cx, cz]: readonly [number, number],
  size: number,
  seed: number,
  broken: number
) {
  const random = seeded(seed)
  const count = 15
  const angles = Array.from(
    { length: count },
    (_, i) => ((i + 0.6 * (random() - 0.5)) / count) * TURN
  )
  angles.forEach((angle, i) => {
    const next = i === count - 1 ? angles[0] + TURN : angles[i + 1]
    const inner = size * (0.55 + 0.12 * random())
    const outer = size * (1 + 0.75 * random())
    const lift = broken * size * (0.05 + 0.2 * random())
    const [from, to, middle] = [angle + 0.05, next - 0.05, (angle + next) / 2]
    const corner = (a: number, r: number, h: number) =>
      see(cx + Math.cos(a) * r * 1.12, h, cz + Math.sin(a) * r * 0.9)
    const reach = mix(inner, outer, broken)
    const tip = mix(from, to, 0.12 + 0.2 * random())
    const top = [
      corner(middle, inner * 0.8, 0),
      corner(from, reach * (0.6 + 0.3 * random()), lift * 0.7),
      corner(tip, mix(inner, outer * 1.05, broken), lift),
      corner(to, reach * (0.7 + 0.25 * random()), lift * 0.75),
    ]
    // The slab's thickness, on the sides that face us
    if (Math.sin(middle) > -0.3) {
      const under = top.map(([x, y, s]): Point => [x, y + (9 * broken * s) / UNIT])
      polygon(pen, hull([...flat(top), ...under]), ink[2])
    }
    polygon(pen, flat(top), i % 3 === 1 ? ink[1] : ink[0])
  })
}

/** Long cracks running out from an end of the bar. */
function drawCracks(
  pen: Pen,
  color: string,
  [cx, cz]: readonly [number, number],
  seed: number,
  count: number,
  length: number,
  broken: number
) {
  for (let i = 0; i < count; i++) {
    const random = seeded(seed + i * 7)
    const angle = ((i + 0.6 * random()) / count) * TURN
    const step = (length * (0.7 + 0.7 * random()) * broken) / 6
    const path: Point[] = []
    let x = cx + Math.cos(angle) * 0.9
    let z = cz + Math.sin(angle) * 0.8
    let heading = angle
    // One that runs up to the eye would fill the screen
    while (path.length < 7 && z <= 2.1) {
      path.push([x, z])
      heading += (random() - 0.5) * 1.1
      x += Math.cos(heading) * step
      z += Math.sin(heading) * step
    }
    if (path.length < 2) continue
    const edge = (side: number) =>
      path.map(([px, pz], j): Point => {
        const [sx, sy, size] = see(px, 0, pz)
        return [sx, sy + side * (1 - j / path.length) * size * 0.022]
      })
    polygon(pen, [...edge(-1), ...edge(1).reverse()], color)
  }
}

/** Times the floor can break further. */
export const MOST_CRACKS = 4

/** The floor behind the bar. The last of `cracks` rounds is still `broken` of the way out. */
export function drawBrokenFloor(pen: Pen, scheme: Scheme, cracks: number, broken: number) {
  const colors = FINISH_COLORS[scheme]
  const [near, far] = ENDS
  for (let round = 0; round < cracks; round++) {
    const out = round === cracks - 1 ? broken : 1
    const length = round * 0.5
    drawCracks(pen, colors.ink[1], far, 41 + round * 60, 4 + round, 1.5 + length, out)
    drawCracks(pen, colors.ink[1], near, 17 + round * 60, 7 + round, 1.9 + length, out)
  }
  if (cracks > 0) drawSlabs(pen, colors, far, 0.95, 5, cracks === 1 ? broken : 1)
}

/** The slabs in front of the far end, around the near plates. */
export function drawNearSlabs(pen: Pen, scheme: Scheme, broken: number) {
  drawSlabs(pen, FINISH_COLORS[scheme], ENDS[0], 1.1, 23, broken)
}

/** The bar's shadow on a whole floor. `close` is 1 as it hits. */
export function drawShadow(pen: Pen, scheme: Scheme, close: number) {
  for (const { x, y, scale } of FLOOR_ENDS) {
    const size = scale * UNIT * close
    oval(pen, x, y, size * 0.9, size * 0.26, FINISH_COLORS[scheme].shadow)
  }
}

/** Chips of floor in the air last this long, in seconds. */
export const CHIPS_LAST = 1.1

/** Chips of floor thrown up by a hit, `time` seconds after it. */
export function drawChips(pen: Pen, scheme: Scheme, time: number, power: number) {
  const { ink } = FINISH_COLORS[scheme]
  for (let i = 0; i < 16; i++) {
    const random = seeded(i * 31 + 9)
    const near = i % 2 === 1
    const [cx, cz] = ENDS[near ? 0 : 1]
    const big = near ? 1 : 0.6
    const angle = random() * TURN
    const speed = (1.2 + 3.6 * random()) * big * power
    const t = time * 1.15
    const height = (1.2 + 4.2 * random()) * big * power * t - 6 * t * t
    if (height < -0.05) continue
    const [x, y, size] = see(
      cx + Math.cos(angle) * (0.6 + speed * t),
      height,
      cz + Math.sin(angle) * (0.3 + speed * t * 0.5)
    )
    const r = (3 + 11 * random()) * big * (1 - time / CHIPS_LAST) * 1.1 + 1
    const spin = angle + time * 9 * (random() - 0.5)
    // Past the eye
    if (size < 0 || size > EYE.zoom) continue
    const corners = Array.from({ length: 5 }, (_, j): Point => {
      const a = spin + (j / 5) * TURN
      const m = r * (0.7 + 0.5 * seeded(i * 5 + j)())
      return [x + Math.cos(a) * m, y + Math.sin(a) * m]
    })
    polygon(pen, corners, i % 3 ? ink[0] : ink[1])
  }
}

/** How far the floor has broken, `time` seconds after the hit. */
export const breaksBy = (time: number) => easeOut(clamp(time / 0.16, 0, 1))
