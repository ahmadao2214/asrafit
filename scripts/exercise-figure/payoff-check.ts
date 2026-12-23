/**
 * Measures the Step 6 finishes on what the player draws, not on the motion files: planted feet,
 * contact, grip, arms and size. Plays the whole opening and a tap on Sharpen, at 60 frames a second, for
 * both athletes. The pass marks are in docs/signature-moves/SPEC.md, and the arms' in
 * docs/STEP6_SPORT_PAYOFF_DELTA.md.
 *
 *   bun scripts/exercise-figure/payoff-check.ts [sport ...] [--plants]
 *
 * It runs on the CPU in a few seconds. It exits with 1 when a finish misses a mark.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { BONE_ENV, BONE_PROP, BONE_PROP2 } from '../../lib/exerciseFigure/chalk/apparatus'
import { meshesForClip, swappedMeshes } from '../../lib/exerciseFigure/chalk/meshes'
import {
  PAYOFF_TIMES,
  createPayoffSequencePlayer,
  payoffClips,
} from '../../lib/exerciseFigure/chalk/payoffSequence'
import {
  BONE_FLOATS,
  REST,
  add,
  apply,
  cross,
  dot,
  len,
  mul,
  sub,
  unit,
} from '../../lib/exerciseFigure/chalk/pose'
import { SCENE_HAIR } from '../../lib/exerciseFigure/chalk/renderer'
import {
  VERTEX_BYTES,
  VERTEX_FLOATS,
  type MeshBuffers,
} from '../../lib/exerciseFigure/chalk/sculpt'
import { JOINT_NAMES } from '../../lib/exerciseFigure/motion'
import { BALL_RADIUS, VENUE } from '../../lib/exerciseFigure/rig/constants'
import type { Vec3 } from '../../lib/exerciseFigure/types'

declare const Bun: {
  Transpiler: new (options: object) => { transformSync(code: string): string }
}

const FRAME = 1 / 60
/** A foot is planted while its ball is this close to its standing height. */
const PLANTED = 0.015
const MARK = { slide: 1, contact: 1, grip: 1, chest: 0, wing: 0.1, bytes: 15 * 1024 }
/** A raised elbow is a wing when it is folded tighter than this and the hand hangs under it. */
const FOLDED = { degrees: 80, drop: 0.04 }
/** Half the chest's width and depth. The arm's centre line stays outside it. */
const CHEST = { wide: 0.15, deep: 0.11, forward: 0.01 }
/** When a finish starts to take over from the opening moves. */
const JOIN = 2.3
/** The fade into a tapped phase, which mark 1 does not judge. */
const FADE = 0.3

type Striker = 'boot' | 'hand' | 'hands' | 'gear' | 'disc' | 'leg'
const SPORTS: Record<
  string,
  {
    category: number
    strike?: string
    by?: Striker
    radius?: number
    hands?: 'r' | 'lr'
    /** It is in the hand only from the strike on. */
    caught?: boolean
    /** Each hand holds its own piece. */
    pair?: boolean
    /** When both arms are closed round the dummy, on the opening's clock. */
    holds?: { from: number; to: number }
  }
