/**
 * Her ponytail, simulated live one 60 Hz frame at a time.
 *
 * This is the landing page's tail (`gallery/asrafit-33/source/hair.ts`, `simulate`), rewritten
 * to advance a single frame with no allocations.
 * Ten points, root first: 0 is the tie on the back of the head and 1 the first link out of it,
 * both carried by the head (point 1 swings up rather than go under the floor). Points 2–9 hang
 * under gravity, with most of their damping inside the tail and a little air drag. They are
 * kept out of the head, neck, chest, shoulders and upper arms, out of the clip's equipment, and
 * 2 cm above the floor.
 *
 * Two additions to the landing physics stop the tail cracking like a whip on jumps and throws.
 * Neither engages on a calm clip such as goblet, lunge or plank, where the tail moves exactly
 * as it does on the landing page.
 * - Drag inside the tail grows with how fast the head has been moving.
 * - A point may move at most `CAP` in one substep beyond where the head would carry it.
 *
 * `scripts/exercise-figure/ponytail-gate.ts` checks every clip against these promises.
 */
import { JOINT_NAMES } from '../motion'
import {
  AIR_BIKE,
  BARBELL_AXIS,
  BARBELL_CENTRE,
  BARBELL_PARTS,
  ROWER,
  SKI_ERG,
} from '../rig/constants'
import { PROP_MATRIX } from './pose'
import type { ClipConsts, Vec3 } from '../types'

export const PONYTAIL_POINTS = 10

export type Ponytail = {
  /** PONYTAIL_POINTS * 3 world-space metres, root first. Read after each step. */
  readonly points: Float64Array
  /**
   * Poses include the bones and, for barbell clips, the packed prop matrix. `behind` starts the
   * tail clear of the back of her head. Without it, a tail that starts over a head tipped
   * forward can fall in front of her face.
   */
  reset(bones: Float32Array, behind?: boolean): void
  /**
   * Advance exactly one 1/60 s frame from bones `prev` to bones `next`. Allocates nothing.
   * `settling` lifts the still-head cap, for the steps at one pose that let the tail fall into
   * place.
   */
  step(prev: Float32Array, next: Float32Array, settling?: boolean): void
  /**
   * Push the points of a chain (PONYTAIL_POINTS * 3, root first) out of the equipment and
   * the floor, in place: for a chain blended between two steps. Allocates nothing.
   */
  clearEquipment(points: Float64Array, pose: Float32Array): void
  /** Take the floor away, for a dive past the edge of a deck, or put it back. */
  setFloor(there: boolean): void
}

/**
 * Clips whose tail still fails `scripts/exercise-figure/ponytail-gate.ts` after the fixes. A
 * female athlete gets the standard figure on these until the tail is repaired.
 */
export const PONYTAIL_HELD_BACK_REASONS: Readonly<Record<string, string>> = {}

export const PONYTAIL_HELD_BACK: ReadonlySet<string> = new Set(
  Object.keys(PONYTAIL_HELD_BACK_REASONS)
)

const N = PONYTAIL_POINTS
const HEAD = (JOINT_NAMES as readonly string[]).indexOf('head')
/** Link length, metres. */
const SEG = 0.041
const SUBSTEPS = 4
const DT = 1 / 60 / SUBSTEPS
const ITERATIONS = 14
const GRAVITY = 9.81
/** Lowest a free point may go, metres. */
const FLOOR = 0.02
/** Damping against the strand above, per second, and air drag, per second. */
const INNER_DRAG = 7
const AIR_DRAG = 1.2
/** Bending stiffness: the gathered hair resists bending most near the tie. */
const BEND = [0, 0, 0.007, 0.0035, 0.002, 0.0015, 0.0015, 0.0015, 0.0015, 0.0015]
/** Gathered hair cannot fold back on itself: points two apart stay at least this far apart. */
const FOLD = SEG * 1.82
/** A root move this far in one frame is a loop restarting somewhere else, not motion. */
const JUMP = 0.25

/**
 * Anti-whip. Head speeds above `CALM_SPEED` (m/s) add `SPEED_DRAG` per m/s to the drag inside
 * the tail. The level follows the fastest recent head speed and fades over `SPEED_MEMORY`
 * seconds, so the tail is still damped when the head stops dead on a landing.
 */
const CALM_SPEED = 1.6
const SPEED_DRAG = 24
const SPEED_MEMORY = 0.3
const MAX_DRAG = 0.5 / DT
const SPEED_FADE = Math.exp(-1 / 60 / SPEED_MEMORY)
/**
 * Furthest a point may move in one substep beyond where the head carries it, metres, while the
 * head moves faster than `CAP_SPEED` (m/s, the same fading level as the drag). With the head
 * still or nearly so, as in a plank hold, the looser `CAP_STILL` holds instead: 60 mm a frame,
 * faster than the tail ever swings (from level, about 2.8 m/s), so it only stops a pop, such as
 * a tail sliding off a bench edge. The settle at the first pose has no cap, so the tail falls
 * into place unhindered.
 */
const CAP = 0.013
const CAP_SPEED = 0.1
const CAP_STILL = 0.015

/** Tie point and outward direction in the head's bind space. */
const TIE: Vec3 = [0, 0.046, 0.798]
const OUT: Vec3 = (() => {
  const l = Math.hypot(0, 0.88, 0.47)
  return [0, 0.88 / l, 0.47 / l]
})()

/** The middle of the head in its bind space. */
const HEAD_MIDDLE: Vec3 = [0, -0.012, 0.735]
/** How far behind the middle of her head a tail hangs clear of it, metres. */
const CLEAR_OF_HEAD = 0.12

