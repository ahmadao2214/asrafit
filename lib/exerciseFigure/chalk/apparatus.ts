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
 * air bike's cranks or the ring a rope hangs from (crank.ts).
 * Each piece is in its bind space, metres. Materials: 6 dark iron, 7 bright steel, 8 pad /
 * surface, 9 frame. From 10 up they are the ball's and the hoop's own paint (`apparatusPaint` in
 * shader.ts): 10 leather, 11 seam (drawn per pixel, never on a vertex), 12 rim, 13 board,
 * 14 board line, 15 net, 16 shooter's square. From 17 up they are the other payoff sports'
 * (`gearPaint`): 17 to 23 balls whose marks are drawn per pixel, 24 wood, 25 navy, 26 white,
 * 27 cord (nets and strings, too thin for an inner outline), 28 a cricket ball's red. From 40 up they are the ground some sports are played on (`placePaint`): 40 earth, 41 grass,
 * 42 stone; and flat, with no outline: 43 water, 44 the water's depths, 45 a mat, 46 its border, 47 spray.
 */
import { loadPropSdf } from '../props'
import {
  AIR_BIKE,
  AIR_BIKE_ARM,
  BALL_RADIUS,
  BAND,
  ANKLE_BAR,
  BAND_LOOP,
  TAUT_BAND,
  BAND_POST,
  BARBELL_CENTRE,
  BASKETBALL_RADIUS,
  DOWEL_HALF_LEN,
  DOWEL_RADIUS,
  DUMBBELL_CENTRE,
  HOOP,
  MEDBALL_CENTRE,
  MEDBALL_RADIUS,
  TRAPBAR_HALF_GRIP_X,
  TRAPBAR_HEX,
  CABLE_BAR_BEND,
  CABLE_BAR_DROP,
  CABLE_BAR_HALF_LEN,
  CABLE_BAR_RADIUS,
  CABLE_RADIUS,
  CABLE_ROPE,
  CABLE_STATION,
  D_HANDLE,
  LAT_MACHINE,
  PULL_BAR,
  ROW_HANDLE,
  ROWER,
  ROWER_HANDLE,
  ROWER_SEAT,
  SKI_ERG,
  SKI_HANDLE,
  SLED,
  STRAP,
  TANK,
  VENUE,
  WEIGHT_PLATE,
} from '../rig/constants'
import type { ClipConsts, EnvKind, PropKind, SportGear, SportVenue, Vec3 } from '../types'
import { JOINT_NAMES } from '../motion'
import { add, cross, dot, len, mul, sub, unit } from './pose'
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
const MAT_BALL = {
  soccer_ball: 17,
  volleyball: 18,
  pickleball: 19,
  tennis_ball: 20,
  baseball: 21,
  softball: 22,
} as const
const MAT_FOOTBALL = 23
const MAT_WOOD = 24
const MAT_NAVY = 25
const MAT_WHITE = 26
const MAT_CORD = 27
const MAT_EARTH = 40
const MAT_GRASS = 41
const MAT_STONE = 42
const MAT_WATER = 43
const MAT_DEPTHS = 44
const MAT_TATAMI = 45
const MAT_BORDER = 46
const MAT_SPRAY = 47
const MAT_CHERRY = 28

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

/** One plate off a bar, its face to the front, with the hole for the sleeve. */
function weightPlate(m: Geometry, bone: number): void {
  const { r, half, hub, hole } = WEIGHT_PLATE
  const o: Vec3 = [0, 0, 0]
  rod(m, bone, o, [0, 1, 0], -half, half, r, 0.009, MAT_IRON, 40)
  for (const s of [-1, 1]) {
    const p: Vec3 = [0, s * half, 0]
    const out: Vec3 = [0, s, 0]
    rod(m, bone, p, out, -0.002, 0.002, r * 0.81, 0.0018, MAT_FRAME, 28)
    rod(m, bone, p, out, 0.001, 0.004, hub, 0.0014, MAT_STEEL, 24)
    rod(m, bone, p, out, 0.002, 0.0055, hole, 0.001, MAT_IRON, 20)
  }
}