> = {
  basketball: { category: 2 },
  soccer: { category: 1, strike: 'strike', by: 'boot', radius: BALL_RADIUS.soccer_ball },
  volleyball: { category: 2, strike: 'spike', by: 'hand', radius: BALL_RADIUS.volleyball },
  pickleball: {
    category: 3,
    strike: 'drop',
    by: 'gear',
    radius: BALL_RADIUS.pickleball,
    hands: 'r',
  },
  football: { category: 4, strike: 'catch', by: 'hands' },
  weightlifting: { category: 4, hands: 'lr' },
  'general-fitness': { category: 2 },
  'track-sprints-jumps': { category: 2 },
  'track-distance': { category: 1 },
  'cross-country': { category: 1 },
  'martial-arts': { category: 4, strike: 'kick', by: 'leg' },
  wrestling: { category: 4, holds: { from: 3.22, to: 3.42 } },
  gymnastics: { category: 2 },
  cheerleading: { category: 2, hands: 'lr', pair: true },
  diving: { category: 2 },
  swimming: { category: 4 },
  rugby: { category: 1, hands: 'lr' },
  'ultimate-frisbee': { category: 1, strike: 'catch', by: 'disc', hands: 'r', caught: true },
  tennis: {
    category: 3,
    strike: 'winner',
    by: 'gear',
    radius: BALL_RADIUS.tennis_ball,
    hands: 'r',
  },
  baseball: { category: 3, strike: 'homer', by: 'gear', radius: BALL_RADIUS.baseball, hands: 'lr' },
  softball: { category: 3, strike: 'homer', by: 'gear', radius: BALL_RADIUS.softball, hands: 'lr' },
  badminton: { category: 3, strike: 'smash', by: 'gear', radius: 0.024, hands: 'r' },
  'ice-hockey': {
    category: 4,
    strike: 'slapshot',
    by: 'gear',
    radius: BALL_RADIUS.puck,
    hands: 'lr',
  },
  'field-hockey': {
    category: 1,
    strike: 'shot',
    by: 'gear',
    radius: BALL_RADIUS.field_hockey_ball,
    hands: 'lr',
  },
  cricket: {
    category: 3,
    strike: 'stroke',
    by: 'gear',
    radius: BALL_RADIUS.cricket_ball,
    hands: 'lr',
  },
  lacrosse: {
    category: 1,
    strike: 'outside',
    by: 'gear',
    radius: BALL_RADIUS.lacrosse_ball,
    hands: 'lr',
  },
  golf: { category: 3, strike: 'launch', by: 'gear', radius: BALL_RADIUS.golf_ball, hands: 'lr' },
}

const bone = (name: string) => JOINT_NAMES.indexOf(name as (typeof JOINT_NAMES)[number])
/** Where the drawn skeleton has a joint. */
const joint = (block: Float32Array, name: string): Vec3 =>
  apply(block, bone(name), REST[name as keyof typeof REST])
/** The held piece and the ball, as three columns and a place, or null when not drawn. */
function gearAt(block: Float32Array, slot: number) {
  const o = BONE_FLOATS + 12 + (slot - BONE_PROP) * 16
  const col = (k: number): Vec3 => [block[o + k * 4], block[o + k * 4 + 1], block[o + k * 4 + 2]]
  return len(col(0)) > 0.99 ? { axes: [col(0), col(1), col(2)], at: col(3) } : null
}

interface Skin {
  mesh: MeshBuffers
  bytes: Uint8Array
}
const skinOf = (mesh: MeshBuffers): Skin => ({
  mesh,
  bytes: new Uint8Array(mesh.v.buffer, mesh.v.byteOffset, mesh.v.byteLength),
})

/** One vertex as the shader places it: two bones, and the shoe's sole bending at the toes. */
function place({ mesh, bytes }: Skin, k: number, block: Float32Array): Vec3 {
  const o = k * VERTEX_FLOATS
  const p: Vec3 = [mesh.v[o], mesh.v[o + 1], mesh.v[o + 2]]
  const [a, b, w] = bytes.subarray(k * VERTEX_BYTES + 32, k * VERTEX_BYTES + 35)
  const by = (j: number, q: Vec3) => {
    if (j < BONE_PROP) return apply(block, j, q)
    const g = gearAt(block, j)
    if (!g) return [NaN, NaN, NaN] as Vec3
    return add(g.at, add(mul(g.axes[0], q[0]), add(mul(g.axes[1], q[1]), mul(g.axes[2], q[2]))))
  }
  const u = w / 255
  const out = add(mul(by(a, p), 1 - u), mul(by(b, p), u))
  const t = -p[1] - 0.15
  if (a >= BONE_PROP || mesh.v[o + 3] <= 2.5 || t <= 0) return out
  const axis = (i: number): Vec3 => [
    block[a * 16 + i],
    block[a * 16 + i + 1],
    block[a * 16 + i + 2],
  ]
  const up = axis(8)
  const fwd = mul(axis(4), -1)
  const sole = apply(block, a, [p[0], -0.15, -0.9605])
  const ease = Math.max(0, Math.min(1, (sole[2] - 0.02) / 0.05))
  const bend =
    Math.max(0, Math.min(1.35, Math.atan2(-fwd[2], up[2]))) * (1 - ease * ease * (3 - 2 * ease))
  const h = p[2] + 0.9605
  return add(
    sole,
    add(
      mul(fwd, Math.cos(bend) * t - Math.sin(bend) * h),
      mul(up, Math.sin(bend) * t + Math.cos(bend) * h)
    )
  )
}

