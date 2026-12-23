import { MOTION_BASE64, PAYOFF_MOTION_BASE64 } from '../../assets/exercise-figure'
import {
  PAYOFF_PHASES,
  PAYOFF_TIMES,
  createPayoffSequencePlayer,
  payoffChainFor,
  payoffClips,
  type PayoffChainId,
  type PayoffPhaseInfo,
  type PayoffSequencePlayer,
} from '../exerciseFigure/chalk/payoffSequence'
import { BONE_ENV, BONE_PROP, BONE_PROP2, hasSportGear } from '../exerciseFigure/chalk/apparatus'
import { meshesForClip } from '../exerciseFigure/chalk/meshes'
import { CHALK_MUSCLE_REGIONS } from '../exerciseFigure/chalk/muscles'
import { CHALK_PALETTE_FLOATS, chalkPalette } from '../exerciseFigure/chalk/palette'
import { BONE_FLOATS, SCENE_HAIR, SCENE_TAIL } from '../exerciseFigure/chalk/renderer'
import { VERTEX_BYTES, VERTEX_FLOATS } from '../exerciseFigure/chalk/sculpt'
import { CHALK_GEAR_SHADER, CHALK_SHADER } from '../exerciseFigure/chalk/shader'
import { JOINT_NAMES, base64ToBytes, decodeMotion, sampleMotion } from '../exerciseFigure/motion'
import { BALL_RADIUS, BASKETBALL_RADIUS, HOOP, VENUE } from '../exerciseFigure/rig/constants'
import { SKIN_TONES } from '../exerciseFigure/skinTone'
import { ALL_SPORTS } from '../sportTokens'

