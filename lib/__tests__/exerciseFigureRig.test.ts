import { readFileSync } from 'fs'
import { join } from 'path'
import { packFrame } from '../exerciseFigure/rig/packFrame'
import {
  CHAIN_REACH,
  GROUP_ATTACH,
  N_CHAIN,
  OFF_CHAIN,
  OFF_FCONE,
  V4_CHAIN,
  V4_FCONE,
  TOE_FLEX,
  WEDGE_RIG,
} from '../exerciseFigure/rig/constants'
import {
  PACKED_BASE_FLOATS,
  PACKED_FLOATS,
  type ClipConsts,
  type FrameInputs,
  type Vec3,
} from '../exerciseFigure/types'

// Golden blocks: the Wedge, written by the character-discovery prototype's packFrame (with
// CHAIN_REACH = 0.30) from the recorded r5 inputs, for 4 frames per clip. Independent of the
// runtime rig under test. See lib/exerciseFigure/__fixtures__/rig/README.md.
const FIX = join(__dirname, '../exerciseFigure/__fixtures__/rig')
const TOL = 1e-5
const CASES: [string, number][] = [
  ['goblet', 0],
  ['goblet', 18],
  ['goblet', 37],
  ['goblet', 55],
  ['lunge', 0],
  ['lunge', 18],
  ['lunge', 36],
  ['lunge', 54],
  ['rdl', 1],
  ['rdl', 21],
  ['rdl', 42],
  ['rdl', 62],
  ['plank', 0],
  ['plank', 37],
  ['plank', 74],
  ['plank', 111],
  ['wgs', 1],
  ['wgs', 31],
  ['wgs', 61],
  ['wgs', 92],
]

function loadClip(name: string): ClipConsts {
  return JSON.parse(readFileSync(join(FIX, name, 'clip.json'), 'utf8'))
}

function loadInputs(name: string, frame: number): FrameInputs {
  return JSON.parse(readFileSync(join(FIX, name, 'inputs.json'), 'utf8')).frames[String(frame)]
}

function loadGolden(name: string, frame: number): Float32Array {
  const buf = readFileSync(join(FIX, name, `f_${String(frame).padStart(4, '0')}.f32`))
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  return new Float32Array(ab)
}

/** Worst mismatch between two blocks over the v2 base prefix, or null when every float is within TOL. */
function worstMismatch(got: Float32Array, want: Float32Array) {
  let worst = -1
  let at = -1
  for (let i = 0; i < PACKED_BASE_FLOATS; i++) {
    const d = Math.abs(got[i] - want[i])
    if (Number.isNaN(d) ? worst !== Infinity : d > worst) {
      worst = Number.isNaN(d) ? Infinity : d
      at = i
    }
  }
  for (let i = PACKED_BASE_FLOATS; i < PACKED_FLOATS; i++) {
    if (got[i] !== 0) {
      return { float: i, vec4: `${i >> 2}.${'xyzw'[i & 3]}`, got: got[i], want: 0, diff: Math.abs(got[i]) }
    }
  }
  if (worst <= TOL) return null
  return {
    float: at,
    vec4: `${at >> 2}.${'xyzw'[at & 3]}`,
    got: got[at],
    want: want[at],
    diff: worst,
  }
}

const fconeOf = (B: Float32Array, n: number) => {
  const o = (OFF_FCONE + n * V4_FCONE) * 4
  return {
    r1: B[o + 3],
    r2: B[o + 7],
    k: B[o + 8],
    obj: B[o + 9],
    b: [B[o + 4], B[o + 5], B[o + 6]],
  }
}