/** Distance from `p` to a triangle. */
function toTriangle(p: Vec3, a: Vec3, b: Vec3, c: Vec3): number {
  const n = cross(sub(b, a), sub(c, a))
  const area = dot(n, n)
  if (area > 1e-16) {
    const inside = [
      [a, b],
      [b, c],
      [c, a],
    ].every(([s, e]) => dot(cross(sub(e, s), sub(p, s)), n) >= 0)
    if (inside) return Math.abs(dot(sub(p, a), n)) / Math.sqrt(area)
  }
  const edge = (s: Vec3, e: Vec3) => {
    const d = sub(e, s)
    const u = Math.max(0, Math.min(1, dot(sub(p, s), d) / Math.max(1e-12, dot(d, d))))
    return len(sub(p, add(s, mul(d, u))))
  }
  return Math.min(edge(a, b), edge(b, c), edge(c, a))
}

/** The triangles that strike the ball. */
function strikers(skin: Skin, by: Striker): number[] {
  const wanted = (k: number) => {
    const [a, , , part] = skin.bytes.subarray(k * VERTEX_BYTES + 32, k * VERTEX_BYTES + 36)
    if (by === 'gear') return a === BONE_PROP
    const name = JOINT_NAMES[a] ?? ''
    if (by === 'leg') return /^(calf|foot|ball)_r$/.test(name)
    if (by === 'boot') return skin.mesh.v[k * VERTEX_FLOATS + 3] > 2.5 && name.endsWith('_r')
    return (part === 1 || part === 2) && (by === 'hands' || name.endsWith('_r'))
  }
  const out: number[] = []
  const { i } = skin.mesh
  for (let t = 0; t < i.length; t += 3) if (wanted(i[t])) out.push(i[t], i[t + 1], i[t + 2])
  return out
}

/** Centimetres between the ball's surface and what strikes it. Negative: it cuts in. */
function gap(skin: Skin, tris: number[], block: Float32Array, by: Striker, radius: number): number {
  const ball = gearAt(block, by === 'gear' ? BONE_PROP2 : BONE_PROP)
  if (!ball) return NaN
  const at = new Map<number, Vec3>()
  const v = (k: number) => at.get(k) ?? (at.set(k, place(skin, k, block)), at.get(k)!)
  let best = Infinity
  for (let t = 0; t < tris.length; t += 3)
    best = Math.min(best, toTriangle(ball.at, v(tris[t]), v(tris[t + 1]), v(tris[t + 2])))
  return 100 * (best - radius)
}

/** The gap between each hand and a football, which is not round. */
function catchGap(skin: Skin, tris: number[], block: Float32Array): number {
  const ball = gearAt(block, BONE_PROP)
  if (!ball) return NaN
  const L = 0.143
  const best = { l: Infinity, r: Infinity }
  for (const k of new Set(tris)) {
    const side = JOINT_NAMES[skin.bytes[k * VERTEX_BYTES + 32]].endsWith('_l') ? 'l' : 'r'
    const d = sub(place(skin, k, block), ball.at)
    const z = dot(d, ball.axes[2])
    const u = Math.max(-1, Math.min(1, z / L))
    const r = 0.086 * (1 - u * u) ** 0.78
    const out = Math.hypot(Math.sqrt(Math.max(0, dot(d, d) - z * z)) - r, z - u * L)
    const inside = Math.sqrt(Math.max(0, dot(d, d) - z * z)) < r
    best[side] = Math.min(best[side], inside ? -out : out)
  }
  return 100 * Math.max(best.l, best.r)
}