const FRAME = 1 / 60
/** Offsets of the lit skin, its shadow and the shorts in the chalk palette (`chalkPalette`). */
const SKIN = 40
const SHORTS = 14 * 4
const CASES: [PayoffChainId, string, number | null][] = [
  ['basketball', 'basketball', null],
  // Sports with no move of their own show their training category's chain.
  ['endurance', 'lacrosse', 1],
  ['power', 'gymnastics', 2],
  ['rotation', 'golf', 3],
  ['strength', 'wrestling', 4],
  ['soccer', 'soccer', 1],
  ['volleyball', 'volleyball', 2],
  ['pickleball', 'pickleball', 3],
  ['football', 'football', 4],
  ['weightlifting', 'weightlifting', 4],
  ['fitness', 'general-fitness', 2],
  ['track', 'track-sprints-jumps', 2],
  ['tennis', 'tennis', 3],
  ['baseball', 'baseball', 3],
  ['softball', 'softball', 3],
  ['badminton', 'badminton', 3],
]
/** What each move built by `build-sport-payoffs.py` lands in, and when. */
const MOVES: {
  sport: string
  clip: keyof typeof PAYOFF_MOTION_BASE64
  base: 'bodyweight_squat' | 'lunge'
  into: number
  land: number
}[] = [
  { sport: 'soccer', clip: 'soccer_strike', base: 'lunge', into: 2.02, land: 2.25 },
  {
    sport: 'volleyball',
    clip: 'volleyball_spike',
    base: 'bodyweight_squat',
    into: 2.2,
    land: 2.25,
  },
  { sport: 'pickleball', clip: 'pickleball_drop', base: 'lunge', into: 1.95, land: 2.25 },
  {
    sport: 'football',
    clip: 'gridiron_catch',
    base: 'bodyweight_squat',
    into: 52 / 30,
    land: 2,
  },
  { sport: 'track-distance', clip: 'track_finish', base: 'lunge', into: 2, land: 2.25 },
  { sport: 'tennis', clip: 'tennis_forehand', base: 'lunge', into: 1.95, land: 2.25 },
  { sport: 'baseball', clip: 'baseball_swing', base: 'lunge', into: 1.95, land: 2.25 },
  { sport: 'softball', clip: 'softball_swing', base: 'lunge', into: 1.95, land: 2.25 },
  {
    sport: 'badminton',
    clip: 'badminton_smash',
    base: 'bodyweight_squat',
    into: 2.5,
    land: 2.25,
  },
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

  it('gives Wave 1 its own move, both track events the same one, and Wave 2 its category', () => {
    const slugs = ALL_SPORTS.map((sport) => [sport, payoffChainFor(sport, 1)] as const)
    expect(slugs).toHaveLength(28)
    expect(slugs.filter(([, chain]) => chain !== 'endurance').map(([sport]) => sport)).toEqual(
      expect.arrayContaining([...MOVES.map(({ sport }) => sport), 'weightlifting'])
    )
    expect(slugs.filter(([, chain]) => chain === 'endurance')).toHaveLength(15)
    expect(payoffChainFor('track-distance', 1)).toBe('track')
    expect(payoffChainFor('track-sprints-jumps', 2)).toBe('track')
  })

  it.each(MOVES)('$clip lands on its base motion', ({ clip, base, into, land }) => {
    const move = sampleMotion(decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64[clip])), land)
    const goal = sampleMotion(decodeMotion(base64ToBytes(MOTION_BASE64[base])), into)
    const apart = JOINT_NAMES.map((j) =>
      Math.hypot(...move.joints[j].map((v, i) => v - goal.joints[j][i]))
    )
    expect(Math.max(...apart)).toBeLessThan(0.004)
  })

  it('stands the lifter in the squat with the bar locked out', () => {
    const move = sampleMotion(
      decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64.clean_and_jerk)),
      2.25
    )
    const goal = sampleMotion(decodeMotion(base64ToBytes(MOTION_BASE64.bodyweight_squat)), 2.86)
    for (const j of ['ball_l', 'ball_r', 'pelvis'])
      expect(Math.hypot(...move.joints[j].map((v, i) => v - goal.joints[j][i]))).toBeLessThan(0.004)
    const bar = move.propM![2][3] + 0.20195
    expect(bar).toBeGreaterThan(move.joints.head[2] + 0.2)
    expect(Math.abs(bar - move.joints.hand_l[2])).toBeLessThan(0.12)
  })

  it('reads a payoff only when its sport plays', () => {
    const getters = Object.values(Object.getOwnPropertyDescriptors(PAYOFF_MOTION_BASE64))
    expect(getters.length).toBe(11)
    expect(getters.every(({ get }) => typeof get === 'function')).toBe(true)
  })

  it('keeps every shoe on or above the floor, and planted shoes still', () => {
    const bad: string[] = []
    for (const clip of Object.keys(PAYOFF_MOTION_BASE64) as (keyof typeof PAYOFF_MOTION_BASE64)[]) {
      const motion = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64[clip]))
      let last: ReturnType<typeof sampleMotion> | null = null
      for (let t = 0; t < 2; t += FRAME) {
        const pose = sampleMotion(motion, t)
        for (const j of ['ball_l', 'ball_r']) {
          const [x, y, z] = pose.joints[j]
          if (z < 0) bad.push(`${clip} ${j} under the floor at ${t.toFixed(2)}`)
          const was = last?.joints[j]
          if (was && z < 0.0095 && was[2] < 0.0095 && Math.hypot(x - was[0], y - was[1]) > 0.014)
            bad.push(`${clip} ${j} slides at ${t.toFixed(2)}`)
        }
        last = pose
      }
    }
    expect(bad).toEqual([])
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
        const { glow } = player.getInk()
        if (!(glow >= 0 && glow <= 1)) bad ??= `${label} glow ${glow}`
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
      sport: 'general-fitness',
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
      sport: 'lacrosse',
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
})

