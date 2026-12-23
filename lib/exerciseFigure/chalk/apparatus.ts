/**
 * Chalk mesh: props and the environment, built per clip in the body's vertex layout (sculpt.ts).
 *
 * Kettlebell, barbell, dumbbell, bench, box and high bar are ported from the approved Round 3D
 * prototype (`engine/pipeline/apparatus.mjs`) and match it byte for byte. The other kinds the
 * clips use (medicine ball, trap bar, dowel, low bar, dip bars, incline bench, foam roller,
 * stability ball, wall) follow the analytic shapes the ray-marched renderer draws
 * (`renderer/figureWgsl.ts`: `prop_sdf_local`, `env_sdf_mat`), meshed with the same lofts.
 *
 * Bones: 55 = the prop (propM), 56 = the second prop (prop2M), 57 = the environment (envM), 58 = the
 * air bike's cranks (crank.ts).
 * Each piece is in its bind space, metres. Materials: 6 dark iron, 7 bright steel, 8 pad /
 * surface, 9 frame. From 10 up they are the ball's and the hoop's own paint (`apparatusPaint` in
 * shader.ts): 10 leather, 11 seam (drawn per pixel, never on a vertex), 12 rim, 13 board,
 * 14 board line, 15 net, 16 shooter's square.
 */
import { loadPropSdf } from '../props'
import {
  AIR_BIKE,
  AIR_BIKE_ARM,
  BARBELL_CENTRE,
  BASKETBALL_RADIUS,
  DOWEL_HALF_LEN,
  DOWEL_RADIUS,
  DUMBBELL_CENTRE,
  HOOP,
  MEDBALL_CENTRE,
  MEDBALL_RADIUS,
  TRAPBAR_HALF_GRIP_X,
  TRAPBAR_HALF_LEN_Y,
  TRAPBAR_PLATE_FROM,
  TRAPBAR_PLATE_R,
  TRAPBAR_PLATE_TO,
  TRAPBAR_SLEEVE_TO,
  CABLE_BAR_BEND,
  CABLE_BAR_DROP,
  CABLE_BAR_HALF_LEN,
  CABLE_BAR_RADIUS,
  CABLE_RADIUS,
  LAT_MACHINE,
  ROWER,
  ROWER_HANDLE,
  ROWER_SEAT,
  SKI_ERG,
  SKI_HANDLE,
} from '../rig/constants'
import type { ClipConsts, EnvKind, PropKind, Vec3 } from '../types'
import { add, cross, len, mul, sub, unit } from './pose'
import { geometry, type ChalkMesh, type Geometry, type MeshBuffers } from './sculpt'

export const BONE_PROP = 55
export const BONE_PROP2 = 56
export const BONE_ENV = 57
export const BONE_CRANK = 58

const MAT_IRON = 6
const MAT_STEEL = 7
const MAT_PAD = 8
const MAT_FRAME = 9
const MAT_LEATHER = 10
const MAT_RIM = 12
const MAT_BOARD = 13
const MAT_LINE = 14
const MAT_NET = 15
const MAT_SQUARE = 16

/** The kettlebell's surface-nets mesh in its bind space, built once from the shipped grid. */
interface Cached {
  p: Float64Array
  n: Float64Array
  mat: Uint8Array
  i: Uint32Array
}
let kettlebell: Cached | null = null

// Surface nets on the shipped, signed 7 mm grid. Each active voxel contributes
// a vertex at the mean of its sign crossings and quads share indices.
function buildKettlebell(): Cached {
  const grid = loadPropSdf('kettlebell')
  if (!grid) throw Error('kettlebell grid missing')
  const {
    data,
    shape: [nx, ny, nz],
    voxelM,
    ijk0,
  } = grid
  const delta = [ny * nz, nz, 1]
  const ids = new Int32Array(data.length).fill(-1)
  const P: number[] = []
  const Nn: number[] = []
  const M: number[] = []
  const I: number[] = []
  for (let i = 0; i < nx - 1; i++)
    for (let j = 0; j < ny - 1; j++)
      for (let k = 0; k < nz - 1; k++) {
        const idx = i * delta[0] + j * nz + k
        const ps: Vec3[] = []
        const normal: Vec3 = [0, 0, 0]
        const edges: number[] = []
        for (let c = 0; c < 8; c++) {
          const d: Vec3 = [c & 1, (c >> 1) & 1, (c >> 2) & 1]
          const p = idx + d[0] * delta[0] + d[1] * nz + d[2]
          const a = data[p] - 128
          for (let t = 0; t < 3; t++)
            if (!d[t]) {
              const b = data[p + delta[t]] - 128
              normal[t] += b - a
              if (a < 0 !== b < 0) {
                const q = d.slice() as Vec3
                q[t] += a / (a - b)
                ps.push(q)
                if (!c) edges.push(t)
              }
            }
        }
        if (!ps.length) continue
        const p = mul(add(add(ijk0 as Vec3, [i, j, k]), mul(ps.reduce(add), 1 / ps.length)), voxelM)
        const n = unit(normal)
        const id = (ids[idx] = P.length / 3)
        P.push(p[0], p[1], p[2])
        Nn.push(n[0], n[1], n[2])
        M.push(p[2] > 0.162 ? MAT_STEEL : MAT_IRON)
        for (const t of edges) {
          const a = delta[(t + 1) % 3]
          const b = delta[(t + 2) % 3]
          const A = ids[idx - a]
          const B = ids[idx - b]
          const C = ids[idx - a - b]
          if (Math.min(A, B, C) >= 0)
            I.push(...(data[idx] < 128 ? [id, A, C, id, C, B] : [id, B, C, id, C, A]))
        }
      }
  return {
    p: Float64Array.from(P),
    n: Float64Array.from(Nn),
    mat: Uint8Array.from(M),
    i: Uint32Array.from(I),
  }
}

