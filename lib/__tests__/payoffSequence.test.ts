import { MOTION_BASE64, PAYOFF_MOTION_BASE64 } from '../../assets/exercise-figure'
import {
  PAYOFF_PHASES,
  PAYOFF_TIMES,
  createPayoffSequencePlayer,
  inkStrength,
  payoffChainFor,
  payoffClips,
  type PayoffChainId,
  type PayoffPhaseInfo,
  type PayoffSequencePlayer,
} from '../exerciseFigure/chalk/payoffSequence'
import { BONE_PROP, BONE_ENV } from '../exerciseFigure/chalk/apparatus'
import { meshesForClip } from '../exerciseFigure/chalk/meshes'
import { BONE_FLOATS, SCENE_HAIR, SCENE_TAIL } from '../exerciseFigure/chalk/renderer'
import { VERTEX_BYTES, VERTEX_FLOATS } from '../exerciseFigure/chalk/sculpt'
import { CHALK_SHADER } from '../exerciseFigure/chalk/shader'
import { JOINT_NAMES, base64ToBytes, decodeMotion, sampleMotion } from '../exerciseFigure/motion'
import { BASKETBALL_RADIUS, HOOP } from '../exerciseFigure/rig/constants'

const FRAME = 1 / 60
const CASES: [PayoffChainId, string, number | null][] = [
  ['basketball', 'basketball', null],
  ['endurance', 'soccer', 1],
  ['power', 'volleyball', 2],
  ['rotation', 'tennis', 3],
  ['strength', 'football', 4],
]
const ATHLETES = ['standard', 'female'] as const

/** Plays from `t` for `seconds` at 60 Hz. Returns the clock it stopped at. */
function play(
  player: PayoffSequencePlayer,
  t: number,
  seconds: number,
  each: (block: Float32Array, at: number) => void = () => {}
) {
  for (let i = 1; i <= Math.round(seconds / FRAME); i++)
    each(player.packed(t + i * FRAME), i * FRAME)
  return t + Math.round(seconds / FRAME) * FRAME
}
const firstBad = (block: Float32Array) => block.findIndex((v) => !Number.isFinite(v))
/** Camera turn, degrees. */
const yaw = (b: Float32Array) => (Math.atan2(b[BONE_FLOATS + 1], b[BONE_FLOATS]) * 180) / Math.PI
const slot = (b: Float32Array, k: number) =>
  b.slice(BONE_FLOATS + 12 + k * 16, BONE_FLOATS + 28 + k * 16)
const shown = (m: Float32Array) => m.some((v) => v !== 0)

describe('payoff motions', () => {
  it('ships every motion a chain plays', () => {
    const shipped = { ...MOTION_BASE64, ...PAYOFF_MOTION_BASE64 }
    const missing = CASES.flatMap(([chain]) =>
      payoffClips(chain).filter((clip) => typeof shipped[clip] !== 'string')
    )
    expect(missing).toEqual([])
  })

  it('plays the agreed chain for each category, and basketball its own', () => {
    expect(CASES.map(([, sport, category]) => payoffChainFor(sport, category))).toEqual(
      CASES.map(([chain]) => chain)
    )
    expect(payoffChainFor('Basketball', 2)).toBe('basketball')
    expect(payoffChainFor(null, 3)).toBe('rotation')
    expect(payoffClips('basketball')).toEqual([
      'bodyweight_squat',
      'jump_squat',
      'basketball_dunk',
      'bodyweight_squat',
    ])
    expect(payoffClips('power')).toEqual([
      'bodyweight_squat',
      'jump_squat',
      'box_jump',
      'bodyweight_squat',
    ])
    expect(payoffClips('endurance')).toEqual(['lunge', 'jump_squat', 'sprint', 'lunge'])
    expect(payoffClips('rotation')).toEqual(['lunge', 'woodchop', 'split_squat_jump', 'lunge'])
    expect(payoffClips('strength')).toEqual([
      'bodyweight_squat',
      'broad_jump',
      'sprint',
      'bodyweight_squat',
    ])
  })

  it('puts the ball through the rim at the slam and lands on the squat', () => {
    const dunk = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64.basketball_dunk))
    const ball = sampleMotion(dunk, 1.5)
      .propM!.slice(0, 3)
      .map((row) => row[3])
    expect(Math.hypot(...ball.map((v, i) => v - HOOP.rim[i]))).toBeLessThan(0.002)
    const landed = sampleMotion(dunk, 2)
    const squat = sampleMotion(decodeMotion(base64ToBytes(MOTION_BASE64.bodyweight_squat)), 1.733)
    const apart = JOINT_NAMES.map((j) =>
      Math.hypot(...landed.joints[j].map((v, i) => v - squat.joints[j][i]))
    )
    expect(Math.max(...apart)).toBeLessThan(0.0003)
  })
})