describe('packFrame (rig) against the Wedge reference', () => {
  it('has 20 golden frames of the right size', () => {
    expect(CASES.length).toBe(20)
    for (const [name, frame] of CASES) expect(loadGolden(name, frame).length).toBe(PACKED_BASE_FLOATS)
  })

  it.each(CASES)('%s frame %i matches every float to 1e-5', (name, frame) => {
    const got = packFrame(loadInputs(name, frame), loadClip(name))
    expect(got.length).toBe(PACKED_FLOATS)
    expect(worstMismatch(got, loadGolden(name, frame))).toBeNull()
  })

  it('reuses the given output and overwrites stale values', () => {
    const clip = loadClip('goblet')
    const out = new Float32Array(PACKED_FLOATS).fill(Number.NaN)
    const got = packFrame(loadInputs('goblet', 18), clip, out)
    expect(got).toBe(out)
    expect(worstMismatch(out, loadGolden('goblet', 18))).toBeNull()
    // pack a different frame into the same buffer
    packFrame(loadInputs('lunge', 36), loadClip('lunge'), out)
    expect(worstMismatch(out, loadGolden('lunge', 36))).toBeNull()
  })

  it('writes the header counts and prop kind', () => {
    const B = packFrame(loadInputs('goblet', 0), loadClip('goblet'))
    expect(Array.from(B.slice(12, 16))).toEqual([40, 32, 30, 1])
  })

  it('packs the barbell clip as kind 2 and the bodyweight clips as kind 0', () => {
    expect(packFrame(loadInputs('rdl', 42), loadClip('rdl'))[15]).toBe(2)
    expect(packFrame(loadInputs('plank', 0), loadClip('plank'))[15]).toBe(0)
    expect(packFrame(loadInputs('wgs', 61), loadClip('wgs'))[15]).toBe(0)
  })

  it('leaves the prop rows zero and the kind 0 without a prop', () => {
    const clip = { ...loadClip('goblet'), prop: null }
    const B = packFrame({ ...loadInputs('goblet', 0), propM: null }, clip)
    expect(B[15]).toBe(0)
    expect(Array.from(B.slice(34 * 4, 38 * 4)).every((x) => x === 0)).toBe(true)
  })

  it('draws an open hand as a Wedge mitten (radii x 1.15 x 1.18, blend 0.016)', () => {
    const inputs = loadInputs('goblet', 0)
    const j = { ...inputs.joints }
    // straighten the left middle finger along hand -> middle_01: curl 0 deg
    const h = j.hand_l
    const m1 = j.middle_01_l
    const d: Vec3 = [m1[0] - h[0], m1[1] - h[1], m1[2] - h[2]]
    j.middle_02_l = [m1[0] + d[0] * 0.3, m1[1] + d[1] * 0.3, m1[2] + d[2] * 0.3]
    j.middle_03_l = [m1[0] + d[0] * 0.5, m1[1] + d[1] * 0.5, m1[2] + d[2] * 0.5]
    const B = packFrame({ ...inputs, joints: j }, loadClip('goblet'))
    const index = fconeOf(B, 0)
    const HK = WEDGE_RIG.hand
    expect(index.r1).toBeCloseTo(0.0122 * 1.15 * HK, 7)
    expect(index.k).toBeCloseTo(0.016, 7)
    expect(index.obj).toBe(0)
    const thumb = fconeOf(B, 12)
    expect(thumb.r1).toBeCloseTo(0.015 * 1.12 * HK, 7)
    expect(thumb.obj).toBe(1)
    // the right hand still grips
    expect(fconeOf(B, 15).r1).toBeCloseTo(0.0122 * 1.05 * HK, 7)
    expect(fconeOf(B, 15).k).toBeCloseTo(0.013, 7)
  })

  it('uses the barbell fist (radii x 1.12 x 1.18, tips x 1.05) on a barbell clip', () => {
    const inputs = loadInputs('goblet', 0)
    const B = packFrame(inputs, { ...loadClip('goblet'), prop: 'barbell' })
    expect(B[15]).toBe(2)
    const tipCone = fconeOf(B, 2) // left index, third segment
    expect(tipCone.r1).toBeCloseTo(0.0109 * 1.12 * WEDGE_RIG.hand, 7)
    const p2 = inputs.joints.index_02_l
    const p3 = inputs.joints.index_03_l
    for (let c = 0; c < 3; c++) expect(tipCone.b[c]).toBeCloseTo(p3[c] + (p3[c] - p2[c]) * 1.05, 6)
  })

  it.each(CASES)('%s frame %i moves no joint (0 m drift in the packed headers)', (name, frame) => {
    const inputs = loadInputs(name, frame)
    const B = packFrame(inputs, loadClip(name))
    const f = (v: number) => Math.fround(v)
    const row = (v4: number) => Array.from(B.slice(v4 * 4, v4 * 4 + 3))
    // limb attachments (GROUP_ATTACH), hands, neck: exactly the recorded joints
    for (const g of GROUP_ATTACH) expect(row(3 + g.group)).toEqual(inputs.joints[g.joint].map(f))
    expect(row(8)).toEqual(inputs.joints.hand_l.map(f))
    expect(row(9)).toEqual(inputs.joints.hand_r.map(f))
    expect(row(12)).toEqual(inputs.joints.neck_01.map(f))
  })

  it('tags the upper arms for the sleeve and widens the chain reach to clear the Wedge chest', () => {
    const B = packFrame(loadInputs('goblet', 0), loadClip('goblet'))
    const tags = new Set<number>()
    for (let i = 0; i < B[12]; i++) tags.add(B[(40 + i * 8) * 4 + 22])
    expect(tags.has(15)).toBe(true)
    expect(tags.has(16)).toBe(true)
    // Exported CHAIN_REACH clears the actual widest packed torso-chain radius by CHAIN_CLEAR (0.07)
    let maxChestR = 0
    for (let e = 0; e < N_CHAIN; e++) {
      const o = (OFF_CHAIN + e * V4_CHAIN + 1) * 4
      maxChestR = Math.max(maxChestR, B[o], B[o + 1], B[o + 2])
    }
    expect(maxChestR).toBeGreaterThan(0.2) // 0.158 * 1.32 after the shoulder trim
    expect(CHAIN_REACH - maxChestR).toBeGreaterThan(0.07)
  })

  it('rejects a short output buffer and a missing joint', () => {
    const clip = loadClip('goblet')
    const inputs = loadInputs('goblet', 0)
    expect(() => packFrame(inputs, clip, new Float32Array(10))).toThrow(new RegExp(String(PACKED_FLOATS)))
    const joints = { ...inputs.joints }
    delete (joints as Record<string, Vec3 | undefined>).neck_02
    expect(() => packFrame({ ...inputs, joints }, clip)).toThrow(/neck_02/)
  })
})

