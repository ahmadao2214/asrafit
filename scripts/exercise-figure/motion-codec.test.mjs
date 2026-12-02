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

  it('encodes v3 clips with dual props and a static environment prop cleanly', () => {
    const first = structuredClone(frame)
    const second = structuredClone(frame)
    const m1 = [
      [1, 0, 0, 0.2],
      [0, 1, 0, 0.1],
      [0, 0, 1, 0.9],
      [0, 0, 0, 1],
    ]
    const m2 = [
      [1, 0, 0, -0.2],
      [0, 1, 0, 0.1],
      [0, 0, 1, 0.9],
      [0, 0, 0, 1],
    ]
    const envM = [
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
    ]
    first.propM = m1
    first.prop2M = m2
    second.propM = m1
    second.prop2M = m2
    const v3Consts = {
      ...consts,
      clip: 'db_bench_test',
      prop: 'dumbbell',
      prop2: 'dumbbell',
      env: 'bench',
      envM,
      envDims: [0.564, 0.185, 0.42, 0.055],
    }
    const { bytes, recon } = encodeMotion({ name: 'db_bench_test', consts: v3Consts, frames: [first, second] })
    expect(bytes[3]).toBe(3)
    expect(recon[0].propM[0][3]).toBeCloseTo(0.2, 3)
    expect(recon[0].prop2M[0][3]).toBeCloseTo(-0.2, 3)

    // Declared prop2 without frame prop2M must throw instead of emitting a truncated file
    const missingProp2 = structuredClone(first)
    missingProp2.prop2M = null
    expect(() =>
      encodeMotion({ name: 'bad_prop2', consts: v3Consts, frames: [missingProp2, missingProp2] })
    ).toThrow(/prop2.*missing/i)

    // Undeclared propM on repeated final frame must throw (validated before loop trimming)
    const repeatWithExtraProp = structuredClone(frame)
    repeatWithExtraProp.propM = m1
    expect(() =>
      encodeMotion({
        name: 'extra_last_prop',
        consts,
        frames: [frame, frame, repeatWithExtraProp],
      })
    ).toThrow(/without declared prop kind/i)

    // Supplied envM/envDims with env: null must throw instead of silently dropping
    expect(() =>
      encodeMotion({
        name: 'undeclared_env',
        consts: { ...consts, env: null, envM, envDims: [0.5, 0.2, 0.4, 0.05] },
        frames: [frame, frame],
      })
    ).toThrow(/without declared env kind/i)

    // Malformed envDims length (3) and 3-column envM must throw
    expect(() =>
      encodeMotion({
        name: 'short_dims',
        consts: { ...v3Consts, envDims: [0.5, 0.2, 0.4] },
        frames: [first, second],
      })
    ).toThrow(/envDims/i)
    expect(() =>
      encodeMotion({
        name: 'narrow_envM',
        consts: {
          ...v3Consts,
          envM: [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ],
        },
        frames: [first, second],
      })
    ).toThrow(/envM/i)

    // Float32 boundary checks: diag(1, 1, 1e-6) underflows det3 below 1e-6 in f32,
    // 1e39 overflows to Infinity in f32, and sparse holes must not slip past validation.
    expect(() =>
      encodeMotion({
        name: 'f32_singular_envM',
        consts: {
          ...v3Consts,
          envM: [
            [1, 0, 0, 0],
            [0, 1, 0, 0],
            [0, 0, 1e-6, 0],
            [0, 0, 0, 1],
          ],
        },
        frames: [first, second],
      })
    ).toThrow(/singular/i)
    expect(() =>
      encodeMotion({
        name: 'f32_overflow_dims',
        consts: { ...v3Consts, envDims: [1e39, 0, 0, 0] },
        frames: [first, second],
      })
    ).toThrow(/envDims/i)
    const sparseDims = new Array(4)
    sparseDims[0] = 0.5
    sparseDims[2] = 0.4
    sparseDims[3] = 0.05
    expect(() =>
      encodeMotion({
        name: 'sparse_dims',
        consts: { ...v3Consts, envDims: sparseDims },
        frames: [first, second],
      })
    ).toThrow(/envDims/i)
  })
})
