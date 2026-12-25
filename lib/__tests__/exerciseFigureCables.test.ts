import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { anchorPoint, leavesFist, linkMatrix } from '../exerciseFigure/chalk/crank'
import { meshesForClip } from '../exerciseFigure/chalk/meshes'
import { createChalkPlayer } from '../exerciseFigure/chalk/player'
import { add, apply, len, mix, mul, sub, unit } from '../exerciseFigure/chalk/pose'
import { BONE_FLOATS, SCENE_CRANK, SCENE_TAIL } from '../exerciseFigure/chalk/renderer'
import { VERTEX_BYTES, VERTEX_FLOATS } from '../exerciseFigure/chalk/sculpt'
import { TAIL_BONE } from '../exerciseFigure/chalk/tail'
import {
  base64ToBytes,
  createFrameInputs,
  decodeMotion,
  sampleMotion,
} from '../exerciseFigure/motion'
import {
  BAND,
  CABLE_ROPE,
  CABLE_STATION,
  D_HANDLE,
  PULL_BAR,
  ROW_HANDLE,
} from '../exerciseFigure/rig/constants'
import type { ClipConsts, FrameInputs, Vec3 } from '../exerciseFigure/types'

// The cable and band demos (#560), measured from the shipped bytes. They used to hold a kettlebell,
// a loaded barbell or nothing at all.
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
  adapt_cable_row: { prop: 'row_handle', env: 'cable_station' },
  adapt_single_arm_cable_row: { prop: 'd_handle', env: 'cable_station' },
  adapt_straight_arm_pulldown: { prop: 'pull_bar', env: 'cable_station' },
} as const
type Clip = keyof typeof GEAR
const CLIPS = Object.keys(GEAR) as Clip[]
const CHOPS = CLIPS.filter((clip) => clip.endsWith('woodchop'))

const motions = Object.fromEntries(
  CLIPS.map((clip) => {
    const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]))
    // One loop, and its first pose again.
    const frames = Array.from({ length: motion.loopFrames + 1 }, (_, i) =>
      structuredClone(sampleMotion(motion, i / motion.consts.fps, createFrameInputs(motion)))
    )
    return [clip, { consts: motion.consts, frames }]
  })
) as Record<Clip, { consts: ClipConsts; frames: FrameInputs[] }>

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
        { a: at(m, [past, 0, 0]), b: at(m, [past + 0.03, 0, 0]), r },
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

describe.each(CLIPS)('%s', (clip) => {
  const { consts, frames } = motions[clip]

  it.each(['standard', 'female'] as const)(
    'keeps the gear and the %s athlete in the picture for the whole loop',
    (athlete) => {
      const player = createChalkPlayer(clip, MOTION_BASE64[clip], { athlete })
      // Bones 55 to 58 are the gear: two props, the station or post, and the ring. Their matrices
      // follow the skeleton's in the block.
      const gear = [12, 28, 44, SCENE_CRANK].map((o) => BONE_FLOATS + o)
      const seen = { station: 0, athlete: 0 }
      let edge = 0
      const block = player.packed(0)
      const scale = block[BONE_FLOATS + 11]
      const place = (bone: number, p: Vec3): Vec3 => {
        if (bone < 55) return apply(block, bone, p)
        const m = gear[bone - 55]
        return [0, 1, 2].map(
          (i) =>
            block[m + i] * p[0] +
            block[m + 4 + i] * p[1] +
            block[m + 8 + i] * p[2] +
            block[m + 12 + i]
        ) as Vec3
      }
      // The shader's own projection: -1 to 1 from edge to edge.
      const view = (row: number, middle: number, p: Vec3) =>
        (dot([0, 1, 2].map((i) => block[BONE_FLOATS + row + i]) as Vec3, p) -
          block[BONE_FLOATS + middle]) *
        scale
      for (let i = 0; i < frames.length - 1; i += 6) {
        player.packed(i / consts.fps)
        for (const { v } of meshesForClip(consts, athlete)) {
          const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
          for (let k = 0; k < v.length / VERTEX_FLOATS; k++) {
            const o = k * VERTEX_BYTES + 32
            const [b0, b1, w, part] = [bytes[o], bytes[o + 1], bytes[o + 2] / 255, bytes[o + 3]]
            // Her tail has its own frame check, in ponytail-gate.ts. The station stands still.
            if ((b0 < 55 && part > 7) || (b0 === 57 && i > 0)) continue
            const n = k * VERTEX_FLOATS
            const rest: Vec3 = [v[n], v[n + 1], v[n + 2]]
            const p = w ? mix(place(b0, rest), place(b1, rest), w) : place(b0, rest)
            const [x, y] = [view(0, 3, p), view(8, 7, p)]
            edge = Math.max(edge, Math.abs(x), Math.abs(y))
            if (b0 === 57) seen.station++
            else if (b0 < 55) seen.athlete++
          }
        }
      }
      expect(seen.station).toBeGreaterThan(100)
      expect(seen.athlete).toBeGreaterThan(1000)
      expect(consts.camera.aspect).toBe(1)
      expect(edge).toBeLessThan(0.98)
      // And not small in the middle of it.
      expect(edge).toBeGreaterThan(0.9)
    }
  )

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
        const p = mix(apply(bones, b0, rest), apply(bones, b1, rest), w)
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
