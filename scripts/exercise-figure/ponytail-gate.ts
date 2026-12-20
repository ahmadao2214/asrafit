/**
 * Ponytail gate: plays the female athlete's live tail on every motion clip for six laps and
 * checks it never whips, never goes through the floor or into equipment, and stays stable.
 *
 *   bun scripts/exercise-figure/ponytail-gate.ts [--out /tmp/ponytail-gate.json]
 *     [--sheet /tmp/ponytail-gate.png] [--clips goblet,lunge]
 *
 * Writes a JSON report to --out and a contact sheet PNG (default: --out with .png) with one
 * panel per clip: the camera view and a side view of the head and the tail over the last lap,
 * with the equipment outlined. Exits non-zero only when a failing clip is missing from
 * PONYTAIL_HELD_BACK. A held-back clip that now passes is reported, so the list can shrink.
 *
 * The checks, on the free points 2–9 (0 and 1 ride rigidly on the head, inside the skull):
 * - whip: a point ends a frame more than 60 mm from where the head's own motion (translation
 *   and rotation) would have carried it;
 * - floor: a point below z = 0;
 * - equipment: a contact sphere more than 5 mm inside equipment, or a vertex of the
 *   rendered tube more than 5 mm inside a moving barbell shaft;
 * - stable: every coordinate finite and no link stretched more than 50%;
 * - frame: a point more than 0.95 of the way from the centre of the clip's crop to its side,
 *   top or bottom edge, near the edge of the canvas or past it;
 * - restless: the pose held still at the key phase and four points of the loop, the tail is
 *   still moving after four seconds (its tip more than 5 mm a frame on average over the last). Nothing moves it
 *   then, so it is feeding itself energy; held at the still-head move cap, such a flail
 *   passes the whip check.
 *
 * It plays what the app draws: `player.packed` from the clip's key phase in continuous time, at
 * 60, 90, 120 and 144 Hz, with and without jittered timestamps (see PASSES).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { deflateSync } from 'node:zlib'
import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { createPonytailGatePlayer, equipmentFit } from '../../lib/exerciseFigure/chalk/player'
import { cross, proj, sub, unit } from '../../lib/exerciseFigure/chalk/pose'
import { girth, TAIL_RINGS, TAIL_SIDES } from '../../lib/exerciseFigure/chalk/tail'
import { FIGURE_KEY_PHASE } from '../../lib/exerciseFigure/clips'
import {
  colliderDistance,
  createBarbellCollider,
  createPonytail,
  PONYTAIL_EQUIPMENT_RADIUS,
  PONYTAIL_HELD_BACK,
  PONYTAIL_HELD_BACK_REASONS,
  PONYTAIL_POINTS,
  ponytailEquipment,
  type PonytailCollider,
} from '../../lib/exerciseFigure/chalk/ponytail'
import { BONE_FLOATS, SCENE_TAIL } from '../../lib/exerciseFigure/chalk/renderer'
import type { ClipConsts, Vec3 } from '../../lib/exerciseFigure/types'

const LAPS = 6
const HEAD = 10
const SEG = 0.041
const WHIP_LIMIT = 0.06
const PENETRATION_LIMIT = 0.005
const STRETCH_LIMIT = 0.5
/** Furthest a tail point may sit from the crop's centre, in half-widths (the edge is 1). */
const EDGE_LIMIT = 0.95
/**
 * Most the tip may still move a frame, on average, after four seconds at a still pose. Where
 * the tail rests on her body a little jiggle stays (under 4 mm); a flail feeding itself runs
 * at 20–60 mm.
 */
const RESTLESS_LIMIT = 0.005
/**
 * Points of the loop the still-pose check holds (plus the clip's key phase, where the app
 * starts), and its 60 Hz steps: settle, wait, measure.
 */