/** Radius along the tail, 0 at the tie and 1 at the tip. Metres. */
export function ponytailGirth(t: number): number {
  const ease = (a: number, b: number) => {
    const u = Math.max(0, Math.min(1, (t - a) / (b - a)))
    return u * u * (3 - 2 * u)
  }
  return 0.0145 + 0.0165 * ease(0.03, 0.5) - 0.021 * ease(0.5, 1) ** 1.25
}

/** Collision radius of each point: a little under half its girth, as on the landing page. */
export const PONYTAIL_RADIUS: Float64Array = (() => {
  const r = new Float64Array(N)
  for (let k = 0; k < N; k++) r[k] = ponytailGirth(k / (N - 1)) * 0.45
  return r
})()

/**
 * Contact radius against equipment: the drawn tube's flatter half-thickness (it is 0.82 as
 * deep as it is wide), so the tail lies on a bench instead of sinking into it. The body keeps
 * the landing page's smaller radius, which its generous capsules were tuned for.
 */
export const PONYTAIL_EQUIPMENT_RADIUS: Float64Array = (() => {
  const r = new Float64Array(N)
  for (let k = 0; k < N; k++) r[k] = ponytailGirth(k / (N - 1)) * 0.82
  return r
})()

/** Body capsules: two bones with a bind-space point on each, a radius, and an inset. */
const BODY: readonly (readonly [string, Vec3, string, Vec3, number, number])[] = [
  ['head', HEAD_MIDDLE, 'head', HEAD_MIDDLE, 0.088, 0],
  ['neck_01', [0, 0, 0.575], 'head', HEAD_MIDDLE, 0.052, 0],
  ['spine_03', [0, 0, 0.177], 'spine_05', [0, 0, 0.457], 0.098, 0],
  ['upperarm_l', [0.191, 0, 0.48], 'upperarm_r', [-0.191, 0, 0.48], 0.07, 0.12],
  ['upperarm_l', [0.191, 0, 0.48], 'lowerarm_l', [0.191, 0, 0.202], 0.043, 0],
  ['upperarm_r', [-0.191, 0, 0.48], 'lowerarm_r', [-0.191, 0, 0.202], 0.043, 0],
]
const BODY_COUNT = BODY.length
/** The same, flat for the per-frame loop: bone a, a's point, bone b, b's point, radius, inset. */
const BODY_FLAT = new Float64Array(
  BODY.flatMap(([a, pa, b, pb, radius, inset]) => [
    (JOINT_NAMES as readonly string[]).indexOf(a),
    ...pa,
    (JOINT_NAMES as readonly string[]).indexOf(b),
    ...pb,
    radius,
    inset,
  ])
)
const BODY_STRIDE = 10

/** Bone `bone` of `B` applied to the bind-space point (x, y, z), written to out[o..o+2]. */
function transform(
  B: Float32Array,
  bone: number,
  x: number,
  y: number,
  z: number,
  out: Float64Array,
  o: number
) {
  const a = bone * 16
  out[o] = B[a] * x + B[a + 4] * y + B[a + 8] * z + B[a + 12]
  out[o + 1] = B[a + 1] * x + B[a + 5] * y + B[a + 9] * z + B[a + 13]
  out[o + 2] = B[a + 2] * x + B[a + 6] * y + B[a + 10] * z + B[a + 14]
}

// ---------------------------------------------------------------------------------------------
// Equipment

/** A piece of equipment the tail collides with, in world metres. */
export type PonytailCollider =
  | {
      kind: 'box'
      centre: Vec3
      /** The box's own x, y and z axes in world space, unit length. */
      axes: readonly [Vec3, Vec3, Vec3]
      half: Vec3
    }
  | { kind: 'capsule'; a: Vec3; b: Vec3; radius: number }

/** The shaft drawn by barOrDumbbell, placed from the same column-major matrix as the GPU. */
export function createBarbellCollider() {
  const a: Vec3 = [0, 0, 0]
  const b: Vec3 = [0, 0, 0]
  const shape: PonytailCollider = { kind: 'capsule', a, b, radius: BARBELL_PARTS.shaft.r }
  function update(pose: Float32Array) {
    for (let i = 0; i < 3; i++) {
      const m = PROP_MATRIX + i
      const centre = pose[m + 12] + pose[m] * BARBELL_CENTRE[0] + pose[m + 8] * BARBELL_CENTRE[2]
      const half =
        (pose[m] * BARBELL_AXIS[0] + pose[m + 8] * BARBELL_AXIS[2]) * BARBELL_PARTS.shaft.to
      a[i] = centre - half
      b[i] = centre + half
    }
  }
  return { shape, update }
}

const IDENTITY = [
  [1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, 0, 1, 0],
  [0, 0, 0, 1],
]

/**
 * The clip's equipment as boxes and capsules, following the shapes `apparatus.ts` draws from
 * `env`, `envDims` and `envM` (rounded edges left square). Pass the consts the renderer draws,
 * after the player's equipment fit. The wall is a box, not a plane: the Pallof "wall" is an
 * 8 cm cable column, and a plane would stop the tail where nothing is drawn.
 */
