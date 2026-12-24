/**
 * The Pour: a sideline cooler tips and fills the screen with drink and ice.
 * `pour.ts` says where everything is at any moment.
 */
import type { Pen } from '../boardInk'
import type { Scheme } from '../sportTokens'
import {
  FINISH_COLORS,
  TURN,
  clamp,
  mix,
  oval,
  polygon,
  seeded,
  type FinishColors,
  type Point,
} from './shapes'

/** How far an oval end of the cooler is squashed. */
const SQUASH = 0.26

function box(pen: Pen, x: number, y: number, w: number, h: number, r: number, color: string) {
  pen.fillStyle = color
  pen.beginPath()
  pen.roundRect(x, y, w, h, r)
  pen.fill()
}

/** A stretch of the cooler between two ovals, from one angle around it to another. */
function wall(
  pen: Pen,
  [top, topRadius, bottom, bottomRadius]: readonly [number, number, number, number],
  color: string,
  from = -Math.PI / 2,
  to = Math.PI / 2
) {
  const edge = (y: number, r: number) =>
    Array.from({ length: 25 }, (_, i): Point => {
      const angle = mix(from, to, i / 24)
      return [r * Math.sin(angle), y + r * SQUASH * Math.cos(angle)]
    })
  polygon(pen, [...edge(top, topRadius), ...edge(bottom, bottomRadius).reverse()], color)
}

/** The cooler standing up, open end at the top. Zero is the middle of its mouth. */
export function drawCooler(pen: Pen, scheme: Scheme) {
  const { ember, ink, ground } = FINISH_COLORS[scheme]
  const shade = 0.7
  for (const [x, hole, color] of [
    [-98, -90, ink[0]],
    [66, 78, ink[1]],
  ] as const) {
    box(pen, x, 46, 32, 58, 12, color)
    box(pen, hole, 60, 12, 30, 6, ground)
  }
  const barrel = [6, 80, 236, 68] as const
  wall(pen, barrel, ember[1])
  wall(pen, barrel, ember[0], shade)
  wall(pen, barrel, ember[2], -1.2, -1.06)
  for (const stripe of [
    [118, 74.2, 168, 71.6],
    [222, 71, 246, 70],
  ] as const) {
    wall(pen, stripe, ink[0])
    wall(pen, stripe, ink[1], shade)
  }
  // The tap
  box(pen, -15, 190, 30, 26, 7, ground)
  box(pen, -8, 194, 16, 34, 6, ink[0])
  const lip = [0, 86, 22, 84] as const
  oval(pen, 0, 0, 86, 22.5, ink[0])
  wall(pen, lip, ink[0])
  wall(pen, lip, ink[1], shade)
  oval(pen, 0, 0, 86, 22.5, ink[0])
  oval(pen, 0, 1.5, MOUTH.rx, MOUTH.ry, ember[0])
}
const MOUTH = { rx: 75, ry: 17.5 }

/** The drink at the mouth, in the cooler's own place. `flow` opens it, `stop` ends it. */
export function drawMouth(pen: Pen, scheme: Scheme, flow: number, stop: number) {
  const open = flow * (1 - stop)
  if (open <= 0) return
  pen.save()
  pen.beginPath()
  pen.ellipse(0, 1.5, MOUTH.rx, MOUTH.ry, 0, 0, TURN)
  pen.clip()
  oval(pen, -24 * mix(1, 2.2, stop), 2, 58 * open, 30 * open, FINISH_COLORS[scheme].drink)
  pen.restore()
}

/** One piece of ice, 1 across. White on both boards. */
export function drawIce(pen: Pen, scheme: Scheme) {
  const [top, left, right] =
    scheme === 'chalkboard'
      ? ['#ffffff', FINISH_COLORS.chalkboard.ink[0], FINISH_COLORS.chalkboard.ink[1]]
      : ['#ffffff', '#f3e9df', '#d9cbbd']
  // prettier-ignore
  polygon(pen, [[-0.5, -0.25], [0, -0.55], [0.5, -0.25], [0, 0.05]], top)
  // prettier-ignore
  polygon(pen, [[-0.5, -0.25], [0, 0.05], [0, 0.575], [-0.5, 0.275]], left)
  // prettier-ignore
  polygon(pen, [[0.5, -0.25], [0, 0.05], [0, 0.575], [0.5, 0.275]], right)
}

const STEPS = 48
type Surface = (x: number) => number

/** Everything under a waving surface, down to `bottom`. */
export function drawWave(pen: Pen, color: string, width: number, bottom: number, at: Surface) {
  const top = Array.from({ length: STEPS + 1 }, (_, i): Point => {
    const x = (i / STEPS) * width
    return [x, at(x)]
  })
  polygon(pen, [...top, [width, bottom], [0, bottom]], color)
}

/** A light line along the front of the drink. */
export function drawCrest(
  pen: Pen,
  scheme: Scheme,
  width: number,
  at: Surface,
  time: number,
  scale: number
) {
  const xs = Array.from({ length: STEPS + 1 }, (_, i) => (i / STEPS) * width)
  const under = (x: number) => at(x) + (4 + 3 * Math.sin((x / width) * 7 + time)) * scale
  const top = xs.map((x): Point => [x, at(x)])
  const bottom = xs.reverse().map((x): Point => [x, under(x)])
  polygon(pen, [...top, ...bottom], FINISH_COLORS[scheme].ember[2])
}