/** A hexagon round the athlete, with a handle at each side and the plates on its two corners. */
function trapbar(m: Geometry, bone: number): void {
  const { rail, depth, corner, tubeR, gripR, grip, sleeveR, sleeveTo, plateR, plate } = TRAPBAR_HEX
  const gx = TRAPBAR_HALF_GRIP_X
  // The handles end on the slanted tubes.
  const gy = (depth * (corner - gx)) / (corner - rail)
  for (const s of [-1, 1]) {
    capsule(m, bone, [-rail, s * depth, 0], [rail, s * depth, 0], tubeR, MAT_STEEL)
    for (const end of [-1, 1])
      capsule(m, bone, [s * rail, end * depth, 0], [s * corner, 0, 0], tubeR, MAT_STEEL)
    capsule(m, bone, [s * gx, -gy, 0], [s * gx, gy, 0], tubeR, MAT_STEEL)
    rod(m, bone, [s * gx, 0, 0], [0, 1, 0], -grip, grip, gripR, 0.002, MAT_IRON, 16)
    const out: Vec3 = [s, 0, 0]
    rod(m, bone, [0, 0, 0], out, corner - 0.01, sleeveTo, sleeveR, 0.004, MAT_STEEL, 20)
    rod(m, bone, [0, 0, 0], out, plate[0], plate[1], plateR, 0.01, MAT_IRON, 40)
    for (const [t, sign] of [
      [plate[0], -1],
      [plate[1], 1],
    ]) {
      const p = mul(out, t)
      rod(m, bone, p, mul(out, sign), -0.002, 0.002, plateR * 0.81, 0.0018, MAT_FRAME, 28)
      rod(m, bone, p, mul(out, sign), 0.001, 0.004, plateR * 0.31, 0.0014, MAT_STEEL, 20)
    }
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

/** One ring of a line that runs from piece to piece: its middle, its two half widths, its bone. */
interface Ring {
  bone: number
  at: Vec3
  /** Half widths along two directions, with u x v along the line. */
  u: Vec3
  v: Vec3
}

/**
 * A line through `rings`, each fixed to its own bone, so it stays joined to both pieces however
 * they move. The normals come from each ring: neighbours on other bones can't be compared at rest.
 */
function line(m: Geometry, rings: readonly Ring[], mat: number, N = 12): void {
  const start = m.V.length
  m.loft('line', N, rings, ({ bone, at, u, v }, x, y) => ({
    p: mul(add(at, add(mul(u, x), mul(v, y))), 1000),
    b: [bone, bone, 0],
    mat,
  }))
  rings.forEach(({ u, v }, i) => {
    for (let k = 0; k < N; k++) {
      const t = (k * 2 * Math.PI) / N
      const across = mul(u, Math.cos(t) / dot(u, u))
      m.V[start + i * N + k].n = unit(add(across, mul(v, Math.sin(t) / dot(v, v))))
    }
  })
}

/** A ring of a line running along `t`, `wide` along `side` and `thick` across it. */
const ring = (bone: number, at: Vec3, t: Vec3, side: Vec3, wide: number, thick = wide): Ring => ({
  bone,
  at,
  u: mul(side, wide),
  v: mul(cross(t, side), thick),
})

/** The bend from the line into a fist `grip` from the middle, then through it to `end`. */
function throughFist(bone: number, grip: number, end: number, wide: number, thick: number): Ring[] {
  const { bend } = CABLE_ROPE
  const side: Vec3 = [0, 1, 0]
  const arc = [45, 30, 15, 0].map((deg) => {
    const c = Math.cos((deg * Math.PI) / 180)
    const s = Math.sin((deg * Math.PI) / 180)
    return ring(bone, [-grip - bend * s, 0, bend * (1 - c)], [c, 0, -s], side, wide, thick)
  })
  return [...arc, ring(bone, [end, 0, 0], [1, 0, 0], side, wide, thick)]
}

/** One end of a cable rope: from the ring, round into the fist or fists, to a knob on the end. */
function rope(m: Geometry, bone: number, grip: number): void {
  const { r, knob } = CABLE_ROPE
  const down: Vec3 = [0, 0, -1]
  const side: Vec3 = [1, 0, 0]
  const from = [-0.004, -0.03].map((z) => ring(BONE_CRANK, [0, 0, z], down, side, r))
  const at = grip + knob.past
  line(m, [...from, ...throughFist(bone, grip, at, r, r)], MAT_PAD)
  rod(m, bone, [0, 0, 0], [1, 0, 0], at - knob.half, at + knob.half, knob.r, 0.008, MAT_IRON, 20)
}

/** A band from round its post into the fist or fists, with a short tail past them. */
function band(m: Geometry, bone: number, grip: number): void {
  const { wide, thick } = BAND
  const from = ring(BONE_CRANK, [0, 0, 0], [0, 0, -1], [1, 0, 0], wide, thick)
  line(
    m,
    [
      from,
      ...throughFist(bone, grip, grip + (grip === CABLE_ROPE.stacked ? 0.04 : 0.015), wide, thick),
    ],
    MAT_RIM,
    16
  )
}

/**
 * A loop band held between two fists, both strands together, with the rest of the loop hanging from
 * each. +Z of its frame is up. The strap shows its flat side, and it gives a little in the middle.
 */
function tautBand(m: Geometry, bone: number): void {
  const { half, wide, thick, slack, loop } = TAUT_BAND
  const N = 16
  const strap = Array.from({ length: N + 1 }, (_, k): Ring => {
    const u = (2 * k) / N - 1
    const way = unit([half, 0, 2 * slack * u])
    return ring(bone, [u * half, 0, slack * (u * u - 1)], way, [-way[2], 0, way[0]], wide, thick)
  })
  line(m, strap, MAT_RIM, 16)
  // A drop: both strands start at the fist, part on the way down and lean clear of the forearm.
  const drop = (a: number, s: number): Vec3 => [
    loop.half * 1.3 * Math.sin(a) * Math.sin(a / 2) ** 2 + (s * loop.lean * (1 - Math.cos(a))) / 2,
    0,
    (loop.long / 2) * (Math.cos(a) - 1),
  ]
  for (const s of [-1, 1]) {
    const ends = Array.from({ length: 2 * N + 1 }, (_, k): Ring => {
      const a = (k * Math.PI) / N
      const way = unit(sub(drop(a + 0.01, s), drop(a - 0.01, s)))
      return ring(bone, add([s * loop.x, 0, 0], drop(a, s)), way, [0, 1, 0], wide, thick)
    })
    line(m, ends, MAT_RIM, 16)
  }
}

/**
 * A band knotted round the bar overhead and looped under a knee or across the chest. The knee's
 * frame is under the shin with +Z up the band; the chest's is the trunk's, +Y towards the back.
 */
function hungBand(
  m: Geometry,
  kind: 'knee_band' | 'chest_band',
  bone: number,
  [, height, barR]: readonly number[]
): void {
  const { wide, thick } = BAND
  const { knee, chest, knot } = BAND_LOOP
  const under = kind === 'knee_band'
  rod(m, BONE_ENV, [0, 0, height], [1, 0, 0], -knot, knot, barR + 2 * thick, 0.004, MAT_RIM, 24)
  // Off the bar the two sides run down to a knee, or down and forward to a chest.
  const fall = unit(under ? [0, 0, -1] : [0, -1, -1])
  const flat = unit(under ? [0, 1, 0] : [0, -1, 1])
  const off = (s: number): Ring =>
    ring(BONE_ENV, [s * 0.012, 0, height - barR], mul(fall, -s), flat, wide, thick)
  const side: Vec3 = under ? [0, 1, 0] : [0, 0, 1]
  const loop: Ring[] = []
  const N = 14
  for (let k = 0; k <= N; k++) {
    const a = (k * Math.PI) / N
    const c = Math.cos(a)
    const s = Math.sin(a)
    if (under) {
      const at: Vec3 = [-knee.half * c, 0, knee.half * (1 - s)]
      loop.push(ring(bone, at, [s, 0, -c], side, wide, thick))
    } else {
      // Flatter in front than an ellipse, like a rib cage.
      const e = 0.8
      const x = -chest.half * Math.sign(c) * Math.abs(c) ** e
      const y = chest.back - (chest.front + chest.back) * s ** e
      const t = unit([
        (chest.half * s) / Math.max(Math.abs(c), 0.05) ** (1 - e),
        (-(chest.front + chest.back) * c) / Math.max(s, 0.05) ** (1 - e),
        0,
      ])
      loop.push(ring(bone, [x, y, 0], t, side, wide, thick))
    }
  }
  if (under) {
    const up = ([x, z]: readonly [number, number], way: number) =>
      ring(bone, [x, 0, z], [0, 0, way], side, wide, thick)
    loop.unshift(...knee.inside.map((p) => up(p, -1)))
    loop.push(...knee.outside.map((p) => up(p, 1)))
  }
  line(m, [off(-1), ...loop, off(1)], MAT_RIM, 16)
}

/** The padded bar over the ankles, its two uprights and the feet that join them to a beam behind. */
function ankleBar(m: Geometry, beamHalf: number, reach: number): void {
  const { z, half, r, upright } = ANKLE_BAR
  const y = -reach
  const x = half + 0.03
  rod(m, BONE_ENV, [0, y, z], [1, 0, 0], -half, half, r, 0.008, MAT_PAD, 24)
  rod(m, BONE_ENV, [0, y, z], [1, 0, 0], -x, x, 0.012, 0.002, MAT_STEEL, 16)
  box(m, [0, 0, 0.018], [beamHalf, 0.02, 0.018], 0.006, MAT_IRON)
  for (const s of [-1, 1]) {
    rod(m, BONE_ENV, [s * x, y, 0], [0, 0, 1], 0.018, z + 0.02, upright, 0.004, MAT_FRAME, 16)
    box(m, [s * x, (y - 0.06) / 2, 0.018], [0.02, (0.06 - y) / 2, 0.018], 0.006, MAT_IRON)
  }
}

/** A band round the arch of one shoe, and from its outside to under the hand on the same side. */
function footBand(m: Geometry, bone: number): void {
  const { wide, thick } = BAND
  const { half, high } = BAND_LOOP.foot
  // The hand's end is drawn with the foot's.
  if (bone === BONE_PROP2) return
  const N = 20
  const wrap = Array.from({ length: N + 1 }, (_, k): Ring => {
    const a = (k * 2 * Math.PI) / N
    const c = Math.cos(a)
    const s = Math.sin(a)
    // A rounded box, not an ellipse: a shoe has a flat sole.
    const at: Vec3 = [
      half * Math.sign(c) * Math.abs(c) ** 0.6,
      0,
      high * Math.sign(s) * Math.abs(s) ** 0.6,
    ]
    return ring(bone, at, unit([-s * half, 0, c * high]), [0, 1, 0], wide, thick)
  })
  line(m, wrap, MAT_RIM, 16)
  line(
    m,
    [
      ring(bone, [half, 0, 0], [0, -1, 0], [0, 0, 1], wide, thick),
      ring(BONE_PROP2, [0, 0, 0], [0, -1, 0], [-1, 0, 0], wide, thick),
      ring(BONE_PROP2, [0, -0.07, 0], [0, -1, 0], [-1, 0, 0], wide, thick),
    ],
    MAT_RIM,
    16
  )
}

/** A stirrup handle: a grip across the cable, held at both ends by a strap. */
function dHandle(m: Geometry, bone: number): void {
  const { half, r, meet, webR } = D_HANDLE
  rod(m, bone, [0, 0, 0], [1, 0, 0], -half + 0.01, half - 0.01, r, 0.004, MAT_PAD, 16)
  for (const s of [-1, 1]) {
    rod(m, bone, [0, 0, 0], [s, 0, 0], half - 0.012, half + 0.006, r + 0.004, 0.004, MAT_STEEL, 16)
    capsule(m, bone, [s * half, 0, 0], [0, 0, meet], webR, MAT_IRON, 12)
  }
  sphere(m, bone, [0, 0, meet], 0.015, MAT_STEEL, 16, 10)
}

/** The close-grip row handle: two upright grips whose frames meet at the cable. */
function rowHandle(m: Geometry, bone: number): void {
  const { gripX, half, r, elbow, meet } = ROW_HANDLE
  for (const s of [-1, 1]) {
    rod(m, bone, [s * gripX, 0, 0], [0, 0, 1], -half + 0.006, half - 0.006, r, 0.004, MAT_PAD, 16)
    for (const t of [-1, 1]) {
      const corner: Vec3 = [s * gripX, 0, t * half]
      const knee: Vec3 = [s * gripX, -elbow, t * half]
      capsule(m, bone, corner, knee, 0.0085, MAT_STEEL, 12)
      capsule(m, bone, knee, [0, -meet, 0], 0.0085, MAT_STEEL, 12)
    }
  }
  sphere(m, bone, [0, -meet, 0], 0.017, MAT_STEEL, 16, 10)
}

/** A short straight bar with two rubber grips, on a swivel. */
function pullBar(m: Geometry, bone: number): void {
  const { half, r, grip } = PULL_BAR
  const o: Vec3 = [0, 0, 0]
  rod(m, bone, o, [1, 0, 0], -half, half, r, 0.003, MAT_STEEL, 16)
  for (const s of [-1, 1])
    rod(m, bone, o, [s, 0, 0], grip[0], grip[1], r + 0.003, 0.004, MAT_PAD, 16)
  rod(m, bone, o, [0, 0, 1], -0.018, 0.034, 0.02, 0.004, MAT_FRAME, 16)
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

function prop(
  m: Geometry,
  kind: PropKind | undefined,
  bone: number,
  alone: boolean,
  d: readonly number[]
): void {
  // A rope or band on one prop is held with both fists stacked.
  const grip = alone ? CABLE_ROPE.stacked : CABLE_ROPE.grip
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
  else if (kind === 'rope') rope(m, bone, grip)
  else if (kind === 'band') band(m, bone, grip)
  else if (kind === 'd_handle') dHandle(m, bone)
  else if (kind === 'row_handle') rowHandle(m, bone)
  else if (kind === 'pull_bar') pullBar(m, bone)
  else if (kind === 'taut_band') tautBand(m, bone)
  else if (kind === 'knee_band' || kind === 'chest_band') hungBand(m, kind, bone, d)
  else if (kind === 'foot_band') footBand(m, bone)
  else if (kind === 'weight_plate') weightPlate(m, bone)
  else if (kind) gear(m, kind, bone)
}

function env(m: Geometry, kind: EnvKind | undefined, d: readonly number[], held?: PropKind): void {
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
    if (held === 'chest_band') ankleBar(m, hx, ANKLE_BAR.rack)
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
  } else if (kind === 'sled' || kind === 'tank') {
    sled(m, kind === 'tank', d)
  } else if (kind === 'cable_station') {
    cableStation(m, d, held)
  } else if (kind === 'band_post') {
    bandPost(m, d)
  } else if (kind === 'ankle_bar') {
    ankleBar(m, d[0], d[1])
  } else if (kind) {
    venue(m, kind)
  }
}

/**
 * A round tube along `pts`. Its rings are framed from the vertical, so they never twist, or from
 * `across`, a direction the tube never runs in.
 */
function tube(
  m: Geometry,
  pts: readonly Vec3[],
  r: number,
  mat: number,
  closed = false,
  N = 10,
  bone = BONE_ENV,
  across?: Vec3,
  /** How far each point follows the second prop's bone, 0 to 1. */
  give?: (p: Vec3) => number
): void {
  const n = pts.length
  const rows = closed ? [...pts.keys(), 0] : [...pts.keys()]
  m.loft('rod', N, rows, (k, x, y) => {
    const a = pts[closed ? (k + n - 1) % n : Math.max(0, k - 1)]
    const b = pts[closed ? (k + 1) % n : Math.min(n - 1, k + 1)]
    const t = unit(sub(b, a))
    const u = unit(cross(t, across ?? (Math.abs(t[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1])))
    const v = cross(t, u)
    return {
      p: mul(add(pts[k], add(mul(u, r * x), mul(v, r * y))), 1000),
      b: give ? [bone, BONE_PROP2, give(pts[k])] : [bone, bone, 0],
      mat,
    }
  })
}

/** An axis-aligned slab whose faces have their own vertices, so its edges stay crisp. */
function slab(
  m: Geometry,
  centre: Vec3,
  half: Vec3,
  mat: number,
  bones: [number, number, number] = [BONE_ENV, BONE_ENV, 0]
): void {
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
      ].map(([i, j]) => m.vertex(add(o, add(mul(u, i), mul(v, j))), n, bones, mat))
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

// ---------------------------------------------------------------- the payoff sports' gear

/** By name, not by number: the machines the demos gain are numbered in between. */
const SPORT_GEAR: Record<SportGear | SportVenue, true> = {
  soccer_ball: true,
  volleyball: true,
  pickleball_paddle: true,
  pickleball: true,
  tennis_racquet: true,
  tennis_ball: true,
  badminton_racquet: true,
  shuttle: true,
  pom_pom: true,
  rugby_ball: true,
  disc: true,
  baseball_bat: true,
  baseball: true,
  softball_bat: true,
  softball: true,
  football: true,
  golf_club: true,
  golf_ball: true,
  cricket_bat: true,
  cricket_ball: true,
  field_hockey_stick: true,
  field_hockey_ball: true,
  ice_hockey_stick: true,
  puck: true,
  crosse: true,
  lacrosse_ball: true,
  soccer_goal: true,
  volleyball_net: true,
  pickleball_net: true,
  tennis_net: true,
  badminton_net: true,
  home_plate: true,
  end_zone: true,
  starting_blocks: true,
  golf_tee: true,
  stumps: true,
  field_hockey_goal: true,
  ice_rink: true,
  lacrosse_goal: true,
  loaded_bar: true,
  grass_course: true,
  dojo_mat: true,
  wrestling_mat: true,
  panel_mat: true,
  swim_block: true,
  try_line: true,
  disc_field: true,
}

/** Whether a clip draws any of the payoff sports' own gear or places: CHALK_GEAR_SHADER's. */
export const hasSportGear = ({ prop, prop2, env }: ClipConsts): boolean =>
  [prop, prop2, env].some((kind) => kind && kind in SPORT_GEAR)

//
// What is held has its grip at the origin, its shaft along +Z and its face along Y. The motions
// are posed to these frames by scripts/exercise-figure/build-sport-payoffs.py.

/** A shaft turned on a lathe: `[z, radius]` from the butt up. */
function lathe(m: Geometry, bone: number, rows: [number, number][], mat: number, N = 20): void {
  m.loft('rod', N, rows, ([z, r], x, y) => ({
    p: mul([r * x, r * y, z], 1000),
    b: [bone, bone, 0],
    mat,
  }))
}

/** A flat plate in the X-Z plane from a convex outline, its faces and edge separately lit. */
function plate(
  m: Geometry,
  bone: number,
  outline: readonly [number, number][],
  half: number,
  face: number,
  edge: number
): void {
  const n = outline.length
  const mid: [number, number] = [0, 1].map(
    (k) => outline.reduce((sum, p) => sum + p[k], 0) / n
  ) as [number, number]
  const bones: Vec3 = [bone, bone, 0]
  for (const s of [-1, 1]) {
    const normal: Vec3 = [0, s, 0]
    const c = m.vertex([mid[0], s * half, mid[1]], normal, bones, face)
    const rim = outline.map(([x, z]) => m.vertex([x, s * half, z], normal, bones, face))
    rim.forEach((a, k) => {
      const b = rim[(k + 1) % n]
      m.I.push(...(s > 0 ? [c, b, a] : [c, a, b]))
    })
  }
  outline.forEach(([x, z], k) => {
    const [x1, z1] = outline[(k + 1) % n]
    const normal = unit([z1 - z, 0, x - x1])
    const [a, b, c, d] = [
      [x, -half, z],
      [x1, -half, z1],
      [x1, half, z1],
      [x, half, z],
    ].map((p) => m.vertex(p as Vec3, normal, bones, edge))
    m.I.push(a, c, b, a, d, c)
  })
}

interface Racquet {
  /** Centre of the head along the shaft, and its half width and half length. */
  head: number
  rx: number
  rz: number
  /** Thickness of the head's frame, and of a string. */
  frame: number
  string: number
  gap: number
  /** Where the shaft splits toward the head, and how wide the head's shoulders are there. */
  neck: number
  grip: number
}

function racquet(m: Geometry, bone: number, r: Racquet): void {
  const at = (a: number, k = 1): Vec3 => [
    r.rx * k * Math.sin(a),
    0,
    r.head - r.rz * k * Math.cos(a),
  ]
  const ring = Array.from({ length: 48 }, (_, k) => at((2 * Math.PI * k) / 48))
  tube(m, ring, r.frame, MAT_RIM, true, 10, bone, [0, 1, 0])
  for (const s of [-1, 1])
    tube(
      m,
      [[s * 0.004, 0, r.neck], at(s * 0.62)],
      r.frame * 0.85,
      MAT_RIM,
      false,
      10,
      bone,
      [0, 1, 0]
    )
  const line = (a: Vec3, b: Vec3) => tube(m, [a, b], r.string, MAT_CORD, false, 5, bone, [0, 1, 0])
  for (let x = r.gap / 2; x < r.rx * 0.96; x += r.gap) {
    const h = r.rz * Math.sqrt(1 - (x / r.rx) ** 2)
    for (const s of [-1, 1]) line([s * x, 0, r.head - h], [s * x, 0, r.head + h])
  }
  for (let z = r.gap / 2; z < r.rz * 0.96; z += r.gap) {
    const w = r.rx * Math.sqrt(1 - (z / r.rz) ** 2)
    for (const s of [-1, 1]) line([-w, 0, r.head + s * z], [w, 0, r.head + s * z])
  }
  lathe(
    m,
    bone,
    [
      [0.09, 0.004],
      [0.095, r.frame],
      [r.neck + 0.004, r.frame],
      [r.neck + 0.012, 0.003],
    ],
    MAT_NAVY,
    12
  )
  lathe(
    m,
    bone,
    [
      [-0.085, 0.004],
      [-0.085, r.grip + 0.004],
      [-0.07, r.grip + 0.003],
      [-0.06, r.grip],
      [0.1, r.grip * 0.92],
      [0.106, r.frame],
    ],
    MAT_NAVY,
    14
  )
}

const BAT: Record<
  'baseball_bat' | 'softball_bat',
  { body: [number, number][]; mat: number; band: [number, number] }
> = {
  baseball_bat: {
    body: [
      [-0.122, 0.006],
      [-0.12, 0.024],
      [-0.108, 0.0245],
      [-0.096, 0.0135],
      [0.05, 0.0125],
      [0.18, 0.0145],
      [0.34, 0.0235],
      [0.47, 0.032],
      [0.6, 0.0335],
      [0.69, 0.033],
      [0.712, 0.028],
      [0.72, 0.008],
    ],
    mat: MAT_WOOD,
    band: [0.44, 0.455],
  },
  softball_bat: {
    body: [
      [-0.122, 0.006],
      [-0.12, 0.024],
      [-0.108, 0.0245],
      [-0.096, 0.0145],
      [0.13, 0.0145],
      [0.3, 0.021],
      [0.43, 0.0295],
      [0.68, 0.0305],
      [0.7, 0.026],
      [0.708, 0.008],
    ],
    mat: MAT_NAVY,
    band: [0.47, 0.63],
  },
}

/** Water from `y0` to `y1`, solid, so whoever goes in is gone. */
function pool(m: Geometry, water: number, [y0, y1]: [number, number]): void {
  const deep = 1.3
  const along = (y1 - y0) / 2
  slab(m, [0, (y0 + y1) / 2, water - 0.03], [1.3, along, 0.03], MAT_WATER)
  slab(m, [0, (y0 + y1) / 2, water - 0.06 - deep], [1.3, along, deep], MAT_DEPTHS)
}

/**
 * What a dive throws up, about the origin: a crown with a ragged lip that opens as it rises, the drops
 * that break off its points, and two low rings that run out over the water. The heights are speeds, in
 * metres a second (`splash()` in payoffSequence.ts), so the crown is back down while its drops are up.
 */
function splash(m: Geometry): void {
  const on = (bone: number): [number, number, number] => [BONE_ENV, bone, 1]
  const POINTS = [5.2, 3.7, 4.6, 3.3, 5.0, 3.9, 4.4, 3.2, 4.8, 3.5, 4.2]
  const n = POINTS.length
  // How fast the crown's edge is thrown at `a` (of a turn): points, with low scoops between them.
  const edge = (a: number) => {
    const k = Math.floor(a * n)
    const f = a * n - k
    return (
      2.4 + (POINTS[k % n] * (1 - f) + POINTS[(k + 1) % n] * f - 2.4) * Math.cos(Math.PI * f) ** 4
    )
  }
  // Up the outside, which is chalk white, and down the inside, which is water. Both face nearly up,
  // so the paint is flat: shaded, the crown is ice.
  const from = m.V.length
  m.loft('rod', 8 * n, [0, 1, 2, 3, 3, 2, 1, 0], (up, x, y, i) => {
    const u = up / 3
    const a = (Math.atan2(y, x) / (2 * Math.PI) + 1) % 1
    const r = 0.24 + 0.4 * u * u - (i < 4 ? 0 : 0.012)
    return {
      p: mul([r * x, r * y, edge(a) * u - 0.5], 1000),
      b: on(BONE_PROP),
      mat: i < 4 ? MAT_SPRAY : MAT_WATER,
    }
  })
  m.V.slice(from).forEach((v, k) => {
    const out = k < 4 * 8 * n ? 0.3 : -0.3
    v.n = unit([out * v.p[0], out * v.p[1], 1])
  })
  POINTS.forEach((fast, k) => {
    const a = (k / n) * 2 * Math.PI
    for (const [out, more, turn, r] of [
      [0.66, 1.04, 0, 0.042],
      [0.86, 1.16, 0.2, 0.026],
      [0.5, 1.3, -0.24, 0.033],
    ]) {
      const c: Vec3 = [out * Math.cos(a + turn), out * Math.sin(a + turn), fast * more]
      m.loft('sphere', 8, [2.8, 2.1, 1.4, 0.7, 0.3], (p, x, y) => ({
        p: mul(add(c, [r * Math.sin(p) * x, r * Math.sin(p) * y, 4 * r * Math.cos(p)]), 1000),
        b: on(BONE_PROP),
        mat: MAT_SPRAY,
      }))
    }
  })
  for (const r of [0.5, 0.86])
    m.loft('rod', 36, [0, 1, 2], (k, x, y) => ({
      p: mul(
        [(r + 0.035 * (1 - k)) * x, (r + 0.035 * (1 - k)) * y, k === 1 ? 0.014 : -0.014],
        1000
      ),
      b: on(BONE_PROP2),
      mat: MAT_SPRAY,
    }))
}

function gear(m: Geometry, kind: SportGear, bone: number): void {
  switch (kind) {
    case 'pickleball_paddle': {
      // The outline of the reel's paddle: a throat that opens into a rounded square.
      const right: [number, number][] = [
        [0.015, 0.065],
        [0.034, 0.081],
        [0.074, 0.109],
        [0.089, 0.124],
        [0.096, 0.148],
        [0.096, 0.304],
        ...[1, 2, 3, 4].map((k): [number, number] => {
          const a = (k * Math.PI) / 8
          return [0.058 + 0.038 * Math.cos(a), 0.304 + 0.038 * Math.sin(a)]
        }),
      ]
      const left = right.map(([x, z]): [number, number] => [-x, z]).reverse()
      plate(m, bone, [...right, ...left], 0.0085, MAT_NAVY, MAT_RIM)
      lathe(
        m,
        bone,
        [
          [-0.075, 0.004],
          [-0.075, 0.021],
          [-0.062, 0.018],
          [0.07, 0.016],
          [0.085, 0.006],
        ],
        MAT_WHITE,
        14
      )
      return
    }
    case 'tennis_racquet':
      racquet(m, bone, {
        head: 0.485,
        rx: 0.13,
        rz: 0.17,
        frame: 0.0085,
        string: 0.0013,
        gap: 0.026,
        neck: 0.215,
        grip: 0.0165,
      })
      return
    case 'badminton_racquet':
      racquet(m, bone, {
        head: 0.455,
        rx: 0.108,
        rz: 0.138,
        frame: 0.006,
        string: 0.0011,
        gap: 0.024,
        neck: 0.3,
        grip: 0.0145,
      })
      return
    case 'pom_pom': {
      // Strands out of a small core, evenly spread, two colors.
      sphere(m, bone, [0, 0, 0], 0.05, MAT_BORDER, 12, 8)
      const n = 110
      for (let k = 0; k < n; k++) {
        const z = 1 - (2 * k + 1) / n
        const turn = k * Math.PI * (3 - Math.sqrt(5))
        const wide = Math.sqrt(1 - z * z)
        const d: Vec3 = [wide * Math.cos(turn), wide * Math.sin(turn), z]
        const u: Vec3 = [-Math.sin(turn), Math.cos(turn), 0]
        const w = cross(d, u)
        const mat = k % 3 ? MAT_BORDER : MAT_CORD
        const at = (r: number, a: number) =>
          m.vertex(
            add(mul(d, r), add(mul(u, 0.021 * Math.cos(a)), mul(w, 0.021 * Math.sin(a)))),
            d,
            [bone, bone, 0],
            mat
          )
        const tip = m.vertex(mul(d, 0.128 + 0.012 * (k % 2)), d, [bone, bone, 0], mat)
        const [a, b, c] = [0, 1, 2].map((q) => at(0.045, (q * 2 * Math.PI) / 3))
        m.I.push(a, b, tip, b, c, tip, c, a, tip)
      }
      return
    }
    case 'field_hockey_stick': {
      // The shaft, then the J: it turns up away from the player, its flat face at the goal (+Y).
      const hook = Array.from({ length: 11 }, (_, k): Vec3 => {
        const a = (k / 10) * 2.75
        return [-0.058 * (1 - Math.cos(a)), 0, 0.615 + 0.058 * Math.sin(a)]
      })
      tube(m, [[0, 0, 0.05], ...hook], 0.0235, MAT_WOOD, false, 14, bone, [0, 1, 0])
      rod(m, bone, [0, 0, 0], [0, 0, 1], -0.245, 0.24, 0.0185, 0.004, MAT_NAVY, 16)
      return
    }
    case 'field_hockey_ball':
      sphere(m, bone, [0, 0, 0], BALL_RADIUS.field_hockey_ball, MAT_WHITE, 24, 14)
      return
    case 'ice_hockey_stick': {
      // A long shaft, and a blade that lies flat on the ice when the shaft leans at the shot's angle.
      const [lean, up] = [0.66, 0.75]
      const at = (toe: number, high: number): [number, number] => [
        -up * toe - lean * high,
        1.07 + lean * toe - up * high,
      ]
      plate(
        m,
        bone,
        [at(-0.02, 0), at(0.29, 0), at(0.3, 0.05), at(-0.02, 0.075)],
        0.009,
        MAT_WHITE,
        MAT_WHITE
      )
      tube(
        m,
        [
          [0, 0, -0.26],
          [0, 0, 1.05],
        ],
        0.0165,
        MAT_WOOD,
        false,
        12,
        bone,
        [0, 1, 0]
      )
      rod(m, bone, [0, 0, 0], [0, 0, 1], -0.27, -0.13, 0.019, 0.004, MAT_WHITE, 14)
      return
    }
    case 'puck':
      rod(m, bone, [0, 0, 0], [0, 0, 1], -0.017, 0.017, BALL_RADIUS.puck, 0.004, MAT_STEEL, 28)
      return
    case 'crosse': {
      // The shaft, the rim of the head, and a pocket that hangs behind it and holds the ball.
      const half = (z: number) => 0.02 + 0.065 * Math.min(1, Math.max(0, (z - 0.45) / 0.22)) ** 0.8
      const [throat, tip] = [0.46, 0.7]
      const side = Array.from({ length: 9 }, (_, k) => throat + ((tip - throat) * k) / 8)
      const scoop = Array.from({ length: 9 }, (_, k): Vec3 => {
        const a = (Math.PI * (k + 1)) / 10
        return [half(tip) * Math.cos(a), 0, tip + 0.06 * Math.sin(a)]
      })
      const rim: Vec3[] = [
        ...side.map((z): Vec3 => [half(z), 0, z]),
        ...scoop,
        ...side.reverse().map((z): Vec3 => [-half(z), 0, z]),
      ]
      tube(m, rim, 0.0085, MAT_WHITE, true, 8, bone, [0, 1, 0])
      const hang = (u: number, z: number): Vec3 => {
        const deep = 0.052 * Math.exp(-(((z - 0.63) / 0.075) ** 2)) * (1 - u ** 4)
        const top = z > tip ? Math.sqrt(1 - ((z - tip) / 0.06) ** 2) : 1
        return [u * half(Math.min(z, tip)) * top, -deep, z]
      }
      const string = (at: (k: number) => Vec3) =>
        tube(
          m,
          Array.from({ length: 11 }, (_, k) => at(k / 10)),
          0.0032,
          MAT_CORD,
          false,
          4,
          bone
        )
      for (const u of [-0.66, -0.24, 0.24, 0.66]) string((k) => hang(u, 0.475 + 0.265 * k))
      for (let z = 0.51; z < 0.745; z += 0.03) string((k) => hang(2 * k - 1, z))
      rod(m, bone, [0, 0, 0], [0, 0, 1], -0.24, 0.47, 0.0145, 0.004, MAT_NAVY, 14)
      return
    }
    case 'lacrosse_ball':
      sphere(m, bone, [0, 0, 0], BALL_RADIUS.lacrosse_ball, MAT_WHITE, 20, 12)
      return
    case 'shuttle': {
      // Drawn 1.4 times its size, or it is a speck on a phone. The skirt is open: its inside shows.
      sphere(m, bone, [0, 0, 0], 0.024, MAT_RIM, 16, 9)
      const skirt: [number, number][] = [
        [0.017, 0.02],
        [0.07, 0.036],
        [0.129, 0.059],
        [0.126, 0.053],
        [0.07, 0.031],
        [0.028, 0.006],
      ]
      lathe(m, bone, skirt, MAT_WHITE, 20)
      return
    }
    case 'baseball_bat':
    case 'softball_bat': {
      const { body, mat, band } = BAT[kind]
      lathe(m, bone, body, mat, 22)
      // Tape on the handle and one Ember band on the barrel.
      lathe(
        m,
        bone,
        [
          [-0.094, 0.01],
          [-0.092, 0.0158],
          [0.12, 0.0158],
          [0.124, 0.01],
        ],
        kind === 'baseball_bat' ? MAT_NAVY : MAT_WHITE,
        18
      )
      const wide = kind === 'baseball_bat' ? 0.0322 : 0.0315
      lathe(
        m,
        bone,
        [
          [band[0] - 0.002, 0.02],
          [band[0], wide],
          [band[1], wide],
          [band[1] + 0.002, 0.02],
        ],
        MAT_RIM,
        22
      )
      return
    }
    case 'rugby_ball': {
      // Fatter and blunter than a football, white with a navy band round each end, and no laces. Drawn
      // a little long: at its true shape, half behind a hand, it reads as round.
      const L = 0.158
      const at = (u: number): [number, number] => [L * u, 0.09 * Math.pow(1 - u * u, 0.68)]
      const part = (from: number, to: number, n: number, mat: number) =>
        lathe(
          m,
          bone,
          Array.from({ length: n }, (_, k) => at(from + ((to - from) * k) / (n - 1))),
          mat,
          28
        )
      part(-0.9999, -0.74, 7, MAT_WHITE)
      part(-0.74, -0.46, 5, MAT_NAVY)
      part(-0.46, 0.46, 12, MAT_WHITE)
      part(0.46, 0.74, 5, MAT_NAVY)
      part(0.74, 0.9999, 7, MAT_WHITE)
      return
    }
    case 'disc': {
      // A flat top, a rolled rim, one painted ring, and a mark to one side that shows the spin.
      const R = 0.137
      const rows = (a: [number, number][], mat: number) => lathe(m, bone, a, mat, 40)
      // From the underside out and up to the top, or it is built inside out.
      rows(
        [
          [0.007, 0.0005],
          [0.004, R * 0.93],
          [-0.014, R * 0.95],
          [-0.014, R * 0.985],
          [-0.007, R],
          [0.002, R * 0.98],
          [0.009, R * 0.88],
          [0.0115, R * 0.72],
        ],
        MAT_WHITE
      )
      rows(
        [
          [0.0115, R * 0.72],
          [0.012, R * 0.52],
        ],
        MAT_RIM
      )
      rows(
        [
          // Above the ring, whose closed end lies under it.
          [0.0135, R * 0.52],
          [0.0145, 0.0005],
        ],
        MAT_WHITE
      )
      const mark: Vec3[] = [
        [0.012, 0, 0.01],
        [0.052, 0, 0.01],
      ]
      tube(m, mark, 0.012, MAT_NAVY, false, 8, bone)
      return
    }
    case 'football': {
      const L = 0.143
      const rows = Array.from({ length: 24 }, (_, k): [number, number] => {
        const u = -1 + (2 * (k + 0.05)) / 23.1
        return [L * u, 0.086 * Math.pow(Math.max(0, 1 - u * u), 0.78)]
      })
      lathe(m, bone, rows, MAT_FOOTBALL, 32)
      // The laces stand proud along the top.
      for (let k = -3; k <= 3; k++)
        tube(
          m,
          [
            [-0.013, 0.0835 - 0.0008 * k * k, k * 0.0135],
            [0, 0.087 - 0.0008 * k * k, k * 0.0135],
            [0.013, 0.0835 - 0.0008 * k * k, k * 0.0135],
          ],
          0.0034,
          MAT_WHITE,
          false,
          6,
          bone
        )
      return
    }
    case 'golf_club': {
      // The grip ends at the heel of the top hand, so it clears the other forearm as they turn over.
      lathe(
        m,
        bone,
        [
          [0.119, 0.0068],
          [1.03, 0.0052],
          [1.034, 0.001],
        ],
        MAT_STEEL,
        12
      )
      lathe(
        m,
        bone,
        [
          [-0.091, 0.006],
          [-0.0905, 0.0158],
          [0.12, 0.0128],
          [0.122, 0.006],
        ],
        MAT_NAVY,
        14
      )
      // The driver's head: flat at the face (+Y), round behind, its sole on the floor at the ball.
      const rows = Array.from({ length: 12 }, (_, k) => Math.PI * (1 - (k + 0.5) / 12))
      m.loft('rod', 24, rows, (phi, x, y) => ({
        p: mul(
          add(
            [0, 0, 1.05],
            [
              0.052 * Math.sin(phi) * x,
              Math.min(0.02, 0.062 * Math.sin(phi) * y - 0.02),
              0.034 * Math.cos(phi),
            ]
          ),
          1000
        ),
        b: [bone, bone, 0],
        mat: MAT_NAVY,
      }))
      return
    }
    case 'cricket_bat': {
      // A long handle, square shoulders, a flat face (+Y) and a spine down the back.
      const right: [number, number][] = [
        [0.02, 0.135],
        [0.049, 0.165],
        [0.054, 0.19],
        [0.054, 0.68],
        [0.044, 0.71],
        [0.02, 0.72],
      ]
      const left = right.map(([x, z]): [number, number] => [-x, z]).reverse()
      plate(m, bone, [...right, ...left], 0.017, MAT_WOOD, MAT_WOOD)
      capsule(m, bone, [0, -0.012, 0.2], [0, -0.016, 0.66], 0.022, MAT_WOOD, 12)
      lathe(
        m,
        bone,
        [
          [-0.112, 0.006],
          [-0.11, 0.0185],
          [0.12, 0.0165],
          [0.16, 0.013],
          [0.162, 0.004],
        ],
        MAT_RIM,
        14
      )
      return
    }
    case 'cricket_ball':
      sphere(m, bone, [0, 0, 0], BALL_RADIUS.cricket_ball, MAT_CHERRY, 24, 14)
      rod(m, bone, [0, 0, 0], [0, 0, 1], -0.0045, 0.0045, 0.0428, 0.002, MAT_WHITE, 24)
      return
    case 'golf_ball':
      sphere(m, bone, [0, 0, 0], BALL_RADIUS.golf_ball, MAT_WHITE, 20, 12)
      return
    default:
      sphere(m, bone, [0, 0, 0], BALL_RADIUS[kind], MAT_BALL[kind], 48, 30)
  }
}

interface Net {
  y: number
  x: readonly [number, number]
  top: number
  bottom: number
  mesh: number
}

/** A net across the court: square mesh, taped edges, and a post at each end. */
function net(m: Geometry, { y, x: [from, to], top, bottom, mesh }: Net, tape: number): void {
  const cord = (a: Vec3, b: Vec3, r = 0.0032) => tube(m, [a, b], r, MAT_CORD, false, 4)
  const across = Math.round((to - from) / mesh)
  for (let k = 1; k < across; k++) {
    const x = from + ((to - from) * k) / across
    cord([x, y, bottom], [x, y, top])
  }
  const up = Math.round((top - bottom) / mesh)
  for (let k = 0; k < up; k++) {
    const z = bottom + ((top - bottom) * k) / up
    cord([from, y, z], [to, y, z])
  }
  slab(m, [(from + to) / 2, y, top], [(to - from) / 2, 0.007, tape], MAT_WHITE)
  for (const x of [from, to]) {
    tube(
      m,
      [
        [x, y, 0.01],
        [x, y, top + 0.05],
      ],
      0.032,
      MAT_NAVY,
      false,
      14
    )
    slab(m, [x, y, 0.012], [0.14, 0.14, 0.012], MAT_NAVY)
  }
}

/** A painted line on the floor. */
const floorLine = (m: Geometry, [x, y]: readonly number[], [w, h]: readonly number[]) =>
  slab(m, [x, y, 0.002], [w, h, 0.002], MAT_LINE)

/** The two lines of a lane, along the run. */
const lane = (m: Geometry, y: number, half = 3.4) => {
  for (const s of [-1, 1]) floorLine(m, [s * 0.61, y], [0.045, half])
}

/**
 * A skate under one shoe, in the resting figure's own metres. Its first bone is the venue's, so it
 * fades with the ice, and all its weight is on the second, so it goes where the foot goes.
 */
function skate(m: Geometry, side: number): void {
  const [x, sole, ice] = [side * 0.1, -0.96, -0.96 - VENUE.ice_rink.blade]
  const foot: [number, number, number] = [
    BONE_ENV,
    JOINT_NAMES.indexOf(side > 0 ? 'ball_l' : 'ball_r'),
    1,
  ]
  slab(m, [x, -0.08, ice + 0.012], [0.004, 0.155, 0.012], MAT_STEEL, foot)
  slab(m, [x, -0.08, ice + 0.03], [0.009, 0.14, 0.007], MAT_WHITE, foot)
  for (const y of [-0.165, 0.025])
    slab(
      m,
      [x, y, (sole + ice) / 2 + 0.018],
      [0.016, 0.032, (sole - ice) / 2 - 0.016],
      MAT_WHITE,
      foot
    )
}

/**
 * A pine board in two halves, each on its own moving bone, gripped at its far end by a slim stand.
 * Nothing stands above, below or in front of it, so the leg goes through and comes back clear.
 */
function boardStand(m: Geometry): void {
  const [x, y, z] = VENUE.dojo_mat.board
  const [thick, wide, high] = VENUE.dojo_mat.half
  const post = y - wide - 0.03
  for (const [s, bone] of [
    [1, BONE_PROP],
    [-1, BONE_PROP2],
  ]) {
    slab(m, [x, y, z + (s * high) / 2], [thick, wide, high / 2], MAT_WOOD, [BONE_ENV, bone, 1])
    slab(m, [x, post + 0.02, z + s * 0.08], [0.028, 0.03, 0.022], MAT_BORDER)
  }
  rod(m, BONE_ENV, [x, post, 0], [0, 0, 1], 0, z + 0.12, 0.016, 0.004, MAT_NAVY, 12)
  slab(m, [x, post, 0.012], [0.15, 0.1, 0.012], MAT_NAVY)
}

/**
 * A grappling dummy, stood at the origin: stuffed canvas, with bands round it. Each piece is rows of
 * height, centre across, half-width and half-depth. A piece with a second side is drawn on both.
 */
const DUMMY: { rows: [number, number, number, number][]; both?: boolean; band?: boolean }[] = [
  {
    both: true,
    rows: [
      [0, 0.105, 0.04, 0.04],
      [0.02, 0.105, 0.068, 0.07],
      [0.35, 0.09, 0.056, 0.06],
      [0.6, 0.075, 0.068, 0.072],
      [0.68, 0.075, 0.055, 0.055],
    ],
  },
  {
    both: true,
    band: true,
    rows: [
      [0.2, 0.102, 0.04, 0.04],
      [0.2, 0.102, 0.071, 0.075],
      [0.27, 0.101, 0.071, 0.075],
      [0.27, 0.101, 0.04, 0.04],
    ],
  },
  {
    both: true,
    rows: [
      [0.86, 0.375, 0.02, 0.02],
      [0.885, 0.365, 0.062, 0.055],
      [0.98, 0.25, 0.072, 0.058],
      [1.07, 0.12, 0.06, 0.055],
    ],
  },
  {
    rows: [
      [0.56, 0, 0.1, 0.05],
      [0.62, 0, 0.145, 0.08],
      [0.8, 0, 0.138, 0.088],
      [1, 0, 0.18, 0.108],
      [1.08, 0, 0.13, 0.09],
      [1.11, 0, 0.062, 0.062],
      [1.14, 0, 0.066, 0.068],
      [1.2, 0, 0.1, 0.102],
      [1.29, 0, 0.1, 0.102],
      [1.36, 0, 0.06, 0.06],
      [1.375, 0, 0.01, 0.01],
    ],
  },
  {
    band: true,
    rows: [
      [0.74, 0, 0.1, 0.06],
      [0.74, 0, 0.144, 0.09],
      [0.84, 0, 0.15, 0.095],
      [0.84, 0, 0.1, 0.06],
    ],
  },
]
function grapplingDummy(m: Geometry): void {
  for (const { rows, both, band } of DUMMY)
    for (const s of both ? [1, -1] : [1])
      m.loft('rod', 22, rows, ([z, x, w, d], c, y) => ({
        p: mul([s * x + w * c, d * y, z], 1000),
        // It moves on the first prop's bone: `dummy()` in build-sport-payoffs.py.
        b: [BONE_ENV, BONE_PROP, 1],
        mat: band ? MAT_NAVY : MAT_STONE,
      }))
}

/** Tufts on the course: where along it, and how far to the side (positive is the far side). */
const TUFTS = [
  [4.1, -0.72],
  [3.2, 0.5],
  [2.75, -0.6],
  [1.7, 0.72],
  [1.25, -0.74],
  [0.5, 0.45],
  [0.05, -0.62],
  [-0.95, 0.66],
  [-1.3, -0.7],
  [-2.05, 0.5],
  [-2.4, -0.6],
  [-3.3, 0.6],
] as const

function venue(m: Geometry, kind: SportVenue): void {
  switch (kind) {
    case 'soccer_goal': {
      const { y, x, top, depth } = VENUE.soccer_goal
      const [from, to] = x
      const back = y - depth
      const post = (pts: Vec3[], r = 0.05) => tube(m, pts, r, MAT_WHITE, false, 16)
      for (const s of x)
        post([
          [s, y, 0],
          [s, y, top + 0.05],
        ])
      post([
        [from - 0.05, y, top],
        [to + 0.05, y, top],
      ])
      const n = 16
      const roof = y - depth * 0.45
      // The net around the corner hangs on its own bone, so the ball can push it back.
      const [cx, cz] = VENUE.soccer_goal.corner
      const give = (p: Vec3) =>
        p[1] < roof + 0.01 ? Math.exp(-((p[0] - cx) ** 2 + (p[2] - cz) ** 2) / 0.12) : 0
      const cord = (pts: Vec3[], pieces = 1) => {
        const fine = pts.flatMap((p, k) =>
          k
            ? Array.from({ length: pieces }, (_, i) =>
                add(pts[k - 1], mul(sub(p, pts[k - 1]), (i + 1) / pieces))
              )
            : [p]
        )
        tube(m, fine, 0.0042, MAT_CORD, false, 4, BONE_ENV, undefined, give)
      }
      for (let k = 0; k <= n; k++) {
        const s = from + ((to - from) * k) / n
        cord(
          [
            [s, y, top],
            [s, roof, top],
            [s, back, 0.02],
          ],
          6
        )
      }
      for (let k = 1; k <= 13; k++) {
        const u = k / 13
        const z = top * (1 - u) + 0.02
        const at = roof + (back - roof) * u
        cord([
          [from, y, z],
          [from, at, z],
        ])
        cord(
          [
            [from, at, z],
            [to, at, z],
          ],
          12
        )
        cord([
          [to, at, z],
          [to, y, z],
        ])
      }
      floorLine(m, [(from + to) / 2, y], [(to - from) / 2 + 0.5, 0.06])
      return
    }
    case 'volleyball_net':
      net(m, VENUE[kind], 0.035)
      // The antennas over the sidelines.
      for (const x of VENUE[kind].x)
        tube(
          m,
          [
            [x, VENUE[kind].y, VENUE[kind].top],
            [x, VENUE[kind].y, VENUE[kind].top + 0.5],
          ],
          0.011,
          MAT_RIM,
          false,
          8
        )
      return
    case 'badminton_net':
    case 'tennis_net':
    case 'pickleball_net':
      net(m, VENUE[kind], kind === 'tennis_net' ? 0.03 : 0.025)
      return
    case 'home_plate': {
      const { x, y } = VENUE.home_plate
      const h = 0.216
      // The point is toward the catcher, away from the pitcher at -Y.
      const outline: [number, number][] = [
        [x - h, y - h],
        // An even number of triangles: the GPU takes 16-bit indices in pairs.
        [x, y - h],
        [x + h, y - h],
        [x + h, y],
        [x, y + h],
        [x - h, y],
      ]
      const up: Vec3 = [0, 0, 1]
      const ids = outline.map(([a, b]) =>
        m.vertex([a, b, 0.006], up, [BONE_ENV, BONE_ENV, 0], MAT_WHITE)
      )
      for (let k = 1; k < ids.length - 1; k++) m.I.push(ids[0], ids[k], ids[k + 1])
      // The batter's box.
      const near = x + h + 0.15
      const far = near + 1.22
      for (const s of [near, far]) floorLine(m, [s, y], [0.045, 0.92])
      for (const s of [-1, 1]) floorLine(m, [(near + far) / 2, y + s * 0.92], [0.61 + 0.045, 0.045])
      return
    }
    case 'end_zone': {
      const { y } = VENUE.end_zone
      // The front corner of the end zone: its goal line, the sideline that runs up to it
      // and on, and the one pylon where they meet. A pylon on each side of the athlete looks like a
      // small set of goalposts.
      const side = 1.3
      floorLine(m, [side - 1.5, y], [1.5, 0.06])
      floorLine(m, [side, y + 0.5], [0.06, 4.5])
      // Painted stripes past the goal line, slanted as on a real field.
      for (let k = 0; k < 5; k++) {
        const far = y - 0.45 - 0.75 * k
        const ids = [
          [side - 0.2, far],
          [side - 0.2, far - 0.2],
          [side - 2.6, far - 1.1],
          [side - 2.6, far - 0.9],
        ].map(([a, b]) => m.vertex([a, b, 0.003], [0, 0, 1], [BONE_ENV, BONE_ENV, 0], MAT_WHITE))
        m.I.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2])
      }
      slab(m, [side, y, 0.23], [0.055, 0.055, 0.23], MAT_RIM)
      return
    }
    case 'loaded_bar':
      barOrDumbbell(m, BONE_ENV, false)
      return
    case 'dojo_mat':
      // Its top is the floor.
      slab(m, [0, 0, -0.016], [1.6, 1.6, 0.0155], MAT_TATAMI)
      for (const s of [-1, 1]) {
        slab(m, [0, s * 1.7, -0.016], [1.8, 0.1, 0.0155], MAT_BORDER)
        slab(m, [s * 1.7, 0, -0.016], [0.1, 1.6, 0.0155], MAT_BORDER)
      }
      boardStand(m)
      return
    case 'wrestling_mat': {
      // One big mat with its ring. The shot runs along Y and ends inside.
      slab(m, [0, 0.5, -0.02], [2, 2.6, 0.017], MAT_TATAMI)
      const n = 40
      const ring = (i: number, r: number) => {
        const a = (i / n) * 2 * Math.PI
        return m.vertex(
          [r * Math.cos(a), 0.3 + r * Math.sin(a), -0.0005],
          [0, 0, 1],
          [BONE_ENV, BONE_ENV, 0],
          MAT_BORDER
        )
      }
      for (let i = 0; i < n; i++) {
        const [a, b, c, d] = [ring(i, 1.5), ring(i, 1.6), ring(i + 1, 1.6), ring(i + 1, 1.5)]
        m.I.push(a, b, c, a, c, d)
      }
      grapplingDummy(m)
      return
    }
    case 'panel_mat':
      // A folding tumbling mat: its panels run along Y, in two colors.
      for (let i = -3; i <= 3; i++)
        slab(m, [0, i * 0.6, -0.025], [0.85, 0.3, 0.0245], i % 2 ? MAT_WATER : MAT_TATAMI)
      return
    case 'try_line': {
      const { y } = VENUE.try_line
      // The corner: the try line, the touchline that meets it on the far side, and its flag.
      // They are far enough back that whoever slides past lies below the foot of the post on screen.
      const far = 3.1
      floorLine(m, [far / 2 - 0.65, y], [far / 2 + 0.65, 0.055])
      floorLine(m, [far, y + 1], [0.055, 4])
      tube(
        m,
        [
          [far + 0.1, y - 0.1, 0],
          [far + 0.1, y - 0.1, 1.3],
        ],
        0.016,
        MAT_WHITE,
        false,
        8,
        BONE_ENV
      )
      slab(m, [far + 0.1, y + 0.07, 1.17], [0.006, 0.17, 0.11], MAT_RIM)
      return
    }
    case 'disc_field': {
      const { y } = VENUE.disc_field
      // The end zone's front line and the cone on its far corner.
      const far = 1.25
      floorLine(m, [far - 1.3, y], [1.3, 0.05])
      floorLine(m, [far, y + 0.5], [0.05, 4])
      m.loft(
        'rod',
        20,
        [
          [0.002, 0.13],
          [0.02, 0.12],
          [0.2, 0.03],
          [0.202, 0.001],
        ],
        ([z, r], x, w) => ({
          p: mul([far + r * x, y + r * w, z], 1000),
          b: [BONE_ENV, BONE_ENV, 0],
          mat: MAT_RIM,
        })
      )
      return
    }
    case 'swim_block': {
      const { water } = VENUE.swim_block
      const side = water + 0.16
      slab(m, [0, 0.36, -0.05], [0.29, 0.36, 0.0495], MAT_WHITE)
      slab(m, [0, 0.44, (side - 0.1) / 2], [0.2, 0.2, (-side - 0.1) / 2], MAT_NAVY)
      // The pool's edge the block stands on, and the lane rope beside the swimmer.
      slab(m, [0, 1.9, side - 0.3], [1.25, 1.75, 0.3], MAT_STONE)
      for (let k = 0; k < 34; k++)
        slab(
          m,
          [1.05, 0.05 - k * 0.16, water + 0.02],
          [0.04, 0.074, 0.035],
          k % 4 < 2 ? MAT_BORDER : MAT_CORD
        )
      pool(m, water, [-5.6, 0.14])
      splash(m)
      return
    }
    case 'grass_course': {
      const quad = (pts: Vec3[], mat: number) => {
        const n = unit(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])))
        const ids = pts.map((p) => m.vertex(p, n, [BONE_ENV, BONE_ENV, 0], mat))
        m.I.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3])
      }
      const rows = Array.from({ length: 53 }, (_, k) => 5.2 - 0.2 * k)
      // Level grass, with a ragged edge at the near side and the turf's cut below it.
      const edge = (y: number, s: number, down = 0): Vec3 => [
        s * 1.05 + 0.05 * Math.sin(5.3 * y + 2 * s),
        y,
        -0.004 - down,
      ]
      const deep = (y: number) => 0.06 + 0.025 * Math.sin(7.1 * y)
      rows.slice(1).forEach((y, k) => {
        const was = rows[k]
        quad([edge(was, -1), edge(y, -1), edge(y, 1), edge(was, 1)], MAT_GRASS)
        quad(
          [edge(was, -1, deep(was)), edge(y, -1, deep(y)), edge(y, -1), edge(was, -1)],
          MAT_EARTH
        )
      })
      // Far off, a line of trees: round crowns of a few sizes, in shade, standing on the grass's far edge.
      for (let y = 5.4, k = 0; y > -5.4; k++) {
        const r = [0.2, 0.28, 0.17, 0.24, 0.31, 0.19, 0.26][k % 7]
        const ids = Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 11).map((a) =>
          m.vertex(
            [2.4, y + r * 1.15 * Math.cos(a), 0.12 + 1.35 * r * Math.sin(a) ** 0.8],
            [0, 0, -1],
            [BONE_ENV, BONE_ENV, 0],
            MAT_GRASS
          )
        )
        for (let i = 1; i < 11; i++) m.I.push(ids[0], ids[i + 1], ids[i])
        y -= r * 1.5
      }
      slab(m, [2.41, 0, -0.1], [0.005, 5.4, 0.25], MAT_GRASS)
      for (const [y, x] of TUFTS)
        for (const [lean, tall] of [
          [-0.05, 0.1],
          [0.01, 0.15],
          [0.07, 0.09],
        ])
          tube(
            m,
            [
              [x, y + lean * 0.4, -0.02],
              [x + 0.01, y + lean, tall],
            ],
            0.011,
            MAT_GRASS,
            false,
            5
          )
      // A pennant on a stake at the far side, so nobody runs through one.
      for (const y of VENUE.grass_course.flags) {
        rod(m, BONE_ENV, [0.8, y, 0], [0, 0, 1], -0.03, 1.32, 0.014, 0.003, MAT_WHITE, 10)
        for (const s of [1, -1]) {
          const at = 0.8 + s * 0.004
          const ids = [
            [y, 1.3],
            [y + 0.42, 1.15],
            [y, 1],
          ].map(([a, z]) => m.vertex([at, a, z], [s, 0, 0], [BONE_ENV, BONE_ENV, 0], MAT_RIM))
          m.I.push(...(s > 0 ? [ids[0], ids[2], ids[1]] : ids))
        }
      }
      return
    }
    case 'stumps': {
      const { x, y, crease } = VENUE.stumps
      for (const k of [-1, 0, 1])
        rod(m, BONE_ENV, [x + 0.095 * k, y, 0], [0, 0, 1], 0, 0.71, 0.017, 0.007, MAT_WOOD, 12)
      for (const k of [-1, 1])
        rod(
          m,
          BONE_ENV,
          [x + 0.0475 * k, y, 0.717],
          [1, 0, 0],
          -0.044,
          0.044,
          0.01,
          0.004,
          MAT_WOOD,
          8
        )
      floorLine(m, [x, crease], [1.3, 0.03])
      return
    }
    case 'field_hockey_goal': {
      // Two posts and a bar, and the boards round the foot of the net that the ball rattles.
      const { x, y, top, depth, board } = VENUE.field_hockey_goal
      const back = y - depth
      const post = (pts: Vec3[]) => tube(m, pts, 0.032, MAT_WHITE, false, 12)
      for (const s of x)
        post([
          [s, y, 0],
          [s, y, top],
        ])
      post([
        [x[0] - 0.032, y, top],
        [x[1] + 0.032, y, top],
      ])
      const middle = (x[0] + x[1]) / 2
      slab(m, [middle, back - 0.012, board / 2], [(x[1] - x[0]) / 2, 0.012, board / 2], MAT_NAVY)
      for (const s of x)
        slab(m, [s, y - depth / 2, board / 2], [0.012, depth / 2, board / 2], MAT_NAVY)
      floorLine(m, [middle, y], [(x[1] - x[0]) / 2 + 0.4, 0.03])
      return
    }
    case 'ice_rink': {
      // Low, wide and red, with a net that slopes back; the goal line, the boards, and the skates.
      const { goal, turn, boards } = VENUE.ice_rink
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
      const on = (x: number, y: number, z: number): Vec3 => [
        goal.x + x * cos - y * sin,
        goal.y + x * sin + y * cos,
        z,
      ]
      const { half, top, depth } = goal
      tube(
        m,
        [on(-half, 0, 0), on(-half, 0, top), on(half, 0, top), on(half, 0, 0)],
        0.032,
        MAT_CHERRY,
        false,
        12,
        BONE_ENV,
        [-sin, cos, 0]
      )
      const floor = [
        on(-half, 0, 0.02),
        on(-half * 0.8, -depth, 0.02),
        on(half * 0.8, -depth, 0.02),
        on(half, 0, 0.02),
      ]
      tube(m, floor, 0.02, MAT_CHERRY, false, 8)
      const cord = (...pts: Vec3[]) => tube(m, pts, 0.0042, MAT_CORD, false, 4)
      const rear = (x: number, down: number) =>
        on(x * (1 - 0.2 * down), -depth * (0.35 + 0.65 * down), top * (1 - down))
      for (let k = -6; k <= 6; k++) {
        const x = (half * k) / 6
        cord(on(x, 0, top), rear(x, 0), rear(x, 1))
      }
      for (const down of [0, 0.2, 0.4, 0.6, 0.8]) {
        const side = (s: number) => on(s * half, 0, top * (1 - down))
        cord(side(-1), rear(-half, down), rear(half, down), side(1))
      }
      tube(m, [on(-half - 0.35, 0, 0.004), on(half + 0.35, 0, 0.004)], 0.014, MAT_CHERRY, false, 6)
      const [middle, long] = [
        (boards.from[0] + boards.from[1]) / 2,
        (boards.from[1] - boards.from[0]) / 2,
      ]
      for (const z of [0.012, boards.top])
        slab(m, [boards.x, middle, z], [0.012, long, 0.012], MAT_LINE)
      for (const s of [-1, 1]) skate(m, s)
      return
    }
    case 'lacrosse_goal': {
      // A square mouth, a net that runs back to one point on the floor, and the crease.
      const { x, y, top, depth, crease } = VENUE.lacrosse_goal
      const middle = (x[0] + x[1]) / 2
      const back: Vec3 = [middle, y - depth, 0.02]
      const mouth = (u: number): Vec3 => {
        // Up one post, along the bar and down the other, u from 0 to 3.
        const [s, v] = [Math.min(2, Math.floor(u)), u - Math.min(2, Math.floor(u))]
        if (s === 1) return [x[0] + (x[1] - x[0]) * v, y, top]
        return [x[s / 2], y, top * (s ? 1 - v : v)]
      }
      tube(m, [0, 1, 2, 3].map(mouth), 0.032, MAT_WHITE, false, 12, BONE_ENV, [0, 1, 0])
      for (let k = 1; k < 24; k++) tube(m, [mouth(k / 8), back], 0.0042, MAT_CORD, false, 4)
      for (const u of [0.18, 0.36, 0.54, 0.72])
        tube(
          m,
          [0, 1, 2, 3].map((k) => add(mul(mouth(k), 1 - u), mul(back, u))),
          0.0042,
          MAT_CORD,
          false,
          4
        )
      const ring = Array.from({ length: 49 }, (_, k): Vec3 => {
        const a = (2 * Math.PI * k) / 48
        return [middle + crease * Math.cos(a), y + crease * Math.sin(a), 0.004]
      })
      tube(m, ring.slice(0, 48), 0.014, MAT_LINE, true, 6)
      return
    }
    case 'golf_tee': {
      const { x, y, top } = VENUE.golf_tee
      rod(m, BONE_ENV, [x, y, 0], [0, 0, 1], 0, top, 0.006, 0.002, MAT_WOOD, 10)
      return
    }
    case 'starting_blocks': {
      const { pedals, line } = VENUE.starting_blocks
      lane(m, line - 1.7, 3.9)
      floorLine(m, [0, line], [0.61, 0.04])
      slab(m, [0, 2.92, 0.02], [0.03, 0.4, 0.02], MAT_FRAME)
      // Each pedal is a wedge that rises along Y, under a raised heel.
      for (const [x, y] of pedals) {
        // For each side: its front foot, its back foot and its top.
        const at = [x - 0.06, x + 0.06].flatMap((sx): Vec3[] => [
          [sx, y - 0.05, 0],
          [sx, y + 0.17, 0],
          [sx, y + 0.17, 0.17],
        ])
        for (const face of [
          [0, 3, 5, 2],
          [4, 1, 2, 5],
          [3, 4, 5],
          [1, 0, 2],
        ]) {
          const pts = face.map((k) => at[k])
          const n = unit(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])))
          const [a, b, c, d = c] = pts.map((p) => m.vertex(p, n, [BONE_ENV, BONE_ENV, 0], MAT_NAVY))
          // Even: the GPU takes 16-bit indices in pairs.
          m.I.push(a, b, c, a, c, d)
        }
      }
    }
  }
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

