import { MOTION_BASE64 } from '../../assets/exercise-figure'
import type { Athlete } from '../exerciseFigure/athlete'
import { anchorPoint, leavesFist, linkMatrix } from '../exerciseFigure/chalk/crank'
import { meshesForClip } from '../exerciseFigure/chalk/meshes'
import { createChalkPlayer } from '../exerciseFigure/chalk/player'
import { add, len, mix, mul, sub, unit } from '../exerciseFigure/chalk/pose'
import { BONE_FLOATS, SCENE_CRANK, SCENE_TAIL } from '../exerciseFigure/chalk/renderer'
import { VERTEX_BYTES, VERTEX_FLOATS, type MeshBuffers } from '../exerciseFigure/chalk/sculpt'
import { TAIL_BONE } from '../exerciseFigure/chalk/tail'
import {
  base64ToBytes,
  createFrameInputs,
  decodeMotion,
  JOINT_NAMES,
  sampleMotion,
} from '../exerciseFigure/motion'
import {
  BAND,
  BARBELL_CENTRE,
  CABLE_ROPE,
  CABLE_STATION,
  D_HANDLE,
  DUMBBELL_CENTRE,
  PULL_BAR,
  ROW_HANDLE,
  ANKLE_BAR,
  TAUT_BAND,
  WEIGHT_PLATE,
} from '../exerciseFigure/rig/constants'
import type { ClipConsts, FrameInputs, Vec3 } from '../exerciseFigure/types'

// The cable, band and free-weight demos (#560), measured from the shipped bytes. They used to hold a
// kettlebell, a loaded barbell, a medicine ball or nothing at all.
//
// Metres, z up. The athlete faces -y and their left is +x.

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const degrees = (a: Vec3, b: Vec3) =>
  (Math.acos(Math.min(1, Math.max(-1, dot(unit(a), unit(b))))) * 180) / Math.PI
const column = (m: number[][], c: number): Vec3 => [m[0][c], m[1][c], m[2][c]]
const at = (m: number[][], [x, y, z]: Vec3): Vec3 =>
  add(column(m, 3), add(mul(column(m, 0), x), add(mul(column(m, 1), y), mul(column(m, 2), z))))

const GEAR = {
  low_high_woodchop: { prop: 'rope', env: 'cable_station' },
  cable_woodchop: { prop: 'rope', env: 'cable_station' },
  band_woodchop: { prop: 'band', env: 'band_post' },
  adapt_face_pull: { prop: 'rope', prop2: 'rope', env: 'cable_station' },
  adapt_band_row: { prop: 'band', prop2: 'band', env: 'band_post' },
  adapt_cable_row: { prop: 'row_handle', env: 'cable_station' },
  adapt_single_arm_cable_row: { prop: 'd_handle', env: 'cable_station' },
  adapt_straight_arm_pulldown: { prop: 'pull_bar', env: 'cable_station' },
} as const
type Clip = keyof typeof GEAR
const CLIPS = Object.keys(GEAR) as Clip[]
const CHOPS = CLIPS.filter((clip) => clip.endsWith('woodchop'))

/** Gear that hangs from the athlete, that they carry, or that they stretch themselves. */
const WORN = {
  weighted_pull_up: { prop: 'dumbbell', env: 'highbar' },
  assisted_pull_up: { prop: 'knee_band', env: 'highbar' },
  band_assisted_nordic_curl: { prop: 'chest_band', env: 'highbar' },
  bird_dog_band: { prop: 'foot_band', prop2: 'foot_band' },
  shoulder_pass_through: { prop: 'taut_band' },
  kroc_row: { prop: 'dumbbell' },
  overhead_plate_carry: { prop: 'weight_plate' },
} as const
type WornClip = keyof typeof WORN
const WORN_CLIPS = Object.keys(WORN) as WornClip[]
const HUNG = WORN_CLIPS.filter((clip) => clip !== 'shoulder_pass_through')

const motions = Object.fromEntries(
  [...CLIPS, ...WORN_CLIPS].map((clip) => {
    const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]))
    // One loop, and its first pose again.
    const frames = Array.from({ length: motion.loopFrames + 1 }, (_, i) =>
      structuredClone(sampleMotion(motion, i / motion.consts.fps, createFrameInputs(motion)))
    )
    return [clip, { consts: motion.consts, frames }]
  })
) as Record<Clip | WornClip, { consts: ClipConsts; frames: FrameInputs[] }>

interface Rod {
  a: Vec3
  b: Vec3
  r: number
}
/** What each working hand holds: the middle of its grip and the way the grip runs. */
function grips(clip: Clip, f: FrameInputs): Partial<Record<'l' | 'r', { a: Vec3; along: Vec3 }>> {
  const M = f.propM!
  const [x, z] = [column(M, 0), column(M, 2)]
  if (f.prop2M)
    return {
      l: { a: column(M, 3), along: x },
      r: { a: column(f.prop2M, 3), along: column(f.prop2M, 0) },
    }
  if (clip === 'adapt_cable_row') {
    const { gripX } = ROW_HANDLE
    return { l: { a: at(M, [gripX, 0, 0]), along: z }, r: { a: at(M, [-gripX, 0, 0]), along: z } }
  }
  if (clip === 'adapt_single_arm_cable_row') return { r: { a: column(M, 3), along: x } }
  // Both fists on one line: anywhere along it.
  return { l: { a: column(M, 3), along: x }, r: { a: column(M, 3), along: x } }
}