function bell(m: Geometry, bone: number): void {
  const kb = (kettlebell ??= buildKettlebell())
  const start = m.V.length
  for (let v = 0; v < kb.mat.length; v++)
    m.vertex(
      [kb.p[v * 3], kb.p[v * 3 + 1], kb.p[v * 3 + 2]],
      [kb.n[v * 3], kb.n[v * 3 + 1], kb.n[v * 3 + 2]],
      [bone, bone, 0],
      kb.mat[v]
    )
  for (let k = 0; k < kb.i.length; k++) m.I.push(start + kb.i[k])
}

/** A bevelled cylinder along `u` from `lo` to `hi` (metres from `o`). */
function rod(
  m: Geometry,
  bone: number,
  o: Vec3,
  u: Vec3,
  lo: number,
  hi: number,
  r: number,
  bevel: number,
  mat: number,
  N = 28
): void {
  const a = unit(cross(u, Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]))
  const b = cross(u, a)
  const rows: [number, number][] = [
    [lo, 0.08 * r],
    [lo, r - bevel],
    [lo + bevel * 0.28, r - bevel * 0.28],
    [lo + bevel, r],
    [hi - bevel, r],
    [hi - bevel * 0.28, r - bevel * 0.28],
    [hi, r - bevel],
    [hi, 0.08 * r],
  ]
  m.loft('rod', N, rows, ([t, w], x, y) => ({
    p: mul(add(add(o, mul(u, t)), add(mul(a, w * x), mul(b, w * y))), 1000),
    b: [bone, bone, 0],
    mat,
  }))
}

/** A wire hoop of radius `R` about `c`, facing along x. */
function hoop(m: Geometry, bone: number, c: Vec3, R: number, r: number, mat: number): void {
  // Rows go round the hoop, backwards so the wire's normals face out.
  const rows = Array.from({ length: 49 }, (_, i) => (-i / 48) * 2 * Math.PI)
  m.loft('hoop', 8, rows, (a, x, y) => {
    const out = R + x * r
    return {
      p: mul(add(c, [y * r, Math.cos(a) * out, Math.sin(a) * out]), 1000),
      b: [bone, bone, 0],
      mat,
    }
  })
}

/** The shader's capsule (segment `p`..`q`, radius `r`) as a rod with half-round ends. */
function capsule(
  m: Geometry,
  bone: number,
  p: Vec3,
  q: Vec3,
  r: number,
  mat: number,
  N = 20
): void {
  const d = sub(q, p)
  rod(m, bone, p, unit(d), -r * 0.6, len(d) + r * 0.6, r, r * 0.6, mat, N)
}

/** A sphere about `c`. */
function sphere(m: Geometry, bone: number, c: Vec3, r: number, mat: number, N = 32, R = 18): void {
  // Rows run from the south pole to the north so the loft's normals face out.
  const rows = Array.from({ length: R }, (_, i) => Math.PI * (1 - (i + 0.5) / R))
  m.loft('sphere', N, rows, (phi, x, y) => ({
    p: mul(add(c, mul([Math.sin(phi) * x, Math.sin(phi) * y, Math.cos(phi)], r)), 1000),
    b: [bone, bone, 0],
    mat,
  }))
}

/**
 * A rounded box: half extents `[w, h, l]` about `[x, y, z]`, edge radius `e`. `turn`, when
 * given, rotates the finished box through `pivot` about the y axis (incline bench backrest), or
 * about the x axis (rower beam and footplates).
 */
function box(
  m: Geometry,
  [x, y, z]: Vec3,
  [w, h, l]: Vec3,
  e: number,
  mat: number,
  turn?: { pivot: Vec3; angle: number; axis?: 'x' | 'y' },
  bone = BONE_ENV
): void {
  const ring: [number, number][] = [
    [-l, e],
    [-l + e * 0.32, e * 0.32],
    [-l + e, 0],
    [l - e, 0],
    [l - e * 0.32, e * 0.32],
    [l, e],
  ]
  const ca = turn ? Math.cos(turn.angle) : 1
  const sa = turn ? Math.sin(turn.angle) : 0
  m.loft('box', 16, ring, ([t, r], _a, _b, _i, theta) => {
    const quadrant = Math.floor(((theta + 0.001) * 2) / Math.PI)
    const u = (quadrant * Math.PI) / 2 + ((Math.round((theta * 8) / Math.PI) % 4) * Math.PI) / 6
    const sx = Math.sign(Math.cos(((quadrant + 0.5) * Math.PI) / 2))
    const sy = Math.sign(Math.sin(((quadrant + 0.5) * Math.PI) / 2))
    let p: Vec3 = [
      x + sx * (w - e) + Math.cos(u) * (e - r * 0.99),
      y + sy * (h - e) + Math.sin(u) * (e - r * 0.99),
      z + t,
    ]
    if (turn) {
      // backrest frame -> bench frame: x' = x cos - z sin, z' = x sin + z cos about the pivot
      const q = sub(p, turn.pivot)
      p = add(
        turn.pivot,
        turn.axis === 'x'
          ? [q[0], q[1] * ca - q[2] * sa, q[1] * sa + q[2] * ca]
          : [q[0] * ca - q[2] * sa, q[1], q[0] * sa + q[2] * ca]
      )
    }
    return { p: mul(p, 1000), b: [bone, bone, 0], mat }
  })
}

function barOrDumbbell(m: Geometry, bone: number, db: boolean): void {
  const o: Vec3 = db ? [...DUMBBELL_CENTRE] : [...BARBELL_CENTRE]
  const u: Vec3 = db ? [1, 0, 0] : unit([1, 0, 0.0012])
  const end = db ? 0.075 : 0.558
  rod(m, bone, o, u, -end, end, db ? 0.017 : 0.0135, 0.002, MAT_STEEL, 16)
  for (const s of [-1, 1]) {
    const dir = mul(u, s)
    const a = db ? 0.068 : 0.558
    const b = db ? 0.169 : 0.684
    const r = db ? 0.068 : 0.193
    rod(m, bone, o, dir, a, b, r, db ? 0.008 : 0.01, MAT_IRON, db ? 10 : 40)
    if (!db) rod(m, bone, o, dir, 0.545, 0.812, 0.025, 0.004, MAT_STEEL, 20)
    for (const [t, sign] of [
      [a, -1],
      [b, 1],
    ]) {
      const p = add(o, mul(dir, t))
      rod(m, bone, p, mul(dir, sign), -0.002, 0.002, r * 0.81, 0.0018, MAT_FRAME, 28)
      rod(m, bone, p, mul(dir, sign), 0.001, 0.004, r * 0.31, 0.0014, MAT_STEEL, 20)
    }
  }
}

