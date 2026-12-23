import { MOTION_BASE64, PAYOFF_MOTION_BASE64 } from '../../assets/exercise-figure'
import {
  PAYOFF_PHASES,
  PAYOFF_TIMES,
  SUPPORTING_TINT,
  createPayoffSequencePlayer,
  payoffChainFor,
  payoffClips,
  type PayoffChainId,
  type PayoffPhaseInfo,
  type PayoffSequencePlayer,
} from '../exerciseFigure/chalk/payoffSequence'
import { BONE_ENV, BONE_PROP, BONE_PROP2, hasSportGear } from '../exerciseFigure/chalk/apparatus'
import { meshesForClip, swappedMeshes } from '../exerciseFigure/chalk/meshes'
import { CHALK_MUSCLE_REGIONS } from '../exerciseFigure/chalk/muscles'
import { CHALK_PALETTE_FLOATS, chalkPalette } from '../exerciseFigure/chalk/palette'
import { BONE_FLOATS, SCENE_HAIR, SCENE_TAIL } from '../exerciseFigure/chalk/renderer'
import { REST, apply } from '../exerciseFigure/chalk/pose'
import { VERTEX_BYTES, VERTEX_FLOATS } from '../exerciseFigure/chalk/sculpt'
import { CHALK_GEAR_SHADER, CHALK_SHADER } from '../exerciseFigure/chalk/shader'
import { JOINT_NAMES, base64ToBytes, decodeMotion, sampleMotion } from '../exerciseFigure/motion'
import { BALL_RADIUS, BASKETBALL_RADIUS, HOOP, VENUE } from '../exerciseFigure/rig/constants'
import { ALL_SPORTS } from '../sportTokens'
import { CHECKED, measure } from '../../scripts/exercise-figure/payoff-check'
import { flashSurfaces, generalFlashes, redFlashes } from './support/flashes'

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
  ['sprints', 'track-sprints-jumps', 2],
  ['distance', 'track-distance', 1],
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
    base: 'lunge',
    into: 1.95,
    land: 2.25,
  },
  {
    sport: 'track-sprints-jumps',
    clip: 'block_start',
    base: 'bodyweight_squat',
    into: 2.2,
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
/** Plays up to a tap in the longest steps the player takes, for tests that judge what follows it. */
function playTo(player: PayoffSequencePlayer, tap: number) {
  for (let t = 0; t < tap - 0.1; t += 0.1) player.packed(t)
  return play(player, tap - 2 * FRAME, 2 * FRAME)
}
const firstBad = (block: Float32Array) => block.findIndex((v) => !Number.isFinite(v))
/** Camera turn, degrees. */
const yaw = (b: Float32Array) => (Math.atan2(b[BONE_FLOATS + 1], b[BONE_FLOATS]) * 180) / Math.PI
const slot = (b: Float32Array, k: number) =>
  b.slice(BONE_FLOATS + 12 + k * 16, BONE_FLOATS + 28 + k * 16)
const shown = (m: Float32Array) => m.some((v) => v !== 0)

/** A GPU that swallows everything but the palette last written and the size of each mesh drawn. */
function fakeGpu() {
  const g = globalThis as Record<string, unknown>
  g.GPUBufferUsage ??= { UNIFORM: 1, COPY_DST: 2, VERTEX: 32, INDEX: 64 }
  g.GPUTextureUsage ??= { RENDER_ATTACHMENT: 1, TEXTURE_BINDING: 2, COPY_SRC: 4, COPY_DST: 8 }
  const seen = { palette: new Float32Array(), drawn: [] as number[] }
  const anything: unknown = new Proxy(() => {}, {
    get: (_, k) =>
      k === 'drawIndexed' ? (count: number) => void seen.drawn.push(count) : anything,
    apply: () => anything,
  })
  const device = {
    queue: {
      writeBuffer(_b: unknown, _o: number, data: ArrayBuffer, offset: number, bytes: number) {
        if (bytes === CHALK_PALETTE_FLOATS * 4)
          seen.palette = new Float32Array(data.slice(offset, offset + bytes))
      },
      writeTexture() {},
      submit() {},
    },
  }
  const gpu = new Proxy(device, {
    get: (d, k) => (k in d ? d[k as keyof typeof d] : anything),
  }) as unknown as GPUDevice
  return { gpu, seen, target: anything as GPUTextureView }
}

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

  it('changes only the last move: a sport opens and rests as its training category does', () => {
    for (const [chain, sport, category] of CASES.slice(5)) {
      if (chain === 'fitness') continue
      const [one, two, own, base] = payoffClips(chain)
      const [first, second] = payoffClips(payoffChainFor('golf', category))
      expect([chain, one, two]).toEqual([chain, first, second])
      expect(PAYOFF_MOTION_BASE64).toHaveProperty(own)
      expect(base).toBe(first)
    }
  })

  it('gives Wave 1 its own move, each track event its own, and Wave 2 its category', () => {
    const slugs = ALL_SPORTS.map((sport) => [sport, payoffChainFor(sport, 1)] as const)
    expect(slugs).toHaveLength(28)
    expect(slugs.filter(([, chain]) => chain !== 'endurance').map(([sport]) => sport)).toEqual(
      expect.arrayContaining([...MOVES.map(({ sport }) => sport), 'weightlifting'])
    )
    expect(slugs.filter(([, chain]) => chain === 'endurance')).toHaveLength(15)
    expect(payoffChainFor('track-distance', 1)).toBe('distance')
    expect(payoffChainFor('track-sprints-jumps', 2)).toBe('sprints')
  })

  it.each(MOVES)('$clip lands on its base motion', ({ clip, base, into, land }) => {
    const move = sampleMotion(decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64[clip])), land)
    const goal = sampleMotion(decodeMotion(base64ToBytes(MOTION_BASE64[base])), into)
    const apart = JOINT_NAMES.map((j) =>
      Math.hypot(...move.joints[j].map((v, i) => v - goal.joints[j][i]))
    )
    expect(Math.max(...apart)).toBeLessThan(0.004)
  })

  it.each(MOVES)('$sport rests in its base without a step', ({ sport, base, into }) => {
    // Half-way into the join the move and the base are the same pose, if the chain joins on time.
    const player = createPayoffSequencePlayer({
      sport,
      categoryId: CASES.find(([, s]) => s === sport)![2],
    })
    let block = new Float32Array()
    play(player, 0, PAYOFF_TIMES.land + 0.2, (b) => (block = b.slice()))
    const goal = sampleMotion(decodeMotion(base64ToBytes(MOTION_BASE64[base])), into + 0.2)
    const apart = (['calf_l', 'calf_r', 'pelvis'] as const).map((name) => {
      const o = JOINT_NAMES.indexOf(name) * 16
      const p = apply(block, o / 16, REST[name])
      return Math.hypot(...p.map((v, i) => v - goal.joints[name][i]))
    })
    // The drawn knees sit up to 2 cm off the motion's own joints.
    expect(Math.max(...apart)).toBeLessThan(0.025)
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
    expect(getters.length).toBe(12)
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

describe('payoff pass marks', () => {
  // Foot slide, contact, grip and size, as docs/signature-moves/SPEC.md sets them.
  it.each(CHECKED.filter((sport) => sport !== 'basketball'))(
    '%s passes every mark',
    (sport) => {
      expect(measure(sport).wrong).toEqual([])
    },
    30_000
  )

  it('keeps the whole athlete inside the depth range and the frame, however far the run-up', () => {
    const out: string[] = []
    for (const [chain, sport, categoryId] of CASES.slice(5)) {
      const player = createPayoffSequencePlayer({ sport, categoryId })
      const gear = hasSportGear(player.consts)
      const ground: number[][] = []
      if (gear) {
        const [, { v }] = meshesForClip(player.consts)
        const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
        for (let k = 0; k < v.length; k += VERTEX_FLOATS)
          if (bytes[(k / VERTEX_FLOATS) * VERTEX_BYTES + 32] === BONE_ENV)
            ground.push([v[k], v[k + 1], v[k + 2]])
      }
      const watch = (b: Float32Array, at: number) => {
        const scene = b.subarray(BONE_FLOATS)
        // The court and what stands on it: whatever is inside the frame has to be drawn whole.
        const [half, tall] = [1 / scene[11], 1 / (scene[11] * 0.8)]
        const cut = ground.some((p) => {
          const along = (o: number) => p[0] * scene[o] + p[1] * scene[o + 1] + p[2] * scene[o + 2]
          if (Math.abs(along(0) - scene[3]) > half || Math.abs(along(8) - scene[7]) > tall)
            return false
          return Math.abs(along(4)) > 5
        })
        if (cut && shown(slot(b, 2)) && scene[SCENE_HAIR + 1] < 0.9)
          out.push(`${chain} court depth at ${at.toFixed(2)}`)
        for (const name of ['head', 'pelvis', 'ball_l', 'ball_r', 'hand_l', 'hand_r'] as const) {
          const p = apply(b, JOINT_NAMES.indexOf(name), REST[name])
          const along = (o: number) => p[0] * scene[o] + p[1] * scene[o + 1] + p[2] * scene[o + 2]
          // The shader's own sums, with 40 cm to spare for the body round the joint.
          const depth = 0.5 + (gear ? 0.1 : 0.125) * along(4)
          if (depth < 0.05 || depth > 0.95) out.push(`${chain} ${name} depth at ${at.toFixed(2)}`)
          // 1 is the edge of the frame, at its least width on the phone's 4:5.
          const high = (along(8) - scene[7]) * scene[11] * 0.8
          if (!name.startsWith('hand') && Math.abs(high) > 0.97)
            out.push(`${chain} ${name} out of the frame at ${at.toFixed(2)}`)
        }
      }
      const t = play(player, 0, 6, watch)
      player.replay()
      play(player, t, 2, watch)
    }
    expect(out.slice(0, 5)).toEqual([])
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

  it.each(CASES)('%s never snaps, the lit core included', (_chain, sport, categoryId) => {
    const player = createPayoffSequencePlayer({ sport, categoryId })
    let last: Lit | null = null
    let step = 0
    let snap = 0
    const watch = () => {
      const { glow, primary, supporting } = player.getInk()
      const muscles = [...primary, '+', ...supporting].join()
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

  /** Every way to play a chain: the opening, each phase, and taps a second apart. */
  function everyWay(sport: string, categoryId: number | null): Record<string, Lit[]> {
    const phases = PAYOFF_PHASES.map((phase) => {
      const player = createPayoffSequencePlayer({ sport, categoryId })
      player.selectPhase(phase)
      return [phase, glows(player, 6)]
    })
    const player = createPayoffSequencePlayer({ sport, categoryId })
    const taps = glows(player, 5)
    for (const phase of ['train', 'build', 'sharpen', 'build', 'sharpen', 'train'] as const) {
      const from = taps[taps.length - 1].at
      player.selectPhase(phase)
      taps.push(...glows(player, 1, from).map((lit) => ({ ...lit, at: lit.at + from })))
    }
    return { opening: opening(sport, categoryId, 10), ...Object.fromEntries(phases), taps }
  }

  it.each(CASES)(
    '%s stays at or below three flashes a second, general and red',
    (_chain, sport, categoryId) => {
      const surfaces = flashSurfaces()
      expect(surfaces).toHaveLength(80)
      const over: string[] = []
      let most = 0
      for (const [way, samples] of Object.entries(everyWay(sport, categoryId)))
        for (const surface of surfaces) {
          const general = generalFlashes(samples, surface)
          const red = redFlashes(samples, surface)
          most = Math.max(most, red)
          if (general > 3 || red > 3) over.push(`${way}: ${general} general, ${red} red`)
        }
      expect(over).toEqual([])
      // The Ember marker is saturated red, so this has something to count.
      expect(most).toBeGreaterThanOrEqual(1)
    },
    30_000
  )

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

  it('fades the pigment, tints the core, and leaves the muscle flags whole', () => {
    const { gpu, seen, target } = fakeGpu()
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
      renderer.render(target, block)
      const { glow, primary, supporting } = player.getInk()
      if (glow > 0.1 && glow < 0.9) dimmed++
      expect(seen.palette[7]).toBeCloseTo(Math.max(1 - glow, 0.002), 6)
      expect(Array.from(seen.palette.subarray(8, 24))).toEqual(
        CHALK_MUSCLE_REGIONS.map((name) => Number(glow > 0.005 && primary.includes(name)))
      )
      expect(Array.from(seen.palette.subarray(24, 40))).toEqual(
        CHALK_MUSCLE_REGIONS.map((name) => Number(glow > 0.005 && supporting.includes(name)))
      )
      // Solid and weaker than the legs, and it fades out with them.
      expect(seen.palette[67]).toBeCloseTo(SUPPORTING_TINT * glow, 6)
    })
    expect(dimmed).toBeGreaterThan(20)
    // The caller's own palette is never written to.
    expect(palette).toEqual(before)
  })

  it('reaches 5 m deep in the gear program only', () => {
    expect(CHALK_GEAR_SHADER).toContain('.5+.1*dot(p,scene.dir.xyz)')
    expect(CHALK_SHADER).toContain('.5+.125*dot(p,scene.dir.xyz)')
  })

  it('climbs with the distance runner, so the run-up stays level in the frame', () => {
    const player = createPayoffSequencePlayer({ sport: 'track-distance' })
    const heights: number[] = []
    play(player, 0, 4.2, (b, at) => {
      if (at < 2.6) return
      const scene = b.subarray(BONE_FLOATS)
      const p = apply(b, JOINT_NAMES.indexOf('pelvis'), REST.pelvis)
      const up = p[0] * scene[8] + p[1] * scene[9] + p[2] * scene[10]
      heights.push((up - scene[7]) * scene[11] * 0.8)
    })
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.18)
  })

  it('leaves every exercise demo inked in full, with its hatching', () => {
    for (const slug of ['', 'back_squat', 'jump_squat', 'cable_woodchop'])
      for (const scheme of ['chalkboard', 'whiteboard'] as const) {
        const palette = chalkPalette(slug, 'basketball', scheme)
        expect([palette[7], palette[67]]).toEqual([0, 0])
      }
    // At 0 the shader takes the hatching exactly as it was, and nothing past the next line reads the switch.
    expect(CHALK_SHADER).toContain(
      'let support=select(mix(paint.shortsHigh.rgb,paint.hatch.rgb,stripe),mix(col,ma,paint.hatch.w),paint.hatch.w>0.);'
    )
    // The payoff's tint arrives faded (`writeInk`), so only the hatching fades here.
    expect(CHALK_SHADER).toContain(
      'col=mix(col,support,smoothstep(.61-ds,.61+ds,help)*select(glow,1.,paint.hatch.w>0.));'
    )
    expect(CHALK_SHADER.match(/hatch\.w/g)).toHaveLength(4)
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
      [
        // Held gear that is swapped for the kettlebell comes as its own mesh.
        consts.prop && !consts.opens && BONE_PROP,
        consts.prop2 && BONE_PROP2,
        consts.env && BONE_ENV,
      ].filter(Boolean)
    )
    if (!consts.opens) return
    const { opening, own } = swappedMeshes(consts)
    for (const { v } of [opening, own]) {
      const held = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
      for (let k = 32; k < held.length; k += VERTEX_BYTES) expect(held[k]).toBe(BONE_PROP)
    }
  })

  it.each(own.filter(([chain]) => !['fitness', 'sprints', 'distance'].includes(chain)))(
    '%s holds its gear only through its own move',
    (_chain, sport, categoryId) => {
      const player = createPayoffSequencePlayer({ sport, categoryId })
      const seen: Record<string, boolean[]> = {}
      play(player, 0, 6, (b, at) => {
        seen[at.toFixed(2)] = [0, 1, 2].map((k) => shown(slot(b, k)))
      })
      // The ball pushes soccer's net back on the second prop's bone.
      const second = Boolean(player.consts.prop2) || sport === 'soccer'
      const all = [true, second, Boolean(player.consts.env)]
      // Rotation's two opening moves hold their own kettlebell.
      const opens = [Boolean(player.consts.opens), false, false]
      expect(seen['1.00']).toEqual(opens)
      expect(seen['2.00']).toEqual(opens)
      expect(seen['3.00']).toEqual(all)
      expect(seen['4.00']).toEqual(all)
      // Back in the category's own base, bell and all.
      expect(seen['6.00']).toEqual(opens)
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

  it('draws the kettlebell in the opening moves and the racquet in its own', () => {
    const { gpu, seen, target } = fakeGpu()
    const player = createPayoffSequencePlayer({ sport: 'tennis' })
    const renderer = player.createRenderer(gpu, {
      format: 'rgba8unorm',
      width: 100,
      height: 120,
      palette: chalkPalette('', 'tennis', 'chalkboard'),
    })
    const { opening, own } = swappedMeshes(player.consts)
    const drawnAt = (at: number, from: number) => {
      const t = play(player, from, at - from)
      seen.drawn = []
      renderer.render(target, player.packed(t))
      return seen.drawn[seen.drawn.length - 1]
    }
    expect(own.i.length).not.toBe(opening.i.length)
    expect(drawnAt(1, 0)).toBe(opening.i.length)
    expect(drawnAt(3.4, 1)).toBe(own.i.length)
    expect(drawnAt(6, 3.4)).toBe(opening.i.length)
  })

  it('empties the hands between the kettlebell and the racquet', () => {
    const player = createPayoffSequencePlayer({ sport: 'tennis' })
    const hands: boolean[] = []
    play(player, 0, 4, (b) => {
      const full = shown(slot(b, 0))
      if (full !== hands[hands.length - 1]) hands.push(full)
    })
    expect(hands).toEqual([true, false, true])
  })

  it('puts nothing upright or overhead on the track: it reads as a hurdle', () => {
    for (const sport of ['track-distance', 'track-sprints-jumps']) {
      const [, { v }] = meshesForClip(createPayoffSequencePlayer({ sport }).consts)
      let top = 0
      for (let k = 2; k < v.length; k += VERTEX_FLOATS) top = Math.max(top, v[k])
      expect(top).toBeLessThan(0.2)
    }
  })

  it('marks the end zone with one pylon, so two never look like goalposts', () => {
    const [, { v }] = meshesForClip(createPayoffSequencePlayer({ sport: 'football' }).consts)
    const at = new Set<number>()
    for (let k = 0; k < v.length; k += VERTEX_FLOATS)
      if (v[k + 2] > 0.4 && Math.abs(v[k]) > 0.5) at.add(Math.sign(v[k]))
    expect([...at]).toEqual([1])
  })

  it('puts the shoes on the blocks until the gun', () => {
    const start = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64.block_start))
    const { joints } = sampleMotion(start, 0.8)
    VENUE.starting_blocks.pedals.forEach(([x, y], k) => {
      const [bx, by] = joints[k ? 'ball_r' : 'ball_l']
      expect(Math.hypot(bx - x, by - y)).toBeLessThan(0.16)
    })
  })

  it("sets the sprinter's fingertips on the track, behind the line", () => {
    const start = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64.block_start))
    for (const t of [0.45, 0.6, 0.75, 0.88]) {
      const { joints } = sampleMotion(start, t)
      for (const j of ['middle_03_l', 'middle_03_r'] as const) {
        expect(joints[j][2]).toBeLessThan(0.025)
        expect(joints[j][1]).toBeGreaterThan(VENUE.starting_blocks.line + 0.04)
      }
    }
  })

  it.each([
    ['pickleball_drop', 'pickleball_net', BALL_RADIUS.pickleball],
    ['tennis_forehand', 'tennis_net', BALL_RADIUS.tennis_ball],
    ['badminton_smash', 'badminton_net', 0.04],
  ] as const)('brings the ball of %s in over the net, not through it', (clip, kind, radius) => {
    const motion = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64[clip]))
    const { y, top } = VENUE[kind]
    let crossed = 0
    for (let t = 0.3; t < 1.3; t += 1 / 240) {
      const ball = sampleMotion(motion, t).prop2M!
      if (Math.abs(ball[1][3] - y) > radius) continue
      crossed++
      expect(ball[2][3] - radius).toBeGreaterThan(top)
    }
    expect(crossed).toBeGreaterThan(3)
  })

  it('shrinks the ball once when a tap cuts the move short, and never brings it back', () => {
    for (const sport of ['tennis', 'pickleball', 'badminton', 'baseball', 'softball']) {
      const player = createPayoffSequencePlayer({ sport })
      const t = play(player, 0, 3.45)
      player.selectPhase('build')
      const sizes: number[] = []
      play(player, t, 0.6, (b) => sizes.push(Math.hypot(...slot(b, 1).slice(0, 3))))
      expect(sizes[0]).toBeGreaterThan(0.8)
      const grew = sizes.some((size, i) => i > 0 && size > sizes[i - 1] + 1e-6)
      expect([sport, grew, sizes[sizes.length - 1]]).toEqual([sport, false, 0])
    }
  })

  it('hands one ball over to the next when the move is tapped again', () => {
    for (const [chain, sport] of own.filter(
      ([, s]) =>
        createPayoffSequencePlayer({ sport: s }).consts.prop2 ||
        ['soccer', 'volleyball', 'football'].includes(s)
    )) {
      const two = !['soccer', 'volleyball', 'football'].includes(sport)
      // A ball that jumps changes speed all at once. One that is only fast does not.
      const steps = (from: number, to: number, player: PayoffSequencePlayer) => {
        let last: number[] | null = null
        let speed: number[] | null = null
        let most = 0
        play(player, from, to, (b) => {
          const m = slot(b, two ? 1 : 0)
          const at = Math.hypot(m[0], m[1], m[2]) > 0.02 ? [m[12], m[13], m[14]] : null
          const now = last && at && at.map((v, i) => v - last![i])
          if (speed && now) most = Math.max(most, Math.hypot(...now.map((v, i) => v - speed![i])))
          last = at
          speed = now
        })
        return most
      }
      const plain = steps(0, 5, createPayoffSequencePlayer({ sport }))
      for (const tap of [2.9, 3.2, 3.45, 3.6, 3.62, 3.9])
        for (const phase of PAYOFF_PHASES) {
          const player = createPayoffSequencePlayer({ sport })
          const t = playTo(player, tap)
          player.selectPhase(phase)
          // The hardest a ball changes speed is when it is hit. A jump is 30 cm or more.
          const jump = steps(t, 1.5, player)
          expect([chain, tap, phase, jump < plain + 0.05]).toEqual([chain, tap, phase, true])
        }
    }
  }, 30_000)

  it('keeps the feet out of the box on the way up and the way down', () => {
    for (const sport of ['general-fitness', 'gymnastics']) {
      const player = createPayoffSequencePlayer({ sport, categoryId: 2 })
      const [halfX, halfY, height] = player.consts.envDims!
      let seen = 0
      let deepest = 0
      play(player, 0, 6, (b) => {
        const m = slot(b, 2)
        if (!shown(m) || m[10] < 0.02) return
        seen++
        for (const side of ['l', 'r']) {
          const ball = REST[`ball_${side}`]
          // The ankle, the ball of the foot and the tip of the shoe.
          for (const [bone, at] of [
            [`foot_${side}`, REST[`foot_${side}`]],
            [`ball_${side}`, ball],
            [`ball_${side}`, [ball[0], ball[1] - 0.07, ball[2]]],
          ] as const) {
            const [x, y, z] = apply(b, JOINT_NAMES.indexOf(bone as never), at as never)
            const inside = Math.min(
              halfX - Math.abs(x - m[12]),
              halfY - Math.abs(y - m[13]),
              height * m[10] - z
            )
            deepest = Math.max(deepest, inside)
          }
        }
      })
      expect(seen).toBeGreaterThan(90)
      expect([sport, deepest < 0.02]).toEqual([sport, true])
    }
  })

  it('lets go of the net as the ball fades when the move is tapped again', () => {
    // The ball holds the goal's net back by up to 0.3 m, so a net let go in one frame snaps.
    for (const tap of [3.45, 3.55, 3.6, 3.7, 3.85]) {
      const player = createPayoffSequencePlayer({ sport: 'soccer' })
      let last = NaN
      let most = 0
      const t = play(player, 0, tap, (b) => (last = slot(b, 1)[13]))
      player.selectPhase('sharpen')
      play(player, t, 0.5, (b) => {
        const at = slot(b, 1)[13]
        most = Math.max(most, Math.abs(at - last))
        last = at
      })
      expect([tap, most < 0.16]).toEqual([tap, true])
    }
  })

  it('leaves a ball in flight on its own path when a tap cuts the move short', () => {
    for (const [sport, clip, at] of [
      ['soccer', 'soccer_strike', 3.4],
      ['volleyball', 'volleyball_spike', 3.62],
      ['football', 'gridiron_catch', 3.25],
    ] as const) {
      const motion = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64[clip]))
      const path = Array.from({ length: 700 }, (_, i) =>
        sampleMotion(motion, i / 300)
          .propM!.slice(0, 3)
          .map((row) => row[3])
      )
      const player = createPayoffSequencePlayer({ sport })
      const t = play(player, 0, at)
      player.selectPhase('build')
      let seen = 0
      let off = 0
      play(player, t, 0.6, (b) => {
        const m = slot(b, 0)
        if (!shown(m)) return
        seen++
        const ball = [m[12], m[13], m[14]]
        off = Math.max(
          off,
          Math.min(...path.map((p) => Math.hypot(...p.map((v, i) => v - ball[i]))))
        )
      })
      expect(seen).toBeGreaterThan(5)
      expect([sport, off < 0.05]).toEqual([sport, true])
    }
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
      ['badminton_smash', badminton_net, 'prop2M', 0.06],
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
    // In the top quarter, and with daylight under the bar: a ball that skims it looks like a miss.
    expect(goal.z).toBeGreaterThan(soccer_goal.top * 0.75)
    expect(goal.z + BALL_RADIUS.soccer_ball).toBeLessThan(soccer_goal.top - 0.15)
  })

  it('hangs the net on the bone the ball pushes, and leaves the frame alone', () => {
    const [, { v }] = meshesForClip(createPayoffSequencePlayer({ sport: 'soccer' }).consts)
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
    const give: number[] = []
    for (let k = 32; k < bytes.length; k += VERTEX_BYTES)
      if (bytes[k] === BONE_ENV && bytes[k + 1] === BONE_PROP2) give.push(bytes[k + 2])
    expect(Math.max(...give)).toBeGreaterThan(200)
    expect(give.length).toBeLessThan((v.length / VERTEX_FLOATS) * 0.9)
  })

  it('pushes the net back with the ball, then lets it go', () => {
    const player = createPayoffSequencePlayer({ sport: 'soccer' })
    let most = 0
    let last = 0
    play(player, 0, PAYOFF_TIMES.land, (b) => {
      last = slot(b, 1)[13]
      most = Math.min(most, last)
    })
    expect(most).toBeLessThan(-0.15)
    expect(last).toBeGreaterThan(-0.06)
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