/** The gear that must stay clear of the body: every line, and whatever the hands hold. */
function solids({ prop, ...c }: ClipConsts, f: FrameInputs): Rod[] {
  const M = f.propM!
  const anchor = anchorPoint({ prop, ...c } as ClipConsts)!
  const cable = CABLE_STATION.cableR
  if (prop === 'rope' || prop === 'band') {
    const ring = column(linkMatrix(f, { prop, ...c } as ClipConsts)!, 3)
    const ends = f.prop2M ? [M, f.prop2M] : [M]
    const past = f.prop2M ? CABLE_ROPE.grip : CABLE_ROPE.stacked
    const r = prop === 'rope' ? CABLE_ROPE.r : BAND.wide
    return [
      // A band is looped round its post: no cable.
      ...(prop === 'rope' ? [{ a: ring, b: anchor, r: cable }] : []),
      ...ends.flatMap((m) => [
        { a: ring, b: leavesFist(m, !f.prop2M), r },
        { a: at(m, [past, 0, 0]), b: at(m, [past + (f.prop2M ? 0.015 : 0.03), 0, 0]), r },
      ]),
    ]
  }
  if (prop === 'd_handle')
    return [
      { a: at(M, [0, 0, D_HANDLE.meet]), b: anchor, r: cable },
      ...[-1, 1].map((s) => ({
        a: at(M, [s * D_HANDLE.half, 0, 0]),
        b: at(M, [0, 0, D_HANDLE.meet]),
        r: D_HANDLE.webR,
      })),
    ]
  if (prop === 'row_handle')
    return [
      { a: at(M, [0, -ROW_HANDLE.meet, 0]), b: anchor, r: cable },
      ...[-1, 1].map((t) => ({
        a: at(M, [-ROW_HANDLE.gripX, 0, t * ROW_HANDLE.half]),
        b: at(M, [ROW_HANDLE.gripX, 0, t * ROW_HANDLE.half]),
        r: ROW_HANDLE.r,
      })),
    ]
  return [
    { a: at(M, [0, 0, 0.03]), b: anchor, r: cable },
    { a: at(M, [-PULL_BAR.half, 0, 0]), b: at(M, [PULL_BAR.half, 0, 0]), r: PULL_BAR.r },
  ]
}

/** Where bone `bone` of a packed block takes a point. Bones 55 to 58 are the gear: two props, the
 * station, post or bar, and the ring. Their matrices follow the skeleton's. */
const GEAR_BONES = [12, 28, 44, SCENE_CRANK].map((o) => BONE_FLOATS + o)
function place(block: Float32Array, bone: number, [x, y, z]: Vec3): Vec3 {
  const o = bone < 55 ? bone * 16 : GEAR_BONES[bone - 55]
  return [
    block[o] * x + block[o + 4] * y + block[o + 8] * z + block[o + 12],
    block[o + 1] * x + block[o + 5] * y + block[o + 9] * z + block[o + 13],
    block[o + 2] * x + block[o + 6] * y + block[o + 10] * z + block[o + 14],
  ]
}

/** A mesh's vertices where the block puts them. `keep` picks by bone and part. */
function drawn(
  { v }: MeshBuffers,
  block: Float32Array,
  keep: (bone: number, part: number) => boolean
): { p: Vec3; bone: number; k: number }[] {
  const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
  const out: { p: Vec3; bone: number; k: number }[] = []
  for (let k = 0; k < v.length / VERTEX_FLOATS; k++) {
    const o = k * VERTEX_BYTES + 32
    const [b0, b1, w, part] = [bytes[o], bytes[o + 1], bytes[o + 2] / 255, bytes[o + 3]]
    if (!keep(b0, part)) continue
    const n = k * VERTEX_FLOATS
    const rest: Vec3 = [v[n], v[n + 1], v[n + 2]]
    const p = place(block, b0, rest)
    out.push({ p: w ? mix(p, place(block, b1, rest), w) : p, bone: b0, k })
  }
  return out
}

/** How far out anything is drawn over the loop, -1 to 1 from edge to edge, and how much was seen:
 * the athlete over the loop, and in the first frame each prop and the rack. The props are counted
 * apart because the rack, the ring and the cable's end are there without them. */