export function ponytailEquipment(
  c: Pick<ClipConsts, 'env' | 'envDims' | 'envM'>
): PonytailCollider[] {
  if (!c.env || !c.envDims) return []
  const M = c.envM ?? IDENTITY
  const point = (p: Vec3): Vec3 => [
    M[0][0] * p[0] + M[0][1] * p[1] + M[0][2] * p[2] + M[0][3],
    M[1][0] * p[0] + M[1][1] * p[1] + M[1][2] * p[2] + M[1][3],
    M[2][0] * p[0] + M[2][1] * p[1] + M[2][2] * p[2] + M[2][3],
  ]
  const direction = (p: Vec3): Vec3 => {
    const v: Vec3 = [
      M[0][0] * p[0] + M[0][1] * p[1] + M[0][2] * p[2],
      M[1][0] * p[0] + M[1][1] * p[1] + M[1][2] * p[2],
      M[2][0] * p[0] + M[2][1] * p[1] + M[2][2] * p[2],
    ]
    const l = Math.hypot(v[0], v[1], v[2]) || 1
    return [v[0] / l, v[1] / l, v[2] / l]
  }
  const out: PonytailCollider[] = []
  /** `turn` rotates the box about the y axis through `pivot` (the incline backrest). */
  const box = (centre: Vec3, half: Vec3, turn?: { pivot: Vec3; angle: number }) => {
    let x: Vec3 = [1, 0, 0]
    let z: Vec3 = [0, 0, 1]
    if (turn) {
      const ca = Math.cos(turn.angle)
      const sa = Math.sin(turn.angle)
      const q: Vec3 = [
        centre[0] - turn.pivot[0],
        centre[1] - turn.pivot[1],
        centre[2] - turn.pivot[2],
      ]
      centre = [
        turn.pivot[0] + q[0] * ca - q[2] * sa,
        turn.pivot[1] + q[1],
        turn.pivot[2] + q[0] * sa + q[2] * ca,
      ]
      x = [ca, 0, sa]
      z = [-sa, 0, ca]
    }
    out.push({
      kind: 'box',
      centre: point(centre),
      axes: [direction(x), direction([0, 1, 0]), direction(z)],
      half,
    })
  }
  const capsule = (a: Vec3, b: Vec3, radius: number) =>
    out.push({ kind: 'capsule', a: point(a), b: point(b), radius })
  const d = c.envDims
  if (c.env === 'bench') {
    const [hx, hy, hz, th] = d
    const lx = hx * 0.72
    const lh = hz - th
    box([0, 0, hz - th * 0.5], [hx, hy, th * 0.5])
    box([0, 0, lh - 0.024], [lx, 0.03, 0.024])
    for (const s of [-1, 1]) {
      box([lx * s, 0, lh * 0.5], [0.028, 0.028, lh * 0.5])
      box([lx * s, 0, 0.018], [0.032, hy * 0.92, 0.018])
    }
  } else if (c.env === 'box' || c.env === 'wall') {
    box([0, 0, d[2] * 0.5], [d[0], d[1], d[2] * 0.5])
  } else if (c.env === 'highbar' || c.env === 'lowbar') {
    const [hx, h, r, pr] = d
    capsule([-hx, 0, h], [hx, 0, h], r)
    for (const s of [-1, 1]) {
      capsule([s * hx, 0, 0.018], [s * hx, 0, h + 0.05], pr)
      box([s * hx, 0, 0.018], [0.035, 0.24, 0.018])
    }
  } else if (c.env === 'dipbars') {
    const [hx, hy, bz, rr] = d
    for (const s of [-1, 1]) {
      const x = s * hx
      capsule([x, -hy, bz], [x, hy, bz], rr)
      capsule([x, -hy, 0.02], [x, hy, 0.02], rr)
      for (const t of [-1, 1]) capsule([x, t * (hy - 0.04), 0.018], [x, t * (hy - 0.04), bz], rr)
    }
  } else if (c.env === 'incline_bench') {
    const [sl, bl, hy, angle] = d
    const lx0 = -sl * 0.72
    const lx1 = bl * Math.cos(angle) * 0.72
    const h1 = (0.4 + bl * Math.sin(angle) * 0.72) * 0.5
    box([-sl * 0.5, 0, 0.395], [sl * 0.5, hy, 0.028])
    box([bl * 0.5, 0, 0.4], [bl * 0.5, hy, 0.028], { pivot: [0, 0, 0.4], angle })
    box([lx0, 0, 0.19], [0.026, 0.026, 0.19])
    box([lx1, 0, h1], [0.026, 0.026, h1])
    box([(lx0 + lx1) * 0.5, 0, 0.18], [Math.abs(lx1 - lx0) * 0.5, 0.026, 0.024])
    for (const x of [lx0, lx1]) box([x, 0, 0.018], [0.03, hy * 0.92, 0.018])
  } else if (c.env === 'foam_roller') {
    const [hl, r] = d
    capsule([-hl, 0, r], [hl, 0, r], r)
  } else if (c.env === 'stability_ball') {
    capsule([0, 0, d[0]], [0, 0, d[0]], d[0])
  } else if (c.env === 'rower') {
    const { rail, fan } = ROWER
    box(
      [0, (rail.back + rail.front) / 2, rail.top - rail.height / 2],
      [rail.halfWidth, (rail.back - rail.front) / 2, rail.height / 2]
    )
    box([0, fan.y, fan.z], [fan.half, fan.r, fan.r])
  } else if (c.env === 'ski_erg') {
    const { mast, top, fan } = SKI_ERG
    box([0, mast.y, top / 2], [d[2] + 0.03, mast.half[1], top / 2])
    box([0, (fan.front + fan.back) / 2, fan.z], [fan.r, (fan.front - fan.back) / 2, fan.r])
  } else if (c.env === 'air_bike') {
    const { seat, fan } = AIR_BIKE
    const [y, long, wide] = seat.pad
    box([0, y, d[0] - seat.half], [wide, long, seat.half])
    box([0, fan.y, fan.z], [fan.half, fan.r, fan.r])
  }
  return out
}