/** A push sled on runners, or the wheeled tank, with a strap and two handles when it is pulled. */
function sled(m: Geometry, wheeled: boolean, [hx, hz, reach, top]: readonly number[]): void {
  const E = BONE_ENV
  const { pole, hook, deck, post, plates } = wheeled ? TANK : SLED
  const bar = (y: number, z: number, half: number) =>
    box(m, [0, y, z], [half, 0.028, 0.022], 0.008, MAT_FRAME)
  if (wheeled) {
    const { x, y, r, half } = TANK.wheel
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        const axle: Vec3 = [s * x, t * y, r]
        rod(m, E, axle, [s, 0, 0], -half, half, r, 0.016, MAT_IRON, 36)
        rod(m, E, axle, [s, 0, 0], half - 0.002, half + 0.008, r * 0.5, 0.003, MAT_STEEL, 28)
      }
    box(m, [0, -0.02, 0.17], [0.2, 0.36, 0.045], 0.02, MAT_FRAME)
    bar(pole.y, 0.19, pole.x + pole.r)
  } else {
    for (const s of [-1, 1]) {
      const pts = SLED.runner.map(([y, z]): Vec3 => [s * pole.x, y, z])
      tube(m, pts, SLED.runnerR, MAT_FRAME, false, 16, E, [1, 0, 0])
      for (const p of [pts[0], pts[pts.length - 1]])
        sphere(m, E, p, SLED.runnerR, MAT_FRAME, 16, 10)
    }
    for (const y of [pole.y, hook[0]]) bar(y, y < 0 ? hook[1] : 0.07, pole.x)
    box(m, [0, -0.02, 0.078], [pole.x, 0.2, 0.022], 0.008, MAT_FRAME)
  }
  for (const s of [-1, 1])
    capsule(m, E, [s * pole.x, pole.y, deck - 0.05], [s * pole.x, pole.y, top], pole.r, MAT_STEEL)
  // The plates lie on the deck, round the post. The top one is Ember.
  rod(m, E, [0, 0, 0], [0, 0, 1], deck - 0.02, post.top, post.r, 0.006, MAT_STEEL, 20)
  for (let i = 0; i < plates.count; i++) {
    const z = deck + i * (plates.thick + 0.004)
    const mat = i === plates.count - 1 ? MAT_RIM : MAT_IRON
    rod(m, E, [0, 0, 0], [0, 0, 1], z, z + plates.thick, plates.r, 0.012, mat, 40)
  }
  if (!reach) return
  const clip: Vec3 = [0, hook[0], hook[1]]
  for (const s of [-1, 1]) {
    const grip: Vec3 = [s * hx, -reach, hz]
    const line = unit(sub(clip, grip))
    // The handle stands across the strap, thumb end up.
    const up = unit(cross([1, 0, 0], line))
    const meet = add(grip, mul(line, STRAP.meet))
    rod(m, E, grip, up, -STRAP.half, STRAP.half, STRAP.r, 0.004, MAT_PAD, 16)
    for (const t of [-1, 1])
      capsule(m, E, add(grip, mul(up, t * (STRAP.half - 0.008))), meet, STRAP.webR, MAT_IRON, 12)
    capsule(m, E, meet, clip, STRAP.webR + 0.003, MAT_IRON, 12)
  }
}

