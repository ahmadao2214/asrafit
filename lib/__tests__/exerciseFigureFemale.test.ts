import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { body } from '../../assets/exercise-figure/chalkMeshes'
import { femaleBody } from '../../assets/exercise-figure/femaleBody'
import { femaleBodyShape, narrow, SHOULDER } from '../exerciseFigure/chalk/female'
import { meshesForClip } from '../exerciseFigure/chalk/meshes'
import { createChalkPlayer } from '../exerciseFigure/chalk/player'
import { FIGURE_KEY_PHASE } from '../exerciseFigure/clips'
import { PONYTAIL_HELD_BACK } from '../exerciseFigure/chalk/ponytail'
import {
  BONE_FLOATS,
  SCENE_CRANK,
  SCENE_FLOATS,
  SCENE_HAIR,
  SCENE_TAIL,
} from '../exerciseFigure/chalk/renderer'
import { VERTEX_FLOATS } from '../exerciseFigure/chalk/sculpt'
import { CHALK_SHADER } from '../exerciseFigure/chalk/shader'
import {
  TAIL_BONE,
  TAIL_INDICES,
  TAIL_PART,
  TAIL_POINTS,
  TAIL_VERTS,
  tailIndices,
  tailVertices,
} from '../exerciseFigure/chalk/tail'
import {
  base64ToBytes,
  createFrameInputs,
  decodeMotion,
  sampleMotion,
} from '../exerciseFigure/motion'
import type { ClipConsts, Vec3 } from '../exerciseFigure/types'

const CLIPS = ['goblet', 'bench_press', 'pull_up', 'overhead_press', 'kettlebell_swing']
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

describe('female athlete: shoulders', () => {
  // The hand stays exactly where it was recorded. A straight arm can't reach it from the narrower
  // shoulder, so narrow() lengthens that arm slightly instead (up to 16 mm, standing rotation
  // reach), as the landing page does; a bent arm keeps its length.
  it('brings each shoulder in and keeps the recorded hands; arms stretch at most 17 mm', () => {
    let hand = 0
    let length = 0
    let shoulder = 0
    for (const clip of CLIPS) {
      const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]))
      const frame = createFrameInputs(motion)
      for (let k = 0; k < 60; k++) {
        sampleMotion(motion, (k / 60) * (motion.loopFrames / motion.consts.fps), frame)
        const before = Object.fromEntries(
          Object.entries(frame.joints).map(([name, p]) => [name, [...p] as Vec3])
        )
        narrow(frame.joints)
        const j = frame.joints
        for (const s of ['l', 'r']) {
          const [S, E, H, C] = ['upperarm_', 'lowerarm_', 'hand_', 'clavicle_'].map((n) => n + s)
          hand = Math.max(hand, dist(j[H], before[H]))
          length = Math.max(
            length,
            Math.abs(dist(j[S], j[E]) - dist(before[S], before[E])),
            Math.abs(dist(j[E], j[H]) - dist(before[E], before[H]))
          )
          // The shoulder moves SHOULDER metres straight toward its clavicle joint.
          shoulder = Math.max(
            shoulder,
            Math.abs(dist(before[S], j[S]) - SHOULDER),
            Math.abs(dist(before[S], before[C]) - dist(j[S], j[C]) - SHOULDER)
          )
        }
      }
    }
    expect({ hand: hand < 1e-4, length: length < 0.017, shoulder: shoulder < 1e-6 }).toEqual({
      hand: true,
      length: true,
      shoulder: true,
    })
  })
})

