import { BLUE, CREAM, EMBER, INK, NAVY } from './colors'
import { ramp } from './curves'
import { skin } from './parts'
import { Shape } from './shape'
import { PI, chain, clamp, rotateY, scale, translate, type Vec3 } from './space'

const LONG = 0.66
/** Where the laces come out, on a shoe standing at the origin with its toe toward +x. */
export const LACES: Vec3 = [-0.045, 0, 0.238]

// The shoe in slices from heel (0) to toe (1): half its width, the bottom and top of the sole,
// and how far the upper stands above the sole.
const width = (t: number) =>
  ramp(
    [
      [0, 0.012],
      [0.03, 0.05],
      [0.14, 0.083],
      [0.36, 0.077],
      [0.56, 0.09],
      [0.76, 0.107],
      [0.9, 0.088],
      [0.97, 0.05],
      [1, 0.01],
    ],
    t
  )
const soleBottom = (t: number) =>
  0.045 * clamp((t - 0.72) / 0.28) ** 2 + 0.02 * clamp((0.1 - t) / 0.1) ** 2
const soleTop = (t: number) =>
  ramp(
    [
      [0, 0.085],
      [0.5, 0.072],
      [0.8, 0.066],
      [1, 0.075],
    ],
    t
  )
const upperHeight = (t: number) =>
  ramp(
    [
      [0, 0.12],
      [0.05, 0.17],
      [0.2, 0.15],
      [0.33, 0.185],
      [0.42, 0.175],
      [0.62, 0.108],
      [0.85, 0.06],
      [1, 0.025],
    ],
    t
  )

const along = (t: number) => (t - 0.5) * LONG
/** Slices sit closer together at the heel and the toe, where the shoe curves most. */
const slice = (v: number) => (1 - Math.cos(v * PI)) / 2

/** A running shoe standing on the floor. */
export function runningShoe() {
  const shoe = new Shape()
  const squarer = (q: number) => Math.sign(q) * Math.abs(q) ** 0.45
  skin(
    shoe,
    20,
    34,
    (u, v) => {
      const t = slice(v)
      const across = Math.cos(u * PI * 2)
      const up = Math.sin(u * PI * 2)
      const low = soleBottom(t)
      const high = soleTop(t)
      return [
        along(t) + (t - 0.5) * 0.03,
        width(t) * 1.13 * squarer(across) * (up > 0 ? 0.94 : 1),
        (low + high) / 2 + ((high - low) / 2) * squarer(up),
      ]
    },
    (u) => (u > 0.56 && u < 0.94 ? EMBER : CREAM),
    { loop: true }
  )

  const upper = (u: number, t: number, wider = 1): Vec3 => {
    const across = Math.cos(u * PI)
    return [
      along(t),
      width(t) * wider * Math.sign(across) * Math.abs(across) ** 0.72,
      soleTop(t) - 0.012 + upperHeight(t) * Math.sin(u * PI) ** 0.72,
    ]
  }
  skin(
    shoe,
    18,
    40,
    (u, v) => upper(u, slice(v)),
    (_, v) => (slice(v) < 0.07 ? EMBER : slice(v) > 0.915 ? BLUE : NAVY)
  )
  // The stripe on each side
  for (const far of [false, true])
    skin(
      shoe,
      8,
      1,
      (u, v) => {
        const height = 0.03 + u * 0.26
        const t = 0.47 + height * 0.42 + (far ? 1 - v : v) * 0.07
        return upper(far ? 1 - height : height, t, 1.035)
      },
      CREAM
    )

  // The opening, its padded edge and the tongue
  const collar = Array.from({ length: 24 }, (_, i): Vec3 => {
    const c = Math.cos((i / 24) * PI * 2)
    const s = Math.sin((i / 24) * PI * 2)
    return [along(0.2) + c * 0.092, s * 0.052, soleTop(0.2) + 0.142 + c * 0.014 + 0.012 * c * c]
  })
  shoe.tube(collar, 0.016, BLUE, true, 10)
  shoe.ball(1, INK, chain(translate(along(0.2), 0, soleTop(0.2) + 0.138), scale(0.09, 0.05, 0.022)))
  shoe.box(
    [0, 0, 0],
    [0.012, 0.036, 0.05],
    BLUE,
    chain(translate(along(0.36), 0, soleTop(0.36) + 0.195), rotateY(-0.35))
  )
  for (let row = 0; row < 4; row++) {
    const t = 0.43 + row * 0.065
    const half = 0.052 + row * 0.004
    const lace = Array.from({ length: 7 }, (_, k): Vec3 => {
      const y = (k / 3 - 1) * half
      const over = (1 - (y / width(t)) ** 2 * 0.5) ** 0.72
      return [along(t), y, soleTop(t) + upperHeight(t) * over - 0.002]
    })
    shoe.tube(lace, 0.0085, CREAM, false, 8)
  }
  return shoe
}
