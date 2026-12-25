import fs from 'fs'
import path from 'path'
import type { FrameInputs, Vec3 } from '../exerciseFigure/types'
import {
  base64ToBytes,
  createFrameInputs,
  decodeMotion,
  JOINT_NAMES,
  sampleMotion,
} from '../exerciseFigure/motion'
import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { adapt, apply, REST } from '../exerciseFigure/chalk/pose'
import { createFigurePlayer } from '../exerciseFigure/figurePlayer'
import { figureBounds } from '../exerciseFigure/renderer/createFigureRenderer'
import {
  ENV_KIND_ID,
  PROP_KIND_ID,
  V4_ENV_DIMS,
  V4_PROP_META,
} from '../exerciseFigure/rig/constants'
import { PACKED_FLOATS } from '../exerciseFigure/types'

const ROOT = path.join(__dirname, '..', '..')
const FIXTURES = path.join(ROOT, 'lib/exerciseFigure/__fixtures__/motion')

// Stated tolerances of the shipped files (docs/exercise-figure/motion-format.md).
const JOINT_MM = 1.0
const PROP_MM = 1.0
const FOOT_UP_DEG = 0.25
const HEAD_DEG = 0.25
const PROP_DEG = 0.25
const MAX_BYTES = 3072

interface Fixture {
  meta: {
    clip: string
    fps: number
    frameCount: number
    prop: string | null
    camera: {
      right: Vec3
      dir: Vec3
      up: Vec3
      uc: number
      zc: number
      ortho: number
      aspect: number
    }
    jointNames: string[]
    floatsPerFrame: number
  }
  frames: FrameInputs[]
}

function loadFixture(clip: string): Fixture {
  const meta = JSON.parse(fs.readFileSync(path.join(FIXTURES, `${clip}.json`), 'utf8'))
  const raw = fs.readFileSync(path.join(FIXTURES, `${clip}.frames.f32`))
  const f32 = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))
  const frames: FrameInputs[] = []
  for (let n = 0; n < meta.frameCount; n++) {
    let o = n * meta.floatsPerFrame
    const next = (): number => f32[o++]
    const v3 = (): Vec3 => [next(), next(), next()]
    const joints: Record<string, Vec3> = {}
    for (const j of meta.jointNames) joints[j] = v3()
    const footUpL = v3()
    const footUpR = v3()
    const headR: [Vec3, Vec3, Vec3] = [v3(), v3(), v3()]
    const propM = [0, 1, 2, 3].map(() => [next(), next(), next(), next()])
    frames.push({ joints, footUpL, footUpR, headR, propM: meta.prop ? propM : null })
  }
  return { meta, frames }
}

const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const deg = (rad: number) => (rad * 180) / Math.PI
const angleBetween = (a: Vec3, b: Vec3) =>
  Math.acos(
    Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b)))
  )
/** Angle of A^T B for 3x3 row matrices (the upper-left block of 4x4s too). */
function rotAngle(A: number[][], B: number[][]): number {
  let tr = 0
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) tr += A[r][c] * B[r][c]
  return Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2)))
}

/** Frames in one loop: a recording that repeats frame 0 as its last frame loops without it. */
const LOOP_FRAMES: Record<string, number> = { goblet: 73, lunge: 74, rdl: 83, plank: 148, wgs: 121 }
const CLIPS = Object.keys(LOOP_FRAMES).map((clip) => ({ clip, b64: MOTION_BASE64[clip] }))