const STILL_PHASES = [0, 0.25, 0.5, 0.75]
const STILL_SETTLE = 30
const STILL_WAIT = 180
const STILL_MEASURE = 60
const N = PONYTAIL_POINTS

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(name)
  return i >= 0 ? process.argv[i + 1] : undefined
}

type ClipResult = {
  clip: string
  env: string | null
  /** Largest move beyond the head's own carry, mm, with the frame and point. */
  whipMm: number
  whipFrame: number
  whipPoint: number
  /** The display rate the worst whip was seen at. */
  whipHz: number
  /** Lowest free point, mm above the floor. */
  lowestMm: number
  /** Deepest equipment overlap, mm (0 when clear). */
  penetrationMm: number
  /** Smallest gap from a drawn hair vertex to the bar shaft, mm. Negative inside. */
  barClearanceMm: number | null
  /** Longest link, as a fraction over its rest length. */
  stretch: number
  /** Furthest point from the crop's centre, half-widths across the canvas. */
  edge: number
  /** The tip's average move a frame after four seconds at a still pose, worst phase, mm. */
  restlessMm: number
  finite: boolean
  failures: string[]
  heldBack: boolean
}

type Trace = {
  head: Vec3[]
  chains: Float64Array[]
  bad: boolean[]
  colliders: PonytailCollider[]
  camera: ClipConsts['camera']
}

/**
 * The display rates the gate plays at. Each pass drives `player.packed`, the path the app
 * draws: continuous time from the clip's key phase, the tail clock's ticks and its carry
 * between them. Whip is measured over 1/60 s whatever the rate. `jitter` moves each frame
 * time up to that many seconds either way, as display timestamps do.
 */
const PASSES = [
  { hz: 60, jitter: 0, phase: 0 },
  { hz: 120, jitter: 0, phase: 0 },
  { hz: 60, jitter: 0.002, phase: 0 },
  // Frames a few milliseconds past where each tick falls due, as after a resume.
  { hz: 60, jitter: 0.002, phase: 0.75 / 60 },
  { hz: 90, jitter: 0.002, phase: 0 },
  { hz: 144, jitter: 0.001, phase: 0 },
] as const

/** The tip's average move a frame after four seconds at a still pose, worst phase, metres. */
function restless(
  clip: string,
  player: ReturnType<typeof createPonytailGatePlayer>,
  consts: ClipConsts
): number {
  const tail = createPonytail(consts)
  let worst = 0
  for (const phase of [...STILL_PHASES, FIGURE_KEY_PHASE[clip] ?? 0]) {
    const B = player.packed(phase * player.period)
    tail.reset(B)
    for (let i = 0; i < STILL_SETTLE; i++) tail.step(B, B, true)
    for (let i = 0; i < STILL_WAIT; i++) tail.step(B, B)
    const P = tail.points
    let moved = 0
    for (let i = 0; i < STILL_MEASURE; i++) {
      const x = P[27]
      const y = P[28]
      const z = P[29]
      tail.step(B, B)
      moved += Math.hypot(P[27] - x, P[28] - y, P[29] - z)
    }
    worst = Math.max(worst, moved / STILL_MEASURE)
  }
  return worst
}

/**
 * Rebuild the shader's tailVertex rings from the drawn chain. A ring can cut into the
 * shaft between two clear simulation points. The round capsule encloses the bar's 16 faces.
 */
