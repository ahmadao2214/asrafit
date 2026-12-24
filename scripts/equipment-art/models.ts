/**
 * The equipment step's pieces, in the figure's own shapes and materials. Metres, z up, floor at
 * z = 0. Ember goes on one part of each piece: what the hand, the back or the eye goes to first.
 */
import {
  BONE_ENV,
  barOrDumbbell,
  box,
  env,
  rod,
  sphere,
  tube,
} from '../../lib/exerciseFigure/chalk/apparatus'
import { geometry, type Geometry } from '../../lib/exerciseFigure/chalk/sculpt'
import { add, cross, mul, sub, unit } from '../../lib/exerciseFigure/chalk/pose'
import type { Vec3 } from '../../lib/exerciseFigure/types'
import type { HOME_GEAR } from '../../lib/trainingEquipment'

/** Materials (apparatus.ts). The rim's paint is the board's Ember. */
const IRON = 6
const STEEL = 7
const PAD = 8
const FRAME = 9
const EMBER = 12

const E = BONE_ENV
const DEGREE = Math.PI / 180

interface Placing {
  at?: Vec3
  /** About z, degrees. */
  turn?: number
  /** Towards the back, degrees. */
  tip?: number
  /** Across the picture, degrees. */
  roll?: number
  scale?: number
}

/** Moves what `build` adds: roll, tip, turn, scale, then `at`. */
function place(m: Geometry, build: () => void, options: Placing = {}) {
  const { at = [0, 0, 0], turn = 0, tip = 0, roll = 0, scale = 1 } = options
  const from = m.V.length
  build()
  const spin = (a: number, b: number, angle: number) => {
    const [c, s] = [Math.cos(angle * DEGREE), Math.sin(angle * DEGREE)]
    return [a * c - b * s, a * s + b * c]
  }
  const rotate = ([x, y, z]: Vec3): Vec3 => {
    ;[x, z] = spin(x, z, roll)
    ;[y, z] = spin(y, z, tip)
    ;[x, y] = spin(x, y, turn)
    return [x, y, z]
  }
  for (const v of m.V.slice(from)) {
    const p = rotate(v.p)
    v.p = [p[0] * scale + at[0], p[1] * scale + at[1], p[2] * scale + at[2]]
    v.n = rotate(v.n)
  }
}

/** Paints one material of what `build` adds. */
function repaint(m: Geometry, from: number, to: number, build: () => void) {
  const start = m.V.length
  build()
  for (const v of m.V.slice(start)) if (v.mat === from) v.mat = to
}

/** The demos' own dumbbell and barbell, their plate faces Ember. */
const dumbbell = (m: Geometry, placing: Placing) =>
  repaint(m, FRAME, EMBER, () => place(m, () => barOrDumbbell(m, E, true), placing))
const barbell = (m: Geometry, placing: Placing) =>
  repaint(m, FRAME, EMBER, () => place(m, () => barOrDumbbell(m, E, false), placing))
/** The demos' own flat bench, its pad Ember. */
const bench = (m: Geometry, placing: Placing) =>
  repaint(m, PAD, EMBER, () => place(m, () => env(m, 'bench', [0.56, 0.15, 0.44, 0.08]), placing))

/** A smooth kettlebell. The demos' is cut from a 7 mm grid, and this close the steps show. */
function kettlebell(m: Geometry, placing: Placing) {
  place(
    m,
    () => {
      const from = m.V.length
      sphere(m, E, [0, 0, 0.094], 0.1, IRON, 72, 40)
      // It stands on a flat base.
      for (const v of m.V.slice(from)) v.p[2] = Math.max(v.p[2], 0.006)
      const [half, low, high] = [0.058, 0.165, 0.262]
      const handle: Vec3[] = [[-0.05, 0, 0.15]]
      for (let i = 0; i <= 28; i++) {
        const t = Math.PI * (1 - i / 28)
        const across = Math.cos(t)
        handle.push([
          half * Math.sign(across) * Math.abs(across) ** 0.55,
          0,
          low + (high - low) * Math.sin(t) ** 0.6,
        ])
      }
      handle.push([0.05, 0, 0.15])
      tube(m, handle, 0.0165, STEEL, false, 20, E, [0, 1, 0])
    },
    placing
  )
}