function framed(clip: Clip | WornClip, athlete: Athlete) {
  const { consts, frames } = motions[clip]
  const player = createChalkPlayer(clip, MOTION_BASE64[clip], { athlete })
  const seen = { athlete: 0, prop: 0, prop2: 0, rack: 0 }
  let edge = 0
  for (let i = 0; i < frames.length - 1; i += 6) {
    const block = player.packed(i / consts.fps)
    // The shader's own projection.
    const view = (row: number, middle: number, p: Vec3) =>
      (dot([0, 1, 2].map((c) => block[BONE_FLOATS + row + c]) as Vec3, p) -
        block[BONE_FLOATS + middle]) *
      block[BONE_FLOATS + 11]
    for (const mesh of meshesForClip(consts, athlete))
      // Her tail has its own frame check, in ponytail-gate.ts. The station stands still.
      for (const { p, bone } of drawn(mesh, block, (b, part) =>
        b < 55 ? part <= 7 : b !== 57 || i === 0
      )) {
        edge = Math.max(edge, Math.abs(view(0, 3, p)), Math.abs(view(8, 7, p)))
        if (bone < 55) seen.athlete++
        else if (i === 0 && bone < 58) seen[(['prop', 'prop2', 'rack'] as const)[bone - 55]]++
      }
  }
  return { edge, seen }
}

describe.each([...CLIPS, ...WORN_CLIPS])('%s in its picture', (clip) => {
  it.each(['standard', 'female'] as const)(
    'keeps the gear and the %s athlete inside for the whole loop',
    (athlete) => {
      const { consts } = motions[clip]
      const { edge, seen } = framed(clip, athlete)
      expect(seen.prop).toBeGreaterThan(30)
      if (consts.prop2) expect(seen.prop2).toBeGreaterThan(30)
      if (consts.env) expect(seen.rack).toBeGreaterThan(30)
      expect(seen.athlete).toBeGreaterThan(1000)
      expect(edge).toBeLessThan(0.98)
      // And not small in the middle of it. The pass-through keeps the camera it had.
      expect(edge).toBeGreaterThan(clip === 'shoulder_pass_through' ? 0.84 : 0.9)
    }
  )
})

describe.each(CLIPS)('%s', (clip) => {
  const { consts, frames } = motions[clip]

  it('hangs her ponytail behind her head in a held pose', () => {
    for (const phase of [0, 0.2, 0.45, 0.8]) {
      const player = createChalkPlayer(clip, MOTION_BASE64[clip], { athlete: 'female' })
      const block = player.packed(phase * player.period, 0)
      const head = TAIL_BONE * 16
      for (let k = 2; k < 10; k++) {
        const o = BONE_FLOATS + SCENE_TAIL + k * 4
        const off = [0, 1, 2].map((i) => block[o + i] - block[head + 12 + i]) as Vec3
        expect(dot(off, [0, 1, 2].map((i) => block[head + 4 + i]) as Vec3)).toBeGreaterThan(0.08)
      }
    }
  })

  it('uses the gear the exercise is named after', () => {
    expect(consts).toMatchObject(GEAR[clip])
  })

  it('closes each working fist round its grip', () => {
    for (const f of frames)
      for (const [s, { a, along }] of Object.entries(grips(clip, f))) {
        const J = f.joints
        const fist = mix(J['middle_01_' + s], J['thumb_03_' + s], 0.5)
        const off = sub(fist, a)
        expect(len(sub(off, mul(along, dot(off, along))))).toBeLessThan(0.02)
        const across = sub(J['index_01_' + s], J['pinky_01_' + s])
        expect(Math.abs(dot(unit(across), along))).toBeGreaterThan(0.98)
      }
  })

  it('never jerks: the handle turns smoothly and the loop closes', () => {
    for (let i = 1; i < frames.length; i++)
      for (const c of [0, 1, 2]) {
        const turn = degrees(column(frames[i].propM!, c), column(frames[i - 1].propM!, c))
        expect(turn).toBeLessThan(26)
      }
    const [first, last] = [frames[0], frames[frames.length - 1]]
    for (const [name, p] of Object.entries(first.joints))
      expect(len(sub(last.joints[name], p))).toBeLessThan(0.001)
  })

  it('never stretches an arm', () => {
    const long = (J: FrameInputs['joints'], s: string) => [
      len(sub(J['upperarm_' + s], J['lowerarm_' + s])),
      len(sub(J['lowerarm_' + s], J['hand_' + s])),
    ]
    for (const { joints: J } of frames)
      for (const s of ['l', 'r'])
        long(J, s).forEach((l, i) => expect(Math.abs(l - [0.278, 0.273][i])).toBeLessThan(0.003))
  })

  it('bends no wrist or elbow further than a real one', () => {
    for (const { joints: J } of frames)
      for (const s of ['l', 'r']) {
        const forearm = sub(J['hand_' + s], J['lowerarm_' + s])
        expect(degrees(forearm, sub(J['middle_01_' + s], J['hand_' + s]))).toBeLessThan(60)
        const elbow = degrees(sub(J['upperarm_' + s], J['lowerarm_' + s]), forearm)
        expect(elbow).toBeGreaterThan(38)
      }
  })

  it.each(['standard', 'female'] as const)('%s: no line or handle goes through them', (athlete) => {
    const player = createChalkPlayer(clip, MOTION_BASE64[clip], { athlete, tail: false })
    const { v } = meshesForClip(consts, athlete)[0]
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
    let near = Infinity
    for (let i = 0; i < frames.length - 1; i += 2) {
      const bones = player.packed(i / consts.fps)
      const lines = solids(consts, frames[i]).map(({ a, b, r }) => {
        const d = sub(b, a)
        return { a, d, r, long: dot(d, d) }
      })
      for (let k = 0; k < v.length / VERTEX_FLOATS; k++) {
        const o = k * VERTEX_BYTES + 32
        const [b0, b1, w, part] = [bytes[o], bytes[o + 1], bytes[o + 2] / 255, bytes[o + 3]]
        // The hands hold it, and her tail has its own checks.
        if (b0 >= 55 || part === 1 || part === 2 || part > 7) continue
        const n = k * VERTEX_FLOATS
        const rest: Vec3 = [v[n], v[n + 1], v[n + 2]]
        const p = mix(place(bones, b0, rest), place(bones, b1, rest), w)
        for (const { a, d, r, long } of lines) {
          const off = sub(p, a)
          const t = Math.min(1, Math.max(0, dot(off, d) / long))
          near = Math.min(near, len(sub(off, mul(d, t))) - r)
        }
      }
    }
    expect(near).toBeGreaterThan(0.01)
  })
})