function trapbar(m: Geometry, bone: number): void {
  const gx = TRAPBAR_HALF_GRIP_X
  const gy = TRAPBAR_HALF_LEN_Y
  for (const s of [-1, 1]) {
    capsule(m, bone, [s * gx, -gy, 0], [s * gx, gy, 0], 0.016, MAT_STEEL)
    capsule(m, bone, [-gx, s * gy, 0], [gx, s * gy, 0], 0.016, MAT_STEEL)
    const dir: Vec3 = [s, 0, 0]
    rod(m, bone, [0, 0, 0], dir, gx, TRAPBAR_SLEEVE_TO, 0.024, 0.004, MAT_STEEL, 20)
    rod(
      m,
      bone,
      [0, 0, 0],
      dir,
      TRAPBAR_PLATE_FROM,
      TRAPBAR_PLATE_TO,
      TRAPBAR_PLATE_R,
      0.008,
      MAT_IRON,
      40
    )
  }
}

/** Lat bar with angled ends, a clamp (rig/constants.ts). */
function cableBar(m: Geometry, bone: number): void {
  const r = CABLE_BAR_RADIUS
  rod(m, bone, [0, 0, 0], [1, 0, 0], -CABLE_BAR_BEND, CABLE_BAR_BEND, r, 0.003, MAT_STEEL, 16)
  for (const s of [-1, 1]) {
    const from: Vec3 = [s * CABLE_BAR_BEND, 0, 0]
    const to: Vec3 = [s * CABLE_BAR_HALF_LEN, 0, -CABLE_BAR_DROP]
    capsule(m, bone, from, to, r, MAT_STEEL, 16)
    // Rubber grips on the angled ends.
    const d = unit(sub(to, from))
    rod(m, bone, from, d, 0.03, len(sub(to, from)) - 0.005, r + 0.005, 0.004, MAT_PAD, 16)
  }
  rod(m, bone, [0, 0, 0], [0, 0, 1], -0.012, 0.034, 0.023, 0.004, MAT_FRAME, 16)
}

/** The ball, with shallow grooves under the seams the shader paints (`ballSeam`). */
function basketball(m: Geometry, bone: number): void {
  const R = 56
  const rows = Array.from({ length: R }, (_, i) => Math.PI * (1 - (i + 0.02) / (R - 1 + 0.04)))
  m.loft('ball', 84, rows, (phi, x, y) => {
    const d: Vec3 = [Math.sin(phi) * x, Math.sin(phi) * y, Math.cos(phi)]
    // Two great circles and the two curved seams, as distance on the unit ball.
    const curve = Math.abs(Math.hypot(Math.abs(d[0]) - 1.02, d[2]) - 0.66)
    const seam = Math.min(Math.abs(d[1]), Math.abs(d[2]), curve)
    const groove = 1 - Math.min(1, seam / 0.05)
    return {
      p: mul(d, 1000 * BASKETBALL_RADIUS * (1 - 0.018 * groove)),
      b: [bone, bone, 0],
      mat: MAT_LEATHER,
    }
  })
}

/** Two rubber grips on a bar, and a yoke that gathers them to the chain. */
function rowerHandle(m: Geometry, bone: number): void {
  const { halfLen, r, gripFrom, hook, chainR } = ROWER_HANDLE
  rod(
    m,
    bone,
    [0, 0, 0],
    [1, 0, 0],
    -halfLen + 0.01,
    halfLen - 0.01,
    r - 0.002,
    0.003,
    MAT_STEEL,
    16
  )
  for (const s of [-1, 1]) {
    rod(m, bone, [0, 0, 0], [s, 0, 0], gripFrom, halfLen, r + 0.002, 0.005, MAT_PAD, 16)
    capsule(m, bone, [s * 0.075, 0, 0], [0, -hook, 0], 0.008, MAT_FRAME, 12)
  }
  // One taut span from the yoke to the tower, a ring on each. Both rings face along Y, within a few
  // degrees of the chain at every point of the stroke.
  const start = m.V.length
  m.loft('chain', 12, [bone, BONE_ENV], (end, x, z) => ({
    p: mul(
      end === BONE_ENV
        ? [x * chainR, ROWER.chainExit[0], ROWER.chainExit[1] + z * chainR]
        : [x * chainR, -hook, z * chainR],
      1000
    ),
    b: [end, end, 0],
    mat: MAT_STEEL,
  }))
  // The ends live in two bones' spaces, so the loft can't work out which way the span faces.
  for (let k = start; k < m.V.length; k++) {
    const t = ((k - start) % 12) * (Math.PI / 6)
    m.V[k].n = [Math.cos(t), 0, Math.sin(t)]
  }
}

function rowerSeat(m: Geometry, bone: number): void {
  const [w, l, h] = ROWER_SEAT.half
  const [cw, cl] = ROWER_SEAT.carriage
  box(m, [0, 0, -h], [w, l, h], 0.018, MAT_PAD, undefined, bone)
  box(m, [0, 0, -2 * h - 0.02], [cw, cl, 0.024], 0.006, MAT_IRON, undefined, bone)
}