describe('payoff muscle glow', () => {
  interface Lit {
    at: number
    glow: number
    muscles: string
  }
  /** The glow of every frame over `seconds`. */
  function glows(player: PayoffSequencePlayer, seconds: number, from = 0): Lit[] {
    const seen: Lit[] = []
    play(player, from, seconds, (_, at) => {
      const { glow, primary } = player.getInk()
      seen.push({ at, glow, muscles: primary.join() })
    })
    return seen
  }
  const between = (seen: Lit[], a: number, b: number) =>
    seen.filter(({ at }) => at >= a && at <= b).map(({ glow }) => glow)
  const opening = (sport: string, categoryId: number | null, seconds = 8) =>
    glows(createPayoffSequencePlayer({ sport, categoryId }), seconds)

  it('charges the squat, springs the jump, launches the dunk and slams it clean', () => {
    const seen = opening('basketball', null)
    expect(seen[0].glow).toBeLessThan(0.02)
    expect(Math.min(...between(seen, 0.45, 0.95))).toBeGreaterThanOrEqual(0.95)
    expect(Math.min(...between(seen, 1.65, 1.72))).toBeGreaterThanOrEqual(0.95)
    // The run-up and gather: dunk 0.17 to 0.5 s.
    expect(Math.max(...between(seen, 2, 2.39))).toBe(0)
    // The plant and takeoff: dunk 0.77 to 0.98 s.
    expect(Math.min(...between(seen, 2.72, 2.95))).toBeGreaterThanOrEqual(0.95)
    // The slam: dunk 1.35 to 1.6 s.
    expect(Math.max(...between(seen, 3.4, 3.69))).toBe(0)
    const landing = Math.max(...between(seen, 3.75, PAYOFF_TIMES.land))
    expect(landing).toBeGreaterThan(0.4)
    expect(landing).toBeLessThan(0.5)
    // The athlete stands up clean, and the calves do not stay lit.
    expect(Math.max(...between(seen, PAYOFF_TIMES.land + 0.05, 6))).toBe(0)
    expect(seen.find(({ at }) => at > 5)!.muscles).toBe('quads,glutes')
  })

  it('launches a chosen dunk from a clean run-up too', () => {
    const player = createPayoffSequencePlayer({ sport: 'basketball' })
    const t = play(player, 0, 5.5)
    player.selectPhase('sharpen')
    const seen = glows(player, 3, t)
    expect(Math.max(...between(seen, 0, 0.6))).toBe(0)
    expect(Math.max(...between(seen, 0.9, 1.2))).toBe(1)
    expect(Math.max(...between(seen, 1.65, 1.88))).toBe(0)
  })

  it.each(CASES)('%s rests and lights up in every phase', (_chain, sport, categoryId) => {
    const seen = opening(sport, categoryId)
    const { train, sharpen, land } = PAYOFF_TIMES
    for (const [a, b] of [
      [0, train],
      [train, sharpen],
      [sharpen, land],
    ]) {
      const phase = between(seen, a, b)
      expect(Math.min(...phase)).toBeLessThanOrEqual(0.25)
      expect(Math.max(...phase)).toBeGreaterThanOrEqual(0.9)
    }
  })

  it.each(CASES)('%s never snaps, and never hatches', (_chain, sport, categoryId) => {
    const player = createPayoffSequencePlayer({ sport, categoryId })
    let last: Lit | null = null
    let step = 0
    let snap = 0
    let hatched = 0
    const watch = () => {
      const { glow, primary, supporting } = player.getInk()
      const muscles = primary.join()
      hatched += supporting.length
      if (last) step = Math.max(step, Math.abs(glow - last.glow))
      // Different muscles may only take over while next to nothing is lit.
      if (last && last.muscles !== muscles) snap = Math.max(snap, last.glow, glow)
      last = { at: 0, glow, muscles }
    }
    let t = play(player, 0, 8, watch)
    for (const phase of ['train', 'build', 'sharpen', 'build', 'sharpen', 'train'] as const) {
      player.selectPhase(phase)
      t = play(player, t, 1.3, watch)
    }
    expect(hatched).toBe(0)
    expect(step).toBeLessThan(0.3)
    expect(snap).toBeLessThan(0.25)
  })

  it('peaks each sprint stride while a foot is on the floor', () => {
    const sprint = decodeMotion(base64ToBytes(MOTION_BASE64.sprint))
    const player = createPayoffSequencePlayer({ sport: 'lacrosse', categoryId: 1 })
    const seen = glows(player, 4.1).filter(({ at }) => at > 2.4)
    const peaks = seen.filter(
      ({ glow }, i) =>
        i && i < seen.length - 1 && glow > seen[i - 1].glow && glow >= seen[i + 1].glow
    )
    expect(peaks.length).toBeGreaterThanOrEqual(3)
    // One pulse per full 0.5 s stride, centred on ground contact at 0.09 s.
    const { ball_l, ball_r } = sampleMotion(sprint, 0.09).joints
    expect(Math.min(ball_l[2], ball_r[2])).toBeLessThan(0.015)
    expect(Math.min(...peaks.map(({ glow }) => glow))).toBeGreaterThan(0.9)
    expect(Math.min(...seen.map(({ glow }) => glow))).toBeLessThan(0.2)
  })

  it('stays at or below three flashes a second across every chain', () => {
    const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    const luminance = (rgb: readonly number[]) =>
      0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2])
    // The pigment fades over shorts and over every skin tone, on both boards.
    const surfaces = (['chalkboard', 'whiteboard'] as const).flatMap((scheme) =>
      SKIN_TONES.flatMap((tone) => {
        const palette = chalkPalette('', 'basketball', scheme, tone)
        const marker = palette.slice(4, 7)
        return [SKIN, SKIN + 4, SHORTS].map((at) => ({ marker, under: palette.slice(at, at + 3) }))
      })
    )
    expect(surfaces).toHaveLength(30)
    const worstFlashes = (samples: { at: number; glow: number }[]) =>
      Math.max(...surfaces.map((surface) => flashesOver(samples, surface)))

    const flashesOver = (
      samples: { at: number; glow: number }[],
      { marker, under }: { marker: Float32Array; under: Float32Array }
    ) => {
      const lumAt = (glow: number) =>
        luminance([0, 1, 2].map((i) => under[i] * (1 - glow) + marker[i] * glow))
      // Collect alternating extrema where luminance moved by at least 0.10 (WCAG flash threshold).
      const flips: number[] = []
      let dir: -1 | 0 | 1 = 0
      let anchor = lumAt(samples[0].glow)
      let extremum = anchor
      let extremumAt = samples[0].at
      for (const { at, glow } of samples) {
        const lum = lumAt(glow)
        if (dir === 0) {
          if (Math.abs(lum - anchor) >= 0.1) {
            dir = lum > anchor ? 1 : -1
            flips.push(at)
            extremum = lum
            extremumAt = at
          }
        } else if ((dir === 1 && lum >= extremum) || (dir === -1 && lum <= extremum)) {
          extremum = lum
          extremumAt = at
        } else if (Math.abs(lum - extremum) >= 0.1) {
          dir = dir === 1 ? -1 : 1
          flips.push(extremumAt)
          extremum = lum
          extremumAt = at
        }
      }
      let maxSwings = 0
      for (let i = 0; i < flips.length; i++) {
        let j = i
        while (j < flips.length && flips[j] - flips[i] <= 1.0) j++
        maxSwings = Math.max(maxSwings, j - i)
      }
      // One flash is a pair of opposing transitions (up + down).
      return maxSwings / 2
    }

    for (const [chain, sport, categoryId] of CASES) {
      const opening = createPayoffSequencePlayer({ sport, categoryId })
      expect({ chain, phase: 'opening', overLimit: worstFlashes(glows(opening, 10)) > 3 }).toEqual({
        chain,
        phase: 'opening',
        overLimit: false,
      })
      for (const phase of PAYOFF_PHASES) {
        const player = createPayoffSequencePlayer({ sport, categoryId })
        player.selectPhase(phase)
        const samples: { at: number; glow: number }[] = []
        let at = 0
        play(player, 0, 6, () => {
          samples.push({ at, glow: player.getInk().glow })
          at += FRAME
        })
        expect({ chain, phase, overLimit: worstFlashes(samples) > 3 }).toEqual({
          chain,
          phase,
          overLimit: false,
        })
      }
    }
  })

  it('stays at or below three saturated-red flashes a second, taps a second apart included', () => {
    const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    const surfaces = (['chalkboard', 'whiteboard'] as const).flatMap((scheme) =>
      SKIN_TONES.flatMap((tone) => {
        const palette = chalkPalette('', 'basketball', scheme, tone)
        const marker = palette.slice(4, 7)
        return [SKIN, SKIN + 4, SHORTS].map((at) => ({ marker, under: palette.slice(at, at + 3) }))
      })
    )
    // WCAG's red flash: (R - G - B) x 320 moves by more than 20, to or from a colour whose red
    // is at least 80% of its light.
    const flashesOver = (samples: Lit[], { marker, under }: (typeof surfaces)[number]) => {
      const u0 = under[0]
      const u1 = under[1]
      const u2 = under[2]
      const d0 = marker[0] - u0
      const d1 = marker[1] - u1
      const d2 = marker[2] - u2
      let lastGlow = NaN
      let lastLevel = 0
      let lastSat = false
      const evalRed = (glow: number) => {
        if (glow === lastGlow) return
        const r = toLinear(u0 + d0 * glow)
        const g = toLinear(u1 + d1 * glow)
        const b = toLinear(u2 + d2 * glow)
        lastGlow = glow
        lastLevel = Math.max(0, r - g - b) * 320
        lastSat = r / (r + g + b) >= 0.8
      }
      const flips: number[] = []
      let dir = 0
      evalRed(samples[0].glow)
      let extLevel = lastLevel
      let extSat = lastSat
      let extremumAt = samples[0].at
      for (const { at, glow } of samples) {
        evalRed(glow)
        const change = lastLevel - extLevel
        if (dir && change * dir >= 0) {
          extLevel = lastLevel
          extSat = lastSat
          extremumAt = at
        } else if (Math.abs(change) > 20 && (lastSat || extSat)) {
          flips.push(dir ? extremumAt : at)
          dir = Math.sign(change)
          extLevel = lastLevel
          extSat = lastSat
          extremumAt = at
        }
      }
      let maxSwings = 0
      for (let i = 0, j = 0; i < flips.length; i++) {
        while (j < flips.length && flips[j] - flips[i] <= 1) j++
        if (j - i > maxSwings) maxSwings = j - i
      }
      return maxSwings / 2
    }
    const worst = (samples: Lit[]) => Math.max(...surfaces.map((s) => flashesOver(samples, s)))

    let most = 0
    const over: string[] = []
    const check = (label: string, samples: Lit[]) => {
      const flashes = worst(samples)
      most = Math.max(most, flashes)
      if (flashes > 3) over.push(`${label}: ${flashes}`)
    }
    for (const [chain, sport, categoryId] of CASES) {
      check(`${chain} opening`, opening(sport, categoryId, 10))
      for (const phase of PAYOFF_PHASES) {
        const player = createPayoffSequencePlayer({ sport, categoryId })
        player.selectPhase(phase)
        check(`${chain} ${phase}`, glows(player, 6))
      }
      const player = createPayoffSequencePlayer({ sport, categoryId })
      const tapped = glows(player, 5)
      for (const phase of ['train', 'build', 'sharpen', 'build', 'sharpen', 'train'] as const) {
        const from = tapped[tapped.length - 1].at
        player.selectPhase(phase)
        tapped.push(...glows(player, 1, from).map((lit) => ({ ...lit, at: lit.at + from })))
      }
      check(`${chain} taps`, tapped)
    }
    expect(over).toEqual([])
    // The Ember marker is saturated red, so this has something to count.
    expect(most).toBeGreaterThanOrEqual(1)
  }, 30_000)

  it('holds build and train lit, and sharpen clean, under Reduce Motion', () => {
    for (const [, sport, categoryId] of CASES) {
      const player = createPayoffSequencePlayer({ sport, categoryId, reduceMotion: true })
      const held = PAYOFF_PHASES.map((phase) => {
        player.selectPhase(phase)
        player.packed(0)
        return player.getInk().glow
      })
      expect(held).toEqual([1, 1, 0])
    }
  })

  it('fades the pigment and leaves the muscle flags whole', () => {
    const g = globalThis as Record<string, unknown>
    g.GPUBufferUsage ??= { UNIFORM: 1, COPY_DST: 2, VERTEX: 32, INDEX: 64 }
    g.GPUTextureUsage ??= { RENDER_ATTACHMENT: 1, TEXTURE_BINDING: 2, COPY_SRC: 4, COPY_DST: 8 }
    // A GPU that swallows everything but the last palette written.
    const anything: unknown = new Proxy(() => {}, {
      get: () => anything,
      apply: () => anything,
    })
    let live = new Float32Array()
    const device = {
      queue: {
        writeBuffer(_b: unknown, _o: number, data: ArrayBuffer, offset: number, bytes: number) {
          if (bytes === CHALK_PALETTE_FLOATS * 4)
            live = new Float32Array(data.slice(offset, offset + bytes))
        },
        writeTexture() {},
        submit() {},
      },
    }
    const gpu = new Proxy(device, {
      get: (d, k) => (k in d ? d[k as keyof typeof d] : anything),
    }) as unknown as GPUDevice
    const player = createPayoffSequencePlayer({ sport: 'basketball' })
    const palette = chalkPalette('', 'basketball', 'chalkboard')
    const before = palette.slice()
    const renderer = player.createRenderer(gpu, {
      format: 'rgba8unorm',
      width: 100,
      height: 120,
      palette,
    })
    let dimmed = 0
    play(player, 0, 5, (block) => {
      renderer.render(anything as GPUTextureView, block)
      const { glow, primary } = player.getInk()
      if (glow > 0.1 && glow < 0.9) dimmed++
      expect(live[7]).toBeCloseTo(Math.max(1 - glow, 0.002), 6)
      expect(Array.from(live.subarray(8, 24))).toEqual(
        CHALK_MUSCLE_REGIONS.map((name) => Number(glow > 0.005 && primary.includes(name)))
      )
      expect(live.slice(24, 40).every((v) => v === 0)).toBe(true)
    })
    expect(dimmed).toBeGreaterThan(20)
    // The caller's own palette is never written to.
    expect(palette).toEqual(before)
  })

  it('leaves every exercise demo inked in full', () => {
    for (const slug of ['', 'back_squat', 'jump_squat', 'cable_woodchop'])
      for (const scheme of ['chalkboard', 'whiteboard'] as const)
        expect(chalkPalette(slug, 'basketball', scheme)[7]).toBe(0)
  })

  it('fades the fill, its edge, its contour and its seal together', () => {
    // Both passes take the brighter side, and the payoff leaves both sides to the palette.
    expect(CHALK_SHADER).toContain(
      'fn sideFade()->vec2f{return max(vec2f(paint.marker.w),scene.hair.zw);}'
    )
    expect(CHALK_SHADER.match(/let fades=sideFade\(\);/g)).toHaveLength(2)
    expect(CHALK_SHADER).toContain(
      'let fade=min(fades.x,fades.y);\n let glow=1.-clamp(fade,0.,1.);'
    )
    expect(CHALK_SHADER).toContain('let glow=1.-clamp(min(fades.x,fades.y),0.,1.);')
    expect(CHALK_SHADER).toContain('col=mix(col,mix(band,tint,inside),line*glow);')
    expect(CHALK_SHADER).toContain(
      'if(inside>.86){if(glow>=.999){material=8.;}else if(material<3.5){material=10.+material;}}'
    )
    expect(CHALK_SHADER).toContain('let fadeEdge=1.-smoothstep(0.,.85,glow);')
    expect(CHALK_SHADER).toContain(
      'if(activeCount>0. && muscle<.5 && !(baseMat==3. && activeCount>=3.)){'
    )
    expect(CHALK_SHADER).toContain('min(1.,activeCount*.77)*contour')
    expect(CHALK_SHADER).toContain(
      'if(activeCount>=6. && (baseMat==3. || mat==8. || isFade) && coverage==1.){shaded=mix(shaded,paint.marker.rgb,contour);}'
    )
  })
})