describe('the woodchops', () => {
  it('the band is never thinner than a cable, also edge-on', () => {
    expect(Math.min(BAND.wide, BAND.thick)).toBeGreaterThanOrEqual(CABLE_STATION.cableR)
  })

  it.each(CHOPS)('%s: both fists are stacked on one handle, and the arms stay long', (clip) => {
    for (const { joints: J } of motions[clip].frames) {
      const apart = len(sub(J.middle_01_l, J.middle_01_r))
      expect(apart).toBeGreaterThan(0.08)
      expect(apart).toBeLessThan(0.12)
      const reach = ['l', 'r'].map((s) => len(sub(J['hand_' + s], J['upperarm_' + s])))
      expect(Math.max(...reach)).toBeGreaterThan(0.5)
    }
  })

  it.each([
    ['low_high_woodchop', 1],
    ['cable_woodchop', -1],
    ['band_woodchop', -1],
  ] as const)('%s: pulls away from the anchor, across the body, the right way up', (clip, up) => {
    const { consts, frames } = motions[clip]
    const hands = frames.map(({ joints: J }) => mix(J.hand_l, J.hand_r, 0.5))
    const [start, end] = [hands[0], hands[Math.round(frames.length * 0.45)]]
    const anchor = anchorPoint(consts)!
    expect(Math.sign(start[0])).toBe(Math.sign(anchor[0]))
    expect(Math.sign(end[0])).toBe(-Math.sign(anchor[0]))
    expect((end[2] - start[2]) * up).toBeGreaterThan(0.6)
    expect(len(sub(end, anchor)) - len(sub(start, anchor))).toBeGreaterThan(0.4)
  })
})

describe('the pulls', () => {
  it('face pull: the rope splits past the ears and never changes length', () => {
    const { consts, frames } = motions.adapt_face_pull
    for (const f of frames) {
      const ring = column(linkMatrix(f, consts)!, 3)
      const sides = [f.propM!, f.prop2M!].map((m) => len(sub(leavesFist(m, false), ring)))
      expect(Math.abs(sides[0] + sides[1] - 2 * CABLE_ROPE.reach)).toBeLessThan(0.002)
    }
    const { joints: J } = frames[Math.round(frames.length * 0.45)]
    expect(J.hand_l[0] - J.hand_r[0]).toBeGreaterThan(0.35)
  })

  it('straight-arm pulldown: overhand, with straight arms', () => {
    for (const { joints: J } of motions.adapt_straight_arm_pulldown.frames) {
      expect(J.pinky_01_l[0] - J.index_01_l[0]).toBeGreaterThan(0.05)
      expect(J.index_01_r[0] - J.pinky_01_r[0]).toBeGreaterThan(0.05)
      for (const s of ['l', 'r'])
        expect(
          degrees(
            sub(J['upperarm_' + s], J['lowerarm_' + s]),
            sub(J['hand_' + s], J['lowerarm_' + s])
          )
        ).toBeGreaterThan(145)
    }
  })

  it('cable row: sits on the seat', () => {
    const { consts, frames } = motions.adapt_cable_row
    const [, seat, from] = consts.envDims!
    for (const { joints: J } of frames) {
      expect(Math.abs(J.pelvis[1] - (consts.envM![1][3] + from))).toBeLessThan(
        CABLE_STATION.seat.half[1]
      )
      expect(J.pelvis[2]).toBeGreaterThan(seat)
      expect(J.pelvis[2]).toBeLessThan(seat + 0.2)
    }
  })
})