/** Centimetres between the face of the board and the kicking leg. Negative: the leg is in the board. */
function boardGap(skin: Skin, tris: number[], block: Float32Array): number {
  const { board, half } = VENUE.dojo_mat
  let near = Infinity
  for (const k of new Set(tris)) {
    const [x, y, z] = place(skin, k, block)
    if (Math.abs(y - board[1]) < half[1] && Math.abs(z - board[2]) < half[2])
      near = Math.min(near, board[0] - half[0] - x)
  }
  return 100 * near
}

/** The dummy's thighs, as `apparatus.ts` draws them: height, how far out, half width and half depth. */
const THIGHS = [
  [0.35, 0.09, 0.056, 0.06],
  [0.6, 0.075, 0.068, 0.072],
]
/**
 * How the arms hold the dummy: centimetres from the further hand to its thighs, and how deep the
 * deepest hand or forearm goes in.
 */
function hold(skin: Skin, block: Float32Array): { gap: number; deep: number } {
  const dummy = gearAt(block, BONE_PROP)
  if (!dummy) return { gap: NaN, deep: NaN }
  const near = { l: Infinity, r: Infinity }
  let deep = 0
  for (let k = 0; k < skin.mesh.v.length / VERTEX_FLOATS; k++) {
    const name = JOINT_NAMES[skin.bytes[k * VERTEX_BYTES + 32]] ?? ''
    if (!/^(lowerarm|hand|thumb|index|middle|ring|pinky)/.test(name)) continue
    const d = sub(place(skin, k, block), dummy.at)
    const [x, y, z] = dummy.axes.map((a) => dot(d, a))
    const u = (z - THIGHS[0][0]) / (THIGHS[1][0] - THIGHS[0][0])
    if (u < 0 || u > 1) continue
    const [, out, w, h] = THIGHS[0].map((v, i) => v + (THIGHS[1][i] - v) * u)
    for (const s of [1, -1]) {
      const [a, b] = [x - s * out, y]
      const r = Math.hypot(a / w, b / h)
      const cm = 100 * Math.hypot(a, b) * (1 - 1 / r)
      deep = Math.max(deep, -cm)
      const side = name.endsWith('_l') ? 'l' : 'r'
      if (!name.startsWith('lowerarm')) near[side] = Math.min(near[side], cm)
    }
  }
  return { gap: Math.max(near.l, near.r), deep }
}

/** A disc cut through its middle: how far out, how high. Hollow underneath, as `apparatus.ts` draws it. */
const DISC = [
  [0, 0.007],
  [0.1274, 0.004],
  [0.1302, -0.014],
  [0.1349, -0.014],
  [0.137, -0.007],
  [0.1343, 0.002],
  [0.1206, 0.009],
  [0.0986, 0.0115],
  [0.0712, 0.012],
  [0, 0.012],
]
/** Centimetres between the disc and the thumb or the fingers, whichever is worse: it takes both to hold it. */
function discGap(skin: Skin, tris: number[], block: Float32Array): number {
  const disc = gearAt(block, BONE_PROP)
  if (!disc) return NaN
  const best = { thumb: Infinity, fingers: Infinity }
  for (const k of new Set(tris)) {
    const name = JOINT_NAMES[skin.bytes[k * VERTEX_BYTES + 32]]
    if (/^(hand|lowerarm)/.test(name)) continue
    const part = name.startsWith('thumb') ? 'thumb' : 'fingers'
    const d = sub(place(skin, k, block), disc.at)
    const z = dot(d, disc.axes[2])
    const r = Math.sqrt(Math.max(0, dot(d, d) - z * z))
    let near = Infinity
    let inside = false
    DISC.forEach(([r0, z0], i) => {
      const [r1, z1] = DISC[(i + 1) % DISC.length]
      const [dr, dz] = [r1 - r0, z1 - z0]
      const u = Math.max(0, Math.min(1, ((r - r0) * dr + (z - z0) * dz) / (dr * dr + dz * dz)))
      // The axis is no surface.
      if (r0 || r1) near = Math.min(near, Math.hypot(r - r0 - u * dr, z - z0 - u * dz))
      if (z0 > z !== z1 > z && r < r0 + (dr * (z - z0)) / dz) inside = !inside
    })
    best[part] = Math.min(best[part], inside ? -near : near)
  }
  return 100 * (Math.abs(best.thumb) > Math.abs(best.fingers) ? best.thumb : best.fingers)
}