/** A ski-pole grip: a rubber stem with a flared foot below the fist and a collar for the cord. */
function skiHandle(m: Geometry, bone: number): void {
  const { r, top, bottom, footR } = SKI_HANDLE
  const o: Vec3 = [0, 0, 0]
  const up: Vec3 = [0, 0, 1]
  rod(m, bone, o, up, bottom + 0.004, top, r, 0.004, MAT_PAD, 16)
  rod(m, bone, o, up, bottom - 0.004, bottom + 0.012, footR, 0.005, MAT_PAD, 20)
  rod(m, bone, o, up, top - 0.004, top + 0.012, r * 0.72, 0.004, MAT_STEEL, 12)
}

/** The left arm, or its mirror image on the second prop: a bent tube with a grip pointing outward. */
function airBikeArm(m: Geometry, bone: number): void {
  const { x, half, bend, grip, hub } = AIR_BIKE_ARM
  const s = bone === BONE_PROP2 ? -1 : 1
  const [gx, gy, gz] = grip.at
  const out: Vec3 = [s, 0, 0]
  rod(m, bone, [s * x, 0, 0], out, -hub.half, hub.half, hub.r, 0.005, MAT_IRON, 24)
  strut(m, [0, 0], bend, half, MAT_FRAME, s * x, bone)
  strut(m, bend, [gy + 0.012, gz], half, MAT_FRAME, s * x, bone)
  rod(m, bone, [s * x, bend[0], bend[1]], out, -half[0], half[0], half[1], 0.006, MAT_FRAME, 20)
  const o: Vec3 = [s * gx, gy, gz]
  rod(m, bone, o, out, x - gx, grip.half + 0.004, grip.r - 0.003, 0.002, MAT_STEEL, 16)
  rod(m, bone, o, out, -grip.half + 0.01, grip.half, grip.r, 0.005, MAT_PAD, 20)
}

function prop(m: Geometry, kind: PropKind | undefined, bone: number): void {
  if (kind === 'kettlebell') bell(m, bone)
  else if (kind === 'barbell' || kind === 'dumbbell') barOrDumbbell(m, bone, kind === 'dumbbell')
  else if (kind === 'medball') sphere(m, bone, [...MEDBALL_CENTRE], MEDBALL_RADIUS, MAT_IRON)
  else if (kind === 'trapbar') trapbar(m, bone)
  else if (kind === 'dowel')
    rod(
      m,
      bone,
      [0, 0, 0],
      [1, 0, 0],
      -DOWEL_HALF_LEN,
      DOWEL_HALF_LEN,
      DOWEL_RADIUS,
      0.003,
      MAT_STEEL,
      16
    )
  else if (kind === 'cable_bar') cableBar(m, bone)
  else if (kind === 'basketball') basketball(m, bone)
  else if (kind === 'rower_handle') rowerHandle(m, bone)
  else if (kind === 'rower_seat') rowerSeat(m, bone)
  else if (kind === 'ski_handle') skiHandle(m, bone)
  else if (kind === 'air_bike_arm') airBikeArm(m, bone)
}

function env(m: Geometry, kind: EnvKind | undefined, d: readonly number[]): void {
  const E = BONE_ENV
  if (kind === 'bench') {
    const [hx, hy, hz, th] = d
    const lx = hx * 0.72
    const lh = hz - th
    box(m, [0, 0, hz - th * 0.5], [hx, hy, th * 0.5], 0.014, MAT_PAD)
    box(m, [0, 0, lh - 0.024], [lx, 0.03, 0.024], 0.006, MAT_FRAME)
    for (const s of [-1, 1]) {
      box(m, [lx * s, 0, lh * 0.5], [0.028, 0.028, lh * 0.5], 0.006, MAT_FRAME)
      box(m, [lx * s, 0, 0.018], [0.032, hy * 0.92, 0.018], 0.006, MAT_IRON)
    }
  } else if (kind === 'box') {
    box(m, [0, 0, d[2] * 0.5], [d[0], d[1], d[2] * 0.5], d[3], MAT_PAD)
  } else if (kind === 'highbar' || kind === 'lowbar') {
    const [hx, h, r, pr] = d
    rod(m, E, [0, 0, h], [1, 0, 0], -hx, hx, r, 0.002, MAT_STEEL)
    for (const s of [-1, 1]) {
      rod(m, E, [s * hx, 0, 0], [0, 0, 1], 0.018, h + 0.05, pr, 0.005, MAT_FRAME, 16)
      box(m, [s * hx, 0, 0.018], [0.035, 0.24, 0.018], 0.006, MAT_IRON)
    }
  } else if (kind === 'dipbars') {
    const [hx, hy, bz, rr] = d
    for (const s of [-1, 1]) {
      const x = s * hx
      capsule(m, E, [x, -hy, bz], [x, hy, bz], rr, MAT_STEEL)
      capsule(m, E, [x, -hy, 0.02], [x, hy, 0.02], rr, MAT_FRAME)
      for (const t of [-1, 1])
        capsule(m, E, [x, t * (hy - 0.04), 0.018], [x, t * (hy - 0.04), bz], rr, MAT_FRAME)
    }
  } else if (kind === 'incline_bench') {
    // d = (seatLen, backLen, halfWid, angleRad); the backrest pivots at (0, 0, 0.40)
    const [sl, bl, hy, ang] = d
    const ca = Math.cos(ang)
    const sa = Math.sin(ang)
    box(m, [-sl * 0.5, 0, 0.395], [sl * 0.5, hy, 0.028], 0.012, MAT_PAD)
    box(m, [bl * 0.5, 0, 0.4], [bl * 0.5, hy, 0.028], 0.012, MAT_PAD, {
      pivot: [0, 0, 0.4],
      angle: ang,
    })
    const lx0 = -sl * 0.72
    const lx1 = bl * ca * 0.72
    const h1 = (0.4 + bl * sa * 0.72) * 0.5
    box(m, [lx0, 0, 0.19], [0.026, 0.026, 0.19], 0.006, MAT_FRAME)
    box(m, [lx1, 0, h1], [0.026, 0.026, h1], 0.006, MAT_FRAME)
    box(
      m,
      [(lx0 + lx1) * 0.5, 0, 0.18],
      [Math.abs(lx1 - lx0) * 0.5, 0.026, 0.024],
      0.006,
      MAT_FRAME
    )
    for (const x of [lx0, lx1]) box(m, [x, 0, 0.018], [0.03, hy * 0.92, 0.018], 0.006, MAT_IRON)
  } else if (kind === 'foam_roller') {
    const [hl, r] = d
    rod(m, E, [0, 0, r], [1, 0, 0], -hl, hl, r, 0.01, MAT_PAD, 32)
  } else if (kind === 'stability_ball') {
    sphere(m, E, [0, 0, d[0]], d[0], MAT_PAD, 40, 24)
  } else if (kind === 'wall') {
    box(m, [0, 0, d[2] * 0.5], [d[0], d[1], d[2] * 0.5], 0.01, MAT_PAD)
  } else if (kind === 'lat_machine') {
    latMachine(m, d)
  } else if (kind === 'hoop') {
    basketballHoop(m)
  } else if (kind === 'rower') {
    rower(m, d)
  } else if (kind === 'ski_erg') {
    skiErg(m, d)
  } else if (kind === 'air_bike') {
    airBike(m, d)
  }
}

