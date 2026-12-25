/** What flies off when something hits: a burst of fire, a ring of chalk, dust. */
import {
  TAU,
  clamp,
  easeInOut,
  lerp,
  rgba,
  type InkColor,
  type Pen,
  type Point,
} from '../../boardInk'
import { seeded } from '../../finish/shapes'
import type { Scheme } from '../../sportTokens'
import { REDRAWS, strokeInk, type StreakColors } from '../ink'

/** Every touch adds heat. At this much the fire is white. */
export const HEAT = 7
const WHITE_FROM = 3
const WHITE: Readonly<Record<Scheme, StreakColors['fire']>> = {
  chalkboard: ['251,93,53', '255,210,179', '255,253,248'],
  whiteboard: ['224,73,31', '255,199,154', '255,250,242'],
}

/** Starts fast and lands softly. */
export const leap = (share: number) => 1 - (1 - share) ** 3.2

function blend(from: InkColor, to: InkColor, share: number): InkColor {
  const end = to.split(',')
  return from
    .split(',')
    .map((channel, i) => Math.round(lerp(Number(channel), Number(end[i]), share)))
    .join(',')
}

/** The fire's colours at this much heat. */
export function hotColors(colors: StreakColors, heat: number): StreakColors {
  const share = easeInOut(clamp((heat - WHITE_FROM) / (HEAT - WHITE_FROM)))
  if (share <= 0) return colors
  const white = WHITE[colors.scheme]
  const [a, b, c] = colors.fire
  return {
    ...colors,
    fire: [blend(a, white[0], share), blend(b, white[1], share), blend(c, white[2], share)],
  }
}

export interface Burst {
  x: number
  y: number
  radius: number
  /** Seconds since it began; below 0 it waits. */
  age: number
  life: number
  seed: number
  /** It opens this way, off a wall. Without one it opens all round. */
  angle?: number
  /** A ring of chalk that runs outwards, in place of fire. */
  ring?: boolean
}

export const older = (bursts: readonly Burst[], seconds: number): Burst[] =>
  bursts
    .map((burst) => ({ ...burst, age: burst.age + seconds }))
    .filter(({ age, life }) => age < life)