/** Some equipment: two dumbbells and a kettlebell. */
function kit(m: Geometry) {
  dumbbell(m, { at: [-0.5, -0.5, 0.02], turn: 20, scale: 4 })
  dumbbell(m, { at: [-0.34, 0.24, 0.02], turn: 20, scale: 4 })
  kettlebell(m, { at: [0.72, 0.62, 0], turn: -28, scale: 3.7 })
}

/** Full gym: a power rack with a loaded bar, and a bench inside. */
function rack(m: Geometry) {
  const [half, near, far, top, post] = [0.5, -0.42, 0.42, 2.05, 0.034]
  for (const side of [-half, half]) {
    for (const y of [near, far]) box(m, [side, y, top / 2], [post, post, top / 2], 0.006, FRAME)
    box(m, [side, 0, top - post], [post, far, post], 0.006, FRAME)
    box(m, [side, 0, 0.03], [post, far + 0.16, 0.03], 0.006, IRON)
    // The hook under the bar, and the safety arm below it.
    box(m, [side, near - 0.07, 1.24], [0.02, 0.05, 0.02], 0.005, STEEL)
    box(m, [side, near - 0.125, 1.265], [0.02, 0.012, 0.05], 0.005, STEEL)
    rod(m, E, [side, 0, 0.74], [0, 1, 0], near, far, 0.02, 0.004, STEEL, 16)
  }
  rod(m, E, [0, near, top - 0.05], [1, 0, 0], -half, half, 0.019, 0.003, STEEL, 16)
  box(m, [0, far, top - post], [half, post, post], 0.006, FRAME)
  box(m, [0, far, 0.32], [half, post, post], 0.006, FRAME)
  barbell(m, { at: [0, near - 0.085, 1.08505] })
  bench(m, { at: [0, -0.28, 0], turn: 90 })
}

/** A flat strap along `points`: `wide` across `side`, `thick` through. Halves, metres. */
function strap(
  m: Geometry,
  points: readonly Vec3[],
  [wide, thick]: readonly [number, number],
  mat: number,
  { side = [0, 1, 0], closed = false }: { side?: Vec3; closed?: boolean } = {}
) {
  const n = points.length
  const rows = closed ? [...points.keys(), 0] : [...points.keys()]
  const squared = (x: number) => Math.sign(x) * Math.abs(x) ** 0.4
  m.loft('strap', 20, rows, (k, x, y) => {
    const before = points[closed ? (k + n - 1) % n : Math.max(0, k - 1)]
    const after = points[closed ? (k + 1) % n : Math.min(n - 1, k + 1)]
    const out = unit(cross(unit(sub(after, before)), side))
    const offset = add(mul(out, thick * squared(x)), mul(side, wide * squared(y)))
    return { p: mul(add(points[k], offset), 1000), b: [E, E, 0], mat }
  })
}