describe('payoff gear', () => {
  const own = CASES.filter(([, sport]) => sport !== 'basketball').slice(4)

  it.each(own)('%s builds a mesh the GPU can take', (_chain, sport, categoryId) => {
    const { consts } = createPayoffSequencePlayer({ sport, categoryId })
    if (!consts.prop && !consts.env) throw new Error('no gear')
    const [, { v, i }] = meshesForClip(consts)
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
    const count = v.length / VERTEX_FLOATS
    expect(count).toBeLessThan(65536)
    expect(Math.max(...i)).toBeLessThan(count)
    // A buffer write must be a multiple of four bytes, so 16-bit indices come in pairs.
    expect(i.length % 2).toBe(0)
    expect(v.every(Number.isFinite)).toBe(true)
    const bones = new Set<number>()
    for (let k = 0; k < count; k++) bones.add(bytes[k * VERTEX_BYTES + 32])
    expect([...bones].sort()).toEqual(
      [consts.prop && BONE_PROP, consts.prop2 && BONE_PROP2, consts.env && BONE_ENV].filter(Boolean)
    )
  })

  it.each(own.filter(([chain]) => chain !== 'fitness' && chain !== 'track'))(
    '%s holds its gear only through its own move',
    (_chain, sport, categoryId) => {
      const player = createPayoffSequencePlayer({ sport, categoryId })
      const seen: Record<string, boolean[]> = {}
      play(player, 0, 6, (b, at) => {
        seen[at.toFixed(2)] = [0, 1, 2].map((k) => shown(slot(b, k)))
      })
      const all = [true, Boolean(player.consts.prop2), Boolean(player.consts.env)]
      expect(seen['1.00']).toEqual([false, false, false])
      expect(seen['2.00']).toEqual([false, false, false])
      expect(seen['3.00']).toEqual(all)
      expect(seen['4.00']).toEqual(all)
      expect(seen['6.00']).toEqual([false, false, false])
    }
  )

  it('meets the ball with the bat, the strings, the paddle, the hand and the boot', () => {
    // Closest approach of the ball's centre to the point that strikes it, over the whole move.
    const centre = (M: number[][], along = 0) => [0, 1, 2].map((r) => M[r][3] + M[r][2] * along)
    const closest = (
      clip: keyof typeof PAYOFF_MOTION_BASE64,
      apart: (pose: ReturnType<typeof sampleMotion>) => number
    ) => {
      const motion = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64[clip]))
      let best = Infinity
      for (let t = 0.8; t < 1.8; t += 1 / 240) best = Math.min(best, apart(sampleMotion(motion, t)))
      return best
    }
    const between = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]))
    const held = (sweet: number) => (pose: ReturnType<typeof sampleMotion>) =>
      between(centre(pose.propM!, sweet), centre(pose.prop2M!))
    expect(closest('baseball_swing', held(0.573))).toBeLessThan(0.1)
    expect(closest('softball_swing', held(0.565))).toBeLessThan(0.11)
    expect(closest('tennis_forehand', held(0.485))).toBeLessThan(0.08)
    expect(closest('badminton_smash', held(0.455))).toBeLessThan(0.08)
    expect(closest('pickleball_drop', held(0.24))).toBeLessThan(0.12)
    expect(
      closest('volleyball_spike', ({ joints, propM }) =>
        between(joints.middle_01_r, centre(propM!))
      )
    ).toBeLessThan(0.2)
    expect(
      closest('soccer_strike', ({ joints, propM }) => between(joints.ball_r, centre(propM!)))
    ).toBeLessThan(0.24)
    const caught = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64.gridiron_catch))
    for (const t of [1.36, 1.6, 1.9, 2.2]) {
      const { joints, propM } = sampleMotion(caught, t)
      const hands = [0, 1, 2].map((r) => (joints.hand_l[r] + joints.hand_r[r]) / 2)
      expect(between(hands, centre(propM!))).toBeLessThan(0.24)
    }
  })

  it('keeps the badminton racquet above the floor through the follow-through', () => {
    const motion = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64.badminton_smash))
    let lowest = Infinity
    for (let t = 0; t < 2.7; t += 1 / 240) {
      const [, , z] = sampleMotion(motion, t).propM!
      // The lowest point of the head's outer edge, 0.455 m up the shaft.
      lowest = Math.min(lowest, z[3] + 0.455 * z[2] - Math.hypot(0.114 * z[0], 0.144 * z[2]))
    }
    expect(lowest).toBeGreaterThan(0.005)
  })

  it('stands the finish post on the far side only, clear of the runner', () => {
    const [, { v }] = meshesForClip(createPayoffSequencePlayer({ sport: 'track-distance' }).consts)
    // Only the post reaches both the ground and the banner in one material.
    const posts: Record<string, Set<number>> = {}
    for (let k = 0; k < v.length; k += VERTEX_FLOATS) {
      const [x, , z, material] = v.slice(k, k + 4)
      if (Math.abs(x) < 0.9) continue
      const ends = (posts[`${Math.sign(x)}:${material}`] ??= new Set())
      if (z < 0.05) ends.add(0)
      if (z > VENUE.finish_gantry.top - 0.2) ends.add(1)
    }
    const standing = Object.keys(posts).filter((key) => posts[key].size === 2)
    expect(standing.map((key) => key.split(':')[0])).toEqual(['1'])
  })

  it('takes the loaded bar away before the hands drop from it', () => {
    const player = createPayoffSequencePlayer({ sport: 'weightlifting' })
    let left = 0
    play(player, 0, 6, (b, at) => {
      if (shown(slot(b, 2))) left = at
    })
    expect(left).toBeGreaterThan(4.3)
    expect(left).toBeLessThan(4.5)
  })

  it('sends every ball over the net or under the crossbar', () => {
    const through = (
      clip: keyof typeof PAYOFF_MOTION_BASE64,
      y: number,
      slotOf: 'propM' | 'prop2M'
    ) => {
      const motion = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64[clip]))
      const at = (t: number) => [0, 1, 2].map((r) => sampleMotion(motion, t)[slotOf]![r][3])
      let last: number[] | null = null
      for (let t = 1.15; t < 2.6; t += 1 / 120) {
        const p = at(t)
        // The strike sends it along -Y, across the plane of the net.
        if (last && last[1] > y && p[1] <= y) return { x: p[0], z: p[2] }
        last = p
      }
      return null
    }
    const { volleyball_net, badminton_net, tennis_net, pickleball_net, soccer_goal } = VENUE
    const over = [
      ['volleyball_spike', volleyball_net, 'propM', BALL_RADIUS.volleyball],
      ['badminton_smash', badminton_net, 'prop2M', 0.03],
      ['tennis_forehand', tennis_net, 'prop2M', BALL_RADIUS.tennis_ball],
      ['pickleball_drop', pickleball_net, 'prop2M', BALL_RADIUS.pickleball],
    ] as const
    for (const [clip, net, slotOf, radius] of over) {
      expect([clip, through(clip, net.y, slotOf)?.z]).toEqual([clip, expect.any(Number)])
      expect(through(clip, net.y, slotOf)!.z - radius).toBeGreaterThan(net.top)
    }
    const goal = through('soccer_strike', soccer_goal.y, 'propM')!
    expect(goal.z + BALL_RADIUS.soccer_ball).toBeLessThan(soccer_goal.top)
    expect(goal.x - BALL_RADIUS.soccer_ball).toBeGreaterThan(soccer_goal.x[0])
    expect(goal.x + BALL_RADIUS.soccer_ball).toBeLessThan(soccer_goal.x[1])
  })

  it('takes the court away before a net can cross the athlete', () => {
    for (const sport of ['volleyball', 'badminton', 'tennis', 'pickleball']) {
      const player = createPayoffSequencePlayer({ sport })
      let left = 0
      play(player, 0, 6, (b, at) => {
        if (shown(slot(b, 2))) left = at
      })
      expect(left).toBeLessThan(PAYOFF_TIMES.land + 0.25)
    }
  })

  it('gives only the new gear the longer shader', () => {
    expect(CHALK_GEAR_SHADER).toContain('if(m>16.5){col=gearPaint(i32(m+.5)-17,p);}')
    // One added statement is enough for a GPU to round a demo's pixel differently.
    expect(CHALK_SHADER).not.toMatch(/gear|16\.5|26\.5|\.998/i)
    const needs = CASES.map(([chain, sport, categoryId]) => [
      chain,
      hasSportGear(createPayoffSequencePlayer({ sport, categoryId }).consts),
    ])
    expect(needs.filter(([, gear]) => !gear).map(([chain]) => chain)).toEqual([
      'basketball',
      'endurance',
      'power',
      'rotation',
      'strength',
      'fitness',
    ])
    const demos = Object.values(MOTION_BASE64).filter((data) =>
      hasSportGear(decodeMotion(base64ToBytes(data)).consts)
    )
    expect(demos).toEqual([])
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