/** The end of the cable on each thing it can pull: its bone, place, and the way the cable leaves. */
function cableEnd(held: PropKind | undefined): Ring | null {
  const X: Vec3 = [1, 0, 0]
  const Z: Vec3 = [0, 0, 1]
  const on = (at: Vec3, t: Vec3, bone = BONE_PROP) => ring(bone, at, t, X, CABLE_STATION.cableR)
  if (held === 'rope') return on([0, 0, 0], Z, BONE_CRANK)
  if (held === 'd_handle') return on([0, 0, D_HANDLE.meet], Z)
  if (held === 'row_handle') return on([0, -ROW_HANDLE.meet, 0], [0, -1, 0])
  if (held === 'pull_bar') return on([0, 0, 0.03], Z)
  return null
}

/** A pulley on a tower, set at any height, with an optional seat to row from. */
function cableStation(
  m: Geometry,
  [height, seatTop, seatY]: readonly number[],
  held: PropKind | undefined
): void {
  const E = BONE_ENV
  const { tower, cover, foot, pulleyR, seat } = CABLE_STATION
  const { y, top, x, half } = tower
  box(m, [0, y, foot.half[2]], [...foot.half], 0.008, MAT_IRON)
  for (const s of [-1, 1]) box(m, [s * x, y, top / 2], [...half, top / 2], 0.008, MAT_FRAME)
  box(m, [0, y, top - 0.03], [x, half[1] - 0.004, 0.03], 0.008, MAT_FRAME)
  const middle = (cover.from + cover.to) / 2
  box(m, [0, y - 0.01, middle], [...cover.half, cover.to - middle], 0.012, MAT_PAD)
  // The carriage slides on the uprights. It is the Ember part: it says how high the cable starts.
  const front = y + half[1]
  box(m, [0, front + 0.016, height], [x + half[0] + 0.012, 0.02, 0.045], 0.012, MAT_RIM)
  for (const s of [-1, 1])
    box(
      m,
      [s * 0.026, (front - 0.01) / 2, height],
      [0.006, -(front - 0.05) / 2, 0.026],
      0.004,
      MAT_IRON
    )
  rod(m, E, [0, 0, height], [1, 0, 0], -0.018, 0.018, pulleyR, 0.006, MAT_STEEL, 28)
  rod(m, E, [0, 0, height], [1, 0, 0], -0.036, 0.036, 0.013, 0.003, MAT_IRON, 16)
  const end = cableEnd(held)
  if (end) {
    // One taut span from the handle to the pulley, turned about the slope it mostly has.
    const t = unit([0, -1, Math.max(-1, Math.min(1, height - 1.2))])
    const at: Vec3 = [0, 0, height]
    // A rope's ring faces the station's -X: see ringMatrix.
    const side: Vec3 = [held === 'rope' ? -1 : 1, 0, 0]
    line(m, [end, ring(E, at, t, side, CABLE_STATION.cableR)], MAT_STEEL)
    if (held === 'rope') sphere(m, BONE_CRANK, [0, 0, 0], 0.021, MAT_STEEL, 16, 10)
  }
  if (!seatTop) return
  const [w, long, thick] = seat.half
  box(m, [0, seatY, seatTop - thick], [w, long, thick], 0.016, MAT_PAD)
  for (const s of [-1, 1]) {
    const post = seatTop - 2 * thick
    const py = seatY + s * seat.post
    box(m, [0, py, post / 2], [0.03, 0.03, post / 2], 0.006, MAT_FRAME)
    box(m, [0, py, 0.018], [0.17, 0.035, 0.018], 0.006, MAT_IRON)
  }
  const from = y + foot.half[1]
  const to = seatY + seat.post
  box(m, [0, (from + to) / 2, 0.045], [0.026, (to - from) / 2, 0.02], 0.006, MAT_FRAME)
}

/** An upright post with a band looped round it. */
function bandPost(m: Geometry, [height]: readonly number[]): void {
  const { top, r, foot } = BAND_POST
  const up: Vec3 = [0, 0, 1]
  const o: Vec3 = [0, -r, 0]
  box(m, [0, -r, foot[2]], [...foot], 0.008, MAT_IRON)
  rod(m, BONE_ENV, o, up, 0.02, top, r, 0.008, MAT_FRAME, 24)
  const { wide, thick } = BAND
  rod(m, BONE_ENV, o, up, height - wide, height + wide, r + thick, 0.003, MAT_RIM, 24)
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
  prop(m, c.prop, BONE_PROP, !c.prop2, c.envDims ?? [0, 0, 0, 0])
  if (c.prop2) prop(m, c.prop2, BONE_PROP2, false, [0, 0, 0, 0])
  if (c.env) env(m, c.env, c.envDims ?? [0, 0, 0, 0], c.prop)
  const out: MeshBuffers = m.buffers()
  return { buffers: () => out }
}

/** The shapes the equipment stills are built from (scripts/equipment-art). */
export { barOrDumbbell, box, env, rod, sphere, tube }