/**
 * Centimetres from the chest to the middle of the elbow or forearm, whichever is nearer. Negative:
 * it is inside. Infinity: above or below the chest.
 */
export function armRoom(block: Float32Array, side: 'l' | 'r'): number {
  const low = joint(block, 'spine_02')
  const spine = sub(joint(block, 'spine_05'), low)
  const up = unit(spine)
  const over = sub(joint(block, 'upperarm_l'), joint(block, 'upperarm_r'))
  const across = unit(sub(over, mul(up, dot(over, up))))
  const back = cross(up, across)
  const elbow = joint(block, `lowerarm_${side}`)
  const fore = sub(joint(block, `hand_${side}`), elbow)
  const room = [0, 0.3, 0.5, 0.7].map((u) => {
    const d = sub(add(elbow, mul(fore, u)), low)
    const height = dot(d, up)
    if (height < -0.02 || height > len(spine)) return Infinity
    const [x, y] = [dot(d, across), dot(d, back) + CHEST.forward]
    const r = Math.hypot(x / CHEST.wide, y / CHEST.deep)
    return (100 * (r - 1) * Math.hypot(x, y)) / r
  })
  return Math.min(...room)
}

/** An elbow at or above the shoulder, folded tight, with the forearm hanging back down. */
export function isWing(block: Float32Array, side: 'l' | 'r'): boolean {
  const shoulder = joint(block, `upperarm_${side}`)
  const elbow = joint(block, `lowerarm_${side}`)
  const hand = joint(block, `hand_${side}`)
  const angle = Math.acos(dot(unit(sub(shoulder, elbow)), unit(sub(hand, elbow))))
  return (
    elbow[2] >= shoulder[2] &&
    elbow[2] - hand[2] >= FOLDED.drop &&
    angle < (FOLDED.degrees * Math.PI) / 180
  )
}

interface Seen {
  t: number
  feet: Record<'l' | 'r', Vec3>
  /** Faded out: a run has left the picture, and the base has yet to come in. */
  gone: boolean
  /** The floor ends at y 0, over water. */
  open: boolean
}

interface Plant {
  foot: string
  from: number
  to: number
  cm: number
}

/** The largest move of each planted foot, over each stretch on the floor. */
function plants(blocks: Seen[], standing: number): Plant[] {
  const out: Plant[] = []
  for (const side of ['l', 'r'] as const) {
    let run: { t: number; p: Vec3 }[] = []
    const close = () => {
      let cm = 0
      for (const a of run)
        for (const b of run) cm = Math.max(cm, 100 * Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]))
      if (run.length > 1) out.push({ foot: side, from: run[0].t, to: run[run.length - 1].t, cm })
      run = []
    }
    for (const { t, feet, gone, open } of blocks) {
      const over = open && feet[side][1] < 0
      if (feet[side][2] - standing < PLANTED && !gone && !over) run.push({ t, p: feet[side] })
      else close()
    }
    close()
  }
  return out.sort((a, b) => a.from - b.from)
}

const source = (path: string) =>
  readFileSync(new URL(`../../lib/exerciseFigure/${path}`, import.meta.url), 'utf8').split('\n')
