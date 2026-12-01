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
})