/** A round tube along `pts`. Its rings are framed from the vertical, so they never twist. */
function tube(
  m: Geometry,
  pts: readonly Vec3[],
  r: number,
  mat: number,
  closed = false,
  N = 10
): void {
  const n = pts.length
  const rows = closed ? [...pts.keys(), 0] : [...pts.keys()]
  m.loft('rod', N, rows, (k, x, y) => {
    const a = pts[closed ? (k + n - 1) % n : Math.max(0, k - 1)]
    const b = pts[closed ? (k + 1) % n : Math.min(n - 1, k + 1)]
    const t = unit(sub(b, a))
    const u = unit(cross(t, Math.abs(t[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1]))
    const v = cross(t, u)
    return {
      p: mul(add(pts[k], add(mul(u, r * x), mul(v, r * y))), 1000),
      b: [BONE_ENV, BONE_ENV, 0],
      mat,
    }
  })
}

/** An axis-aligned slab whose faces have their own vertices, so its edges stay crisp. */
function slab(m: Geometry, centre: Vec3, half: Vec3, mat: number): void {
  for (let a = 0; a < 3; a++)
    for (const s of [-1, 1]) {
      const n: Vec3 = [0, 0, 0]
      n[a] = s
      const u: Vec3 = [0, 0, 0]
      u[(a + 1) % 3] = half[(a + 1) % 3]
      const v: Vec3 = [0, 0, 0]
      v[(a + 2) % 3] = half[(a + 2) % 3] * s
      const o = add(centre, mul(n, half[a]))
      const [p, q, r, t] = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([i, j]) =>
        m.vertex(add(o, add(mul(u, i), mul(v, j))), n, [BONE_ENV, BONE_ENV, 0], mat)
      )
      m.I.push(p, q, r, p, r, t)
    }
}

function basketballHoop(m: Geometry): void {
  const [x, y, z] = HOOP.rim
  const { rimRadius, board, pole } = HOOP
  const centre: Vec3 = [...board.centre]
  const half: Vec3 = [...board.half]
  const round = (r: number, h: number, k: number, n: number): Vec3 => {
    const a = (2 * Math.PI * k) / n
    return [x + r * Math.cos(a), y + r * Math.sin(a), z + h]
  }
  const ring = Array.from({ length: 40 }, (_, k) => round(rimRadius + 0.011, 0, k, 40))
  tube(m, ring, 0.011, MAT_RIM, true)
  // The net: tapered diamonds, two cords from each of twelve hooks.
  const levels = [
    [0.226, -0.008],
    [0.205, -0.1],
    [0.172, -0.2],
    [0.145, -0.3],
    [0.135, -0.4],
  ]
  for (let k = 0; k < 12; k++)
    for (const s of [-1, 1])
      tube(
        m,
        levels.map(([r, h], i) => round(r, h, k + (s * i) / 2, 12)),
        0.0048,
        MAT_NET,
        false,
        5
      )
  // The backboard, with its border and the shooter's square proud of the face.
  slab(m, centre, half, MAT_BOARD)
  const face = centre[1] + half[1] + 0.003
  const frame = (w: number, h: number, cz: number, t: number, mat: number) => {
    slab(m, [x, face, cz + h - t], [w, 0.003, t], mat)
    slab(m, [x, face, cz - h + t], [w, 0.003, t], mat)
    for (const s of [-1, 1]) slab(m, [x + s * (w - t), face, cz], [t, 0.003, h - 2 * t], mat)
  }
  frame(half[0], half[2], centre[2], 0.022, MAT_LINE)
  frame(0.295, 0.225, z + 0.245, 0.024, MAT_SQUARE)
  // Bracket from the rim to the board, then the arms and the stanchion behind it.
  slab(m, [x, (y - rimRadius + centre[1]) / 2 - 0.005, z - 0.012], [0.07, 0.08, 0.012], MAT_RIM)
  slab(m, [x, face + 0.006, z - 0.05], [0.075, 0.012, 0.062], MAT_RIM)
  const arm = (from: number, to: number, r: number) =>
    tube(
      m,
      [
        [x, pole.y, z + from],
        [x, centre[1] - 0.01, z + to],
      ],
      r,
      MAT_IRON,
      false,
      12
    )
  arm(0.12, 0.42, 0.035)
  arm(-0.42, 0.1, 0.03)
  tube(
    m,
    [
      [x, pole.y, 0.02],
      [x, pole.y, pole.top],
    ],
    pole.radius,
    MAT_IRON,
    false,
    18
  )
  slab(m, [x, pole.y, 0.02], [0.3, 0.24, 0.02], MAT_IRON)
}