function barClearance(bar: PonytailCollider, chain: Float64Array, bones: Float32Array): number {
  function centre(t: number): Vec3 {
    const s = t * (N - 1)
    const i = Math.min(N - 2, Math.floor(s))
    const u = s - i
    const p: Vec3 = [0, 0, 0]
    for (let j = 0; j < 3; j++) {
      const a = chain[Math.max(0, i - 1) * 3 + j]
      const b = chain[i * 3 + j]
      const c = chain[(i + 1) * 3 + j]
      const d = chain[Math.min(N - 1, i + 2) * 3 + j]
      p[j] = b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * b - 3 * c + d - a)))
    }
    return p
  }

  const head = HEAD * 16
  let x: Vec3 = [bones[head], bones[head + 1], bones[head + 2]]
  let gap = colliderDistance(bar, ...centre(1))
  for (let ring = 0; ring < TAIL_RINGS; ring++) {
    const t = (ring / (TAIL_RINGS - 1)) * 0.985
    const z = unit(sub(centre(Math.min(1, t + 0.02)), centre(Math.max(0, t - 0.02))))
    x = unit(proj(x, z))
    const y = cross(z, x)
    const p = centre(t)
    const radius = girth(t)
    for (let side = 0; side < TAIL_SIDES; side++) {
      const angle = (2 * Math.PI * side) / TAIL_SIDES
      const w = radius * Math.cos(angle)
      const h = radius * Math.sin(angle) * 0.82
      gap = Math.min(
        gap,
        colliderDistance(
          bar,
          p[0] + w * x[0] + h * y[0],
          p[1] + w * x[1] + h * y[1],
          p[2] + w * x[2] + h * y[2]
        )
      )
    }
  }
  return gap
}