const apparatus = source('chalk/apparatus.ts')
const player = source('chalk/payoffSequence.ts')
const constants = source('rig/constants.ts')
const minified = (code: string) =>
  new Bun.Transpiler({ loader: 'ts', minifyWhitespace: true }).transformSync(code).length

/** Functions and lists that only one piece uses, where it is drawn and where it is moved. */
const OWN: Record<string, readonly string[]> = {
  ice_rink: ['skate'],
  grass_course: ['TUFTS'],
  dojo_mat: ['boardStand', 'swung', 'boardHalf'],
  wrestling_mat: ['DUMMY', 'grapplingDummy'],
  dive_platform: ['splash'],
  swim_block: ['splash'],
}

/**
 * Minified bytes of what draws only this piece: its case, what is its own above, and its place in
 * VENUE. Shared helpers, like the net's, are not counted.
 */
export function gearCode(kind: string): number {
  const from = apparatus.findIndex((line) => line.startsWith(`    case '${kind}'`))
  if (from < 0) return 0
  let body = from
  while (/^ {4}case '.*':$/.test(apparatus[body]) && /^ {4}case '/.test(apparatus[body + 1])) body++
  let to = body + 1
  while (!/^ {4}(case '|default:)/.test(apparatus[to]) && !/^ {2}\}/.test(apparatus[to])) to++
  let bytes = minified(
    `function f(m,bone,kind){switch(kind){${apparatus.slice(from, to).join('\n')}}}`
  )
  for (const name of OWN[kind] ?? [])
    for (const file of [apparatus, player]) {
      const start = file.findIndex((line) => /^(function|const) (\w+)/.exec(line)?.[2] === name)
      if (start < 0) continue
      const end = file.findIndex((line, k) => k > start && /^[}\]]/.test(line))
      bytes += minified(`export ${file.slice(start, end + 1).join('\n')}`)
    }
  const at = constants.findIndex((line) => line.startsWith(`  ${kind}: {`))
  if (at >= 0) {
    let end = at
    while (!/^ {2}(\S.*)?\},$/.test(constants[end])) end++
    bytes += minified(`f({${constants.slice(at, end + 1).join('\n')}})`)
  }
  return bytes
}

const round = (v: number) => Math.round(v * 100) / 100