describe('payoff timeline', () => {
  it.each(
    CASES.flatMap(([chain, sport, category]) =>
      ATHLETES.map((a) => [chain, a, sport, category] as const)
    )
  )(
    '%s (%s) stays finite through the opening, every phase, a replay and Reduce Motion',
    (_chain, athlete, sport, categoryId) => {
      const player = createPayoffSequencePlayer({ sport, categoryId, athlete })
      let bad: string | null = null
      let frames = 0
      const check = (label: string) => (block: Float32Array, at: number) => {
        frames++
        const i = firstBad(block)
        if (i >= 0) bad ??= `${label} @${at.toFixed(3)} float ${i}`
        const { strength } = player.getInk()
        if (strength !== 0 && !(strength >= 0.28 && strength <= 1))
          bad ??= `${label} ink ${strength}`
      }
      let t = play(player, 0, 8, check('open'))
      for (const phase of PAYOFF_PHASES) {
        player.selectPhase(phase)
        t = play(player, t, 4, check(phase))
      }
      player.replay()
      t = play(player, t, 1.1, check('replay'))
      // interrupted in the middle of a blend
      player.selectPhase('sharpen')
      player.selectPhase('train')
      t = play(player, t, 2, check('interrupt'))
      player.setReduceMotion(true)
      for (const phase of PAYOFF_PHASES) {
        player.selectPhase(phase)
        check(`still ${phase}`)(player.packed(t), t)
      }
      expect(bad).toBeNull()
      expect(frames).toBeGreaterThan(1300)
    }
  )

  it('keeps every bone a rotation and moves without a jump', () => {
    for (const [chain, sport, categoryId] of CASES) {
      const player = createPayoffSequencePlayer({ sport, categoryId })
      const pelvis = JOINT_NAMES.indexOf('pelvis') * 16
      let last: number | null = null
      let step = 0
      let skew = 0
      play(player, 0, 7, (b) => {
        for (let o = 0; o < BONE_FLOATS; o += 16) {
          const dot = (p: number, q: number) =>
            b[o + p] * b[o + q] + b[o + p + 1] * b[o + q + 1] + b[o + p + 2] * b[o + q + 2]
          skew = Math.max(
            skew,
            Math.abs(dot(0, 0) - 1),
            Math.abs(dot(8, 8) - 1),
            Math.abs(dot(0, 8))
          )
        }
        // where the hips are on screen, metres
        const [x, y, z] = b.subarray(pelvis + 12, pelvis + 15)
        const at = x * b[BONE_FLOATS] + y * b[BONE_FLOATS + 1] - b[BONE_FLOATS + 3]
        if (last !== null) step = Math.max(step, Math.abs(at - last))
        last = at
        expect(z).toBeGreaterThan(0.3)
      })
      expect({ chain, skewed: skew > 1e-5, jumped: step > 0.05 }).toEqual({
        chain,
        skewed: false,
        jumped: false,
      })
    }
  })

  it('films the dunk from the front of the board and never shows its back', () => {
    const player = createPayoffSequencePlayer({ sport: 'basketball' })
    const during: number[] = []
    const withHoop: number[] = []
    const watch = (b: Float32Array, at: number) => {
      if (at > 2.9 && at < PAYOFF_TIMES.land - 0.15) during.push(yaw(b))
      if (shown(slot(b, 2))) withHoop.push(yaw(b))
    }
    let t = play(player, 0, 7, watch)
    player.selectPhase('sharpen')
    t = play(player, t, 1, (b) => watch(b, 0))
    player.selectPhase('build')
    play(player, t, 2, (b) => watch(b, 0))
    expect(Math.min(...during)).toBeGreaterThan(-120)
    expect(Math.max(...during)).toBeLessThan(-104)
    expect(withHoop.length).toBeGreaterThan(100)
    expect(Math.max(...withHoop)).toBeLessThan(-90)
  })

  it('shows the ball only from the gather to the landing, and the hoop only around the dunk', () => {
    const player = createPayoffSequencePlayer({ sport: 'basketball' })
    const seen: Record<string, [boolean, boolean]> = {}
    play(player, 0, 6, (b, at) => {
      seen[at.toFixed(2)] = [shown(slot(b, 0)), shown(slot(b, 2))]
    })
    expect(seen['1.00']).toEqual([false, false])
    expect(seen['2.00']).toEqual([false, false])
    expect(seen['3.00']).toEqual([true, true])
    expect(seen['4.00']).toEqual([true, true])
    expect(seen['6.00']).toEqual([false, false])
  })

  it('stands the box under the box jump only', () => {
    const player = createPayoffSequencePlayer({
      sport: 'volleyball',
      categoryId: 2,
    })
    const boxAt: Record<string, number> = {}
    play(player, 0, 6, (b, at) => {
      boxAt[at.toFixed(2)] = slot(b, 2)[10]
    })
    expect([boxAt['1.00'], boxAt['3.00'], boxAt['6.00']]).toEqual([0, 1, 0])
  })

  it('keeps the ponytail on the head and calm through every blend', () => {
    for (const [chain, sport, categoryId] of CASES) {
      const player = createPayoffSequencePlayer({
        sport,
        categoryId,
        athlete: 'female',
      })
      const head = JOINT_NAMES.indexOf('head') * 16
      let tip: number[] | null = null
      let step = 0
      let root = 0
      let reach = 0
      play(player, 0, 7, (b) => {
        const point = (k: number) => [0, 1, 2].map((r) => b[BONE_FLOATS + SCENE_TAIL + k * 4 + r])
        const tie = [0, 1, 2].map(
          (r) => b[head + 12 + r] + 0.046 * b[head + 4 + r] + 0.798 * b[head + 8 + r]
        )
        const from = (p: number[]) => p.map((v, r) => v - tie[r])
        root = Math.max(root, Math.hypot(...from(point(0))))
        const now = from(point(9))
        reach = Math.max(reach, Math.hypot(...now))
        if (tip) step = Math.max(step, Math.hypot(...now.map((v, r) => v - tip![r])))
        tip = now
      })
      expect(player.packed(7)[BONE_FLOATS + SCENE_HAIR]).toBe(1)
      expect({
        chain,
        loose: root > 0.02,
        stretched: reach > 0.42,
        whipped: step > 0.09,
      }).toEqual({
        chain,
        loose: false,
        stretched: false,
        whipped: false,
      })
    }
  })
})