function latMachine(m: Geometry, [seatZ, padZ, pulleyZ, padOffset]: readonly number[]): void {
  const E = BONE_ENV
  const padY = -padOffset
  const { seatY, seatHalf, padHalfLen, padR, towerY, pulleyR } = LAT_MACHINE
  const topZ = pulleyZ + 0.1
  // Base rail from behind the seat to the tower, with cross feet at both ends.
  const back = seatY + 0.2
  box(m, [0, (back + towerY) * 0.5, 0.025], [0.045, (back - towerY) * 0.5, 0.025], 0.006, MAT_IRON)
  for (const y of [back, towerY]) box(m, [0, y, 0.018], [0.3, 0.04, 0.018], 0.006, MAT_IRON)
  // Seat on its post.
  box(m, [0, seatY, (seatZ - 0.06) * 0.5], [0.035, 0.035, (seatZ - 0.06) * 0.5], 0.006, MAT_FRAME)
  box(m, [0, seatY, seatZ - seatHalf[2]], [...seatHalf], 0.014, MAT_PAD)
  // Tower and the arm that carries the pulley out over the athlete.
  box(m, [0, towerY, topZ * 0.5], [0.045, 0.055, topZ * 0.5], 0.006, MAT_FRAME)
  box(m, [0, towerY * 0.5, topZ], [0.04, -towerY * 0.5 + 0.04, 0.04], 0.006, MAT_FRAME)
  box(
    m,
    [0, 0, (pulleyZ + topZ) * 0.5],
    [0.03, 0.03, (topZ - pulleyZ) * 0.5 + 0.02],
    0.005,
    MAT_FRAME
  )
  rod(m, E, [0, 0, pulleyZ], [1, 0, 0], -0.018, 0.018, pulleyR, 0.006, MAT_STEEL, 28)
  // Skin one end to the moving clamp and the other to the fixed pulley. A single
  // span stays taut at every interpolated height without crossing either end.
  m.loft('cable', 12, [BONE_PROP, E], (bone, x, y) => ({
    p: mul([x * CABLE_RADIUS, y * CABLE_RADIUS, bone === E ? pulleyZ : 0.025], 1000),
    b: [bone, bone, 0],
    mat: MAT_STEEL,
  }))
  // Thigh pad: an arm from the tower between the knees, and a roller across both thighs.
  box(m, [0, (towerY + padY) * 0.5, padZ], [0.025, (padY - towerY) * 0.5, 0.025], 0.006, MAT_FRAME)
  rod(m, E, [0, padY, padZ], [1, 0, 0], -padHalfLen, padHalfLen, padR, 0.02, MAT_PAD, 28)
}

/** A box beam between two points of the machine's middle plane, [y, z] each. */
function strut(
  m: Geometry,
  [y0, z0]: readonly number[],
  [y1, z1]: readonly number[],
  half: readonly number[],
  mat: number,
  x = 0,
  bone = BONE_ENV
): void {
  const c: Vec3 = [x, (y0 + y1) / 2, (z0 + z1) / 2]
  const long = Math.hypot(y1 - y0, z1 - z0) / 2
  // The box is built standing: its length along z, tipped over to the strut's direction.
  const turn = {
    pivot: c,
    angle: Math.atan2(-(y1 - y0), z1 - z0),
    axis: 'x' as const,
  }
  box(m, c, [half[0], half[1], long], 0.007, mat, turn, bone)
}

function rower(m: Geometry, [, ballForward, ballZ, footX]: readonly number[]): void {
  const E = BONE_ENV
  const { rail, beam, beamHalf, tower, fan, frontFoot, rearFoot, plate, plateAngle } = ROWER
  // Rail with a bright track for the seat, on a rear foot.
  const railZ = rail.top - rail.height / 2
  box(
    m,
    [0, (rail.back + rail.front) / 2, railZ],
    [rail.halfWidth, (rail.back - rail.front) / 2, rail.height / 2],
    0.007,
    MAT_FRAME
  )
  box(
    m,
    [0, (rail.back + rail.front) / 2, rail.top],
    [0.024, (rail.back - rail.front) / 2 - 0.02, 0.004],
    0.002,
    MAT_STEEL
  )
  strut(m, [rearFoot.y, 0.03], [rearFoot.y, railZ], [0.032, 0.014], MAT_FRAME)
  box(m, [0, rearFoot.y, 0.022], [rearFoot.half, 0.03, 0.022], 0.007, MAT_IRON)
  // Front beam: level under the feet, up the slope, level again to the fan.
  for (let i = 1; i < beam.length; i++) strut(m, beam[i - 1], beam[i], beamHalf, MAT_FRAME)
  strut(m, [tower.y, 0.5], [tower.y, tower.top], tower.half, MAT_FRAME)
  strut(m, [frontFoot.y, 0.03], [fan.y, fan.z - 0.1], [0.032, 0.018], MAT_FRAME)
  box(m, [0, frontFoot.y, 0.022], [frontFoot.half, 0.032, 0.022], 0.007, MAT_IRON)
  // Fan housing: a drum, its two covers and a hub.
  const o: Vec3 = [0, fan.y, fan.z]
  rod(m, E, o, [1, 0, 0], -fan.half, fan.half, fan.r, 0.02, MAT_IRON, 48)
  for (const s of [-1, 1]) {
    rod(m, E, o, [s, 0, 0], fan.half - 0.002, fan.half + 0.004, fan.r * 0.8, 0.003, MAT_FRAME, 48)
    rod(m, E, o, [s, 0, 0], fan.half + 0.002, fan.half + 0.012, fan.r * 0.26, 0.004, MAT_STEEL, 28)
  }
  // Footplates end at the ball of the foot, with a cup behind each heel.
  const along = [-Math.cos(plateAngle), Math.sin(plateAngle)]
  const ball = [-ballForward, ballZ]
  /** `d` metres up the plate from the ball, `sunk` metres below the sole. */
  const at = (d: number, sunk: number) => [
    ball[0] + along[0] * d - along[1] * sunk,
    ball[1] + along[1] * d + along[0] * sunk,
  ]
  for (const s of [-1, 1]) {
    const x = s * footX
    strut(
      m,
      at(-plate.length, plate.half),
      at(0, plate.half),
      [plate.halfWidth, plate.half],
      MAT_IRON,
      x
    )
    strut(
      m,
      at(-plate.length, 2 * plate.half),
      at(-plate.length, -0.035),
      [plate.halfWidth, 0.008],
      MAT_IRON,
      x
    )
  }
  const [axleY, axleZ] = at(-0.1, 0.035)
  rod(m, E, [0, axleY, axleZ], [1, 0, 0], -footX - 0.03, footX + 0.03, 0.018, 0.004, MAT_FRAME, 16)
}