export function run(clip: string): { result: ClipResult; trace: Trace } {
  const player = createPonytailGatePlayer(clip, MOTION_BASE64[clip])
  const consts = equipmentFit(player.motion.consts)
  const colliders = ponytailEquipment(consts)
  const bar = consts.prop === 'barbell' ? createBarbellCollider() : null
  if (bar) colliders.push(bar.shape)
  const start = (FIGURE_KEY_PHASE[clip] ?? 0) * player.period
  const result: ClipResult = {
    clip,
    env: consts.env ?? null,
    whipMm: 0,
    whipFrame: -1,
    whipPoint: -1,
    whipHz: 60,
    lowestMm: Infinity,
    penetrationMm: 0,
    barClearanceMm: null,
    stretch: 0,
    edge: 0,
    restlessMm: 0,
    finite: true,
    failures: [],
    heldBack: PONYTAIL_HELD_BACK.has(clip),
  }
  const trace: Trace = { head: [], chains: [], bad: [], colliders, camera: consts.camera }
  const h = HEAD * 16
  for (const [p, pass] of PASSES.entries()) {
    // Frames per 1/60 s, and a ring holding the bones and the drawn chain that far back.
    const span = Math.max(1, Math.round(pass.hz / 60))
    const times = new Float64Array(span + 1)
    const bones = Array.from({ length: span + 1 }, () => new Float32Array(BONE_FLOATS))
    const chains = Array.from({ length: span + 1 }, () => new Float64Array(N * 3))
    const lap = Math.round(player.period * pass.hz)
    const total = lap * LAPS
    let seed = 1
    const jitter = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
    for (let f = 0; f <= total; f++) {
      const t = start + (f > 0 ? pass.phase + f / pass.hz + jitter() * pass.jitter : 0)
      // The first frame is earlier than the clock's last tick, so each pass settles afresh.
      const block = player.packed(t)
      bar?.update(block)
      const next = bones[f % (span + 1)]
      const P = chains[f % (span + 1)]
      next.set(block.subarray(0, BONE_FLOATS))
      times[f % (span + 1)] = t
      // The camera's right and up axes, the crop's centre on each and its scale, as the shader
      // reads them. Up is scaled by the canvas shape the clip is framed for.
      const rx = block[BONE_FLOATS]
      const ry = block[BONE_FLOATS + 1]
      const cu = block[BONE_FLOATS + 3]
      const ux = block[BONE_FLOATS + 8]
      const uy = block[BONE_FLOATS + 9]
      const uz = block[BONE_FLOATS + 10]
      const cv = block[BONE_FLOATS + 7]
      const scale = block[BONE_FLOATS + 11]
      for (let k = 0; k < N; k++)
        for (let a = 0; a < 3; a++) P[k * 3 + a] = block[BONE_FLOATS + SCENE_TAIL + k * 4 + a]
      const previous = Math.max(0, f - span) % (span + 1)
      const prev = bones[previous]
      const last = chains[previous]
      // Whip over the frames' real time apart, scaled to 1/60 s: the tail, like the body, moves
      // further across a longer frame.
      // The teaching pose and first frames already need clearance, even before a full
      // span exists to measure whip.
      const per60 = f < span ? 0 : 1 / 60 / (t - times[previous])
      let frameBad = false
      if (bar) {
        const gap = barClearance(bar.shape, P, next)
        result.barClearanceMm = Math.min(result.barClearanceMm ?? Infinity, gap * 1000)
        if (!Number.isFinite(gap)) result.finite = false
        result.penetrationMm = Math.max(result.penetrationMm, -gap * 1000)
        if (gap < -PENETRATION_LIMIT) frameBad = true
      }
      for (let k = 0; k < N; k++) {
        const i = k * 3
        if (!Number.isFinite(P[i]) || !Number.isFinite(P[i + 1]) || !Number.isFinite(P[i + 2]))
          result.finite = false
        if (k >= 1) {
          const l = Math.hypot(P[i] - P[i - 3], P[i + 1] - P[i - 2], P[i + 2] - P[i - 1])
          result.stretch = Math.max(result.stretch, l / SEG - 1)
        }
        if (k < 2) continue
        // Where the head would have carried the point: into the head's frame at prev (its
        // rotation is orthonormal, so the transpose inverts it), then out at next.
        const wx = last[i] - prev[h + 12]
        const wy = last[i + 1] - prev[h + 13]
        const wz = last[i + 2] - prev[h + 14]
        const lx = wx * prev[h] + wy * prev[h + 1] + wz * prev[h + 2]
        const ly = wx * prev[h + 4] + wy * prev[h + 5] + wz * prev[h + 6]
        const lz = wx * prev[h + 8] + wy * prev[h + 9] + wz * prev[h + 10]
        const cx = next[h] * lx + next[h + 4] * ly + next[h + 8] * lz + next[h + 12]
        const cy = next[h + 1] * lx + next[h + 5] * ly + next[h + 9] * lz + next[h + 13]
        const cz = next[h + 2] * lx + next[h + 6] * ly + next[h + 10] * lz + next[h + 14]
        const whip = Math.hypot(P[i] - cx, P[i + 1] - cy, P[i + 2] - cz) * per60
        if (whip > result.whipMm / 1000) {
          result.whipMm = whip * 1000
          result.whipFrame = f
          result.whipPoint = k
          result.whipHz = pass.hz
        }
        if (whip > WHIP_LIMIT) frameBad = true
        result.lowestMm = Math.min(result.lowestMm, P[i + 2] * 1000)
        const edge = Math.max(
          Math.abs((P[i] * rx + P[i + 1] * ry - cu) * scale),
          Math.abs((P[i] * ux + P[i + 1] * uy + P[i + 2] * uz - cv) * scale * consts.camera.aspect)
        )
        result.edge = Math.max(result.edge, edge)
        if (edge > EDGE_LIMIT) frameBad = true
        if (P[i + 2] < 0) frameBad = true
        for (const c of colliders) {
          const depth = PONYTAIL_EQUIPMENT_RADIUS[k] - colliderDistance(c, P[i], P[i + 1], P[i + 2])
          if (depth > result.penetrationMm / 1000) result.penetrationMm = depth * 1000
          if (depth > PENETRATION_LIMIT) frameBad = true
        }
      }
      if (p === 0 && f > total - lap) {
        // The centre of the head's collider sphere, [0, -0.012, 0.735] in the head's frame.
        trace.head.push(
          [0, 1, 2].map(
            (r) => next[h + 4 + r] * -0.012 + next[h + 8 + r] * 0.735 + next[h + 12 + r]
          ) as Vec3
        )
        trace.chains.push(P.slice())
        trace.bad.push(frameBad)
      }
    }
  }
  if (result.whipMm > WHIP_LIMIT * 1000) result.failures.push('whip')
  if (result.lowestMm < 0) result.failures.push('floor')
  if (result.penetrationMm > PENETRATION_LIMIT * 1000) result.failures.push('equipment')
  if (!result.finite || result.stretch > STRETCH_LIMIT) result.failures.push('unstable')
  if (result.edge > EDGE_LIMIT) result.failures.push('frame')
  result.restlessMm = restless(clip, player, consts) * 1000
  if (result.restlessMm > RESTLESS_LIMIT * 1000) result.failures.push('restless')
  return { result, trace }
}