describe('female athlete: body', () => {
  it('ships the bake of the current sculpt and female.ts', () => {
    const shape = femaleBodyShape(body)
    expect(femaleBody.vertices).toBe(body.vertexBytes / (VERTEX_FLOATS * 4))
    expect(Buffer.from(shape.buffer).toString('base64')).toBe(femaleBody.data)
  })

  it('keeps unit normals', () => {
    const shape = femaleBodyShape(body)
    let worst = 0
    for (let i = 0; i < shape.length; i += 6)
      worst = Math.max(worst, Math.abs(Math.hypot(shape[i + 3], shape[i + 4], shape[i + 5]) - 1))
    expect(worst).toBeLessThan(1e-5)
  })

  it('shares the standard body`s weights, part ids, muscle masks and triangles, then adds the tail', () => {
    const consts = decodeMotion(base64ToBytes(MOTION_BASE64.goblet)).consts as ClipConsts
    const [standard] = meshesForClip(consts, 'standard')
    const [female] = meshesForClip(consts, 'female')
    const n = standard.v.length / VERTEX_FLOATS
    expect(female.v.length).toBe((n + TAIL_VERTS) * VERTEX_FLOATS)
    expect(female.i.length).toBe(standard.i.length + TAIL_INDICES)
    expect(Array.from(female.i.subarray(0, standard.i.length))).toEqual(Array.from(standard.i))
    const a = new Uint32Array(standard.v.buffer, standard.v.byteOffset, standard.v.length)
    const b = new Uint32Array(female.v.buffer, female.v.byteOffset, female.v.length)
    const changed: number[] = []
    for (let k = 0; k < n; k++)
      for (const f of [3, 7, 8, 9, 10, 11, 12])
        if (a[k * VERTEX_FLOATS + f] !== b[k * VERTEX_FLOATS + f]) changed.push(k)
    expect(changed).toEqual([])
    // The fingers (part 2) keep their shape, so grips stay on the handle.
    const bytes = new Uint8Array(standard.v.buffer, standard.v.byteOffset, standard.v.byteLength)
    let fingers = 0
    for (let k = 0; k < n; k++)
      if (bytes[k * 52 + 35] === 2) {
        fingers++
        for (const f of [0, 1, 2, 4, 5, 6])
          expect(b[k * VERTEX_FLOATS + f]).toBe(a[k * VERTEX_FLOATS + f])
      }
    expect(fingers).toBeGreaterThan(0)
    const tail = new Uint8Array(female.v.buffer, female.v.byteOffset + n * 52, TAIL_VERTS * 52)
    for (let k = 0; k < TAIL_VERTS; k++)
      expect(Array.from(tail.subarray(k * 52 + 32, k * 52 + 36))).toEqual([
        TAIL_BONE,
        TAIL_BONE,
        0,
        TAIL_PART,
      ])
    expect(Math.max(...female.i)).toBe(n + TAIL_VERTS - 1)
  })

  it('builds the tail as closed ring strips and a tip fan', () => {
    const v = tailVertices()
    expect(v.length).toBe(TAIL_VERTS * VERTEX_FLOATS)
    expect(v[(TAIL_VERTS - 1) * VERTEX_FLOATS]).toBe(20)
    const idx = tailIndices(100)
    expect(idx.length).toBe(TAIL_INDICES)
    expect(Math.min(...idx)).toBe(100)
    expect(Math.max(...idx)).toBe(100 + TAIL_VERTS - 1)
    // Every edge of the closed tube is shared by exactly two triangles.
    const edges = new Map<string, number>()
    for (let t = 0; t < idx.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const p = idx[t + e]
        const q = idx[t + ((e + 1) % 3)]
        const key = p < q ? `${p}-${q}` : `${q}-${p}`
        edges.set(key, (edges.get(key) ?? 0) + 1)
      }
    const open = [...edges].filter(([, count]) => count !== 2).map(([key]) => key)
    // Only the tie end is open: it starts inside the skull.
    expect(open.length).toBe(12)
  })
})