/** Measures one sport: which marks it misses, and what was measured. The unit tests run it too. */
export function measure(sport: string, verbose = false): { wrong: string[]; said: string[] } {
  const spec = SPORTS[sport]
  const wrong: string[] = []
  const said: string[] = []
  for (const athlete of ['standard', 'female'] as const) {
    for (const way of ['opening', 'tap'] as const) {
      const make = () => {
        const player = createPayoffSequencePlayer({ sport, categoryId: spec.category, athlete })
        let t = 0
        if (way === 'tap') {
          // The opening is over by now, so it can go by in the longest steps the player takes.
          for (; t < 6; t += 0.1) player.packed(t)
          player.selectPhase('sharpen')
        }
        return { player, t }
      }
      const { player, t: start } = make()
      const [body] = meshesForClip(player.consts, athlete)
      const skin = skinOf(
        spec.by !== 'gear'
          ? body
          : player.consts.opens
            ? swappedMeshes(player.consts).own
            : meshesForClip(player.consts, athlete)[1]
      )
      const frames: Seen[] = []
      const grips: Record<string, { z: number[]; r: number[] }> = {}
      const arms = { l: { room: Infinity, at: 0 }, r: { room: Infinity, at: 0 } }
      const wing = { l: 0, r: 0 }
      let longest = { side: '-', frames: 0, at: 0 }
      const held = { gap: -Infinity, deep: 0 }
      let struck = NaN
      let landed = Infinity
      for (let k = 0; k * FRAME < 6; k++) {
        const t = k * FRAME
        const block = player.packed(start + t)
        frames.push({
          t,
          feet: { l: joint(block, 'ball_l'), r: joint(block, 'ball_r') },
          gone: block[BONE_FLOATS + SCENE_HAIR + 2] > 0.9,
          open: block[BONE_FLOATS + 64] === 3,
        })
        const { beat } = player.getPhaseInfo()
        if (Number.isNaN(struck) && beat === spec.strike) struck = t
        if (beat === 'land' && t > 0.5 && landed === Infinity) landed = t
        if (way === 'opening' && t >= PAYOFF_TIMES.sharpen + FADE && t < landed)
          for (const s of ['l', 'r'] as const) {
            const room = armRoom(block, s)
            if (room < arms[s].room) arms[s] = { room, at: t }
            wing[s] = isWing(block, s) ? wing[s] + 1 : 0
            if (wing[s] > longest.frames) longest = { side: s, frames: wing[s], at: t }
          }
        if (spec.holds && way === 'opening' && t >= spec.holds.from && t <= spec.holds.to) {
          const { gap, deep } = hold(skin, block)
          held.gap = Math.max(held.gap, gap)
          held.deep = Math.max(held.deep, deep)
        }
        const gone = block[BONE_FLOATS + SCENE_HAIR + 2] > 0.9
        const holding = spec.caught
          ? t > struck && !gone
          : way === 'opening'
            ? t > PAYOFF_TIMES.sharpen + 0.3
            : t > FADE
        if (spec.hands && t < landed && holding)
          for (const s of spec.hands) {
            const slot =
              sport === 'weightlifting' ? BONE_ENV : spec.pair && s === 'l' ? BONE_PROP2 : BONE_PROP
            const held = gearAt(block, slot)
            if (!held) continue
            // The left hand lets go of a bat in the follow-through.
            if (s === 'l' && spec.by && t > struck + 0.35) continue
            // The middle of the palm, in the handle's own frame: along it, and out from it.
            const palm = mul(add(joint(block, `hand_${s}`), joint(block, `middle_01_${s}`)), 0.5)
            const d = sub(palm, held.at)
            const [x, y, z] = held.axes.map((a) => dot(d, a))
            const g = (grips[s] ??= { z: [], r: [] })
            const bar = sport === 'weightlifting'
            g.z.push(bar ? x : z)
            g.r.push(bar ? Math.hypot(y, z - 0.20195) : Math.hypot(x, y))
          }
      }
      // The finish and both its joins are judged. The opening moves and the stance the athlete
      // comes to rest in are only reported: the jump squat slides 1.5 cm, and the high knees 1.4.
      const from = way === 'tap' ? FADE : JOIN
      const { l, r } = frames[frames.length - 1].feet
      const standing = Math.min(l[2], r[2])
      const all = plants(
        frames.filter((f) => f.t >= from && f.t <= landed + 0.4),
        standing
      )
      const none: Plant = { foot: '-', from: 0, to: 0, cm: 0 }
      const most = (list: Plant[]) => list.reduce((a, b) => (b.cm > a.cm ? b : a), none)
      const worst = most(all)
      const rest = [
        most(
          plants(
            frames.filter((f) => f.t < from && way === 'opening'),
            standing
          )
        ),
        most(
          plants(
            frames.filter((f) => f.t > landed + 0.4),
            standing
          )
        ),
      ]
      const label = `${athlete === 'female' ? 'her' : 'him'} ${way}`
      said.push(
        `  ${label}: slide ${round(worst.cm)} cm (${worst.foot}, ${round(worst.from)}-${round(worst.to)} s), opening moves ${way === 'opening' ? round(rest[0].cm) : 'not measured'}, at rest ${round(rest[1].cm)}`
      )
      if (verbose)
        for (const p of all)
          if (p.cm > 0.3)
            said.push(`    ${label} ${p.foot} ${round(p.from)}-${round(p.to)} s: ${round(p.cm)}`)
      if (worst.cm > MARK.slide) wrong.push(`slide ${label}`)
      if (way === 'opening') {
        for (const s of ['l', 'r'] as const) {
          const { room, at } = arms[s]
          if (room < Infinity)
            said.push(`    arm ${s}: ${round(room)} cm off the chest at ${round(at)} s`)
          if (room < MARK.chest) wrong.push(`arm ${s} in the chest ${label}`)
        }
        const seconds = longest.frames * FRAME
        if (seconds)
          said.push(
            `    raised elbow ${longest.side} folded for ${round(seconds)} s, up to ${round(longest.at)} s`
          )
        if (seconds > MARK.wing) wrong.push(`raised elbow ${longest.side} ${label}`)
      }
      if (spec.holds && way === 'opening') {
        said.push(`    hold: ${round(held.gap)} cm off the dummy, ${round(held.deep)} cm into it`)
        if (!(held.gap <= MARK.contact && held.deep <= MARK.contact)) wrong.push(`hold ${label}`)
      }
      for (const [s, g] of Object.entries(grips)) {
        const range = (v: number[]) => 100 * (Math.max(...v) - Math.min(...v))
        const drift = Math.max(range(g.z), range(g.r))
        said.push(`    grip ${s}: ${round(range(g.z))} cm along, ${round(range(g.r))} cm off`)
        if (drift > MARK.grip) wrong.push(`grip ${s} ${label}`)
      }
      if (spec.hands && Object.keys(grips).length < spec.hands.length)
        wrong.push(`no grip ${label}`)
      if (spec.by) {
        // Step finely up to the moment of contact, which falls between two drawn frames.
        const fine = make()
        let t = 0
        const block = () => fine.player.packed(fine.t + t)
        while (t < struck - 0.05) {
          block()
          t += FRAME
        }
        let at = block()
        while (fine.player.getPhaseInfo().beat !== spec.strike) {
          t += 1 / 960
          at = block()
        }
        const tris = strikers(skin, spec.by)
        const cm =
          spec.by === 'hands'
            ? catchGap(skin, tris, at)
            : spec.by === 'disc'
              ? discGap(skin, tris, at)
              : spec.by === 'leg'
                ? boardGap(skin, tris, at)
                : gap(skin, tris, at, spec.by, spec.radius!)
        said.push(`    contact at ${round(t)} s: gap ${round(cm)} cm`)
        if (!(Math.abs(cm) <= MARK.contact)) wrong.push(`contact ${label}`)
      }
    }
  }
  const player = createPayoffSequencePlayer({ sport, categoryId: spec.category })
  const own = payoffClips(player.chain)[2]
  if (sport !== 'general-fitness') {
    const file = fileURLToPath(
      new URL(`../../assets/exercise-figure/${own}.wfm.ts`, import.meta.url)
    )
    const text = readFileSync(file, 'utf8')
    const { prop, prop2, env } = player.consts
    const gear = [prop, prop2, env].reduce((sum, kind) => sum + (kind ? gearCode(kind) : 0), 0)
    said.push(`  motion ${text.length} + gear ${gear} = ${text.length + gear} bytes`)
    if (text.length + gear > MARK.bytes) wrong.push('size')
  }
  return { wrong, said }
}

/** Every sport with a finish of its own. */
export const CHECKED = Object.keys(SPORTS)

if ((import.meta as { main?: boolean }).main) {
  const args = process.argv.slice(2)
  const verbose = args.includes('--plants')
  const asked = args.filter((a) => !a.startsWith('--'))
  let failed = 0
  for (const sport of asked.length ? asked : CHECKED) {
    const { wrong, said } = measure(sport, verbose)
    // Basketball's dunk came with #448 and is measured for comparison. It slides 2 cm.
    const verdict = !wrong.length ? 'PASS' : sport === 'basketball' ? 'NOTE' : 'MISS'
    console.log(`${verdict} ${sport}${wrong.length ? `: ${wrong.join(', ')}` : ''}`)
    console.log(said.join('\n'))
    if (verdict === 'MISS') failed++
  }
  process.exit(failed ? 1 : 0)
}
