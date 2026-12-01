import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { JOINT_NAMES, MODE, defaultPlan, encodeMotion, fingerJoints } from './motion-codec.mjs'

const FIXTURES = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../lib/exerciseFigure/__fixtures__/motion'
)

/** One recorded frame of a fixture clip, in the encoder's shape. */
function fixtureFrame(clip, n) {
  const meta = JSON.parse(fs.readFileSync(path.join(FIXTURES, `${clip}.json`), 'utf8'))
  const raw = fs.readFileSync(path.join(FIXTURES, `${clip}.frames.f32`))
  const f32 = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))
  let o = n * meta.floatsPerFrame
  const v3 = () => [f32[o++], f32[o++], f32[o++]]
  const joints = Object.fromEntries(JOINT_NAMES.map((j) => [j, v3()]))
  const frame = { joints, footUpL: v3(), footUpR: v3(), headR: [v3(), v3(), v3()], propM: null }
  return { meta, frame }
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const worstError = (frames, recon, joint) =>
  Math.max(...frames.map((f, n) => dist(f.joints[joint], recon[n].joints[joint])))

describe('motion encoder plan', () => {
  const { meta, frame } = fixtureFrame('plank', 0)
  const consts = { clip: 'test', fps: meta.fps, prop: null, camera: meta.camera }

  it('rides every finger on the hands of a clip whose fingers hold still', () => {
    const clip = { name: 'test', consts, frames: [frame, frame, frame, frame] }
    const plan = defaultPlan(clip)
    for (const j of [...fingerJoints('l'), ...fingerJoints('r')]) {
      expect(plan.modes[j].mode).toBe(MODE.RIGID)
    }
  })

  it('gives a fingertip that moves on its hand its own track, and still reproduces it', () => {
    // the left index fingertip, 4 mm further along its bone on every other frame
    const a = frame.joints.index_02_l
    const b = frame.joints.index_03_l
    const len = dist(a, b)
    const moved = structuredClone(frame)
    moved.joints.index_03_l = b.map((v, c) => v + ((v - a[c]) / len) * 0.004)
    const clip = { name: 'test', consts, frames: [frame, moved] }

    const plan = defaultPlan(clip)
    expect(plan.modes.index_03_l.mode).toBe(MODE.POS)
    expect(plan.modes.index_02_l.mode).toBe(MODE.RIGID)
    expect(plan.modes.middle_03_l.mode).toBe(MODE.RIGID)

    const { recon } = encodeMotion(clip, { tol: 0.0004 })
    expect(worstError(clip.frames, recon, 'index_03_l') * 1000).toBeLessThan(1)
    expect(worstError(clip.frames, recon, 'middle_03_l') * 1000).toBeLessThan(1)
  })

  it('gives up on a hand group when the fingers collapse onto the hand, without hanging', () => {
    // no rotation fits a frame whose finger joints all sit on the hand
    const collapsed = structuredClone(frame)
    for (const j of fingerJoints('l')) collapsed.joints[j] = [...frame.joints.hand_l]
    const clip = { name: 'test', consts, frames: [frame, collapsed] }

    const plan = defaultPlan(clip)
    expect(plan.groups.map((g) => g.anchor)).toEqual(['hand_r'])
    for (const j of fingerJoints('l')) expect(plan.modes[j].mode).not.toBe(MODE.RIGID)
    for (const j of fingerJoints('r')) expect(plan.modes[j].mode).toBe(MODE.RIGID)

    const { recon } = encodeMotion(clip, { tol: 0.0004 })
    for (const j of ['index_03_l', 'pinky_01_l', 'index_03_r']) {
      expect(worstError(clip.frames, recon, j) * 1000).toBeLessThan(1)
    }
  })

  it('stores a joint that sits on its parent in every frame as a position', () => {
    // a bone of no length, and no hand group to carry it (the hand collapses in frame two)
    const first = structuredClone(frame)
    first.joints.index_03_l = [...first.joints.index_02_l]
    const collapsed = structuredClone(first)
    for (const j of fingerJoints('l')) collapsed.joints[j] = [...first.joints.hand_l]
    const clip = { name: 'test', consts, frames: [first, collapsed] }

    expect(defaultPlan(clip).modes.index_03_l.mode).toBe(MODE.POS)
    const { recon } = encodeMotion(clip, { tol: 0.0004 })
    for (const j of ['index_02_l', 'index_03_l', 'thumb_01_l']) {
      expect(worstError(clip.frames, recon, j) * 1000).toBeLessThan(1)
    }
  })
})