describe('female athlete: shader and scene', () => {
  it('keeps the scene layout the shader expects', () => {
    // right, dir, up, three equipment matrices, dims, flags, hair, ten tail points, the air bike's
    // cranks, viewport.
    expect(SCENE_HAIR).toBe(12 + 48 + 8)
    expect(SCENE_TAIL).toBe(SCENE_HAIR + 4)
    expect(SCENE_FLOATS).toBe(SCENE_TAIL + TAIL_POINTS * 4 + 16 + 4)
    expect(SCENE_CRANK).toBe(SCENE_TAIL + TAIL_POINTS * 4)
    expect(CHALK_SHADER).toContain(
      `hair:vec4f, tail:array<vec4f,${TAIL_POINTS}>,\n crank:mat4x4f,\n viewport:vec4f`
    )
  })

  it('gates every female change on the hair flag', () => {
    // Each of her kit and hair changes reads `her` (scene.hair.x); the standard athlete's
    // pixels are checked identical headless (DECISIONS.md, 2026-12-18).
    for (const line of [
      'abs(z+select(.216,.175,her))',
      'select(1.,smoothstep(-.180,-.176,z),leg && her)',
      'armhole-select(0.,',
      'let hairy=her && (',
      '!(her && leg && m<1.5 && z<-.178)',
      'if(her){if(v.hand==3u){p.x/=slim(p.z);}',
    ])
      expect(CHALK_SHADER).toContain(line)
    expect(CHALK_SHADER).toContain('fn slim(z:f32)->f32{')
  })
})

