import { MOTION_BASE64 } from '../../assets/exercise-figure'
import {
  EFFORT_BY_CLIP,
  MOVING_GLOW_MAX,
  RESUME_SECONDS,
  createGlowClock,
  movingGlow,
  stillGlow,
  type Effort,
} from '../exerciseFigure/chalk/effort'
import { createChalkPlayer } from '../exerciseFigure/chalk/player'
import { BONE_FLOATS, SCENE_HAIR } from '../exerciseFigure/chalk/renderer'
import { CHALK_SHADER } from '../exerciseFigure/chalk/shader'
import { JOINT_NAMES } from '../exerciseFigure/motion'

const both: Effort = {
  kind: 'rep',
  left: [
    [0.2, 0],
    [0.4, 1],
    [0.8, 0.4],
  ],
}
/** Alternates like a jog: left over the first half of the loop, right over the second. */
const alternating: Effort = {
  kind: 'gait',
  left: [
    [0, 0],
    [0.2, 1],
    [0.4, 0],
  ],
  right: [
    [0.5, 0],
    [0.7, 1],
    [0.9, 0],
  ],
}
const PHASES = Array.from({ length: 400 }, (_, i) => i / 400)

/** Whether the sides are ever lit at once. Between two neighbouring points of either curve, a
 * side is lit all the way or not at all, so one look in each gap misses nothing. */
function overlaps(effort: Effort): boolean {
  if (!effort.right) return false
  const points = [...effort.left, ...effort.right].map(([p]) => p).sort((a, b) => a - b)
  return points.some((p, i) => {
    const next = points[i + 1] ?? points[0] + 1
    return movingGlow(effort, (p + next) / 2).every((glow) => glow > 0)
  })
}

describe('glow curves', () => {
  it('passes through its points and joins its ends', () => {
    expect(movingGlow(both, 0.2)).toEqual([0, 0])
    expect(movingGlow(both, 0.8)[0]).toBeCloseTo(0.4, 9)
    expect(movingGlow(both, 0.6)[0]).toBeCloseTo(0.7, 9)
    // 0.8 to 1.2 is one segment across the seam
    expect(movingGlow(both, 0)[0]).toBeCloseTo(0.2, 9)
    expect(movingGlow(both, 1)[0]).toBeCloseTo(movingGlow(both, 0)[0], 9)
    expect(movingGlow(both, 3.6)[0]).toBeCloseTo(movingGlow(both, 0.6)[0], 9)
  })

  it('never reaches full while it moves, and holds full when steady', () => {
    expect(Math.max(...PHASES.map((p) => movingGlow(both, p)[0]))).toBe(MOVING_GLOW_MAX)
    expect(movingGlow({ kind: 'hold', left: [[0, 1]] }, 0.3)).toEqual([1, 1])
    expect(movingGlow({ kind: 'hold', left: [[0, 1]], right: [[0, 0]] }, 0.3)).toEqual([1, 0])
  })
})

describe('still frames', () => {
  it('lights both sides in full, whatever the moment', () => {
    for (const p of PHASES) expect(stillGlow(both, p)).toEqual([1, 1])
  })

  it('lights the working side of a one-sided move, or the next one to work', () => {
    expect(stillGlow(alternating, 0.1)).toEqual([1, 0])
    expect(stillGlow(alternating, 0.6)).toEqual([0, 1])
    expect(stillGlow(alternating, 0.45)).toEqual([0, 1])
    expect(stillGlow(alternating, 0.95)).toEqual([1, 0])
    expect(stillGlow({ ...alternating, left: [[0, 0]] }, 0.1)).toEqual([0, 1])
  })

  it('keeps a stretch as soft as it moves', () => {
    expect(stillGlow({ kind: 'stretch', left: [[0, 0.5]] }, 0)).toEqual([0.5, 0.5])
    expect(stillGlow({ kind: 'stretch', left: [[0, 0]], right: [[0, 0.5]] }, 0)).toEqual([0, 0.5])
  })
})

