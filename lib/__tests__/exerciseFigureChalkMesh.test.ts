import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { teachingClipForSlug } from '../exerciseFigure/clips'
import { createChalkPlayer } from '../exerciseFigure/chalk/player'
import { meshesForClip } from '../exerciseFigure/chalk/meshes'
import fs from 'node:fs'
import path from 'node:path'
import { decodeMotion, JOINT_NAMES, sampleMotion, type Motion } from '../exerciseFigure/motion'
import { BONE_ENV, BONE_PROP, BONE_PROP2, equipment } from '../exerciseFigure/chalk/apparatus'
import { adapt, apply, BONE_FLOATS, REST, rollTable } from '../exerciseFigure/chalk/pose'
import { MUSCLE_REGIONS, sculpt, VERTEX_BYTES, VERTEX_FLOATS } from '../exerciseFigure/chalk/sculpt'
import type { ClipConsts, FrameInputs, Vec3 } from '../exerciseFigure/types'

const ASSETS = path.join(__dirname, '../../assets/exercise-figure')
const load = (clip: string): Motion =>
  decodeMotion(new Uint8Array(fs.readFileSync(path.join(ASSETS, clip + '.wfm'))))

function fields(v: Float32Array, i: number) {
  const bytes = new Uint8Array(v.buffer, v.byteOffset + i * VERTEX_BYTES, VERTEX_BYTES)
  const f = (k: number) => v[i * VERTEX_FLOATS + k]
  return {
    p: [f(0), f(1), f(2)] as Vec3,
    mat: f(3),
    n: [f(4), f(5), f(6)] as Vec3,
    ao: f(7),
    b0: bytes[32],
    b1: bytes[33],
    w: bytes[34],
    part: bytes[35],
    mask: Array.from(bytes.subarray(36, 52)),
  }
}