/** Signed distance from (x, y, z) to a collider's surface, metres: negative inside. */
export function colliderDistance(c: PonytailCollider, x: number, y: number, z: number): number {
  if (c.kind === 'capsule') {
    const [ax, ay, az] = c.a
    const bx = c.b[0] - ax
    const by = c.b[1] - ay
    const bz = c.b[2] - az
    const l = bx * bx + by * by + bz * bz
    let t = l > 1e-12 ? ((x - ax) * bx + (y - ay) * by + (z - az) * bz) / l : 0
    t = t < 0 ? 0 : t > 1 ? 1 : t
    return Math.hypot(x - ax - bx * t, y - ay - by * t, z - az - bz * t) - c.radius
  }
  const dx = x - c.centre[0]
  const dy = y - c.centre[1]
  const dz = z - c.centre[2]
  let outside = 0
  let inside = Infinity
  for (let i = 0; i < 3; i++) {
    const a = c.axes[i]
    const q = Math.abs(dx * a[0] + dy * a[1] + dz * a[2]) - c.half[i]
    if (q > 0) outside += q * q
    inside = Math.min(inside, -q)
  }
  return outside > 0 ? Math.sqrt(outside) : -inside
}

/** Floats per packed collider: kind, bounding sphere (4), then the shape (15). */
const STRIDE = 20
const KIND_BOX = 1
const KIND_CAPSULE = 2
/** How far from the root a tail point can reach in one frame, with room to spare. */
const REACH = (N - 1) * SEG + 0.08
/**
 * Equipment further than this from every point of the tail (beyond how far the root moves in
 * the frame) can't be reached in one frame and is skipped for it. Metres.
 */
const NEAR = 0.1

function packColliders(list: readonly PonytailCollider[]): Float64Array {
  const out = new Float64Array(list.length * STRIDE)
  list.forEach((c, i) => {
    const o = i * STRIDE
    if (c.kind === 'box') {
      out[o] = KIND_BOX
      out.set(c.centre, o + 1)
      out[o + 4] = Math.hypot(c.half[0], c.half[1], c.half[2])
      out.set(c.centre, o + 5)
      out.set(c.axes[0], o + 8)
      out.set(c.axes[1], o + 11)
      out.set(c.axes[2], o + 14)
      out.set(c.half, o + 17)
    } else {
      out[o] = KIND_CAPSULE
      for (let i = 0; i < 3; i++) out[o + 1 + i] = (c.a[i] + c.b[i]) * 0.5
      out[o + 4] = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]) * 0.5 + c.radius
      out.set(c.a, o + 5)
      out.set(c.b, o + 8)
      out[o + 11] = c.radius
    }
  })
  return out
}

// ---------------------------------------------------------------------------------------------
// The tail

/**
 * A live ponytail for one clip. The caller owns the clock: it calls `reset` at the first pose,
 * settles there for half a second, then calls `step` once per 60 Hz tick.
 */