function skiErg(m: Geometry, [pulleyZ, pulleyForward, pulleyX, deckZ]: readonly number[]): void {
  const E = BONE_ENV
  const { deck, mast, arm, top, fan, monitor, pulleyR, cordR, cordSlope } = SKI_ERG
  box(
    m,
    [0, (deck.back + deck.front) / 2, deckZ / 2],
    [deck.halfWidth, (deck.back - deck.front) / 2, deckZ / 2],
    0.006,
    MAT_IRON
  )
  // The post, and the two arms of the Y with a crossbar between their tops.
  const [mx, my] = mast.half
  box(m, [0, mast.y, (deckZ + mast.fork) / 2], [mx, my, (mast.fork - deckZ) / 2], 0.007, MAT_FRAME)
  const rise = top - mast.fork + 0.06
  const spread = pulleyX - arm.from
  for (const s of [-1, 1]) {
    const c: Vec3 = [s * (arm.from + spread / 2), mast.y, top - rise / 2]
    box(m, c, [arm.half[0], arm.half[1], Math.hypot(rise, spread) / 2], 0.007, MAT_FRAME, {
      pivot: c,
      angle: -s * Math.atan2(spread, rise),
    })
  }
  box(m, [0, mast.y, top], [pulleyX + 0.03, 0.05, 0.016], 0.006, MAT_IRON)
  // Fan housing on the post, facing the athlete: a pale core between two covers, with vents across
  // it, then guard rings and a hub on the front. Without the band it reads as a weight plate.
  const o: Vec3 = [0, 0, fan.z]
  const y: Vec3 = [0, 1, 0]
  const band = [fan.back + fan.cover, fan.front - fan.cover]
  rod(m, E, o, y, fan.back, band[0], fan.r, 0.012, MAT_IRON, 48)
  rod(m, E, o, y, band[1], fan.front, fan.r, 0.012, MAT_IRON, 48)
  rod(m, E, o, y, band[0] - 0.004, band[1] + 0.004, fan.r - 0.014, 0.002, MAT_STEEL, 48)
  for (let k = 0; k < fan.vents; k++) {
    const a = (k / fan.vents) * 2 * Math.PI
    const at: Vec3 = [Math.sin(a) * (fan.r - 0.012), 0, fan.z + Math.cos(a) * (fan.r - 0.012)]
    rod(m, E, at, y, band[0] - 0.004, band[1] + 0.004, 0.006, 0.001, MAT_IRON, 6)
  }
  for (const [n, r] of [0.8, 0.7, 0.5, 0.4].entries())
    rod(
      m,
      E,
      o,
      y,
      fan.front - 0.004,
      fan.front + 0.003 * (n + 1),
      fan.r * r,
      0.002,
      n % 2 ? MAT_IRON : MAT_STEEL,
      48
    )
  rod(m, E, o, y, fan.front, fan.front + 0.03, fan.r * 0.2, 0.004, MAT_FRAME, 28)
  // The monitor and its arm.
  const tip = { pivot: [0, monitor.y, monitor.z] as Vec3, angle: monitor.tilt, axis: 'x' as const }
  const [sw, st, sh] = monitor.half
  box(m, tip.pivot, [sw, st, sh], 0.006, MAT_IRON, tip)
  box(
    m,
    [0, monitor.y + st, monitor.z + 0.008],
    [sw - 0.014, 0.004, sh - 0.02],
    0.002,
    MAT_STEEL,
    tip
  )
  strut(m, [mast.y, monitor.z - 0.05], [monitor.y - st, monitor.z - 0.02], [0.018, 0.014], MAT_IRON)
  // Each cord is one taut span from the collar of a handle to its pulley, a ring on each. The rings
  // face along the handle and along the cords' average slope, so the span never goes flat.
  const [sin, cos] = [Math.sin(cordSlope), Math.cos(cordSlope)]
  for (const [bone, s] of [
    [BONE_PROP, 1],
    [BONE_PROP2, -1],
  ]) {
    const x0 = s * pulleyX
    box(m, [x0, -(pulleyForward + 0.06), pulleyZ], [0.022, 0.06, 0.03], 0.006, MAT_IRON)
    rod(
      m,
      E,
      [x0, -pulleyForward, pulleyZ + pulleyR * 0.5],
      [1, 0, 0],
      -0.013,
      0.013,
      pulleyR,
      0.005,
      MAT_STEEL,
      24
    )
    const start = m.V.length
    m.loft('cord', 12, [bone, E], (end, u, v) => ({
      p: mul(
        end === E
          ? [x0 + u * cordR, -pulleyForward + v * cos * cordR, pulleyZ + v * sin * cordR]
          : [u * cordR, v * cordR, SKI_HANDLE.top + 0.01],
        1000
      ),
      b: [end, end, 0],
      mat: MAT_STEEL,
    }))
    for (let k = start; k < m.V.length; k++) {
      const t = ((k - start) % 12) * (Math.PI / 6)
      const [u, v] = [Math.cos(t), Math.sin(t)]
      m.V[k].n = k - start < 12 ? [u, v, 0] : [u, v * cos, v * sin]
    }
  }
}