/** Signed volume of each connected piece (positive when its triangles wind outward). */
function pieceVolumes({ v, i }: { v: Float32Array; i: Uint16Array }): number[] {
  const n = v.length / VERTEX_FLOATS
  const parent = Int32Array.from({ length: n }, (_, k) => k)
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])))
  for (let t = 0; t < i.length; t += 3) {
    parent[find(i[t + 1])] = find(i[t])
    parent[find(i[t + 2])] = find(i[t])
  }
  const vol = new Map<number, number>()
  const P = (k: number) => [v[k * 13], v[k * 13 + 1], v[k * 13 + 2]]
  for (let t = 0; t < i.length; t += 3) {
    const [a, b, c] = [P(i[t]), P(i[t + 1]), P(i[t + 2])]
    const d =
      (a[0] * (b[1] * c[2] - b[2] * c[1]) +
        a[1] * (b[2] * c[0] - b[0] * c[2]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6
    const r = find(i[t])
    vol.set(r, (vol.get(r) ?? 0) + d)
  }
  return [...vol.values()]
}

describe('chalk mesh: MUSCLE_REGIONS', () => {
  it('is the 16 regions in mask byte order', () => {
    expect([...MUSCLE_REGIONS]).toEqual([
      'quads',
      'glutes',
      'hamstrings',
      'calves',
      'chest',
      'front_delts',
      'side_delts',
      'rear_delts',
      'lats',
      'upper_back',
      'biceps',
      'triceps',
      'forearms',
      'core',
      'lower_back',
      'hip_flexors',
    ])
  })
})

describe('chalk mesh: sculpt()', () => {
  const { v, i } = sculpt().buffers()
  const n = v.length / VERTEX_FLOATS

  it('keeps the approved Round 3D vertex and index counts in the 52-byte layout', () => {
    expect(VERTEX_BYTES).toBe(52)
    expect(v.byteLength).toBe(n * 52)
    expect(n).toBe(5968)
    expect(i.length).toBe(35544)
    expect(Math.max(...i)).toBe(n - 1)
  })

  it('builds once and hands back the same buffers', () => {
    const again = sculpt().buffers()
    expect(again.v).toBe(v)
    expect(again.i).toBe(i)
  })

  it('matches the approved geometry fingerprint', () => {
    let sp = 0
    let sn = 0
    let sao = 0
    let smat = 0
    let sbytes = 0
    const bytes = new Uint8Array(v.buffer)
    for (let k = 0; k < n; k++) {
      const o = k * 13
      sp += v[o] * 1 + v[o + 1] * 2 + v[o + 2] * 3
      smat += v[o + 3]
      sn += v[o + 4] * 1 + v[o + 5] * 2 + v[o + 6] * 3
      sao += v[o + 7]
      for (let b = 32; b < 52; b++) sbytes += bytes[k * 52 + b] * (b - 31)
    }
    expect(sp).toBeCloseTo(-984.4165, 2)
    expect(sn).toBeCloseTo(111.7957, 2)
    expect(sao).toBeCloseTo(5816.1517, 2)
    expect(smat).toBe(3328)
    expect(sbytes).toBe(8011952)
  })

  it('skins to body joints only, with known part ids and normalised muscle masks', () => {
    const parts: Record<number, number> = {}
    for (let k = 0; k < n; k++) {
      const f = fields(v, k)
      expect(f.b0 < 55 && f.b1 < 55).toBe(true)
      expect(f.part <= 7).toBe(true)
      parts[f.part] = (parts[f.part] ?? 0) + 1
      expect(Math.abs(Math.hypot(...f.n) - 1) < 1e-4).toBe(true)
      if (f.part !== 2) expect(f.mask.reduce((a, b) => a + b, 0) <= 255 + 8).toBe(true)
    }
    // 0 shoes, 1 palms, 2 fingers, 3 trunk, 4 legs, 5 head, 6 shoulders, 7 arms
    expect(parts).toEqual({
      0: 576,
      1: 280,
      2: 880,
      3: 1152,
      4: 1520,
      5: 360,
      6: 336,
      7: 864,
    })
  })

  it('puts the shoes on the balls of the feet and the head on the head', () => {
    const counts: Record<string, number> = {}
    for (let k = 0; k < n; k++) {
      const f = fields(v, k)
      if (f.mat >= 3 && f.mat <= 5) counts[JOINT_NAMES[f.b0]] = (counts[JOINT_NAMES[f.b0]] ?? 0) + 1
      if (f.part === 5) expect(JOINT_NAMES[f.b0]).toBe('head')
    }
    expect(counts).toEqual({ ball_l: 288, ball_r: 288 })
  })
})

describe('chalk mesh: equipment()', () => {
  const kinds: [string, Partial<ClipConsts>][] = [
    ['woodchop', { prop: 'kettlebell' }],
    ['bench_press', { prop: 'barbell', env: 'bench' }],
    ['adapt_db_bench_press', { prop: 'dumbbell', prop2: 'dumbbell', env: 'bench' }],
    ['adapt_incline_db_press', { env: 'incline_bench' }],
    ['aggressive_dribble', { prop: 'medball' }],
    ['trap_bar_carry', { prop: 'trapbar' }],
    ['tall_kneeling_pallof_hold', { prop: 'dowel', env: 'wall' }],
    ['box_jump', { env: 'box' }],
    ['sled_push', { env: 'sled' }],
    ['sled_pull', { env: 'sled' }],
    ['tank_push', { env: 'tank' }],
    ['tank_pull', { env: 'tank' }],
    ['pull_up', { env: 'highbar' }],
    ['trx_row', { env: 'lowbar' }],
    ['foam_roll_adductors', { env: 'foam_roller' }],
    ['stability_ball_plank', { env: 'stability_ball' }],
    ['front_rack_carry', { prop: 'kettlebell', prop2: 'kettlebell' }],
  ]

  it.each(kinds)('%s builds every prop and environment piece on its own bone', (clip, expected) => {
    const c = load(clip).consts
    expect(c).toMatchObject(expected)
    const mesh = equipment(c).buffers()
    const n = mesh.v.length / VERTEX_FLOATS
    expect(n > 0).toBe(true)
    expect(mesh.v.byteLength).toBe(n * 52)
    expect(Math.max(...mesh.i) < n).toBe(true)
    const bones = new Set<number>()
    for (let k = 0; k < n; k++) {
      const f = fields(mesh.v, k)
      expect(Number.isFinite(f.p[0] + f.p[1] + f.p[2] + f.n[0])).toBe(true)
      expect(f.b0).toBe(f.b1)
      bones.add(f.b0)
    }
    const want = new Set<number>()
    if (c.prop) want.add(BONE_PROP)
    if (c.prop2) want.add(BONE_PROP2)
    if (c.env) want.add(BONE_ENV)
    expect([...bones].sort()).toEqual([...want].sort())
  })

  it.each(kinds.filter(([, k]) => !k.prop || k.prop !== 'kettlebell'))(
    '%s winds every lofted piece outward',
    (clip) => {
      const bad = pieceVolumes(equipment(load(clip).consts).buffers()).filter((x) => !(x > 0))
      expect(bad).toEqual([])
    }
  )

  it('sizes the analytic kinds from the clip', () => {
    const vol = (clip: string) =>
      pieceVolumes(equipment(load(clip).consts).buffers()).reduce((a, b) => a + b, 0)
    const ball = load('stability_ball_plank').consts.envDims![0]
    expect(Math.abs(vol('stability_ball_plank') / ((4 / 3) * Math.PI * ball ** 3) - 1) < 0.02).toBe(
      true
    )
    const [x, y, z] = load('box_jump').consts.envDims!
    expect(Math.abs(vol('box_jump') / (4 * x * y * z) - 1) < 0.03).toBe(true)
  })

  it('caches the kettlebell, never the clip mesh', () => {
    const c = load('woodchop').consts
    const a = equipment(c).buffers()
    const b = equipment(c).buffers()
    expect(a.v).not.toBe(b.v)
    expect(Buffer.from(a.v.buffer).equals(Buffer.from(b.v.buffer))).toBe(true)
    expect(a.v.length / VERTEX_FLOATS).toBe(3964)
    expect(equipment(load('front_rack_carry').consts).buffers().v.length / VERTEX_FLOATS).toBe(
      2 * 3964
    )
  })

  it('is empty without props or environment', () => {
    const { v, i } = equipment(load('plank').consts).buffers()
    expect(v.length).toBe(0)
    expect(i.length).toBe(0)
  })
})

describe('chalk mesh: pose', () => {
  const restFrame = (): FrameInputs => {
    const joints: Record<string, Vec3> = {}
    for (const name of JOINT_NAMES) joints[name] = [...REST[name]]
    return {
      joints,
      footUpL: [0, 0, 1],
      footUpR: [0, 0, 1],
      headR: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      propM: null,
    }
  }

  // The clavicles aim from the sternal end to the shoulder, which sits 27 mm lower, so their
  // rest frame tilts; every other bone is the identity at rest.
  it('is the identity in the bind pose, but for the tilted clavicles', () => {
    const B = adapt(restFrame(), null, 0)
    expect(B.length).toBe(BONE_FLOATS)
    const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    const off: string[] = []
    JOINT_NAMES.forEach((name, j) => {
      if (name.startsWith('clavicle')) return
      if (I.some((x, k) => Math.abs(B[j * 16 + k] - x) > 1e-6)) off.push(name)
    })
    expect(off).toEqual([])
  })

  it.each(['goblet', 'bench_press', 'pull_up', 'wgs', 'box_jump'])(
    '%s: every bone carries its rest joint to the posed joint, with a rigid frame',
    (clip) => {
      const m = load(clip)
      const table = rollTable(m)
      expect(table.length).toBe(m.loopFrames)
      const out = new Float32Array(BONE_FLOATS)
      for (const phase of [0, 0.13, 0.5, 0.87]) {
        const f = sampleMotion(m, (phase * m.loopFrames) / m.consts.fps)
        const B = adapt(f, table, phase, out)
        expect(B).toBe(out)
        const off: string[] = []
        JOINT_NAMES.forEach((name, j) => {
          const q = apply(B, j, REST[name])
          if (
            Math.hypot(
              q[0] - f.joints[name][0],
              q[1] - f.joints[name][1],
              q[2] - f.joints[name][2]
            ) > 1e-5
          )
            off.push(name)
          const col = (c: number): Vec3 => [
            B[j * 16 + c * 4],
            B[j * 16 + c * 4 + 1],
            B[j * 16 + c * 4 + 2],
          ]
          const [x, y, z] = [col(0), col(1), col(2)]
          const d = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
          if (
            Math.abs(d(x, x) - 1) > 1e-5 ||
            Math.abs(d(z, z) - 1) > 1e-5 ||
            Math.abs(d(x, z)) > 1e-5 ||
            Math.abs(d(x, y)) > 1e-5 ||
            Math.abs(d(y, z)) > 1e-5
          )
            off.push(name + ' frame')
        })
        expect(off).toEqual([])
      }
    }
  )

  it('rolls the limbs smoothly: the table is cyclic and perpendicular to each bone', () => {
    const m = load('overhead_press')
    const table = rollTable(m)
    const f = sampleMotion(m, 0)
    const B = adapt(f, table, 0)
    const j = JOINT_NAMES.indexOf('upperarm_l')
    const x: Vec3 = [B[j * 16], B[j * 16 + 1], B[j * 16 + 2]]
    const t = table[0].upperarm_l
    const cos = (x[0] * t[0] + x[1] * t[1] + x[2] * t[2]) / Math.hypot(...t)
    expect(cos > 0.99).toBe(true)
    // phase 1 wraps to phase 0
    expect(Array.from(adapt(f, table, 1))).toEqual(Array.from(adapt(f, table, 0)))
  })
})

describe('Chalk-Cel playback geometry', () => {
  it('keeps the baked athlete and kettlebell in sync with their source meshes', () => {
    const clip = load('goblet').consts
    const meshes = meshesForClip(clip)
    for (const [i, source] of [sculpt(), equipment(clip)].entries()) {
      const built = source.buffers()
      const packed = meshes[i]
      expect(packed.i).toEqual(built.i)
      expect(packed.v.length).toBe(built.v.length)
      // V8 and JavaScriptCore produce tiny rounding differences in axial normals.
      // Compare the remaining data, including packed skin weights and masks, bit for bit.
      const a = new Uint32Array(packed.v.buffer, packed.v.byteOffset, packed.v.length)
      const b = new Uint32Array(built.v.buffer)
      const mismatches: number[] = []
      for (let j = 0; j < a.length; j++) {
        if (a[j] === b[j]) continue
        const field = j % VERTEX_FLOATS
        if (field >= 4 && field <= 6 && Math.abs(packed.v[j] - built.v[j]) < 1e-12) continue
        mismatches.push(j)
      }
      expect(mismatches).toEqual([])
    }
  })

  const body = sculpt().buffers().v
  const points = Array.from({ length: body.length / VERTEX_FLOATS }, (_, i) => fields(body, i))
  const shoes = points.filter((p) => p.mat >= 3 && p.mat < 6)
  it.each(['box_jump', 'lateral_step_up', 'feet_elevated_inverted_row'])(
    '%s: keeps both shoes clear of the platform throughout the loop',
    (slug) => {
      const id = teachingClipForSlug(slug)!
      const player = createChalkPlayer(id, MOTION_BASE64[id])
      const count = player.motion.loopFrames * 2
      let deepest = 0
      for (let n = 0; n < count; n++) {
        const b = player.packed((player.period * n) / count)
        const [cx, cy] = b.subarray(BONE_FLOATS + 56)
        const [hx, hy, h] = b.subarray(BONE_FLOATS + 60)
        for (const shoe of shoes) {
          const [x, y, z] = apply(b, shoe.b0, shoe.p)
          // The shader seats soles within 25 mm of the top flush on the platform.
          if (z < h - 0.025)
            deepest = Math.max(
              deepest,
              Math.min(hx - Math.abs(x - cx), hy - Math.abs(y - cy), h - z)
            )
        }
      }
      expect(deepest).toBe(0)
    }
  )
  it.each([
    ['wgs', 135],
    ['scorpion_stretch', 45],
  ] as const)('%s: keeps extremities visible throughout a rotated loop', (id, angle) => {
    const player = createChalkPlayer(id, MOTION_BASE64[id])
    const extremities = points.filter((p) => p.mat >= 3 || p.part === 2)
    let edge = 0
    for (let n = 0; n < player.motion.loopFrames; n++) {
      const b = player.packed(n / player.motion.consts.fps, angle)
      const s = b.subarray(BONE_FLOATS)
      for (const pt of extremities) {
        const [x, y, z] = apply(b, pt.b0, pt.p)
        const u = x * s[0] + y * s[1] - s[3]
        const v = x * s[8] + y * s[9] + z * s[10] - s[7]
        edge = Math.max(
          edge,
          Math.abs(u) * s[11],
          Math.abs(v) * s[11] * player.motion.consts.camera.aspect
        )
      }
    }
    expect(edge).toBeLessThan(1)
  })
})