describe.each(WORN_CLIPS)('%s', (clip) => {
  const { consts, frames } = motions[clip]

  it('uses the gear the exercise is named after', () => {
    expect(consts).toMatchObject(WORN[clip])
  })

  it('never jerks, and the loop closes', () => {
    for (let i = 1; i < frames.length; i++)
      for (const [name, p] of Object.entries(frames[i].joints))
        expect({ name, far: len(sub(p, frames[i - 1].joints[name])) > 0.13 }).toEqual({
          name,
          far: false,
        })
    const [first, last] = [frames[0], frames[frames.length - 1]]
    for (const [name, p] of Object.entries(first.joints))
      expect(len(sub(last.joints[name], p))).toBeLessThan(0.001)
  })

  it('never stretches an arm or a leg', () => {
    const bones = [
      ['upperarm', 'lowerarm', 0.278],
      ['lowerarm', 'hand', 0.273],
      ['thigh', 'calf', 0.433],
      ['calf', 'foot', 0.421],
    ] as const
    for (const { joints: J } of frames)
      for (const s of ['l', 'r'])
        for (const [a, b, long] of bones)
          expect(Math.abs(len(sub(J[`${a}_${s}`], J[`${b}_${s}`])) - long)).toBeLessThan(0.004)
  })
})

/**
 * How deep the gear on the athlete sinks into the drawn body, in metres, per loop: points along
 * every edge of its mesh against the nearest skin. `skip` leaves out the skin it is meant to press.
 */
function sinks(clip: WornClip, athlete: Athlete, skip: RegExp): number {
  const { consts, frames } = motions[clip]
  const player = createChalkPlayer(clip, MOTION_BASE64[clip], { athlete, tail: false })
  const [body, gear] = meshesForClip(consts, athlete)
  const inward = { v: body.v.slice(), i: body.i }
  for (let n = 0; n < inward.v.length; n += VERTEX_FLOATS)
    for (const c of [0, 1, 2]) inward.v[n + c] -= inward.v[n + 4 + c] * 0.01
  const skin = (b: number, part: number) => b < 55 && part <= 7 && !skip.test(JOINT_NAMES[b])
  const edges = new Map<number, [number, number]>()
  for (let t = 0; t < gear.i.length; t += 3)
    for (const [a, b] of [
      [gear.i[t], gear.i[t + 1]],
      [gear.i[t + 1], gear.i[t + 2]],
      [gear.i[t + 2], gear.i[t]],
    ])
      edges.set(Math.min(a, b) * 65536 + Math.max(a, b), [a, b])
  let deepest = 0
  const CELL = 0.05
  const cell = (p: Vec3) => p.map((x) => Math.floor(x / CELL))
  // One number for each cell within 25 m: a text key takes most of this file's time.
  const id = (x: number, y: number, z: number) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512
  for (let i = 0; i < frames.length - 1; i += 21) {
    const block = player.packed(i / consts.fps)
    const outside = drawn(body, block, skin)
    const under = drawn(inward, block, skin)
    const near = new Map<number, number[]>()
    outside.forEach(({ p }, k) => {
      const [x, y, z] = cell(p)
      const key = id(x, y, z)
      const list = near.get(key)
      if (list) list.push(k)
      else near.set(key, [k])
    })
    const ends = drawn(gear, block, () => true)
    for (const [a, b] of edges.values()) {
      // The bar and its posts are checked by eye: nothing on them moves.
      if (ends[a].bone === 57 && ends[b].bone === 57) continue
      const steps = Math.max(1, Math.ceil(len(sub(ends[a].p, ends[b].p)) / 0.03))
      for (let q = 0; q <= steps; q++) {
        const p = mix(ends[a].p, ends[b].p, q / steps)
        const [x, y, z] = cell(p)
        let closest = CELL
        let depth = 0
        for (const dx of [-1, 0, 1])
          for (const dy of [-1, 0, 1])
            for (const dz of [-1, 0, 1])
              for (const k of near.get(id(x + dx, y + dy, z + dz)) ?? []) {
                const off = sub(p, outside[k].p)
                const far = len(off)
                if (far >= closest) continue
                closest = far
                depth = dot(off, sub(under[k].p, outside[k].p)) > 0 ? far : 0
              }
        deepest = Math.max(deepest, depth)
      }
    }
  }
  return deepest
}

/** The padded bar lies on the backs of both ankles, so the feet can't come up. */
function anklesHeld({ joints: J }: FrameInputs, padY: number): void {
  for (const s of ['l', 'r']) {
    const { [`calf_${s}`]: knee, [`foot_${s}`]: ankle } = J
    const t = (padY - knee[1]) / (ankle[1] - knee[1])
    expect(t).toBeGreaterThan(0.6)
    expect(t).toBeLessThan(0.8)
    const gap = ANKLE_BAR.z - ANKLE_BAR.r - mix(knee, ankle, t)[2]
    expect(gap).toBeGreaterThan(0.03)
    expect(gap).toBeLessThan(0.06)
    expect(Math.abs(ankle[0])).toBeLessThan(ANKLE_BAR.half - 0.05)
  }
}

/** And the bar is drawn there, past both ankles. */
function barDrawn(clip: string, consts: ClipConsts, padY: number): void {
  const player = createChalkPlayer(clip, MOTION_BASE64[clip])
  const pad = meshesForClip(consts)
    .flatMap((mesh) => drawn(mesh, player.packed(0), (b) => b === 57))
    .map(({ p }) => p)
    .filter((p) => Math.abs(Math.hypot(p[1] - padY, p[2] - ANKLE_BAR.z) - ANKLE_BAR.r) < 0.002)
  expect(pad.length).toBeGreaterThan(30)
  expect(Math.min(...pad.map((p) => p[0]))).toBeLessThan(0.02 - ANKLE_BAR.half)
  expect(Math.max(...pad.map((p) => p[0]))).toBeGreaterThan(ANKLE_BAR.half - 0.02)
}