// ---------------------------------------------------------------------------------------------
// Contact sheet

/** 3×5 glyphs, rows top to bottom, three bits each. */
const GLYPHS: Record<string, string> = {
  a: '010101111101101',
  b: '110101110101110',
  c: '011100100100011',
  d: '110101101101110',
  e: '111100110100111',
  f: '111100110100100',
  g: '011100101101011',
  h: '101101111101101',
  i: '111010010010111',
  j: '001001001101010',
  k: '101101110101101',
  l: '100100100100111',
  m: '101111111101101',
  n: '110101101101101',
  o: '010101101101010',
  p: '110101110100100',
  q: '010101101110011',
  r: '110101110101101',
  s: '011100010001110',
  t: '111010010010010',
  u: '101101101101111',
  v: '101101101101010',
  w: '101101111111101',
  x: '101101010101101',
  y: '101101010010010',
  z: '111001010100111',
  '0': '111101101101111',
  '1': '010110010010111',
  '2': '110001010100111',
  '3': '110001010001110',
  '4': '101101111001001',
  '5': '111100110001110',
  '6': '011100111101111',
  '7': '111001010010010',
  '8': '111101111101111',
  '9': '111101111001110',
  _: '000000000000111',
  '-': '000000111000000',
  '.': '000000000000010',
  ':': '000010000010000',
  '/': '001001010100100',
  '(': '010100100100010',
  ')': '010001001001010',
  '=': '000111000111000',
}

type Rgb = readonly [number, number, number]
const PAPER: Rgb = [250, 248, 243]
const INK: Rgb = [40, 40, 44]
const FLOOR_INK: Rgb = [170, 170, 170]
const KIT: Rgb = [70, 110, 190]
const HEAD_INK: Rgb = [225, 140, 40]
const HAIR_DARK: Rgb = [60, 34, 24]
const HAIR_LIGHT: Rgb = [200, 140, 100]
const BAD: Rgb = [220, 30, 30]

class Canvas {
  readonly data: Uint8Array
  constructor(
    readonly width: number,
    readonly height: number
  ) {
    this.data = new Uint8Array(width * height * 3)
    for (let i = 0; i < width * height; i++) this.data.set(PAPER, i * 3)
  }
  dot(x: number, y: number, c: Rgb, alpha = 1, clip?: Box) {
    x = Math.round(x)
    y = Math.round(y)
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return
    if (clip && (x < clip.x0 || x >= clip.x1 || y < clip.y0 || y >= clip.y1)) return
    const i = (y * this.width + x) * 3
    for (let k = 0; k < 3; k++) this.data[i + k] += (c[k] - this.data[i + k]) * alpha
  }
  line(x0: number, y0: number, x1: number, y1: number, c: Rgb, alpha = 1, clip?: Box) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))))
    for (let s = 0; s <= n; s++)
      this.dot(x0 + ((x1 - x0) * s) / n, y0 + ((y1 - y0) * s) / n, c, alpha, clip)
  }
  circle(x: number, y: number, r: number, c: Rgb, alpha = 1, clip?: Box) {
    const n = Math.max(12, Math.ceil(r * 6))
    for (let s = 0; s < n; s++) {
      const a = (2 * Math.PI * s) / n
      const b = (2 * Math.PI * (s + 1)) / n
      this.line(
        x + r * Math.cos(a),
        y + r * Math.sin(a),
        x + r * Math.cos(b),
        y + r * Math.sin(b),
        c,
        alpha,
        clip
      )
    }
  }
  text(x: number, y: number, s: string, c: Rgb, scale = 2) {
    for (const ch of s.toLowerCase()) {
      const g = GLYPHS[ch]
      if (g)
        for (let r = 0; r < 5; r++)
          for (let col = 0; col < 3; col++)
            if (g[r * 3 + col] === '1')
              for (let a = 0; a < scale; a++)
                for (let b = 0; b < scale; b++) this.dot(x + col * scale + a, y + r * scale + b, c)
      x += 4 * scale
    }
  }
  png(): Buffer {
    const raw = Buffer.alloc((this.width * 3 + 1) * this.height)
    for (let y = 0; y < this.height; y++)
      raw.set(
        this.data.subarray(y * this.width * 3, (y + 1) * this.width * 3),
        y * (this.width * 3 + 1) + 1
      )
    const header = Buffer.alloc(13)
    header.writeUInt32BE(this.width, 0)
    header.writeUInt32BE(this.height, 4)
    header.set([8, 2, 0, 0, 0], 8)
    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(raw, { level: 9 })),
      chunk('IEND', Buffer.alloc(0)),
    ])
  }
}