describe.each(CLIPS)('$clip.wfm', ({ clip, b64 }) => {
  const bytes = new Uint8Array(
    fs.readFileSync(path.join(ROOT, `assets/exercise-figure/${clip}.wfm`))
  )
  const fixture = loadFixture(clip)

  it('fits in 3 KB, and the .wfm.ts module holds the same bytes', () => {
    expect(bytes.length).toBeLessThanOrEqual(MAX_BYTES)
    expect(typeof b64).toBe('string')
    expect(Array.from(base64ToBytes(b64))).toEqual(Array.from(bytes))
  })

  it('decodes the clip constants', () => {
    const { consts } = decodeMotion(bytes)
    const { meta } = fixture
    expect(consts.clip).toBe(clip)
    expect(consts.fps).toBe(meta.fps)
    expect(consts.frameCount).toBe(meta.frameCount)
    expect(consts.prop).toBe(meta.prop)
    expect(consts.jointNames).toEqual(meta.jointNames)
    expect([...JOINT_NAMES]).toEqual(meta.jointNames)
    const cam = consts.camera
    const want = meta.camera
    const got = [...cam.right, ...cam.dir, ...cam.up, cam.uc, cam.zc, cam.ortho, cam.aspect]
    const exp = [...want.right, ...want.dir, ...want.up, want.uc, want.zc, want.ortho, want.aspect]
    // float32 in the file
    got.forEach((v, i) => expect(Math.abs(v - exp[i])).toBeLessThan(1e-6))
  })

  it('reproduces every recorded frame within tolerance', () => {
    const motion = decodeMotion(bytes)
    const out = createFrameInputs(motion)
    const worst = { joint: 0, footUp: 0, head: 0, prop: 0, propRot: 0 }
    fixture.frames.forEach((truth, n) => {
      const got = sampleMotion(motion, n / motion.consts.fps, out)
      for (const j of fixture.meta.jointNames)
        worst.joint = Math.max(worst.joint, dist(got.joints[j], truth.joints[j]))
      worst.footUp = Math.max(
        worst.footUp,
        angleBetween(got.footUpL, truth.footUpL),
        angleBetween(got.footUpR, truth.footUpR)
      )
      worst.head = Math.max(worst.head, rotAngle(got.headR, truth.headR))
      if (truth.propM) {
        const g = got.propM!
        const t = truth.propM
        worst.prop = Math.max(
          worst.prop,
          dist([g[0][3], g[1][3], g[2][3]], [t[0][3], t[1][3], t[2][3]])
        )
        worst.propRot = Math.max(worst.propRot, rotAngle(g, t))
        expect(g[3]).toEqual([0, 0, 0, 1])
      }
    })
    expect(worst.joint * 1000).toBeLessThan(JOINT_MM)
    expect(deg(worst.footUp)).toBeLessThan(FOOT_UP_DEG)
    expect(deg(worst.head)).toBeLessThan(HEAD_DEG)
    expect(worst.prop * 1000).toBeLessThan(PROP_MM)
    expect(deg(worst.propRot)).toBeLessThan(PROP_DEG)
  })

  it('loops: whole periods and negative times give the same pose, and the loop wraps smoothly', () => {
    const motion = decodeMotion(bytes)
    expect(motion.loopFrames).toBe(LOOP_FRAMES[clip])
    expect(motion.consts.frameCount - motion.loopFrames).toBeLessThanOrEqual(1)
    const period = motion.loopFrames / motion.consts.fps
    const snap = (t: number) => structuredClone(sampleMotion(motion, t))
    const maxDiff = (a: FrameInputs, b: FrameInputs) =>
      Math.max(...Object.keys(a.joints).map((j) => dist(a.joints[j], b.joints[j])))

    expect(maxDiff(snap(0.4), snap(0.4 + 3 * period))).toBeLessThan(1e-9)
    expect(maxDiff(snap(0.4), snap(0.4 - period))).toBeLessThan(1e-9)
    // continuous across the wrap
    expect(maxDiff(snap(period - 1e-6), snap(0))).toBeLessThan(1e-4)
    // halfway from the loop's last frame back to frame 0 lies near both
    const last = fixture.frames[motion.loopFrames - 1]
    const first = fixture.frames[0]
    const mid = snap((motion.loopFrames - 0.5) / motion.consts.fps)
    const step = Math.max(
      ...Object.keys(first.joints).map((j) => dist(first.joints[j], last.joints[j]))
    )
    const tol = step + JOINT_MM / 1000
    for (const j of Object.keys(first.joints)) {
      expect(dist(mid.joints[j], first.joints[j])).toBeLessThan(tol)
      expect(dist(mid.joints[j], last.joints[j])).toBeLessThan(tol)
    }
    // between recorded frames the pose interpolates
    const a = snap(10 / motion.consts.fps)
    const b = snap(11 / motion.consts.fps)
    const h = snap(10.5 / motion.consts.fps)
    const pelvis = (f: FrameInputs) => f.joints.pelvis
    expect(dist(pelvis(h), pelvis(a)) + dist(pelvis(h), pelvis(b))).toBeLessThan(
      dist(pelvis(a), pelvis(b)) + 0.002
    )
  })

  it('writes into the reusable output', () => {
    const motion = decodeMotion(bytes)
    const out = createFrameInputs(motion)
    const pelvis = out.joints.pelvis
    const head = out.headR[0]
    expect(sampleMotion(motion, 0.1, out)).toBe(out)
    expect(sampleMotion(motion, 0.7, out)).toBe(out)
    expect(out.joints.pelvis).toBe(pelvis)
    expect(out.headR[0]).toBe(head)
    expect(Object.keys(out.joints).sort()).toEqual(fixture.meta.jointNames)
  })

  it('handles non-finite time without throwing', () => {
    const motion = decodeMotion(bytes)
    expect(sampleMotion(motion, Number.NaN).joints.pelvis.every(Number.isFinite)).toBe(true)
  })
})