describe('gear on the athlete', () => {
  // The dumbbell is squeezed between the shoes, and the band is under a hand and in the crease of
  // an ankle. The arms press the chest band to the ribs.
  const PRESSED: Record<string, RegExp> = {
    weighted_pull_up: /^(foot|ball)_/,
    assisted_pull_up: /^$/,
    band_assisted_nordic_curl: /^(upperarm|lowerarm)_/,
    bird_dog_band: /^(calf|foot|ball|hand|lowerarm|thumb_0\d)_l$/,
    // Closed round the handle, and flat on the rim up to the wrists.
    kroc_row: /^(hand|thumb|index|middle|ring|pinky)(_0\d)?_r$/,
    overhead_plate_carry: /^(lowerarm|hand|thumb|index|middle|ring|pinky)(_0\d)?_[lr]$/,
  }
  it.each(HUNG.flatMap((clip) => (['standard', 'female'] as const).map((a) => [clip, a] as const)))(
    '%s: nothing goes through the %s athlete',
    (clip, athlete) => {
      expect(sinks(clip, athlete, PRESSED[clip])).toBeLessThan(0.006)
    }
  )

  it('weighted pull-up: the same rep as the pull-up, with the dumbbell between the feet', () => {
    const plain = decodeMotion(base64ToBytes(MOTION_BASE64.pull_up))
    const { consts, frames } = motions.weighted_pull_up
    const lift = consts.envDims![1] - plain.consts.envDims![1]
    frames.forEach((f, i) => {
      const { joints } = sampleMotion(plain, i / consts.fps, createFrameInputs(plain))
      for (const name of ['pelvis', 'head', 'lowerarm_l', 'hand_r'])
        expect(len(sub(f.joints[name], add(joints[name], [0, 0, lift])))).toBeLessThan(0.002)
      const handle = at(f.propM!, [...DUMBBELL_CENTRE])
      const feet = mix(
        mix(f.joints.foot_l, f.joints.ball_l, 0.5),
        mix(f.joints.foot_r, f.joints.ball_r, 0.5),
        0.5
      )
      expect(len(sub(handle, feet))).toBeLessThan(0.07)
      // Upright, so its lower head hangs under the shoes, and clear of the floor.
      expect(Math.abs(column(f.propM!, 0)[2])).toBeGreaterThan(0.6)
    })
    const player = createChalkPlayer('weighted_pull_up', MOTION_BASE64.weighted_pull_up)
    const gear = meshesForClip(consts)[1]
    const low = drawn(gear, player.packed(0), (b) => b === 55).map(({ p }) => p[2])
    expect(Math.min(...low)).toBeGreaterThan(0.02)
  })

  it('assisted pull-up: the recorded pull-up, off the floor, with one knee in the band', () => {
    const plain = decodeMotion(base64ToBytes(MOTION_BASE64.pull_up))
    const { consts, frames } = motions.assisted_pull_up
    frames.forEach((f, i) => {
      const { joints } = sampleMotion(plain, i / consts.fps, createFrameInputs(plain))
      for (const name of ['pelvis', 'head', 'lowerarm_l', 'hand_r', 'foot_r'])
        expect(len(sub(f.joints[name], joints[name]))).toBeLessThan(0.002)
      const strap = column(f.propM!, 3)
      expect(len(sub(strap, f.joints.calf_l))).toBeLessThan(0.12)
      // Under the shin, and pulling it up towards the bar.
      expect(strap[2]).toBeLessThan(f.joints.calf_l[2])
      expect(column(f.propM!, 2)[2]).toBeGreaterThan(0.9)
      expect(Math.min(f.joints.ball_l[2], f.joints.ball_r[2])).toBeGreaterThan(0.03)
      // The lifted foot turns with its shin: toes away from the knee, not out to the side.
      const { foot_l, ball_l } = f.joints
      expect(Math.abs(dot(f.footUpL, unit(sub(ball_l, foot_l))))).toBeLessThan(0.75)
      expect(Math.abs(f.footUpL[0])).toBeLessThan(0.3)
    })
  })

  it('band-assisted nordic: the nordic curl, held back from behind and above', () => {
    const plain = decodeMotion(base64ToBytes(MOTION_BASE64.nordic_curl))
    const { consts, frames } = motions.band_assisted_nordic_curl
    frames.forEach((f, i) => {
      const { joints } = sampleMotion(plain, i / consts.fps, createFrameInputs(plain))
      for (const [name, p] of Object.entries(joints))
        expect(len(sub(f.joints[name], p))).toBeLessThan(0.002)
      // Behind the feet and over the head: the athlete faces -y.
      const pull = sub([0, consts.envM![1][3], consts.envDims![1]], column(f.propM!, 3))
      expect(pull[1]).toBeGreaterThan(0.5)
      expect(consts.envDims![1]).toBeGreaterThan(f.joints.head[2] + 0.4)
      anklesHeld(f, consts.envM![1][3] - ANKLE_BAR.rack)
    })
    barDrawn('band_assisted_nordic_curl', consts, consts.envM![1][3] - ANKLE_BAR.rack)
  })

  it('band bird dog: the band runs from the hand to the foot on the same side', () => {
    const { frames } = motions.bird_dog_band
    const long = frames.map((f) => len(sub(column(f.propM!, 3), column(f.prop2M!, 3))))
    for (const { joints: J, ...f } of frames) {
      expect(len(sub(column(f.prop2M!, 3), J.hand_l))).toBeLessThan(0.05)
      expect(len(sub(column(f.propM!, 3), mix(J.foot_l, J.ball_l, 0.65)))).toBeLessThan(0.03)
      // That hand and the other knee and foot stay planted.
      for (const name of ['hand_l', 'calf_r', 'ball_r'])
        expect(len(sub(J[name], frames[0].joints[name]))).toBeLessThan(0.008)
    }
    // Both ends of the rep rest: no turning round at speed.
    for (const j of ['thumb_03_r', 'foot_l'])
      for (let i = 0; i < frames.length - 1; i++) {
        const [a, b, c] = [-1, 0, 1].map(
          (k) => frames[(i + k + frames.length - 1) % (frames.length - 1)].joints[j]
        )
        expect(len(sub(add(a, c), mul(b, 2)))).toBeLessThan(0.018)
        if (i < 4 || i >= frames.length - 5) expect(len(sub(c, b))).toBeLessThan(0.003)
      }
    // It stretches as the leg goes out and the other arm reaches.
    const out = frames[Math.round(frames.length / 2)].joints
    expect(Math.max(...long) - long[0]).toBeGreaterThan(0.25)
    expect(out.foot_l[2]).toBeGreaterThan(0.4)
    expect(out.hand_r[2]).toBeGreaterThan(0.5)
  })

  it('shoulder pass-through: the band stays taut between the fists, over the head and back', () => {
    const { frames } = motions.shoulder_pass_through
    for (const { joints: J, propM } of frames)
      for (const s of ['l', 'r']) {
        const off = sub(mix(J['middle_01_' + s], J['thumb_03_' + s], 0.5), column(propM!, 3))
        const along = dot(off, column(propM!, 0))
        expect(Math.abs(along)).toBeLessThan(TAUT_BAND.half - 0.02)
        expect(len(sub(off, mul(column(propM!, 0), along)))).toBeLessThan(0.045)
        // Level, so the loose ends hang straight down from the fists all the way round.
        expect(column(propM!, 2)[2]).toBeGreaterThan(0.999)
      }
    // The rest of the loop hangs from each fist, outside the arm. Without it the band reads as a stick.
    const { consts } = motions.shoulder_pass_through
    const player = createChalkPlayer('shoulder_pass_through', MOTION_BASE64.shoulder_pass_through)
    for (const i of [0, 40, 70, 100]) {
      const [, , , [x, , z]] = [0, 1, 2, 3].map((c) => column(frames[i].propM!, c))
      const wrist = Math.abs(frames[i].joints.hand_l[0] - x)
      const hanging = drawn(
        meshesForClip(consts)[1],
        player.packed(i / consts.fps),
        (b) => b === 55
      )
        .map(({ p }) => p)
        .filter((p) => p[2] < z - 0.08)
      expect(hanging.length).toBeGreaterThan(50)
      expect(Math.min(...hanging.map((p) => Math.abs(p[0] - x)))).toBeGreaterThan(wrist + 0.03)
    }
    const y = frames.map(({ joints: J, propM }) => propM![1][3] - J.spine_05[1])
    expect(Math.min(...y)).toBeLessThan(-0.3)
    expect(Math.max(...y)).toBeGreaterThan(0.2)
  })

  it('kroc row: one heavy dumbbell in the working fist, pulled from below the knee to the ribs', () => {
    const { frames } = motions.kroc_row
    for (const { joints: J, propM } of frames) {
      const off = sub(mix(J.middle_01_r, J.thumb_03_r, 0.5), at(propM!, [...DUMBBELL_CENTRE]))
      const along = dot(off, column(propM!, 0))
      expect(Math.abs(along)).toBeLessThan(0.025)
      expect(len(sub(off, mul(column(propM!, 0), along)))).toBeLessThan(0.045)
    }
    const high = frames.map(({ joints: J }) => J.hand_r[2] - J.calf_r[2])
    expect(Math.min(...high)).toBeLessThan(0)
    expect(Math.max(...high)).toBeGreaterThan(0.35)
  })

  it('overhead plate carry: a palm on each side of the plate, arms long, over the shoulders', () => {
    for (const { joints: J, propM } of motions.overhead_plate_carry.frames) {
      const centre = column(propM!, 3)
      expect(centre[2]).toBeGreaterThan(J.head[2] + 0.35)
      expect(Math.abs(centre[1] - (J.upperarm_l[1] + J.upperarm_r[1]) / 2)).toBeLessThan(0.05)
      for (const [s, sign] of [
        ['l', 1],
        ['r', -1],
      ] as const) {
        const [wrist, index, pinky] = ['hand', 'index_01', 'pinky_01'].map((n) => J[`${n}_${s}`])
        for (const p of [wrist, index, pinky]) {
          const [x, y, z] = sub(p, centre)
          expect(x * sign).toBeGreaterThan(0.17)
          expect(Math.abs(Math.hypot(x, z) - WEIGHT_PLATE.r - 0.017)).toBeLessThan(0.004)
          expect(Math.abs(y)).toBeLessThan(0.04)
        }
        // The palm faces the plate, not away: with it turned in overhead, the thumb is behind.
        expect(index[1]).toBeGreaterThan(pinky[1] + 0.05)
        expect(J['thumb_03_' + s][1]).toBeGreaterThan(centre[1] + WEIGHT_PLATE.half)
        expect(
          degrees(sub(J['upperarm_' + s], J['lowerarm_' + s]), sub(wrist, J['lowerarm_' + s]))
        ).toBeGreaterThan(145)
      }
    }
  })
})