/** A burst of fire: it leaps out, then burns away from the middle. */
function drawBlaze(
  pen: Pen,
  { x, y, radius, age, life, seed, angle: open }: Burst,
  t: number,
  colors: StreakColors
): void {
  const share = age / life
  if (share >= 1 || radius < 8) return
  const redraw = Math.floor(t * REDRAWS)
  const grown = leap(clamp(share * 1.7))
  const hole = clamp((share - 0.2) / 0.8) ** 1.25
  const at = (angle: number, far: number): Point => [
    x + Math.cos(angle) * far,
    y + Math.sin(angle) * far,
  ]
  pen.save()
  if (hole > 0.01) {
    // All round it, less the hole: the two run opposite ways
    const r = radius * 3
    pen.beginPath()
    pen.moveTo(x - r, y - r)
    pen.lineTo(x + r, y - r)
    pen.lineTo(x + r, y + r)
    pen.lineTo(x - r, y + r)
    pen.closePath()
    const count = 22
    for (let i = 0; i <= count; i++) {
      const random = seeded(seed + (i % count) * 3)()
      const angle = (-i / count) * TAU
      const far = radius * 1.5 * hole * (i % 2 ? 0.62 + 0.2 * random : 0.86 + 0.3 * random)
      if (i) pen.quadraticCurveTo(...at(angle + 0.143, far * 0.8), ...at(angle, far))
      else pen.moveTo(...at(angle, far))
    }
    pen.closePath()
    pen.clip()
  }
  for (let layer = 0; layer < 3; layer++) {
    const count = [19, 15, 11][layer]
    const jitter = seeded(seed + redraw * 5 + layer)
    const reach = radius * [1, 0.68, 0.38][layer] * (0.3 + 0.7 * grown)
    const tongues = Array.from({ length: count }, (_, i) => {
      const random = seeded(seed + layer * 31 + i * 7)
      const angle = ((i + (random() - 0.5) * 0.55) / count) * TAU
      const facing = open === undefined ? 1 : 0.3 + 0.7 * Math.max(0, Math.cos(angle - open))
      // Fire rises
      const up = 1 + 0.34 * Math.max(0, -Math.sin(angle)) - 0.12 * Math.max(0, Math.sin(angle))
      const size = [1.12, 0.8, 0.6][i % 3]
      return {
        angle,
        tip: reach * (0.7 + 0.36 * random()) * size * facing * up * (1 + (jitter() - 0.5) * 0.14),
        valley: reach * facing * (0.4 + 0.08 * random()),
        curl: (random() - 0.5) * 0.5 + Math.cos(angle) * -0.22 + 0.1 * Math.sin(t * 5 + i),
      }
    })
    pen.fillStyle = rgba(colors.fire[layer])
    pen.beginPath()
    tongues.forEach(({ angle, tip, valley, curl }, i) => {
      const next = tongues[(i + 1) % count]
      const before = tongues[(i + count - 1) % count]
      const after = (next.angle + (i === count - 1 ? TAU : 0) - angle) / 2
      const back = (angle - (before.angle - (i ? 0 : TAU))) / 2
      if (!i) pen.moveTo(...at(angle - back, (before.valley + valley) / 2))
      pen.bezierCurveTo(
        ...at(angle - back * 0.75, valley * 1.35),
        ...at(angle + curl * 0.1 - back * 0.12, tip * 0.72),
        ...at(angle + curl * 0.5, tip)
      )
      pen.bezierCurveTo(
        ...at(angle + curl * 0.35 + after * 0.2, tip * 0.66),
        ...at(angle + after * 0.95, valley * 1.3),
        ...at(angle + after, (valley + next.valley) / 2)
      )
    })
    pen.closePath()
    pen.fill()
    if (layer === 2) continue
    for (let i = 0; i < 10; i++) {
      const random = seeded(seed + i * 13 + redraw)
      const angle = random() * TAU
      const far = reach * (0.35 + 0.3 * random())
      strokeInk(
        pen,
        [at(angle, far), at(angle + 0.05, far * 1.25), at(angle + 0.02, far * 1.5)],
        1.6 + 1.6 * random(),
        i + redraw,
        colors.fire[layer + 1],
        colors,
        { alpha: 0.55, taper: 8 }
      )
    }
  }
  pen.restore()
}

/** Chalk dashes that run outwards. */
function drawWave(pen: Pen, { x, y, radius, age, life }: Burst, colors: StreakColors): void {
  const share = age / life
  const far = radius * leap(share)
  const count = 40
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * TAU
    strokeInk(
      pen,
      [
        [x + Math.cos(angle) * far, y + Math.sin(angle) * far],
        [x + Math.cos(angle + 0.05) * far * 1.01, y + Math.sin(angle + 0.05) * far * 1.01],
      ],
      4 * (1 - share) + 1,
      i + 3,
      colors.words,
      colors,
      { alpha: (1 - share) * 0.7, taper: 3 }
    )
  }
}

/** With no fire burning there is none to burst: every hit is a ring of chalk. */
export function drawBursts(
  pen: Pen,
  bursts: readonly Burst[],
  t: number,
  colors: StreakColors,
  burns: boolean
): void {
  for (const burst of bursts) {
    if (burst.age < 0) continue
    if (burst.ring || !burns) drawWave(pen, burst, colors)
    else drawBlaze(pen, burst, t, colors)
  }
}

/** Short chalk rays round a point, `left` going from 1 to 0. */
export function drawRays(
  pen: Pen,
  [x, y]: Point,
  left: number,
  colors: StreakColors,
  from = 14
): void {
  const far = from + (1 - left) * 92
  for (let i = 0; i < 11; i++) {
    const angle = (i / 11) * TAU + 0.2
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    strokeInk(
      pen,
      [
        [x + cos * far * 0.72, y + sin * far * 0.72],
        [x + cos * far * 1.08, y + sin * far * 1.08],
      ],
      3.2,
      i + 3,
      colors.words,
      colors,
      { alpha: left, taper: 3 }
    )
  }
}