function airBike(m: Geometry, [seatZ, axleZ, crankLength, pedalX]: readonly number[]): void {
  const E = BONE_ENV
  const { seat, fan, frontFoot, rearFoot, spine, beamHalf, housing, crank, pedal } = AIR_BIKE
  const { post, monitor, pivot } = AIR_BIKE
  const across: Vec3 = [1, 0, 0]
  // Feet, the spine between them, the seat tube and the stay behind it.
  for (const { y, half } of [frontFoot, rearFoot])
    box(m, [0, y, 0.024], [half, 0.034, 0.024], 0.007, MAT_IRON)
  for (let i = 1; i < spine.length; i++) strut(m, spine[i - 1], spine[i], beamHalf, MAT_FRAME)
  const [padY, padLong, padWide] = seat.pad
  const [noseY, noseLong, noseWide] = seat.nose
  const under = seatZ - 2 * seat.half
  const foot = [0.04, axleZ - 0.03]
  const top = [padY - 0.04, under - 0.01]
  strut(m, foot, top, beamHalf, MAT_FRAME)
  const part = (t: number) => foot.map((v, k) => v + (top[k] - v) * t)
  strut(m, part(0.55), top, [0.019, 0.022], MAT_STEEL)
  strut(m, part(0.4), [rearFoot.y - 0.02, 0.05], beamHalf, MAT_FRAME)
  box(m, [0, padY, seatZ - seat.half], [padWide, padLong, seat.half], 0.022, MAT_PAD)
  box(m, [0, noseY, seatZ - seat.half], [noseWide, noseLong, seat.half - 0.004], 0.02, MAT_PAD)
  // The fan stands side-on: a pale wheel of blades between two wire guards.
  const o: Vec3 = [0, fan.y, fan.z]
  rod(m, E, o, across, -fan.half + 0.012, fan.half - 0.012, fan.r - 0.02, 0.006, MAT_IRON, 48)
  for (const s of [-1, 1]) {
    const face = s * (fan.half - 0.012)
    for (let k = 0; k < fan.spokes; k++) {
      const a = (k / fan.spokes) * 2 * Math.PI
      const at = (r: number, turn: number): Vec3 => [
        face,
        fan.y + Math.cos(a + turn) * r,
        fan.z + Math.sin(a + turn) * r,
      ]
      capsule(m, E, at(fan.r * 0.2, 0), at(fan.r - 0.012, 0.2), 0.0055, MAT_STEEL, 8)
    }
    hoop(m, E, [s * (fan.half - 0.008), fan.y, fan.z], fan.r - 0.006, 0.011, MAT_STEEL)
    hoop(m, E, [s * (fan.half - 0.008), fan.y, fan.z], fan.r * 0.6, 0.006, MAT_STEEL)
    rod(m, E, o, [s, 0, 0], fan.half - 0.014, fan.half + 0.008, fan.r * 0.21, 0.005, MAT_FRAME, 28)
    // A post beside the fan carries this side's arm and one leg of the monitor's stand.
    const x = s * post.x
    strut(m, [frontFoot.y, 0.03], pivot, post.half, MAT_FRAME, x)
    strut(m, pivot, post.bar, post.half, MAT_FRAME, x)
    rod(m, E, [0, ...pivot], [s, 0, 0], post.x - 0.02, AIR_BIKE_ARM.x, 0.016, 0.003, MAT_STEEL, 16)
    rod(
      m,
      E,
      [0, 0, axleZ],
      [s, 0, 0],
      housing.half - 0.002,
      housing.half + 0.004,
      0.09,
      0.003,
      MAT_FRAME,
      32
    )
    // Crank and pedal, on the piece that turns: the left pedal starts at the top.
    const z = s * crankLength
    box(
      m,
      [s * crank.x, 0, z / 2],
      [...crank.half, crankLength / 2 + crank.half[1]],
      0.006,
      MAT_STEEL,
      undefined,
      BONE_CRANK
    )
    const from = crank.x - pedalX
    rod(
      m,
      BONE_CRANK,
      [s * pedalX, 0, z],
      [s, 0, 0],
      from,
      pedal.half,
      pedal.r,
      0.004,
      MAT_STEEL,
      16
    )
  }
  box(m, [0, ...post.bar], [post.x + 0.016, 0.022, 0.018], 0.006, MAT_FRAME)
  rod(m, E, [0, 0, axleZ], across, -housing.half, housing.half, housing.r, 0.01, MAT_IRON, 40)
  rod(m, BONE_CRANK, [0, 0, 0], across, -crank.x, crank.x, 0.013, 0.002, MAT_STEEL, 16)
  const tip = {
    pivot: [0, monitor.y, monitor.z] as Vec3,
    angle: monitor.tilt,
    axis: 'x' as const,
  }
  const [sw, st, sh] = monitor.half
  strut(m, post.bar, [monitor.y - 0.01, monitor.z], [0.018, 0.016], MAT_FRAME)
  box(m, tip.pivot, [sw, st, sh], 0.006, MAT_IRON, tip)
  box(
    m,
    [0, monitor.y + st, monitor.z + 0.008],
    [sw - 0.014, 0.004, sh - 0.02],
    0.002,
    MAT_STEEL,
    tip
  )
}

/**
 * The clip's props and environment as one mesh: the prop on bone 55, the second prop on 56
 * (its own kind; the prototype reused the first prop's kind, which is the same for every clip
 * that has one) and the environment on 57. Built when called and reduced to its buffers; only
 * the kettlebell's surface-nets result is cached across clips.
 */
export function equipment(c: ClipConsts): ChalkMesh {
  const m = geometry([])
  prop(m, c.prop, BONE_PROP)
  if (c.prop2) prop(m, c.prop2, BONE_PROP2)
  if (c.env) env(m, c.env, c.envDims ?? [0, 0, 0, 0])
  if (c.envDims && (c.clip === 'sled_pull' || c.clip === 'tank_pull')) {
    const [hx, hy, hz] = c.envDims
    for (const sign of [-1, 1]) {
      rod(
        m,
        BONE_ENV,
        [sign * hx * 0.74, hy, hz - 0.006],
        [0, 1, 0],
        -0.055,
        0.23,
        0.02,
        0.005,
        MAT_STEEL
      )
    }
  }
  const out: MeshBuffers = m.buffers()
  return { buffers: () => out }
}