/** A curve through `points`, for a tube or a strap. */
function curve(points: readonly Vec3[], steps = 10): Vec3[] {
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))]
  const out: Vec3[] = []
  for (let i = 0; i < points.length - 1; i++)
    for (let s = 0; s < steps; s++) {
      const t = s / steps
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
      out.push(
        [0, 1, 2].map(
          (k) =>
            0.5 *
            (2 * b[k] +
              (c[k] - a[k]) * t +
              (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
              (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)
        ) as unknown as Vec3
      )
    }
  out.push(points[points.length - 1])
  return out
}

/** A grip along x with a triangle of webbing that meets at `up` over it. */
function handle(m: Geometry, [half, up, grip]: Vec3, grips: number, straps: number) {
  rod(m, E, [0, 0, 0], [1, 0, 0], -half, half, grip, grip * 0.4, grips, 24)
  for (const s of [-1, 1])
    strap(
      m,
      curve([
        [s * half * 0.93, 0, 0],
        [s * half * 0.88, 0, up * 0.3],
        [0, 0, up],
      ]),
      [grip * 0.7, grip * 0.2],
      straps
    )
}

type Gear = (typeof HOME_GEAR)[number]

/** One piece for each tile of the gear sheet. */
const gear: Record<Gear, (m: Geometry) => void> = {
  dumbbell: (m) => dumbbell(m, { at: [0, 0, 0.006] }),
  kettlebell(m) {
    kettlebell(m, {})
    // Its weight is on the front, where the dumbbell's is.
    rod(m, E, [0, 0, 0.094], [0, -1, 0], 0.07, 0.102, 0.05, 0.004, EMBER, 48)
  },
  bench: (m) => bench(m, {}),
  medicine_ball(m) {
    const [r, bands] = [0.14, 72]
    place(
      m,
      () => {
        sphere(m, E, [0, 0, 0], r, IRON, 72, 48)
        for (const middle of [-0.42, 0.42]) {
          const rows = Array.from({ length: 7 }, (_, i) => middle + ((i - 3) / 3) * 0.13)
          m.loft('band', bands, rows, (tilt, x, y) => ({
            p: mul([Math.cos(tilt) * x, Math.cos(tilt) * y, Math.sin(tilt)], r * 1008),
            b: [E, E, 0],
            mat: EMBER,
          }))
        }
      },
      { at: [0, 0, r], roll: -24, tip: 10 }
    )
  },
  box(m) {
    box(m, [0, 0, 0.23], [0.3, 0.25, 0.23], 0.012, FRAME)
    box(m, [0, 0, 0.49], [0.3, 0.25, 0.03], 0.012, EMBER)
    // The hole to carry it by.
    box(m, [0, -0.25, 0.32], [0.075, 0.002, 0.022], 0.0018, IRON)
  },
  pull_up_bar(m) {
    const [post, over, top] = [0.42, 0.6, 1.0]
    for (const s of [-post, post]) {
      box(m, [s, 0, top / 2 + 0.03], [0.032, 0.032, top / 2], 0.008, FRAME)
      box(m, [s, 0, 0.022], [0.042, 0.26, 0.022], 0.008, IRON)
    }
    rod(m, E, [0, 0, top], [1, 0, 0], -post, post, 0.024, 0.003, STEEL, 20)
    for (const s of [-1, 1]) {
      const ends = curve(
        [
          [s * post, 0, top],
          [s * (post + 0.08), 0, top],
          [s * over, 0, top - 0.1],
        ],
        6
      )
      tube(m, s > 0 ? ends : ends.reverse(), 0.036, EMBER, false, 20, E, [0, 1, 0])
    }
  },
  // Pulled up by both handles, as if held under a foot.
  band(m) {
    const [out, up, lean] = [0.34, 0.36, 0.09]
    const half: Vec3[] = [
      [0, 0, 0.018],
      [0.13, 0, 0.026],
      [0.24, 0, 0.11],
      [out - lean * 0.4, 0, up - 0.12],
      [out, 0, up],
    ]
    const left = half.slice(1).map(([x, y, z]): Vec3 => [-x, y, z])
    tube(m, curve([...left.reverse(), ...half]), 0.0175, EMBER, false, 20, E, [0, 1, 0])
    for (const s of [-1, 1])
      place(m, () => handle(m, [0.105, 0.155, 0.027], IRON, FRAME), {
        at: [s * (out + 0.045), 0, up + 0.145],
        roll: 180 - s * 16,
      })
  },
  suspension_trainer(m) {
    const [top, knot, grip] = [0.66, 0.56, 0.12]
    strap(
      m,
      [
        [0, 0, top],
        [0, 0, knot],
      ],
      [0.034, 0.008],
      IRON
    )
    // What it hangs from, and the ring the two straps meet at.
    rod(m, E, [0, 0, top], [1, 0, 0], -0.07, 0.07, 0.03, 0.009, STEEL, 24)
    box(m, [0, 0, knot], [0.042, 0.014, 0.022], 0.005, STEEL)
    for (const s of [-1, 1]) {
      strap(
        m,
        [
          [0, 0, knot],
          [s * 0.28, 0, grip + 0.17],
        ],
        [0.03, 0.008],
        FRAME
      )
      place(m, () => handle(m, [0.125, 0.18, 0.034], EMBER, FRAME), {
        at: [s * 0.3, 0, grip],
        roll: s * 7,
      })
    }
  },
}

const model = (build: (m: Geometry) => void) => () => {
  const m = geometry([])
  build(m)
  return m
}
export const MODELS = {
  kit: model(kit),
  rack: model(rack),
  ...(Object.fromEntries(Object.entries(gear).map(([k, v]) => [k, model(v)])) as Record<
    Gear,
    () => Geometry
  >),
}
export type Still = keyof typeof MODELS