/** The free-weight and bar demos that are a recording and nothing else. */
const played = (clip: string) => {
  const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]))
  const frames = Array.from({ length: motion.loopFrames }, (_, i) =>
    structuredClone(sampleMotion(motion, i / motion.consts.fps, createFrameInputs(motion)))
  )
  return { consts: motion.consts, frames }
}

/** Both fists closed round a bar that runs from right to left, each on its own side. */
function onBar({ joints: J }: FrameInputs, centre: Vec3, along: Vec3): void {
  for (const [s, sign] of [
    ['l', 1],
    ['r', -1],
  ] as const) {
    const off = sub(mix(J['middle_01_' + s], J['thumb_03_' + s], 0.5), centre)
    const out = dot(off, along)
    expect(out * sign).toBeGreaterThan(0.1)
    expect(out * sign).toBeLessThan(0.35)
    expect(len(sub(off, mul(along, out)))).toBeLessThan(0.03)
  }
}

describe('the recorded reps', () => {
  it('nordic curl: something holds the ankles down', () => {
    const { consts, frames } = played('nordic_curl')
    expect(consts.env).toBe('ankle_bar')
    const padY = consts.envM![1][3] - consts.envDims![1]
    for (const f of frames) anklesHeld(f, padY)
    barDrawn('nordic_curl', consts, padY)
  })

  it('push press: both hands on a barbell, and the legs drive before the arms press', () => {
    const { consts, frames } = played('push_press')
    expect(consts.prop).toBe('barbell')
    for (const f of frames) onBar(f, at(f.propM!, [...BARBELL_CENTRE]), column(f.propM!, 0))
    const bend = (a: string, b: string, c: string) =>
      frames.map(({ joints: J }) =>
        Math.min(
          ...['_l', '_r'].map((s) => degrees(sub(J[a + s], J[b + s]), sub(J[c + s], J[b + s])))
        )
      )
    const [knees, elbows] = [bend('thigh', 'calf', 'foot'), bend('upperarm', 'lowerarm', 'hand')]
    const dip = knees.indexOf(Math.min(...knees))
    const top = elbows.indexOf(Math.max(...elbows))
    expect(knees[dip]).toBeLessThan(120)
    expect(elbows[dip]).toBeLessThan(50)
    // Legs straight again while the bar is still on its way.
    const drive = knees.slice(dip, top)
    const straight = dip + drive.findIndex((k) => k > 170)
    expect(straight).toBeGreaterThan(dip)
    expect(elbows[straight]).toBeLessThan(70)
    expect(elbows[top]).toBeGreaterThan(155)
    for (const { joints: J } of [frames[dip], frames[top]])
      expect(Math.abs(J.hand_l[2] - J.hand_r[2])).toBeLessThan(0.03)
    expect(frames[top].joints.hand_l[2]).toBeGreaterThan(frames[top].joints.head[2] + 0.35)
  })

  it('toes to bar reaches the bar; the hanging leg raise stops near the hips', () => {
    const highest = (clip: string) => {
      const { consts, frames } = played(clip)
      expect(consts.env).toBe('highbar')
      for (const f of frames) onBar(f, [0, consts.envM![1][3], consts.envDims![1]], [1, 0, 0])
      const top = frames.reduce((a, b) => (b.joints.ball_l[2] > a.joints.ball_l[2] ? b : a)).joints
      for (const { joints: J } of frames)
        for (const s of ['l', 'r'])
          expect(
            degrees(sub(J['thigh_' + s], J['calf_' + s]), sub(J['foot_' + s], J['calf_' + s]))
          ).toBeGreaterThan(165)
      return { top, bar: consts.envDims![1] }
    }
    const toes = highest('toes_to_bar')
    for (const s of ['l', 'r']) {
      const [, y, z] = toes.top['ball_' + s]
      expect(Math.hypot(y, z - toes.bar)).toBeLessThan(0.14)
    }
    const raise = highest('hanging_leg_raise')
    expect(raise.top.ball_l[2]).toBeGreaterThan(raise.top.pelvis[2])
    expect(raise.top.ball_l[2]).toBeLessThan(raise.top.head[2])
  })
})
