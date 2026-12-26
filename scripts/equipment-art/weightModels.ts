/**
 * The rack's pieces: a dumbbell or a kettlebell of any weight, and an adjustable dumbbell. Metres,
 * z up, floor at z = 0. Iron grows by volume, softened so a light one can still be read. The disc
 * the app writes the weight on is Ember, like the equipment step's pieces (models.ts).
 */
import { BONE_ENV, rod, sphere, tube } from '../../lib/exerciseFigure/chalk/apparatus'
import { geometry, type Geometry } from '../../lib/exerciseFigure/chalk/sculpt'
import type { Vec3 } from '../../lib/exerciseFigure/types'

export type WeightSheet = 'dumbbell' | 'kettlebell' | 'adjustable'

/** Materials (apparatus.ts). The rim's paint is the board's Ember. */
const IRON = 6
const STEEL = 7
const FRAME = 9
const EMBER = 12

const E = BONE_ENV
/** Half the grip, metres. */
const GRIP = 0.062

const headRadius = (lb: number) => 0.034 + 0.0125 * Math.cbrt(lb)
const headLength = (lb: number) => 0.036 + 0.0155 * Math.cbrt(lb)
const bellRadius = (lb: number) => 0.043 + 0.0148 * Math.cbrt(lb)
/** The ball sits this far into its flat base. */
const BELL_MIDDLE = 0.94

function dumbbell(m: Geometry, lb: number) {
  const [r, length] = [headRadius(lb), headLength(lb)]
  rod(m, E, [0, 0, r], [1, 0, 0], -GRIP - 0.01, GRIP + 0.01, 0.0165, 0.002, STEEL, 20)
  for (const s of [-1, 1]) {
    rod(m, E, [0, 0, r], [s, 0, 0], GRIP, GRIP + length, r, 0.008, IRON, 10)
    for (const [x, out] of [
      [GRIP + length, s],
      [GRIP, -s],
    ])
      rod(m, E, [s * x, 0, r], [out, 0, 0], -0.002, 0.003, r * 0.8, 0.0018, EMBER, 40)
  }
}

function kettlebell(m: Geometry, lb: number) {
  const r = bellRadius(lb)
  const middle = r * BELL_MIDDLE
  const from = m.V.length
  sphere(m, E, [0, 0, middle], r, IRON, 72, 40)
  // It stands on a flat base.
  for (const v of m.V.slice(from)) v.p[2] = Math.max(v.p[2], 0.006)
  // The handle fits a hand, so it grows far less than the ball.
  const hand = 0.55 + 0.45 * (r / 0.1)
  const half = 0.056 * hand
  const low = middle + r * 0.72
  const handle: Vec3[] = [[-half * 0.86, 0, middle + r * 0.5]]
  for (let i = 0; i <= 28; i++) {
    const t = Math.PI * (1 - i / 28)
    const across = Math.cos(t)
    handle.push([
      half * Math.sign(across) * Math.abs(across) ** 0.55,
      0,
      low + 0.1 * hand * Math.sin(t) ** 0.6,
    ])
  }
  handle.push([half * 0.86, 0, middle + r * 0.5])
  tube(m, handle, 0.0165 * hand, STEEL, false, 20, E, [0, 1, 0])
  rod(m, E, [0, 0, middle], [0, -1, 0], r * 0.6, r * 1.03, r * 0.62, 0.004, EMBER, 56)
}

/** Thin plates on one handle, the last one Ember. */
function adjustable(m: Geometry, plates: number) {
  const [largest, thick, gap, grip] = [0.082, 0.0105, 0.0055, 0.064]
  rod(m, E, [0, 0, largest], [1, 0, 0], -grip - 0.012, grip + 0.012, 0.0165, 0.002, STEEL, 20)
  for (const s of [-1, 1]) {
    const along = (
      from: number,
      to: number,
      r: number,
      bevel: number,
      mat: number,
      sides: number
    ) => rod(m, E, [0, 0, largest], [s, 0, 0], from, to, r, bevel, mat, sides)
    for (let i = 0; i < plates; i++) {
      const x = grip + i * (thick + gap)
      along(x, x + thick, largest - i * 0.0028, 0.003, i === plates - 1 ? EMBER : IRON, 40)
      along(x + thick - 0.002, x + thick + gap + 0.002, 0.03, 0.001, STEEL, 20)
    }
    const end = grip + plates * (thick + gap)
    along(end - 0.003, end + 0.012, 0.036, 0.003, FRAME, 24)
  }
}

const alone = (add: (m: Geometry, n: number) => void) => (n: number) => {
  const m = geometry([])
  add(m, n)
  return m
}
export const WEIGHT_MODELS: Record<WeightSheet, (n: number) => Geometry> = {
  dumbbell: alone(dumbbell),
  kettlebell: alone(kettlebell),
  adjustable: alone(adjustable),
}

/** The middle and the radius of the disc the weight is written on. An adjustable one has none. */
export function faceOf(sheet: WeightSheet, lb: number): { at: Vec3; radius: number } {
  if (sheet === 'dumbbell') {
    const r = headRadius(lb)
    return { at: [GRIP + headLength(lb) + 0.003, 0, r], radius: r * 0.8 }
  }
  if (sheet === 'kettlebell') {
    const r = bellRadius(lb)
    return { at: [0, -r * 1.03, r * BELL_MIDDLE], radius: r * 0.62 }
  }
  return { at: [0, 0, 0], radius: 0 }
}