export function createPonytail(
  consts: Pick<ClipConsts, 'env' | 'envDims' | 'envM' | 'prop'>
): Ponytail {
  let floor = FLOOR
  /** Points now and one substep ago (the velocity is their difference). */
  const P = new Float64Array(N * 3)
  const Q = new Float64Array(N * 3)
  /** Points at the start of the current substep, for the move cap. */
  const S = new Float64Array(N * 3)
  /** P and Q, kept while `clearEquipment` borrows them. */
  const W = new Float64Array(N * 3)
  const WQ = new Float64Array(N * 3)
  /** Body capsules at the two bone frames and between them: ax ay az bx by bz r. */
  const C0 = new Float64Array(BODY_COUNT * 7)
  const C1 = new Float64Array(BODY_COUNT * 7)
  const C = new Float64Array(BODY_COUNT * 7)
  const R0 = new Float64Array(3)
  const R1 = new Float64Array(3)
  const O0 = new Float64Array(3)
  const O1 = new Float64Array(3)
  const T = new Float64Array(3)
  /** Direction from the tie to point 1 this substep. */
  const D = new Float64Array(3)
  /** The head's rotation and position at `prev` (H0), and its change per substep (HD). */
  const H0 = new Float64Array(12)
  const HD = new Float64Array(12)
  const shapes = ponytailEquipment(consts)
  const bar = consts.prop === 'barbell' ? createBarbellCollider() : null
  const staticCount = shapes.length
  if (bar) {
    // The shaft can meet the wide side of the hair (up to 6 mm beyond the flat contact
    // radius) and pass between links. Reserve another 6 mm for the curve between points.
    // Only the solver uses this margin. The gate measures the drawn tube against the real shaft.
    bar.shape.radius += 0.012
    shapes.push(bar.shape)
  }
  const equipment = packColliders(shapes)
  // Interpolate the moving shaft between ticks alongside the body capsules.
  const barStart = new Float64Array(6)
  function placeBar(u: number) {
    if (!bar) return
    const offset = staticCount * STRIDE + 5
    for (let i = 0; i < 3; i++) {
      equipment[offset + i] = barStart[i] + (bar.shape.a[i] - barStart[i]) * u
      equipment[offset + i + 3] = barStart[i + 3] + (bar.shape.b[i] - barStart[i + 3]) * u
    }
  }
  const equipmentCount = equipment.length / STRIDE
  /** Indices of the equipment near the tail this frame. */
  const near = new Int32Array(equipmentCount)
  let nearCount = 0
  let started = false
  /** Fastest recent head speed, m/s, fading. */
  let speed = 0
  /** The head has been slow for a while: contacts drop the velocity heading back in. */
  let calm = false

  function bodyColliders(B: Float32Array, out: Float64Array) {
    for (let c = 0; c < BODY_COUNT; c++) {
      const b = c * BODY_STRIDE
      const o = c * 7
      transform(B, BODY_FLAT[b], BODY_FLAT[b + 1], BODY_FLAT[b + 2], BODY_FLAT[b + 3], out, o)
      transform(
        B,
        BODY_FLAT[b + 4],
        BODY_FLAT[b + 5],
        BODY_FLAT[b + 6],
        BODY_FLAT[b + 7],
        out,
        o + 3
      )
      out[o + 6] = BODY_FLAT[b + 8]
      const inset = BODY_FLAT[b + 9]
      if (inset) {
        // Pull both ends in: the shoulder bar stops short of each shoulder.
        for (let i = 0; i < 3; i++) {
          const a = out[o + i]
          const b = out[o + 3 + i]
          out[o + i] = a + (b - a) * inset
          out[o + 3 + i] = b + (a - b) * inset
        }
      }
    }
  }

  /** The tie (R) and the outward direction (O) for a set of bones. */
  function tieFrame(B: Float32Array, R: Float64Array, O: Float64Array) {
    transform(B, HEAD, TIE[0], TIE[1], TIE[2], R, 0)
    transform(B, HEAD, 0, 0, 0, T, 0)
    transform(B, HEAD, OUT[0], OUT[1], OUT[2], O, 0)
    O[0] -= T[0]
    O[1] -= T[1]
    O[2] -= T[2]
  }

  /**
   * Point 1 leaves the tie along the head's outward direction. Lying on her back that points
   * into the ground, so where it would put point 1 under the floor, swing it up until point 1
   * is level with the floor (or straight up, if the tie itself is that low).
   */
  function tieDirection(rz: number, ox: number, oy: number, oz: number) {
    D[0] = ox
    D[1] = oy
    D[2] = oz
    if (rz + oz * SEG >= floor) return
    const z = Math.min(1, (floor - rz) / SEG)
    const flat = Math.sqrt(ox * ox + oy * oy)
    const g = flat > 1e-9 ? Math.sqrt(1 - z * z) / flat : 0
    D[0] = ox * g
    D[1] = oy * g
    D[2] = z
  }

  /** Whether a point k could rest at (x, y, z) and at the middle of its link from k - 1. */
  function clear(k: number, x: number, y: number, z: number) {
    const i = (k - 1) * 3
    for (const shape of shapes) {
      const r = PONYTAIL_EQUIPMENT_RADIUS[k]
      if (colliderDistance(shape, x, y, z) < r) return false
      const mx = (x + P[i]) * 0.5
      const my = (y + P[i + 1]) * 0.5
      const mz = (z + P[i + 2]) * 0.5
      if (colliderDistance(shape, mx, my, mz) < r) return false
    }
    return true
  }

  /**
   * The tail at rest: two points out from the tie, then straight down. Where equipment is in
   * the way (her head on a bench), each point instead goes out, to a side, back or up, so the
   * tail starts on top of the bench and never threaded under it.
   */
  function reset(B: Float32Array, behind = false) {
    bar?.update(B)
    tieFrame(B, R1, O1)
    tieDirection(R1[2], O1[0], O1[1], O1[2])
    for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) P[k * 3 + i] = R1[i] + D[i] * SEG * k
    // Directions to try: down, then out, sideways and back level, then up.
    const h = HEAD * 16
    const ol = Math.hypot(O1[0], O1[1]) || 1
    const outX = O1[0] / ol
    const outY = O1[1] / ol
    const sl = Math.hypot(B[h], B[h + 1]) || 1
    const sideX = B[h] / sl
    const sideY = B[h + 1] / sl
    const tries = [
      [0, 0, -1],
      [outX, outY, 0],
      [sideX, sideY, 0],
      [-sideX, -sideY, 0],
      [-outX, -outY, 0],
      [0, 0, 1],
    ]
    // Level with the ground, the way the back of her head faces
    const bl = Math.hypot(B[h + 4], B[h + 5]) || 1
    const back = [B[h + 4] / bl, B[h + 5] / bl, 0]
    transform(B, HEAD, HEAD_MIDDLE[0], HEAD_MIDDLE[1], HEAD_MIDDLE[2], T, 0)
    for (let k = 2; k < N; k++) {
      const i = k * 3
      if (behind) {
        const out = (P[i - 3] - T[0]) * back[0] + (P[i - 2] - T[1]) * back[1]
        tries[0] = out < CLEAR_OF_HEAD ? back : [0, 0, -1]
      }
      let chosen = tries[0]
      for (const d of tries)
        if (clear(k, P[i - 3] + d[0] * SEG, P[i - 2] + d[1] * SEG, P[i - 1] + d[2] * SEG)) {
          chosen = d
          break
        }
      for (let c = 0; c < 3; c++) P[i + c] = P[i - 3 + c] + chosen[c] * SEG
    }
    Q.set(P)
    speed = 0
    started = true
  }

  /**
   * Move point k to `(x, y, z)`, out of something it went into, and take the same move off its
   * velocity: no bounce. What velocity is left heading back in is dropped too, so the point
   * stops against the surface instead of sliding round it for ever.
   */
  function moveTo(k: number, x: number, y: number, z: number) {
    const i = k * 3
    const nx = x - P[i]
    const ny = y - P[i + 1]
    const nz = z - P[i + 2]
    Q[i] += nx
    Q[i + 1] += ny
    Q[i + 2] += nz
    P[i] = x
    P[i + 1] = y
    P[i + 2] = z
    if (!calm) return
    const n2 = nx * nx + ny * ny + nz * nz
    if (n2 < 1e-18) return
    const inward =
      ((P[i] - Q[i]) * nx + (P[i + 1] - Q[i + 1]) * ny + (P[i + 2] - Q[i + 2]) * nz) / n2
    if (inward >= 0) return
    Q[i] += nx * inward
    Q[i + 1] += ny * inward
    Q[i + 2] += nz * inward
  }
  /** Push point k out of the body, then the equipment, then the floor. */
  function collide(k: number) {
    const pad = PONYTAIL_RADIUS[k]
    const i = k * 3
    for (let c = 0; c < BODY_COUNT; c++) {
      const o = c * 7
      const ax = C[o]
      const ay = C[o + 1]
      const az = C[o + 2]
      const abx = C[o + 3] - ax
      const aby = C[o + 4] - ay
      const abz = C[o + 5] - az
      const r = C[o + 6] + pad
      const px = P[i]
      const py = P[i + 1]
      const pz = P[i + 2]
      const l = abx * abx + aby * aby + abz * abz
      let t = l > 1e-9 ? ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / l : 0
      t = t < 0 ? 0 : t > 1 ? 1 : t
      const cx = ax + abx * t
      const cy = ay + aby * t
      const cz = az + abz * t
      const dx = px - cx
      const dy = py - cy
      const dz = pz - cz
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (d < r) {
        if (d > 1e-6) moveTo(k, cx + (dx / d) * r, cy + (dy / d) * r, cz + (dz / d) * r)
        else moveTo(k, cx, cy + r, cz)
      }
    }
    const contact = PONYTAIL_EQUIPMENT_RADIUS[k]
    for (let n = 0; n < nearCount; n++) {
      const o = near[n] * STRIDE
      if (equipment[o] === KIND_BOX) pushOutOfBox(k, o + 5, contact)
      else pushOutOfCapsule(k, o + 5, contact)
    }
    // Like the other pushes, the floor takes its push off the velocity: kept, it bounced the
    // tail off the floor on every touch, and lying with her head still (glute_bridge_march)
    // that fed a flail that never stopped.
    if (P[i + 2] < floor) moveTo(k, P[i], P[i + 1], floor)
  }

  function pushOutOfCapsule(k: number, o: number, pad: number) {
    const i = k * 3
    const ax = equipment[o]
    const ay = equipment[o + 1]
    const az = equipment[o + 2]
    const abx = equipment[o + 3] - ax
    const aby = equipment[o + 4] - ay
    const abz = equipment[o + 5] - az
    const r = equipment[o + 6] + pad
    const l = abx * abx + aby * aby + abz * abz
    let t = l > 1e-12 ? ((P[i] - ax) * abx + (P[i + 1] - ay) * aby + (P[i + 2] - az) * abz) / l : 0
    t = t < 0 ? 0 : t > 1 ? 1 : t
    const cx = ax + abx * t
    const cy = ay + aby * t
    const cz = az + abz * t
    const dx = P[i] - cx
    const dy = P[i + 1] - cy
    const dz = P[i + 2] - cz
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz)
    if (d >= r) return
    if (d > 1e-6) moveTo(k, cx + (dx / d) * r, cy + (dy / d) * r, cz + (dz / d) * r)
    else moveTo(k, cx, cy, cz + r)
  }

  /** Out of a box grown by `pad` with rounded edges. */
  function pushOutOfBox(k: number, o: number, pad: number) {
    const i = k * 3
    const dx = P[i] - equipment[o]
    const dy = P[i + 1] - equipment[o + 1]
    const dz = P[i + 2] - equipment[o + 2]
    const hx = equipment[o + 12]
    const hy = equipment[o + 13]
    const hz = equipment[o + 14]
    // Box-local coordinates.
    let qx = dx * equipment[o + 3] + dy * equipment[o + 4] + dz * equipment[o + 5]
    let qy = dx * equipment[o + 6] + dy * equipment[o + 7] + dz * equipment[o + 8]
    let qz = dx * equipment[o + 9] + dy * equipment[o + 10] + dz * equipment[o + 11]
    if (qx > hx + pad || qx < -hx - pad) return
    if (qy > hy + pad || qy < -hy - pad) return
    if (qz > hz + pad || qz < -hz - pad) return
    const kx = qx > hx ? hx : qx < -hx ? -hx : qx
    const ky = qy > hy ? hy : qy < -hy ? -hy : qy
    const kz = qz > hz ? hz : qz < -hz ? -hz : qz
    const ex = qx - kx
    const ey = qy - ky
    const ez = qz - kz
    const e = Math.sqrt(ex * ex + ey * ey + ez * ez)
    if (e >= pad) return
    if (e > 1e-9) {
      const g = pad / e
      qx = kx + ex * g
      qy = ky + ey * g
      qz = kz + ez * g
    } else {
      // Inside: leave by the nearest face, but never by the face opposite the point above it
      // in the chain, so the tail can't thread through a bench pad.
      const j = i - 3
      const px = P[j] - equipment[o]
      const py = P[j + 1] - equipment[o + 1]
      const pz = P[j + 2] - equipment[o + 2]
      const ux = px * equipment[o + 3] + py * equipment[o + 4] + pz * equipment[o + 5]
      const uy = px * equipment[o + 6] + py * equipment[o + 7] + pz * equipment[o + 8]
      const uz = px * equipment[o + 9] + py * equipment[o + 10] + pz * equipment[o + 11]
      let best = Infinity
      let axis = 2
      let side = 1
      const parentInside = Math.abs(ux) < hx && Math.abs(uy) < hy && Math.abs(uz) < hz
      // Cost of leaving by each face. A parent inside too (the tie, where her head rests on a
      // bench) picks the face nearest the parent. Otherwise the point's own nearest face wins,
      // except the face opposite a parent directly across the box: leaving there would thread
      // the link through. A parent off past an edge is fine: the link wraps round the edge.
      const acrossX = Math.abs(uy) < hy && Math.abs(uz) < hz
      const acrossY = Math.abs(ux) < hx && Math.abs(uz) < hz
      const acrossZ = Math.abs(ux) < hx && Math.abs(uy) < hy
      for (let f = 0; f < 6; f++) {
        const ax = f >> 1
        const sd = f & 1 ? -1 : 1
        const h = ax === 0 ? hx : ax === 1 ? hy : hz
        const q = ax === 0 ? qx : ax === 1 ? qy : qz
        const u = ax === 0 ? ux : ax === 1 ? uy : uz
        const across = ax === 0 ? acrossX : ax === 1 ? acrossY : acrossZ
        if (!parentInside && across && sd * u < -h) continue
        const cost = parentInside ? h - sd * u : h - sd * q
        if (cost < best) {
          best = cost
          axis = ax
          side = sd
        }
      }
      if (axis === 0) qx = side * (hx + pad)
      else if (axis === 1) qy = side * (hy + pad)
      else qz = side * (hz + pad)
    }
    moveTo(
      k,
      equipment[o] + qx * equipment[o + 3] + qy * equipment[o + 6] + qz * equipment[o + 9],
      equipment[o + 1] + qx * equipment[o + 4] + qy * equipment[o + 7] + qz * equipment[o + 10],
      equipment[o + 2] + qx * equipment[o + 5] + qy * equipment[o + 8] + qz * equipment[o + 11]
    )
  }

  /** Signed distance from (x, y, z) to packed collider `c`'s surface, metres. */
  function distanceTo(c: number, x: number, y: number, z: number) {
    const o = c * STRIDE + 5
    if (equipment[o - 5] === KIND_CAPSULE) {
      const ax = equipment[o]
      const ay = equipment[o + 1]
      const az = equipment[o + 2]
      const bx = equipment[o + 3] - ax
      const by = equipment[o + 4] - ay
      const bz = equipment[o + 5] - az
      const l = bx * bx + by * by + bz * bz
      let t = l > 1e-12 ? ((x - ax) * bx + (y - ay) * by + (z - az) * bz) / l : 0
      t = t < 0 ? 0 : t > 1 ? 1 : t
      const dx = x - ax - bx * t
      const dy = y - ay - by * t
      const dz = z - az - bz * t
      return Math.sqrt(dx * dx + dy * dy + dz * dz) - equipment[o + 6]
    }
    const dx = x - equipment[o]
    const dy = y - equipment[o + 1]
    const dz = z - equipment[o + 2]
    let outside = 0
    let inside = -Infinity
    for (let a = 0; a < 3; a++) {
      const q =
        Math.abs(
          dx * equipment[o + 3 + a * 3] +
            dy * equipment[o + 4 + a * 3] +
            dz * equipment[o + 5 + a * 3]
        ) - equipment[o + 12 + a]
      if (q > 0) outside += q * q
      if (q > inside) inside = q
    }
    return outside > 0 ? Math.sqrt(outside) : inside
  }

  /**
   * Equipment the tail could touch this frame: within `NEAR` of a point or of the new root,
   * plus however far the root moves this frame. The rest is skipped for the whole frame.
   */
  function findNear(moved: number) {
    nearCount = 0
    const margin = NEAR + moved
    for (let c = 0; c < staticCount; c++) {
      const o = c * STRIDE
      const dx = equipment[o + 1] - R1[0]
      const dy = equipment[o + 2] - R1[1]
      const dz = equipment[o + 3] - R1[2]
      const r = equipment[o + 4] + REACH
      if (dx * dx + dy * dy + dz * dz >= r * r) continue
      let close = distanceTo(c, R1[0], R1[1], R1[2]) < margin
      for (let k = 1; k < N && !close; k++)
        close = distanceTo(c, P[k * 3], P[k * 3 + 1], P[k * 3 + 2]) < margin
      if (close) near[nearCount++] = c
    }
  }

  /** The head's frame at `prev` and its change per substep to `next`. */
  function headMotion(B0: Float32Array, B1: Float32Array) {
    const h = HEAD * 16
    for (let col = 0; col < 4; col++)
      for (let r = 0; r < 3; r++) {
        H0[col * 3 + r] = B0[h + col * 4 + r]
        HD[col * 3 + r] = (B1[h + col * 4 + r] - B0[h + col * 4 + r]) / SUBSTEPS
      }
  }

  /**
   * Hold point k to within `cap` of where the head carries its substep start. The carry is the
   * head's per-substep change applied to the point in the head's frame at `prev`.
   */
  function capMove(k: number, cap: number): boolean {
    const i = k * 3
    const sx = S[i]
    const sy = S[i + 1]
    const sz = S[i + 2]
    const wx = sx - H0[9]
    const wy = sy - H0[10]
    const wz = sz - H0[11]
    const lx = wx * H0[0] + wy * H0[1] + wz * H0[2]
    const ly = wx * H0[3] + wy * H0[4] + wz * H0[5]
    const lz = wx * H0[6] + wy * H0[7] + wz * H0[8]
    const tx = sx + HD[0] * lx + HD[3] * ly + HD[6] * lz + HD[9]
    const ty = sy + HD[1] * lx + HD[4] * ly + HD[7] * lz + HD[10]
    const tz = sz + HD[2] * lx + HD[5] * ly + HD[8] * lz + HD[11]
    const dx = P[i] - tx
    const dy = P[i + 1] - ty
    const dz = P[i + 2] - tz
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz)
    if (d <= cap) return false
    const g = cap / d
    P[i] = tx + dx * g
    P[i + 1] = ty + dy * g
    P[i + 2] = tz + dz * g
    return true
  }

  function step(B0: Float32Array, B1: Float32Array, settling = false) {
    if (!started) reset(B0)
    tieFrame(B0, R0, O0)
    tieFrame(B1, R1, O1)
    const jx = R1[0] - R0[0]
    const jy = R1[1] - R0[1]
    const jz = R1[2] - R0[2]
    const moved = Math.sqrt(jx * jx + jy * jy + jz * jz)
    const jumped = moved > JUMP
    if (jumped)
      // The loop restarted somewhere else: carry the tail across.
      for (let k = 0; k < N; k++) {
        P[k * 3] += jx
        P[k * 3 + 1] += jy
        P[k * 3 + 2] += jz
        Q[k * 3] += jx
        Q[k * 3 + 1] += jy
        Q[k * 3 + 2] += jz
      }
    else speed = Math.max(moved * 60, speed * SPEED_FADE)
    const inner = Math.min(MAX_DRAG, INNER_DRAG + SPEED_DRAG * Math.max(0, speed - CALM_SPEED)) * DT
    const cap = jumped ? 0 : speed > CAP_SPEED ? CAP : settling ? 0 : CAP_STILL
    calm = speed <= CAP_SPEED
    bodyColliders(B0, C0)
    bodyColliders(B1, C1)
    headMotion(B0, B1)
    findNear(jumped ? 0 : moved)
    if (bar) {
      // A moving prop can approach even a still head. Never cull it as static equipment.
      near[nearCount++] = staticCount
      bar.update(B0)
      barStart.set(bar.shape.a)
      barStart.set(bar.shape.b, 3)
      bar.update(B1)
    }
    for (let s = 1; s <= SUBSTEPS; s++) {
      const u = jumped ? 1 : s / SUBSTEPS
      placeBar(u)
      for (let c = 0; c < BODY_COUNT; c++) {
        const o = c * 7
        for (let i = 0; i < 6; i++) C[o + i] = C0[o + i] + (C1[o + i] - C0[o + i]) * u
        C[o + 6] = C1[o + 6]
      }
      const rx = R0[0] + (R1[0] - R0[0]) * u
      const ry = R0[1] + (R1[1] - R0[1]) * u
      const rz = R0[2] + (R1[2] - R0[2]) * u
      let ox = O0[0] + (O1[0] - O0[0]) * u
      let oy = O0[1] + (O1[1] - O0[1]) * u
      let oz = O0[2] + (O1[2] - O0[2]) * u
      const ol = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1
      ox /= ol
      oy /= ol
      oz /= ol
      tieDirection(rz, ox, oy, oz)
      const tx = rx + D[0] * SEG
      const ty = ry + D[1] * SEG
      const tz = rz + D[2] * SEG
      S.set(P)
      // Hair is light. Most of its damping is against the strand above, and a little is air,
      // so it follows the head down without floating.
      let ax = tx - P[3]
      let ay = ty - P[4]
      let az = tz - P[5]
      const air = 1 - AIR_DRAG * DT
      for (let k = 2; k < N; k++) {
        const i = k * 3
        let vx = P[i] - Q[i]
        let vy = P[i + 1] - Q[i + 1]
        let vz = P[i + 2] - Q[i + 2]
        vx += (ax - vx) * inner
        vy += (ay - vy) * inner
        vz += (az - vz) * inner
        ax = vx
        ay = vy
        az = vz
        Q[i] = P[i]
        Q[i + 1] = P[i + 1]
        Q[i + 2] = P[i + 2]
        P[i] += vx * air
        P[i + 1] += vy * air
        P[i + 2] += vz * air - GRAVITY * DT * DT
      }
      Q[0] = P[0]
      Q[1] = P[1]
      Q[2] = P[2]
      Q[3] = P[3]
      Q[4] = P[4]
      Q[5] = P[5]
      P[0] = rx
      P[1] = ry
      P[2] = rz
      P[3] = tx
      P[4] = ty
      P[5] = tz
      for (let k = 2; k < N; k++) {
        const i = k * 3
        const w = BEND[k]
        for (let c = 0; c < 3; c++) {
          const straight = 2 * P[i - 3 + c] - P[i - 6 + c]
          P[i + c] += (straight - P[i + c]) * w
        }
      }
      for (let it = 0; it < ITERATIONS; it++)
        for (let k = 2; k < N; k++) {
          const i = k * 3
          const h = i - 3
          // Every point weighs the same, so a jolt at the tie does not crack down the tail.
          {
            const dx = P[i] - P[h]
            const dy = P[i + 1] - P[h + 1]
            const dz = P[i + 2] - P[h + 2]
            const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
            const f = (l - SEG) / l
            if (k === 2) {
              P[i] -= dx * f
              P[i + 1] -= dy * f
              P[i + 2] -= dz * f
            } else {
              const g = f * 0.5
              P[h] += dx * g
              P[h + 1] += dy * g
              P[h + 2] += dz * g
              P[i] -= dx * g
              P[i + 1] -= dy * g
              P[i + 2] -= dz * g
            }
          }
          {
            const m2 = i - 6
            const ex = P[i] - P[m2]
            const ey = P[i + 1] - P[m2 + 1]
            const ez = P[i + 2] - P[m2 + 2]
            const m = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1
            if (m < FOLD) {
              const g = (FOLD - m) / m
              if (k < 4) {
                P[i] += ex * g
                P[i + 1] += ey * g
                P[i + 2] += ez * g
              } else {
                const g2 = g * 0.5
                P[i] += ex * g2
                P[i + 1] += ey * g2
                P[i + 2] += ez * g2
                P[m2] -= ex * g2
                P[m2 + 1] -= ey * g2
                P[m2 + 2] -= ez * g2
              }
            }
          }
          collide(k)
        }
      // Collisions win over the cap: a capped point is pushed out again.
      if (cap) for (let k = 2; k < N; k++) if (capMove(k, cap)) collide(k)
    }
  }

  function clearEquipment(points: Float64Array, pose: Float32Array) {
    if (bar) {
      bar.update(pose)
      placeBar(1)
    }
    W.set(P)
    WQ.set(Q)
    P.set(points)
    for (let k = 2; k < N; k++) {
      const contact = PONYTAIL_EQUIPMENT_RADIUS[k]
      for (let c = 0; c < equipmentCount; c++) {
        const o = c * STRIDE
        if (equipment[o] === KIND_BOX) pushOutOfBox(k, o + 5, contact)
        else pushOutOfCapsule(k, o + 5, contact)
      }
      if (P[k * 3 + 2] < floor) P[k * 3 + 2] = floor
    }
    points.set(P)
    P.set(W)
    Q.set(WQ)
  }

  function setFloor(there: boolean) {
    floor = there ? FLOOR : -Infinity
  }

  return { points: P, reset, step, clearEquipment, setFloor }
}