/** Where the drink is `u` seconds after it left the lip, and how fast it goes. */
export interface Fall {
  at: (u: number) => { x: number; y: number; vx: number; vy: number }
  /** When it meets the drink below. */
  lands: number
}

/** The stream from the lip to the drink below. */
export function drawStream(
  pen: Pen,
  scheme: Scheme,
  { at, lands }: Fall,
  { flow, stop, time, scale }: { flow: number; stop: number; time: number; scale: number }
) {
  if (flow <= 0 || stop >= 1) return
  const { ember, drink } = FINISH_COLORS[scheme]
  const strand = (aside: number, wide: number, color: string, seed: number) => {
    const left: Point[] = []
    const right: Point[] = []
    for (let i = 0; i <= 30; i++) {
      const k = i / 30
      const u = mix(lands * stop * stop, lands * flow, k)
      const { x, y, vx, vy } = at(u)
      const speed = Math.hypot(vx, vy)
      const [nx, ny] = [vy / speed, -vx / speed]
      const down = u / lands
      let half = wide * scale * mix(1, 0.72, clamp(down * 1.6, 0, 1))
      half *= 0.9 + 0.1 * Math.sin(down * 9 - time * 20 + seed)
      // Round in front as it sets off, thin at both ends as it stops
      if (stop > 0) half *= mix(1, 0.3, stop) * Math.sin(Math.PI * Math.min(k, 0.97)) ** 0.6
      if (flow < 1) half *= Math.sqrt(1.001 - k ** 4)
      const off =
        aside * scale * (1 - stop) + Math.sin(down * 7 - time * 15 + seed) * 3 * scale * down
      left.push([x - nx * (half - off), y - ny * (half - off)])
      right.push([x + nx * (half + off), y + ny * (half + off)])
    }
    polygon(pen, [...left, ...right.reverse()], color)
  }
  strand(1, 50, ember[0], 1)
  strand(-4, 43, drink, 2)
  strand(-22, 6, ember[2], 4)
  strand(15, 3.5, ember[2], 7)
}

/** The last three drips off the lip, `time` seconds after the stream has stopped. */
export function drawDrips(
  pen: Pen,
  color: string,
  [x, y]: Point,
  level: number,
  time: number,
  s: number
) {
  for (let i = 0; i < 3; i++) {
    const t = time - i * 0.42
    if (t < 0) continue
    // It swells on the lip, then falls
    const at = y + (t < 0.18 ? t * 40 : 7 + 900 * (t - 0.18) ** 2) * s
    if (at > level) continue
    oval(pen, x, at, (6 - i) * s, (8 - i) * s * (1 + Math.min(t, 0.8) * 0.6), color)
  }
}

/** The splash standing up where the stream lands. */
export function drawCrown(
  pen: Pen,
  { ember, drink }: FinishColors,
  x: number,
  y: number,
  up: number,
  time: number,
  s: number
) {
  if (up <= 0) return
  for (const [color, size, phase] of [
    [ember[0], 1.12, 0],
    [drink, 0.86, 2],
  ] as const) {
    oval(pen, x, y, 128 * size * s, 30 * s * Math.sqrt(up), color)
    for (let i = 0; i < 8; i++) {
      const a = mix(-1, 1, i / 7)
      const waving =
        46 + 26 * Math.sin(i * 2.4 + time * 9 + phase) + 14 * Math.sin(i * 4.1 - time * 13)
      const high = waving * up * size * (0.55 + 0.75 * a * a)
      const full = Math.min(1, high / 36) * s * size
      const foot = 17 * full
      const tip = (5 + 3 * Math.sin(i * 3 + time * 7)) * full
      const [bx, by] = [x + a * 98 * size * s, y]
      const [tx, ty] = [bx + a * 44 * s, y - high * 1.15 * s]
      const length = Math.hypot(tx - bx, ty - by) || 1
      const [nx, ny] = [-(ty - by) / length, (tx - bx) / length]
      const mx = mix(bx, tx, 0.55) - a * 8 * s
      const my = mix(by, ty, 0.55)
      pen.fillStyle = color
      pen.beginPath()
      pen.moveTo(bx - nx * foot, by - ny * foot + 6 * s)
      pen.quadraticCurveTo(
        mx - nx * tip * 0.7,
        my - ny * tip * 0.7,
        tx - nx * tip * 0.8,
        ty - ny * tip * 0.8
      )
      pen.lineTo(tx + nx * tip * 0.8, ty + ny * tip * 0.8)
      pen.quadraticCurveTo(
        mx + nx * tip * 0.7,
        my + ny * tip * 0.7,
        bx + nx * foot,
        by + ny * foot + 6 * s
      )
      pen.closePath()
      pen.fill()
      if (tip > 0) oval(pen, tx, ty, tip * 1.25, tip * 1.25, color)
    }
  }
}

/** Drops the stream throws up, from the moment it lands. */
export function drawSpray(
  pen: Pen,
  { ember, drink }: FinishColors,
  x: number,
  level: number,
  time: number,
  s: number
) {
  for (let i = 0; i < 46; i++) {
    const random = seeded(i * 13 + 2)
    const t = time - random()
    if (t < 0 || t > 1.1) continue
    const across = (random() - 0.5) * 420 * t
    const up = (260 + 330 * random()) * t - 720 * t * t
    if (up < -10) continue
    const size = 3 + 7 * random()
    const color = i % 3 ? drink : ember[2]
    oval(pen, x + across * s, level - up * s, size * 0.8 * s, size * s, color)
  }
}