type Box = { x0: number; y0: number; x1: number; y1: number }

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(body.length, 0)
  head.write(type, 4, 'ascii')
  let crc = 0xffffffff
  for (const b of Buffer.concat([head.subarray(4), body]))
    crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8)
  const tail = Buffer.alloc(4)
  tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0)
  return Buffer.concat([head, body, tail])
}

const PANEL_W = 300
const PANEL_H = 176
const LABEL_H = 30
const VIEW = 146
const COLUMNS = 7

/** Points that outline a collider, as line segments, plus circles for round ends. */
function outline(c: PonytailCollider): { segments: [Vec3, Vec3][]; balls: [Vec3, number][] } {
  if (c.kind === 'capsule') {
    const same = c.a.every((v, i) => Math.abs(v - c.b[i]) < 1e-9)
    return {
      segments: same ? [] : [[c.a, c.b]],
      balls: [
        [c.a, c.radius],
        [c.b, c.radius],
      ],
    }
  }
  const corner = (sx: number, sy: number, sz: number): Vec3 =>
    [0, 1, 2].map(
      (r) =>
        c.centre[r] +
        c.axes[0][r] * c.half[0] * sx +
        c.axes[1][r] * c.half[1] * sy +
        c.axes[2][r] * c.half[2] * sz
    ) as Vec3
  const segments: [Vec3, Vec3][] = []
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      segments.push([corner(-1, a, b), corner(1, a, b)])
      segments.push([corner(a, -1, b), corner(a, 1, b)])
      segments.push([corner(a, b, -1), corner(a, b, 1)])
    }
  return { segments, balls: [] }
}