describe('payoff phases', () => {
  it('walks the phases once, in order, then rests in the base', () => {
    const told: PayoffPhaseInfo[] = []
    const player = createPayoffSequencePlayer({
      sport: 'basketball',
      onChange: (i) => told.push(i),
    })
    expect(player.getPhaseInfo()).toMatchObject({
      phase: 'build',
      cue: 'build',
      beat: 'squat',
    })
    play(player, 0, 6)
    expect(told.map((i) => `${i.phase}/${i.beat}/${i.cue}`)).toEqual([
      'train/jump/train',
      'sharpen/gather/sharpen',
      'sharpen/takeoff/sharpen',
      'sharpen/slam/sharpen',
      'build/land/ready',
    ])
    expect(player.getPhaseInfo().progress).toEqual([1, 0, 0])
  })

  it('answers a tap at once, and replays from the start', () => {
    const player = createPayoffSequencePlayer({
      sport: 'soccer',
      categoryId: 1,
    })
    let t = play(player, 0, 5)
    player.selectPhase('train')
    expect(player.getPhaseInfo()).toMatchObject({
      mode: 'train',
      phase: 'train',
      progress: [0, 1, 0],
    })
    t = play(player, t, 5)
    expect(player.getPhaseInfo().phase).toBe('train')
    player.selectPhase('sharpen')
    t = play(player, t, 1)
    expect(player.getPhaseInfo().phase).toBe('sharpen')
    t = play(player, t, 3)
    expect(player.getPhaseInfo()).toMatchObject({
      phase: 'build',
      cue: 'ready',
    })
    player.replay()
    expect(player.getPhaseInfo()).toMatchObject({
      mode: 'open',
      phase: 'build',
      progress: [0, 0, 0],
    })
    play(player, t, 2)
    expect(player.getPhaseInfo().phase).toBe('train')
  })

  it('holds one pose for each phase under Reduce Motion, whatever the clock says', () => {
    const player = createPayoffSequencePlayer({
      sport: 'basketball',
      reduceMotion: true,
    })
    const poses = PAYOFF_PHASES.map((phase) => {
      player.selectPhase(phase)
      const first = player.packed(0).slice()
      expect(player.packed(9)).toEqual(first)
      expect(player.getPhaseInfo()).toMatchObject({ phase, cue: phase })
      return first
    })
    expect(poses[0]).not.toEqual(poses[1])
    expect(poses[1]).not.toEqual(poses[2])
    player.replay()
    expect(player.getPhaseInfo().phase).toBe('sharpen')
  })

  it('holds its place when the host clock pauses or restarts', () => {
    const player = createPayoffSequencePlayer({ sport: 'basketball' })
    const t = play(player, 0, 2)
    const at = player.getPhaseInfo().progress
    player.packed(t)
    player.packed(0)
    expect(player.getPhaseInfo().progress).toEqual(at)
    player.packed(FRAME)
    expect(player.getPhaseInfo().progress[1]).toBeGreaterThan(at[1])
  })

  it('never draws a working muscle too faintly to ink', () => {
    expect(inkStrength(0)).toBe(0)
    expect(inkStrength(0.12)).toBe(0.28)
    expect(inkStrength(2)).toBe(1)
  })
})