describe('from a still into the loop', () => {
  const period = 0.8
  const FRAME = 1 / 120

  it('eases to the curve, then follows it', () => {
    const glow = createGlowClock(both, 2)
    expect(glow(0.4, true)).toEqual([1, 1])
    let last = MOVING_GLOW_MAX
    for (let t = 0.4; t < 0.4 + RESUME_SECONDS; t += FRAME) {
      const [now] = glow(t, false)
      expect(Math.abs(now - last)).toBeLessThan(0.08)
      last = now
    }
    expect(glow(0.4 + RESUME_SECONDS, false)).toEqual(movingGlow(both, 0.2 + RESUME_SECONDS / 2))
  })

  it('eases out of a still held just before a side lights', () => {
    const glow = createGlowClock(alternating, period)
    expect(glow(0.49 * period, true)).toEqual([0, 1])
    expect(glow(0.49 * period + FRAME, false)[1]).toBeGreaterThan(0.9)
  })

  it('never lights both sides at once, wherever it was held', () => {
    for (const p of PHASES) {
      const glow = createGlowClock(alternating, period)
      glow(p * period, true)
      const lit = Array.from({ length: 40 }, (_, i) => glow(p * period + i * FRAME, false))
      expect({ p, together: lit.filter(([l, r]) => l > 0 && r > 0) }).toEqual({ p, together: [] })
    }
  })
})

describe('the figure', () => {
  const clip = 'back_squat'
  const fades = (block: Float32Array) => [
    ...block.subarray(BONE_FLOATS + SCENE_HAIR + 2, BONE_FLOATS + SCENE_HAIR + 4),
  ]

  it('stays lit in full without an entry', () => {
    const player = createChalkPlayer(clip, MOTION_BASE64[clip])
    if (!EFFORT_BY_CLIP[clip])
      for (const p of [0, 0.3, 0.7]) expect(fades(player.packed(p * player.period))).toEqual([0, 0])
  })

  it('carries each side to the shader, and tells a still from the loop', () => {
    const player = createChalkPlayer(clip, MOTION_BASE64[clip], { effort: alternating })
    expect(fades(player.packed(0.6 * player.period))).toEqual([1, expect.closeTo(0.5, 5)])
    expect(fades(player.packed(0.6 * player.period, 0, true))).toEqual([1, 0])
    expect(fades(player.packed(0.1 * player.period, 0, true))).toEqual([0, 1])
  })

  it('knows the side of every joint', () => {
    const bits = (side: string) => {
      const found = CHALK_SHADER.match(new RegExp(`let ${side}=vec2u\\((\\d+)u,(\\d+)u\\);`))!
      return JOINT_NAMES.filter((_, i) => (Number(found[1 + (i >> 5)]) >>> (i & 31)) & 1)
    }
    expect(bits('l')).toEqual(JOINT_NAMES.filter((name) => name.endsWith('_l')))
    expect(bits('r')).toEqual(JOINT_NAMES.filter((name) => name.endsWith('_r')))
    expect(bits('l')).toHaveLength(23)
    // Going by position instead leaves specks on the inner thigh, too few for the glow check to see.
    expect(CHALK_SHADER).toContain(
      'out.side=select(select(near,jointSide(v.joints.y),near==0),0,v.joints.w==3u);'
    )
  })
})

describe('the entries', () => {
  const entries = Object.entries(EFFORT_BY_CLIP)

  it('has rising phases and brightness within range', () => {
    const bad = entries.filter(([, { left, right }]) =>
      [left, right ?? left].some(
        (curve) =>
          !curve.length ||
          curve.some(
            ([p, g], i) => p < 0 || p >= 1 || g < 0 || g > 1 || (i > 0 && p <= curve[i - 1][0])
          )
      )
    )
    expect(bad.map(([clip]) => clip)).toEqual([])
  })

  it('never lights both sides of a one-sided move at once', () => {
    // Two curves that meet for a thousandth of the loop
    const brief: Effort = {
      ...alternating,
      left: [
        [0, 0],
        [0.2, 1],
        [0.5012, 0],
      ],
      right: [
        [0.5001, 0],
        [0.7, 1],
        [0.9, 0],
      ],
    }
    expect([overlaps(alternating), overlaps(brief)]).toEqual([false, true])
    const bad = entries.filter(([, effort]) => overlaps(effort))
    expect(bad.map(([clip]) => clip)).toEqual([])
  })
})