describe('decodeMotion rejects bad files', () => {
  const bytes = new Uint8Array(
    fs.readFileSync(path.join(ROOT, 'assets/exercise-figure/goblet.wfm'))
  )

  it('wrong magic', () => {
    const bad = bytes.slice()
    bad[0] = 0x50
    expect(() => decodeMotion(bad)).toThrow('wfm: not a motion file (bad magic)')
  })

  it('a PNG', () => {
    expect(() =>
      decodeMotion(
        Uint8Array.from([0x89, 0x50, 0x4e, 0x47, ...Array.from({ length: 80 }, () => 0)])
      )
    ).toThrow('bad magic')
  })

  it('unsupported version', () => {
    const bad = bytes.slice()
    bad[3] = 9
    expect(() => decodeMotion(bad)).toThrow('wfm: unsupported version 9')
  })

  it('truncated header', () => {
    expect(() => decodeMotion(bytes.slice(0, 20))).toThrow('wfm: file is truncated')
  })

  it('truncated anywhere in the body', () => {
    for (const keep of [70, 200, 600, bytes.length - 40]) {
      expect(() => decodeMotion(bytes.slice(0, keep))).toThrow('wfm: file is truncated')
    }
  })

  it('empty input', () => {
    expect(() => decodeMotion(new Uint8Array(0))).toThrow('wfm: file is truncated')
  })

  it('rejects bad v3 prop2/env kinds and truncated v3 extension headers', () => {
    const v3Bytes = base64ToBytes(MOTION_BASE64.bench_press)
    expect(v3Bytes[3]).toBe(3)
    const nameLen = v3Bytes[63]
    const extOff = 64 + nameLen
    const badProp2 = v3Bytes.slice()
    badProp2[extOff] = 99
    expect(() => decodeMotion(badProp2)).toThrow('wfm: unknown prop2 kind 99')
    const badEnv = v3Bytes.slice()
    badEnv[extOff + 1] = 99
    expect(() => decodeMotion(badEnv)).toThrow('wfm: unknown env kind 99')

    // Numbers held for the basketball and the hoop on another branch
    const heldProp = v3Bytes.slice()
    heldProp[9] = 8
    expect(() => decodeMotion(heldProp)).toThrow('wfm: unknown prop kind 8')
    const heldProp2 = v3Bytes.slice()
    heldProp2[extOff] = 8
    expect(() => decodeMotion(heldProp2)).toThrow('wfm: unknown prop2 kind 8')
    const heldEnv = v3Bytes.slice()
    heldEnv[extOff + 1] = 11
    expect(() => decodeMotion(heldEnv)).toThrow('wfm: unknown env kind 11')
    expect(() => decodeMotion(v3Bytes.slice(0, extOff + 1))).toThrow('wfm: file is truncated')
    expect(() => decodeMotion(v3Bytes.slice(0, extOff + 10))).toThrow('wfm: file is truncated')

    // Non-finite camera floats (v2 & v3)
    const badCam = bytes.slice()
    new DataView(badCam.buffer).setFloat32(11 + 4 * 9, Number.NaN, true)
    expect(() => decodeMotion(badCam)).toThrow('wfm: bad camera')
    const badOrtho = bytes.slice()
    new DataView(badOrtho.buffer).setFloat32(11 + 4 * 11, 0, true)
    expect(() => decodeMotion(badOrtho)).toThrow('wfm: bad camera')

    // Non-finite / singular envM and non-finite / negative envDims
    const badEnvM = v3Bytes.slice()
    new DataView(badEnvM.buffer).setFloat32(extOff + 2, Number.NaN, true)
    expect(() => decodeMotion(badEnvM)).toThrow('wfm: bad env matrix')

    const singularEnvM = v3Bytes.slice()
    const sdv = new DataView(singularEnvM.buffer)
    for (let i = 0; i < 12; i++) sdv.setFloat32(extOff + 2 + i * 4, 0, true)
    expect(() => decodeMotion(singularEnvM)).toThrow('wfm: singular env matrix')

    const infEnvDims = v3Bytes.slice()
    new DataView(infEnvDims.buffer).setFloat32(extOff + 2 + 48, Number.POSITIVE_INFINITY, true)
    expect(() => decodeMotion(infEnvDims)).toThrow('wfm: bad env dims')

    const negEnvDims = v3Bytes.slice()
    new DataView(negEnvDims.buffer).setFloat32(extOff + 2 + 48, -0.1, true)
    expect(() => decodeMotion(negEnvDims)).toThrow('wfm: bad env dims')
  })
})