describe('female athlete: player', () => {
  const tie = (block: Float32Array) => {
    const h = TAIL_BONE * 16
    const p = [0, 0.046, 0.798]
    return [0, 1, 2].map(
      (r) =>
        block[h + r] * p[0] + block[h + 4 + r] * p[1] + block[h + 8 + r] * p[2] + block[h + 12 + r]
    ) as Vec3
  }
  const chain = (block: Float32Array) =>
    Array.from({ length: TAIL_POINTS }, (_, k) =>
      Array.from(
        block.subarray(BONE_FLOATS + SCENE_TAIL + k * 4, BONE_FLOATS + SCENE_TAIL + k * 4 + 3)
      )
    )

  it('leaves the standard athlete`s flag and tail empty', () => {
    const block = createChalkPlayer('goblet', MOTION_BASE64.goblet).packed(0.5)
    expect(block[BONE_FLOATS + SCENE_HAIR]).toBe(0)
    expect(
      chain(block)
        .flat()
        .every((v) => v === 0)
    ).toBe(true)
  })

  it('draws her with a finite tail tied to the head, frame after frame', () => {
    for (const clip of CLIPS) {
      if (PONYTAIL_HELD_BACK.has(clip)) continue
      const player = createChalkPlayer(clip, MOTION_BASE64[clip], { athlete: 'female' })
      expect(player.athlete).toBe('female')
      let worst = 0
      for (let k = 0; k < 120; k++) {
        const block = player.packed(k / 60)
        expect(block[BONE_FLOATS + SCENE_HAIR]).toBe(1)
        expect(chain(block).flat().every(Number.isFinite)).toBe(true)
        worst = Math.max(worst, dist(chain(block)[0] as Vec3, tie(block)))
      }
      expect({ clip, tied: worst < 1e-4 }).toEqual({ clip, tied: true })
    }
  })

  it('gives the same tail at 120 Hz as at 60 Hz, and holds still on a held frame', () => {
    const at60 = createChalkPlayer('kettlebell_swing', MOTION_BASE64.kettlebell_swing, {
      athlete: 'female',
    })
    const at120 = createChalkPlayer('kettlebell_swing', MOTION_BASE64.kettlebell_swing, {
      athlete: 'female',
    })
    for (let k = 0; k <= 240; k++) {
      const fast = Array.from(at120.packed(k / 120))
      if (k % 2) continue
      expect(Array.from(at60.packed(k / 120 + 0))).toEqual(fast)
    }
    const held = Array.from(at60.packed(2))
    expect(Array.from(at60.packed(2))).toEqual(held)
  })

  it('moves the tail smoothly at any display rate, however its timestamps jitter', () => {
    // The tail is simulated in 60 Hz ticks and drawn blended between the last two. Drawn as the
    // last tick stood, a frame landing where a tick falls due got 0 or 2 ticks on ±2 ms of
    // jitter alone, and the tail stuttered about 50 mm (at 80, 90 and 144 Hz, at 59.94 Hz as
    // the phase drifted, and at 60 Hz a few milliseconds past a tick). Blended, jitter moves it
    // only by its own motion in those 2 ms, at most 13 mm.
    for (const clip of ['squat_thrust', 'sprint', 'single_leg_hip_thrust'])
      for (const [hz, phase] of [
        [60, 0],
        [60, 0.75 / 60],
        [80, 0],
        [90, 0],
        [120, 0],
        [144, 0],
      ]) {
        const steady = createChalkPlayer(clip, MOTION_BASE64[clip], { athlete: 'female' })
        const jittery = createChalkPlayer(clip, MOTION_BASE64[clip], { athlete: 'female' })
        const start = (FIGURE_KEY_PHASE[clip] ?? 0) * steady.period
        const h = TAIL_BONE * 16
        let worst = 0
        for (let f = 0; f <= hz * 2; f++) {
          const t = start + (f === 0 ? 0 : phase + f / hz)
          const a = steady.packed(t)
          const b = jittery.packed(t + (f === 0 ? 0 : f % 2 ? 0.002 : -0.002))
          // Measured from the head, so the head's own move in the jitter cancels.
          for (let k = 2; k < TAIL_POINTS; k++) {
            const o = BONE_FLOATS + SCENE_TAIL + k * 4
            const d = [0, 1, 2].map((r) => a[o + r] - a[h + 12 + r] - (b[o + r] - b[h + 12 + r]))
            worst = Math.max(worst, Math.hypot(d[0], d[1], d[2]))
          }
        }
        expect({ clip, hz, phase, steady: worst < 0.015 }).toEqual({
          clip,
          hz,
          phase,
          steady: true,
        })
      }
  })

  it('keeps her tail inside the frame where it reaches past the standard crop', () => {
    // Lying on her back, folded over or prone, the tail lies past her head. Her crop slides
    // over or widens. Up is scaled by the canvas shape the clip is framed for.
    for (const clip of ['glute_bridge', 'single_leg_glute_bridge', 'wgs', 'stability_ball_plank']) {
      const player = createChalkPlayer(clip, MOTION_BASE64[clip], { athlete: 'female' })
      const aspect = player.motion.consts.camera.aspect
      let edge = 0
      for (let f = 0; f <= Math.round(player.period * 60) * 2; f++) {
        const b = player.packed(f / 60)
        const s = BONE_FLOATS
        for (let k = 2; k < TAIL_POINTS; k++) {
          const o = BONE_FLOATS + SCENE_TAIL + k * 4
          const x = (b[o] * b[s] + b[o + 1] * b[s + 1] - b[s + 3]) * b[s + 11]
          const y =
            (b[o] * b[s + 8] + b[o + 1] * b[s + 9] + b[o + 2] * b[s + 10] - b[s + 7]) *
            b[s + 11] *
            aspect
          edge = Math.max(edge, Math.abs(x), Math.abs(y))
        }
      }
      expect({ clip, inside: edge <= 0.95 }).toEqual({ clip, inside: true })
    }
    // The standard athlete keeps the crop it was fitted with.
    const standard = createChalkPlayer('glute_bridge', MOTION_BASE64.glute_bridge).packed(0)
    const female = createChalkPlayer('glute_bridge', MOTION_BASE64.glute_bridge, {
      athlete: 'female',
    }).packed(0)
    expect(female[BONE_FLOATS + 3]).toBeGreaterThan(standard[BONE_FLOATS + 3])
  })

  it('settles again after a long gap, as if starting there', () => {
    const fresh = createChalkPlayer('goblet', MOTION_BASE64.goblet, { athlete: 'female' })
    const played = createChalkPlayer('goblet', MOTION_BASE64.goblet, { athlete: 'female' })
    for (let k = 0; k < 30; k++) played.packed(k / 60)
    expect(Array.from(played.packed(9))).toEqual(Array.from(fresh.packed(9)))
  })
})