describe('the shoe creases at the ball of the foot', () => {
  // the toe bend rides in the w of each side's sole-plane row (vec4 23 left, 25 right)
  const bend = (B: Float32Array, k: number) => B[(23 + 2 * k) * 4 + 3]
  const toeBoxOf = (B: Float32Array, k: number) => {
    // the toe box: the shoe ellipsoid whose centre sits furthest along the foot from the ankle
    const shoeTag = k === 0 ? 9 : 10
    let best: { z: number; f: number[] } | null = null
    for (let i = 0; i < B[12]; i++) {
      const o = (40 + i * 8) * 4
      if (B[o + 20] !== 1 || B[o + 22] !== shoeTag) continue
      const c = [B[o], B[o + 1], B[o + 2]]
      const f = [B[o + 12], B[o + 13], B[o + 14]] // the ellipsoid's forward axis
      if (!best || c[2] < best.z) best = { z: c[2], f }
    }
    return best!
  }

  it('keeps a flat foot a rigid shoe', () => {
    for (const [name, frame] of [
      ['goblet', 0],
      ['goblet', 37],
      ['rdl', 42],
      ['lunge', 36],
    ] as const) {
      const B = packFrame(loadInputs(name, frame), loadClip(name))
      expect(bend(B, 0)).toBe(0)
      if (name !== 'lunge') expect(bend(B, 1)).toBe(0)
    }
  })

  it('bends the back foot of a lunge by its pitch, up to the cap, and lays the toe box flat', () => {
    const B = packFrame(loadInputs('lunge', 54), loadClip('lunge'))
    expect(bend(B, 1)).toBeGreaterThan(0.5)
    expect(bend(B, 1)).toBeLessThanOrEqual(TOE_FLEX.max)
    // the toe box's forward axis is level within the dead zone
    const { f } = toeBoxOf(B, 1)
    expect(Math.abs(f[2])).toBeLessThan(Math.sin(TOE_FLEX.dead) + 1e-3)
  })

  it('leaves the toes straight on a foot in the air', () => {
    const inputs = loadInputs('lunge', 54)
    const lifted = {
      ...inputs,
      joints: Object.fromEntries(
        Object.entries(inputs.joints).map(([j, p]) => [j, [p[0], p[1], p[2] + 0.3] as Vec3])
      ),
    }
    expect(bend(packFrame(lifted, loadClip('lunge')), 1)).toBe(0)
  })
})