describe('all shipped Wave 1 + pilot motions (.wfm v2 & v3)', () => {
  const allClips = Object.keys(MOTION_BASE64)

  it('ships 185 motions, each matching its .wfm file and fitting in 3 KB', () => {
    expect(allClips.length).toBe(185)
    for (const clip of allClips) {
      const disk = new Uint8Array(
        fs.readFileSync(path.join(ROOT, `assets/exercise-figure/${clip}.wfm`))
      )
      const mod = base64ToBytes(MOTION_BASE64[clip])
      expect(disk.length).toBeLessThanOrEqual(MAX_BYTES)
      const cmp = Buffer.compare(mod, disk)
      if (cmp !== 0) expect(Array.from(mod)).toEqual(Array.from(disk))
      expect(cmp).toBe(0)
    }
  })

  it('keeps the Max knee drive and relaxed shoulders in the sprint loop', () => {
    const player = createFigurePlayer(base64ToBytes(MOTION_BASE64.sprint))
    expect(player.motion.consts.fps).toBe(60)
    expect(player.period).toBeCloseTo(0.5, 6)
    const frame = createFrameInputs(player.motion)
    const hips: number[] = []
    for (let i = 0; i < 30; i++) {
      sampleMotion(player.motion, i / 60, frame)
      const { head, upperarm_l, upperarm_r, thigh_l, thigh_r } = frame.joints
      expect(head[2] - Math.max(upperarm_l[2], upperarm_r[2])).toBeGreaterThan(0.11)
      hips.push(thigh_l[1] - thigh_r[1])
    }
    expect(Math.max(...hips) - Math.min(...hips)).toBeGreaterThan(0.05)
    sampleMotion(player.motion, player.period * 0.35, frame)
    expect(frame.joints.calf_l[2]).toBeGreaterThan(0.7)
  })

  it('shuttle sprint reaches low at both turns and drives through the middle', () => {
    const player = createFigurePlayer(base64ToBytes(MOTION_BASE64.shuttle_sprint))
    const frame = createFrameInputs(player.motion)
    for (const [phase, hand] of [
      [0.36, 'l'],
      [0.86, 'r'],
    ] as const) {
      sampleMotion(player.motion, phase * player.period, frame)
      // The drawn fingertips (22 mm past the last knuckle) meet the floor.
      const bones = adapt(frame, null, 0)
      const tips = ['index', 'middle', 'ring', 'pinky'].map((finger) => {
        const name = `${finger}_03_${hand}`
        const [x, y, z] = REST[name]
        return apply(bones, JOINT_NAMES.indexOf(name), [x, y, z - 0.022])[2]
      })
      expect(Math.min(...tips)).toBeGreaterThan(-0.001)
      expect(Math.min(...tips)).toBeLessThan(0.01)
      expect(frame.joints.pelvis[2]).toBeLessThan(0.6)
      sampleMotion(player.motion, (phase - 0.25) * player.period, frame)
      const { pelvis, neck_01 } = frame.joints
      expect(pelvis[2]).toBeGreaterThan(0.85)
      expect(Math.abs(neck_01[0] - pelvis[0])).toBeGreaterThan(0.16)
    }
  })

  it.each(allClips)('%s decodes, packs, and bounds cleanly across the loop', (clip) => {
    const player = createFigurePlayer(base64ToBytes(MOTION_BASE64[clip]))
    expect(player.period).toBeGreaterThanOrEqual(0.5)
    expect(player.motion.consts.clip).toBe(clip)
    for (const phase of [0, 0.25, 0.5, 0.75]) {
      const packed = player.packed(phase * player.period)
      expect(packed.length).toBe(PACKED_FLOATS)
      let nonFiniteIndex = -1
      for (let i = 0; i < packed.length; i++) {
        if (!Number.isFinite(packed[i])) {
          nonFiniteIndex = i
          break
        }
      }
      expect(nonFiniteIndex).toBe(-1)
      const [x0, y0, x1, y1] = figureBounds(packed, 400, 400)
      expect(x1).toBeGreaterThan(x0)
      expect(y1).toBeGreaterThan(y0)
    }
  })

  it('packs v3 prop2 and env metadata accurately for every new prop & environment kind', () => {
    // Dual dumbbells (db_shoulder_press & kickstand_rdl)
    const dbPress = createFigurePlayer(base64ToBytes(MOTION_BASE64.db_shoulder_press))
    expect(dbPress.motion.consts.prop).toBe('dumbbell')
    expect(dbPress.motion.consts.prop2).toBe('dumbbell')
    const pDb = dbPress.packed(0)
    expect(pDb[15]).toBe(PROP_KIND_ID.dumbbell)
    expect(pDb[V4_PROP_META * 4]).toBe(PROP_KIND_ID.dumbbell)
    expect(pDb[V4_PROP_META * 4 + 1]).toBe(0)

    // Barbell + bench (bench_press)
    const bench = createFigurePlayer(base64ToBytes(MOTION_BASE64.bench_press))
    expect(bench.motion.consts.prop).toBe('barbell')
    expect(bench.motion.consts.env).toBe('bench')
    const pBench = bench.packed(0)
    expect(pBench[15]).toBe(PROP_KIND_ID.barbell)
    expect(pBench[V4_PROP_META * 4 + 1]).toBe(ENV_KIND_ID.bench)
    expect(pBench[V4_ENV_DIMS * 4 + 2]).toBeCloseTo(0.42, 2)

    // Medball (dead_bug)
    const deadBug = createFigurePlayer(base64ToBytes(MOTION_BASE64.dead_bug))
    expect(deadBug.motion.consts.prop).toBe('medball')
    expect(deadBug.packed(0)[15]).toBe(PROP_KIND_ID.medball)

    // Trap bar (trap_bar_deadlift)
    const trap = createFigurePlayer(base64ToBytes(MOTION_BASE64.trap_bar_deadlift))
    expect(trap.motion.consts.prop).toBe('trapbar')
    expect(trap.packed(0)[15]).toBe(PROP_KIND_ID.trapbar)

    // Highbar (pull_up), lowbar (inverted_row), box (box_jump)
    expect(
      createFigurePlayer(base64ToBytes(MOTION_BASE64.pull_up)).packed(0)[V4_PROP_META * 4 + 1]
    ).toBe(ENV_KIND_ID.highbar)
    expect(
      createFigurePlayer(base64ToBytes(MOTION_BASE64.inverted_row)).packed(0)[V4_PROP_META * 4 + 1]
    ).toBe(ENV_KIND_ID.lowbar)
    expect(
      createFigurePlayer(base64ToBytes(MOTION_BASE64.box_jump)).packed(0)[V4_PROP_META * 4 + 1]
    ).toBe(ENV_KIND_ID.box)
    // New v3 env kinds: incline_bench, foam_roller, stability_ball, wall
    expect(
      createFigurePlayer(base64ToBytes(MOTION_BASE64.adapt_incline_db_press)).packed(0)[
        V4_PROP_META * 4 + 1
      ]
    ).toBe(ENV_KIND_ID.incline_bench)
    expect(
      createFigurePlayer(base64ToBytes(MOTION_BASE64.foam_roll_quads)).packed(0)[
        V4_PROP_META * 4 + 1
      ]
    ).toBe(ENV_KIND_ID.foam_roller)
    expect(
      createFigurePlayer(base64ToBytes(MOTION_BASE64.stability_ball_plank)).packed(0)[
        V4_PROP_META * 4 + 1
      ]
    ).toBe(ENV_KIND_ID.stability_ball)
    expect(
      createFigurePlayer(base64ToBytes(MOTION_BASE64.wall_push_up)).packed(0)[V4_PROP_META * 4 + 1]
    ).toBe(ENV_KIND_ID.wall)
    expect(
      createFigurePlayer(base64ToBytes(MOTION_BASE64.shoulder_pass_through)).packed(0)[15]
    ).toBe(PROP_KIND_ID.taut_band)
    expect(createFigurePlayer(base64ToBytes(MOTION_BASE64.pallof_press)).packed(0)[15]).toBe(
      PROP_KIND_ID.dowel
    )
  })
})