function drawPanel(canvas: Canvas, x0: number, y0: number, result: ClipResult, trace: Trace) {
  const failing = result.failures.length > 0
  canvas.text(x0 + 6, y0 + 4, result.clip, failing ? BAD : INK)
  const stats = `whip ${result.whipMm.toFixed(0)} in ${result.penetrationMm.toFixed(0)} low ${result.lowestMm.toFixed(0)}`
  canvas.text(x0 + 6, y0 + 17, result.heldBack ? `${stats} held` : stats, failing ? BAD : INK)
  const cam = trace.camera
  // The camera's view, and a quarter turn round to the side.
  const views: [Vec3, Vec3][] = [
    [cam.right, [0, 0, 1]],
    [cam.dir.map((v) => -v) as Vec3, [0, 0, 1]],
  ]
  const tailPoints: Vec3[] = []
  for (const P of trace.chains)
    for (let k = 0; k < N; k++) tailPoints.push([P[k * 3], P[k * 3 + 1], P[k * 3 + 2]])
  views.forEach(([across, up], v) => {
    const box: Box = {
      x0: x0 + 4 + v * (VIEW + 4),
      y0: y0 + LABEL_H,
      x1: x0 + 4 + v * (VIEW + 4) + VIEW,
      y1: y0 + LABEL_H + VIEW - 4,
    }
    const proj = (p: Vec3): [number, number] => [
      p[0] * across[0] + p[1] * across[1] + p[2] * across[2],
      p[0] * up[0] + p[1] * up[1] + p[2] * up[2],
    ]
    let minU = Infinity
    let maxU = -Infinity
    let minV = Infinity
    let maxV = -Infinity
    for (const p of [...trace.head, ...tailPoints]) {
      const [u, w] = proj(p)
      minU = Math.min(minU, u)
      maxU = Math.max(maxU, u)
      minV = Math.min(minV, w)
      maxV = Math.max(maxV, w)
    }
    // Show the floor when the tail comes near it; otherwise fit the head and the tail alone.
    if (minV < 0.4) minV = Math.min(minV, 0)
    const pad = 0.15
    const span = Math.max(maxU - minU, maxV - minV) + pad * 2
    const scale = Math.min(box.x1 - box.x0, box.y1 - box.y0) / span
    const midU = (minU + maxU) / 2
    const midV = (minV + maxV) / 2
    const cx = (box.x0 + box.x1) / 2
    const cy = (box.y0 + box.y1) / 2
    const screen = (p: Vec3): [number, number] => {
      const [u, w] = proj(p)
      return [cx + (u - midU) * scale, cy - (w - midV) * scale]
    }
    for (let x = box.x0; x < box.x1; x++) {
      canvas.dot(x, box.y0, FLOOR_INK, 0.4)
      canvas.dot(x, box.y1 - 1, FLOOR_INK, 0.4)
    }
    const floorY = cy + midV * scale
    canvas.line(box.x0, floorY, box.x1 - 1, floorY, FLOOR_INK, 1, box)
    for (const c of trace.colliders) {
      const { segments, balls } = outline(c)
      for (const [a, b] of segments) {
        const [ax, ay] = screen(a)
        const [bx, by] = screen(b)
        canvas.line(ax, ay, bx, by, KIT, 0.8, box)
      }
      for (const [a, r] of balls) {
        const [ax, ay] = screen(a)
        canvas.circle(ax, ay, r * scale, KIT, 0.8, box)
      }
    }
    for (const p of trace.head) {
      const [hx, hy] = screen(p)
      canvas.dot(hx, hy, HEAD_INK, 0.9, box)
    }
    {
      const [hx, hy] = screen(trace.head[0])
      canvas.circle(hx, hy, 0.088 * scale, HEAD_INK, 0.6, box)
    }
    const every = Math.max(1, Math.round(trace.chains.length / 16))
    trace.chains.forEach((P, f) => {
      if (f % every !== 0 && !trace.bad[f]) return
      const t = f / Math.max(1, trace.chains.length - 1)
      const mix = (k: number) => HAIR_DARK[k] + (HAIR_LIGHT[k] - HAIR_DARK[k]) * t
      const colour: Rgb = trace.bad[f] ? BAD : [mix(0), mix(1), mix(2)]
      for (let k = 1; k < N; k++) {
        const [ax, ay] = screen([P[k * 3 - 3], P[k * 3 - 2], P[k * 3 - 1]])
        const [bx, by] = screen([P[k * 3], P[k * 3 + 1], P[k * 3 + 2]])
        canvas.line(ax, ay, bx, by, colour, 0.75, box)
      }
    })
  })
  if (failing)
    for (let x = x0; x < x0 + PANEL_W - 2; x++) {
      canvas.dot(x, y0, BAD)
      canvas.dot(x, y0 + PANEL_H - 3, BAD)
    }
}

// ---------------------------------------------------------------------------------------------