describe('payoff apparatus', () => {
  const bounds = (bone: number, prop: 'basketball' | null, env: 'hoop' | null) => {
    const { consts } = createPayoffSequencePlayer({ sport: 'basketball' })
    const [, { v, i }] = meshesForClip({ ...consts, prop, env })
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
    const lo = [Infinity, Infinity, Infinity]
    const hi = [-Infinity, -Infinity, -Infinity]
    const materials = new Set<number>()
    const count = v.length / VERTEX_FLOATS
    for (let k = 0; k < count; k++) {
      expect(bytes[k * VERTEX_BYTES + 32]).toBe(bone)
      materials.add(v[k * VERTEX_FLOATS + 3])
      for (let r = 0; r < 3; r++) {
        lo[r] = Math.min(lo[r], v[k * VERTEX_FLOATS + r])
        hi[r] = Math.max(hi[r], v[k * VERTEX_FLOATS + r])
      }
    }
    expect(Math.max(...i)).toBeLessThan(count)
    return { lo, hi, materials: [...materials].sort((a, b) => a - b) }
  }

  it('builds the ball on the prop bone', () => {
    const { lo, hi, materials } = bounds(BONE_PROP, 'basketball', null)
    for (let r = 0; r < 3; r++) {
      expect(hi[r]).toBeCloseTo(BASKETBALL_RADIUS, 2)
      expect(lo[r]).toBeCloseTo(-BASKETBALL_RADIUS, 2)
    }
    expect(materials).toEqual([10])
  })

  it('builds the hoop on the environment bone, standing on the floor behind the rim', () => {
    const { lo, hi, materials } = bounds(BONE_ENV, null, 'hoop')
    expect(lo[2]).toBeCloseTo(0, 3)
    expect(hi[2]).toBeCloseTo(HOOP.board.centre[2] + HOOP.board.half[2], 2)
    expect(hi[1]).toBeLessThan(HOOP.rim[1] + HOOP.rimRadius + 0.03)
    expect(lo[1]).toBeLessThan(HOOP.pole.y)
    expect(materials).toEqual([6, 12, 13, 14, 15, 16])
  })

  it('leaves the shader alone where nothing fades', () => {
    expect(CHALK_SHADER).toContain('if(v.gone>0.)')
    expect(CHALK_SHADER).toContain('out.gone=select(0.,scene.hair.y,v.joints.x==57u);')
  })
})