describe('rotation tracks never spin between frames', () => {
  // A rotation vector that crosses pi between two frames makes the curve sweep through every
  // angle in between: the kettlebell flipped out of the hands mid-swing. Real motion in the
  // shipped clips turns a hand at most ~37 degrees in a quarter frame (sprint).
  const MAX_QUARTER_FRAME_DEG = 60
  const angleDeg = (A: ArrayLike<number>, B: ArrayLike<number>) => {
    let t = 0
    for (let i = 0; i < 9; i++) t += A[i] * B[i]
    return (Math.acos(Math.max(-1, Math.min(1, (t - 1) / 2))) * 180) / Math.PI
  }
  const flat = (M: number[][]) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => M[r][c]))

  it.each(Object.keys(MOTION_BASE64))('%s', (clip) => {
    const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]))
    const inputs = createFrameInputs(motion)
    const read = (): number[][] => [
      ...motion.groups.map((_, g) => Array.from(motion.scratch.groupR.slice(g * 9, g * 9 + 9))),
      inputs.headR.flat(),
      ...(inputs.propM ? [flat(inputs.propM)] : []),
      ...(motion.prop2 && inputs.prop2M ? [flat(inputs.prop2M)] : []),
    ]
    let prev: number[][] | null = null
    const spins: string[] = []
    for (let s = 0; s <= motion.loopFrames; s += 0.25) {
      sampleMotion(motion, s / motion.consts.fps, inputs)
      const now = read()
      if (prev) {
        now.forEach((R, i) => {
          const a = angleDeg(prev![i], R)
          if (a > MAX_QUARTER_FRAME_DEG) spins.push(`track ${i} at frame ${s}: ${a.toFixed(0)} deg`)
        })
      }
      prev = now
    }
    expect(spins).toEqual([])
  })
})