function main() {
  const out = argument('--out') ?? '/tmp/ponytail-gate.json'
  const sheet = argument('--sheet') ?? out.replace(/\.json$/, '') + '.png'
  const only = argument('--clips')?.split(',')
  const clips = Object.keys(MOTION_BASE64)
    .filter((c) => !only || only.includes(c))
    .sort()
  const started = performance.now()
  const results: ClipResult[] = []
  const rows = Math.ceil(clips.length / COLUMNS)
  const canvas = new Canvas(COLUMNS * PANEL_W, rows * PANEL_H)
  clips.forEach((clip, i) => {
    const { result, trace } = run(clip)
    results.push(result)
    drawPanel(canvas, (i % COLUMNS) * PANEL_W, Math.floor(i / COLUMNS) * PANEL_H, result, trace)
  })
  const failing = results.filter((r) => r.failures.length > 0)
  const unlisted = failing.filter((r) => !r.heldBack)
  const stale = results.filter((r) => r.heldBack && r.failures.length === 0)
  const unknown = [...PONYTAIL_HELD_BACK].filter((c) => !(c in MOTION_BASE64))
  const report = {
    clips: results.length,
    passing: results.length - failing.length,
    limits: {
      whipMm: WHIP_LIMIT * 1000,
      penetrationMm: PENETRATION_LIMIT * 1000,
      floorMm: 0,
      stretch: STRETCH_LIMIT,
      edge: EDGE_LIMIT,
      restlessMm: RESTLESS_LIMIT * 1000,
    },
    laps: LAPS,
    passes: PASSES,
    heldBack: PONYTAIL_HELD_BACK_REASONS,
    failing: failing.map((r) => ({ clip: r.clip, failures: r.failures, heldBack: r.heldBack })),
    unlisted: unlisted.map((r) => r.clip),
    stale: stale.map((r) => r.clip),
    unknownHeldBack: unknown,
    sheet,
    results,
  }
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, JSON.stringify(report, null, 2))
  mkdirSync(dirname(sheet), { recursive: true })
  writeFileSync(sheet, canvas.png())
  const worst = (key: 'whipMm' | 'penetrationMm' | 'stretch' | 'edge' | 'restlessMm') =>
    results.reduce((a, b) => (b[key] > a[key] ? b : a))
  const lowest = results.reduce((a, b) => (b.lowestMm < a.lowestMm ? b : a))
  console.log(
    `ponytail gate: ${report.passing}/${results.length} clips pass, ${LAPS} laps each, ` +
      `${((performance.now() - started) / 1000).toFixed(1)} s`
  )
  console.log(
    `  worst whip ${worst('whipMm').whipMm.toFixed(1)} mm (${worst('whipMm').clip}), ` +
      `deepest in equipment ${worst('penetrationMm').penetrationMm.toFixed(1)} mm ` +
      `(${worst('penetrationMm').clip}), lowest ${lowest.lowestMm.toFixed(1)} mm (${lowest.clip}), ` +
      `most stretch ${(worst('stretch').stretch * 100).toFixed(1)}% (${worst('stretch').clip}), ` +
      `nearest the edge ${worst('edge').edge.toFixed(2)} (${worst('edge').clip}), ` +
      `most restless ${worst('restlessMm').restlessMm.toFixed(1)} mm (${worst('restlessMm').clip})`
  )
  for (const r of failing)
    console.log(
      `  ${r.heldBack ? 'held back' : 'FAIL'} ${r.clip}: ${r.failures.join(', ')} ` +
        `(whip ${r.whipMm.toFixed(1)} mm, in equipment ${r.penetrationMm.toFixed(1)} mm)`
    )
  for (const c of stale) console.log(`  STALE ${c.clip} passes but is held back`)
  for (const c of unknown) console.log(`  UNKNOWN held-back clip ${c}`)
  console.log(`  report ${out}\n  contact sheet ${sheet}`)
  if (unlisted.length) process.exit(1)
}

if (require.main === module) main()
