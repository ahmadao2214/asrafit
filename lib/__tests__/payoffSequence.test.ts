import { MOTION_BASE64, PAYOFF_MOTION_BASE64 } from '../../assets/exercise-figure'
import {
  PAYOFF_PHASES,
  PAYOFF_TIMES,
  createPayoffSequencePlayer,
  payoffChainFor,
  payoffClips,
  type PayoffPhase,
  type PayoffPhaseInfo,
  type PayoffSequencePlayer,
} from '../exerciseFigure/chalk/payoffSequence'
import { BONE_ENV, BONE_PROP, BONE_PROP2, hasSportGear } from '../exerciseFigure/chalk/apparatus'
import { meshesForClip, swappedMeshes } from '../exerciseFigure/chalk/meshes'
import { chalkPalette } from '../exerciseFigure/chalk/palette'
import { REST, apply } from '../exerciseFigure/chalk/pose'
import { BONE_FLOATS, SCENE_HAIR } from '../exerciseFigure/chalk/renderer'
import { VERTEX_BYTES, VERTEX_FLOATS, type MeshBuffers } from '../exerciseFigure/chalk/sculpt'
import { CHALK_GEAR_SHADER, CHALK_SHADER } from '../exerciseFigure/chalk/shader'
import { JOINT_NAMES, base64ToBytes, decodeMotion, sampleMotion } from '../exerciseFigure/motion'
import { BALL_RADIUS, BASKETBALL_RADIUS, HOOP, VENUE } from '../exerciseFigure/rig/constants'
import { ALL_SPORTS } from '../sportTokens'
import {
  FRAME,
  CASES,
  FIELD,
  RUNS,
  LEAVERS,
  LIERS,
  MOVES,
  faded,
  play,
  playTo,
  slot,
  shown,
  waterAt,
  fakeGpu,
} from './support/payoff'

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
    for (const [chain, , category] of CASES.slice(5)) {
      if (chain === 'fitness') continue
      const [one, two, own, base] = payoffClips(chain)
      const [first, second] = payoffClips(payoffChainFor('curling', category))
      // Sports played on the feet train with high knees instead of a jump.
      expect([chain, one, two]).toEqual([
        chain,
        first,
        [...FIELD, ...RUNS].includes(chain) ? 'high_knees' : second,
      ])
      expect(PAYOFF_MOTION_BASE64).toHaveProperty(own)
      expect(base).toBe(first)
    }
  })

  it.each(FIELD)('%s steps from high knees into its stance, with the front foot down', (sport) => {
    const player = createPayoffSequencePlayer({ sport, categoryId: 1 })
    const ball = (b: Float32Array, s: 'l' | 'r') =>
      apply(b, JOINT_NAMES.indexOf(`ball_${s}`), REST[`ball_${s}`])
    const seen: { l: number[]; r: number[] }[] = []
    play(player, 0, 2.72, (b, t) => {
      if (t > 2.3) seen.push({ l: ball(b, 'l'), r: ball(b, 'r') })
    })
    const spread = (at: number[][]) =>
      Math.max(...at.flatMap((p) => at.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))))
    expect(Math.max(...seen.map(({ l }) => l[2]))).toBeLessThan(0.03)
    expect(spread(seen.map(({ l }) => l))).toBeLessThan(0.01)
    // The other foot covers its ground in the air.
    expect(spread(seen.map(({ r }) => r))).toBeGreaterThan(0.4)
    expect(spread(seen.filter(({ r }) => r[2] < 0.025).map(({ r }) => r))).toBeLessThan(0.01)
  })

  it.each(['cross-country', 'rugby'])('%s runs out of high knees off its left foot', (sport) => {
    const player = createPayoffSequencePlayer({ sport, categoryId: 1 })
    const seen: { l: number[]; r: number[]; hips: number }[] = []
    const at = (b: Float32Array, name: 'ball_l' | 'ball_r' | 'pelvis') =>
      apply(b, JOINT_NAMES.indexOf(name), REST[name])
    play(player, 0, 2.86, (b, t) => {
      if (t > 2.56) seen.push({ l: at(b, 'ball_l'), r: at(b, 'ball_r'), hips: at(b, 'pelvis')[1] })
    })
    // The left foot stays where it is until it pushes off.
    const down = seen.slice(0, 9).map(({ l }) => l)
    for (const p of down)
      expect(Math.hypot(p[0] - down[0][0], p[1] - down[0][1])).toBeLessThan(0.01)
    // The hips go forward from the first frame to the last, and the right foot comes down ahead.
    seen.slice(1).forEach(({ hips }, i) => expect(hips).toBeLessThan(seen[i].hips + 0.001))
    expect(seen.at(-1)!.r[1]).toBeLessThan(down[0][1] - 0.5)
  })

  it('loops high knees without a hitch when Train is tapped', () => {
    const player = createPayoffSequencePlayer({ sport: 'lacrosse', categoryId: 1 })
    let t = playTo(player, 5)
    player.selectPhase('train')
    t = play(player, t, 1)
    const at = (b: Float32Array) =>
      (['hand_l', 'hand_r', 'ball_l', 'ball_r', 'head'] as const).map((name) =>
        apply(b, JOINT_NAMES.indexOf(name), REST[name])
      )
    const apart = (a: number[][], b: number[][]) =>
      Math.max(...a.map((p, i) => Math.hypot(...p.map((v, k) => v - b[i][k]))))
    const seen: number[][][] = []
    play(player, t, 2.2, (b) => seen.push(at(b)))
    const steps = seen.slice(1).map((now, i) => apart(now, seen[i]))
    // Metres a frame. The motion repeats every 66 frames, to where it was.
    expect(Math.max(...steps)).toBeLessThan(0.08)
    expect(apart(seen[0], seen[66])).toBeLessThan(0.001)
  })

  it('gives every sport its own move, and each track event its own', () => {
    const slugs = ALL_SPORTS.map((sport) => [sport, payoffChainFor(sport, 1)] as const)
    expect(slugs).toHaveLength(27)
    expect(slugs.filter(([, chain]) => chain !== 'endurance').map(([sport]) => sport)).toEqual(
      expect.arrayContaining([...MOVES.map(({ sport }) => sport), ...LEAVERS, 'weightlifting'])
    )
    expect(
      slugs.filter(([, chain]) => /^(endurance|power|rotation|strength)$/.test(chain))
    ).toEqual([])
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

  it.each(LIERS)(
    '%s fades where it lies, whole in the picture, before the base fades in',
    (sport) => {
      for (const aspect of [0.8, 1.2, 1.6]) {
        const player = createPayoffSequencePlayer({ sport, categoryId: 1 })
        player.setAspect(aspect)
        let hips = 0
        let edge = 0
        let first = NaN
        let was = 0
        play(player, 0, 5, (b, at) => {
          const now = faded(b)
          if (now > was && now < 0.9 && at < 4.18)
            JOINT_NAMES.forEach((name, k) => {
              const p = apply(b, k, REST[name])
              const right = p[0] * b[BONE_FLOATS] + p[1] * b[BONE_FLOATS + 1] - b[BONE_FLOATS + 3]
              edge = Math.max(edge, Math.abs(right) * b[BONE_FLOATS + 11])
              if (name === 'pelvis') hips = Math.max(hips, p[2])
            })
          if (now < 0.02 && was >= 0.02) first = at
          was = now
        })
        expect([sport, aspect, hips > 0 && hips < 0.2, edge < 1]).toEqual([
          sport,
          aspect,
          true,
          true,
        ])
        expect(first).toBeLessThan(PAYOFF_TIMES.land + 0.02)
      }
    }
  )

  it.each(LEAVERS)('%s fades out and never cuts when Sharpen is tapped (regression)', (sport) => {
    const categoryId = CASES.find(([, s]) => s === sport)![2]
    const player = createPayoffSequencePlayer({ sport, categoryId })
    player.selectPhase('sharpen')
    let was = 0
    let most = 0
    let jump = 0
    play(player, 0, 4, (b) => {
      const now = faded(b)
      jump = Math.max(jump, now - was)
      most = Math.max(most, now)
      was = now
    })
    expect(most).toBeGreaterThan(0.9)
    expect(jump).toBeLessThan(0.5)
  })

  const runners = LEAVERS.filter((sport) => !LIERS.includes(sport))
  it.each(runners)('%s runs right out of the picture before the base fades in', (sport) => {
    const categoryId = CASES.find(([, s]) => s === sport)![2]
    // From a tall phone's canvas to a short, wide window's.
    for (const aspect of [0.8, 1.2, 1.6]) {
      const player = createPayoffSequencePlayer({ sport, categoryId })
      player.setAspect(aspect)
      let was = 0
      let inView = 0
      let first = NaN
      play(player, 0, 5, (b, at) => {
        const now = faded(b)
        // The rearmost joint on screen, in half-widths of the picture: past 1 is out of it, and so
        // is a joint under the water.
        const rear = Math.min(
          ...JOINT_NAMES.map((name, k) => {
            const p = apply(b, k, REST[name])
            if (p[2] < waterAt(player, b)) return Infinity
            const right = p[0] * b[BONE_FLOATS] + p[1] * b[BONE_FLOATS + 1]
            return (right - b[BONE_FLOATS + 3]) * b[BONE_FLOATS + 11]
          })
        )
        if (now > was && at < 4.18) inView = Math.max(inView, rear < 1 ? now : 0)
        if (now < 0.02 && was >= 0.02) first = at
        was = now
      })
      expect([sport, aspect, inView]).toEqual([sport, aspect, 0])
      expect(first).toBeLessThan(PAYOFF_TIMES.land + 0.02)
    }
  })

  it.each(LEAVERS)('%s starts afresh when a tap lands after it has left the picture', (sport) => {
    for (let tap = 3.6; tap < 4.4; tap += 0.05)
      for (const phase of PAYOFF_PHASES) {
        const player = createPayoffSequencePlayer({ sport })
        const t = playTo(player, tap)
        player.selectPhase(phase)
        let last: number | null = null
        let slide = 0
        let away = 0
        play(player, t, 1.2, (b) => {
          const o = JOINT_NAMES.indexOf('pelvis') * 16 + 12
          const at = b[o] * b[BONE_FLOATS] + b[o + 1] * b[BONE_FLOATS + 1] - b[BONE_FLOATS + 3]
          const drawn = faded(b) < 0.98
          const half = 1 / b[BONE_FLOATS + 11]
          if (drawn && last !== null) slide = Math.max(slide, Math.abs(at - last))
          // Drawn in full, yet out of the picture or under the water.
          const under = b[o + 2] < waterAt(player, b)
          if (faded(b) < 0.02 && (under || Math.abs(at) > half)) away++
          last = drawn ? at : null
        })
        const at = `${sport} ${tap.toFixed(2)} ${phase}`
        expect([at, slide < 0.13, away <= 6]).toEqual([at, true, true])
      }
  })

  it('keeps the ball in the hands when a tap follows the catch', () => {
    const player = createPayoffSequencePlayer({ sport: 'football' })
    const hand = JOINT_NAMES.indexOf('middle_01_r')
    const t = playTo(player, 3.2)
    player.selectPhase('build')
    const gaps: number[] = []
    play(player, t, 0.3, (b) => {
      const ball = slot(b, 0)
      if (Math.hypot(ball[0], ball[1], ball[2]) < 0.2) return
      const at = apply(b, hand, REST.middle_01_r)
      gaps.push(Math.hypot(...at.map((v, i) => v - ball[12 + i])))
    })
    expect(gaps.length).toBeGreaterThan(5)
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.03)
  })

  it('keeps the bar off the shins, thighs and head', () => {
    // From the middle of the bar to the bone: the bar is 1.4 cm thick, the rest is the limb.
    const clear = { calf: 0.065, thigh: 0.065, head: 0.15 }
    const player = createPayoffSequencePlayer({ sport: 'weightlifting' })
    const near = { calf: Infinity, thigh: Infinity, head: Infinity }
    play(player, 0, PAYOFF_TIMES.land, (b, at) => {
      const m = slot(b, 2)
      if (at < 2.5 || !shown(m)) return
      const [y, z] = [m[13] + m[9] * 0.20195, m[14] + m[10] * 0.20195]
      const point = (name: string) => apply(b, JOINT_NAMES.indexOf(name), REST[name])
      const gap = (from: string, to: string) => {
        const [p, q] = [point(from), point(to)]
        const [dy, dz] = [q[1] - p[1], q[2] - p[2]]
        const k = ((y - p[1]) * dy + (z - p[2]) * dz) / (dy * dy + dz * dz)
        const u = Math.max(0, Math.min(1, k))
        return Math.hypot(y - p[1] - u * dy, z - p[2] - u * dz)
      }
      for (const side of ['l', 'r']) {
        near.calf = Math.min(near.calf, gap(`calf_${side}`, `foot_${side}`))
        near.thigh = Math.min(near.thigh, gap(`thigh_${side}`, `calf_${side}`))
      }
      near.head = Math.min(near.head, gap('neck_01', 'head'))
    })
    for (const part of ['calf', 'thigh', 'head'] as const)
      expect([part, near[part] > clear[part]]).toEqual([part, true])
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
    expect(getters.length).toBe(26)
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
          // A dive goes in past the edge of its deck, which ends at y 0.
          if ((clip === 'platform_dive' || clip === 'block_dive') && y < 0) continue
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
      sport: 'curling',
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

  it('winds every closed piece outward, or the near side is hidden and the far side shows', () => {
    const wrong: string[] = []
    let closed = 0
    for (const [chain, sport, categoryId] of CASES) {
      const { consts } = createPayoffSequencePlayer({ sport, categoryId })
      const gear = consts.opens ? [swappedMeshes(consts).own] : meshesForClip(consts).slice(1)
      for (const mesh of gear)
        for (const piece of piecesOf(mesh)) {
          // Open sheets, like the trail or a shuttle's skirt, have no inside.
          if (piece.rim > 0.01) continue
          closed++
          if (piece.volume < -1e-9) wrong.push(`${chain} ${(piece.volume * 1e6).toFixed(1)} cm3`)
        }
    }
    expect(closed).toBeGreaterThan(150)
    expect(wrong).toEqual([])
  })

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

/** Each connected piece of a mesh: the volume its triangles wind round, and how long its open rim is. */
function piecesOf({ v, i }: MeshBuffers): { volume: number; rim: number }[] {
  const spot = (k: number) => v.subarray(k * VERTEX_FLOATS, k * VERTEX_FLOATS + 3)
  // Vertices that share a place are one: a hard edge is drawn with two.
  const ids = new Map<string, number>()
  const parent: number[] = []
  const at: Float32Array[] = []
  const weld = Array.from({ length: v.length / VERTEX_FLOATS }, (_, k) => {
    const key = Array.from(spot(k), (c) => Math.round(c * 1e5)).join()
    if (!ids.has(key)) {
      ids.set(key, parent.length)
      parent.push(parent.length)
      at.push(spot(k))
    }
    return ids.get(key)!
  })
  const root = (k: number): number => (parent[k] === k ? k : (parent[k] = root(parent[k])))
  const edges = new Map<string, number>()
  for (let t = 0; t < i.length; t += 3) {
    const tri = [weld[i[t]], weld[i[t + 1]], weld[i[t + 2]]]
    if (new Set(tri).size < 3) continue
    tri.forEach((a, k) => {
      const b = tri[(k + 1) % 3]
      parent[root(a)] = root(b)
      const key = a < b ? `${a} ${b}` : `${b} ${a}`
      edges.set(key, (edges.get(key) ?? 0) + 1)
    })
  }
  const out = new Map<number, { volume: number; rim: number }>()
  const of = (k: number) =>
    out.get(root(k)) ?? out.set(root(k), { volume: 0, rim: 0 }).get(root(k))!
  for (let t = 0; t < i.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at[weld[i[t + k]]])
    of(weld[i[t]]).volume +=
      (a[0] * (b[1] * c[2] - b[2] * c[1]) +
        a[1] * (b[2] * c[0] - b[0] * c[2]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6
  }
  for (const [key, uses] of edges) {
    const [a, b] = key.split(' ').map(Number)
    if (uses === 1) of(a).rim += Math.hypot(...[0, 1, 2].map((r) => at[a][r] - at[b][r]))
  }
  return [...out.values()]
}

/** The sports that hit or shoot with something in the hands, and their training category. */
const EQUIPMENT = [
  ['golf', 3],
  ['cricket', 3],
  ['field-hockey', 1],
  ['ice-hockey', 4],
  ['lacrosse', 1],
] as const

/** Where the first or second moving part of the gear carries a point of its mesh. */
const moved = (b: Float32Array, k: 0 | 1, p: number[]) => {
  const m = slot(b, k)
  return [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r])
}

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

  it('turns every flat face of the gear outward, so no edge shows its inside', () => {
    for (const [chain, sport, categoryId] of own) {
      const { consts } = createPayoffSequencePlayer({ sport, categoryId })
      const { v, i } = consts.opens ? swappedMeshes(consts).own : meshesForClip(consts)[1]
      const at = (k: number, from: number) =>
        [0, 1, 2].map((axis) => v[k * VERTEX_FLOATS + from + axis])
      let inward = 0
      for (let t = 0; t < i.length; t += 3) {
        const [n, ...others] = [0, 1, 2].map((k) => at(i[t + k], 4))
        // A round piece shares its corners between faces: only flat ones have one normal.
        if (others.some((other) => other.some((x, axis) => Math.abs(x - n[axis]) > 1e-6))) continue
        const [p, q, r] = [0, 1, 2].map((k) => at(i[t + k], 0))
        const [e, f] = [q, r].map((corner) => corner.map((x, axis) => x - p[axis]))
        const out =
          (e[1] * f[2] - e[2] * f[1]) * n[0] +
          (e[2] * f[0] - e[0] * f[2]) * n[1] +
          (e[0] * f[1] - e[1] * f[0]) * n[2]
        if (out < -1e-9) inward++
      }
      expect([chain, inward]).toEqual([chain, 0])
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
      // The barbell is drawn as the apparatus, on the prop's matrix.
      const held = Boolean(player.consts.prop) || sport === 'weightlifting'
      // These places have two moving parts of their own: a board's halves, or a splash and its ring.
      const moves = ['martial-arts', 'diving', 'swimming'].includes(sport)
      // Wrestling's dummy is one.
      const first = held || moves || sport === 'wrestling'
      const all = [first, second || moves, Boolean(player.consts.env)]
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
    expect(closest('golf_drive', held(1.05))).toBeLessThan(0.07)
    expect(closest('cricket_drive', held(0.585))).toBeLessThan(0.08)
    expect(closest('field_hockey_hit', held(0.67))).toBeLessThan(0.08)
    expect(closest('lacrosse_shot', held(0.63))).toBeLessThan(0.02)
    // The puck meets the middle of a blade that sticks out 0.3 m from the shaft.
    expect(closest('slap_shot', held(1.13))).toBeLessThan(0.18)
    expect(
      closest('volleyball_spike', ({ joints, propM }) =>
        between(joints.middle_01_r, centre(propM!))
      )
    ).toBeLessThan(0.2)
    expect(
      closest('soccer_strike', ({ joints, propM }) => between(joints.ball_r, centre(propM!)))
    ).toBeLessThan(0.24)
    const caught = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64.gridiron_catch))
    for (const t of [1, 1.05, 1.2, 1.4, 1.7]) {
      const { joints, propM } = sampleMotion(caught, t)
      // Both hands take it, then the right arm carries it.
      for (const hand of t < 1.1 ? [joints.hand_l, joints.hand_r] : [joints.hand_r])
        expect(between(hand, centre(propM!))).toBeLessThan(0.24)
    }
  })

  it('sends the tee shot up at the target, and the cover drive along the ground', () => {
    const ball = (clip: 'golf_drive' | 'cricket_drive', t: number) =>
      sampleMotion(decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64[clip])), t).prop2M!.map(
        (row) => row[3]
      )
    // It waits on its tee until the club comes.
    const { x, y, top } = VENUE.golf_tee
    expect(Math.hypot(ball('golf_drive', 1.2)[0] - x, ball('golf_drive', 1.2)[1] - y)).toBeLessThan(
      0.01
    )
    expect(Math.abs(ball('golf_drive', 1.2)[2] - BALL_RADIUS.golf_ball - top)).toBeLessThan(0.01)
    expect(ball('golf_drive', 1.45)[1]).toBeLessThan(y - 1)
    expect(ball('golf_drive', 1.45)[2]).toBeGreaterThan(0.4)
    for (let t = 1.36; t < 1.7; t += 0.02) expect(ball('cricket_drive', t)[2]).toBeLessThan(0.4)
    expect(ball('cricket_drive', 1.5)[1]).toBeLessThan(ball('cricket_drive', 1.36)[1] - 0.6)
  })

  it('puts the field hockey ball between the posts, onto the boards', () => {
    const { x, y, depth, board } = VENUE.field_hockey_goal
    const motion = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64.field_hockey_hit))
    const ball = (t: number) => sampleMotion(motion, t).prop2M!.map((row) => row[3])
    const r = BALL_RADIUS.field_hockey_ball
    let furthest = 0
    for (let t = 1.35; t < 1.8; t += 1 / 240) {
      const at = ball(t)
      furthest = Math.min(furthest, at[1])
      if (at[1] > y) continue
      expect(at[0]).toBeGreaterThan(x[0] + r)
      expect(at[0]).toBeLessThan(x[1] - r)
      expect(at[2]).toBeLessThan(board)
    }
    expect(Math.abs(furthest - (y - depth + r))).toBeLessThan(0.05)
    // On the floor until it is hit, not in it.
    expect(Math.abs(ball(1.2)[2] - r)).toBeLessThan(0.015)
  })

  it('keeps the lacrosse ball in the pocket until the shot, then puts it in the top corner', () => {
    const player = createPayoffSequencePlayer({ sport: 'lacrosse' })
    const away: number[] = []
    // From before the stick is in the hands: the two have to grow and move as one.
    play(player, playTo(player, 2.4), 1, (b) => {
      const [stick, ball] = [slot(b, 0), slot(b, 1)]
      if (!shown(stick) || !shown(ball)) return
      const pocket = [0, 1, 2].map(
        (k) => stick[k + 4] * -0.015 + stick[k + 8] * 0.63 + stick[k + 12]
      )
      away.push(Math.hypot(...pocket.map((v, k) => v - ball[k + 12])))
    })
    expect(away.length).toBeGreaterThan(40)
    expect(Math.max(...away)).toBeLessThan(0.01)

    const { x, y, top, crease } = VENUE.lacrosse_goal
    const motion = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64.lacrosse_shot))
    const r = BALL_RADIUS.lacrosse_ball
    const [across, along, high] = sampleMotion(motion, 1.46).prop2M!.map((row) => row[3])
    expect(across).toBeGreaterThan(x[0] + r)
    expect(across).toBeLessThan(x[1] - r)
    expect(along).toBeLessThan(y)
    expect(high).toBeLessThan(top - r)
    expect(high).toBeGreaterThan(top * 0.7)
    // The front foot stays out of the crease.
    const toe = sampleMotion(motion, 1.35).joints.ball_l
    expect(Math.hypot(toe[0] - (x[0] + x[1]) / 2, toe[1] - y)).toBeGreaterThan(crease + 0.1)
  })

  it('shoots the puck between the posts, under the bar, and leaves it in the net', () => {
    const { goal, turn } = VENUE.ice_rink
    const motion = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64.slap_shot))
    // Metres along the mouth, and behind the goal line, of a goal turned toward the shot.
    const puck = (t: number) => {
      const [px, py, high] = sampleMotion(motion, t).prop2M!.map((row) => row[3])
      const [dx, dy] = [px - goal.x, py - goal.y]
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
      return { along: dx * cos + dy * sin, behind: dx * sin - dy * cos, high }
    }
    let deepest = 0
    for (let t = 1.35; t < 2.4; t += 1 / 240) {
      const { along, behind, high } = puck(t)
      deepest = Math.max(deepest, behind)
      if (behind < 0) continue
      expect(Math.abs(along)).toBeLessThan(goal.half - 0.1)
      expect(high).toBeLessThan(goal.top - 0.1)
    }
    expect(deepest).toBeGreaterThan(0.1)
    expect(deepest).toBeLessThan(goal.depth)
    expect(puck(2.3).behind).toBeGreaterThan(0)
    expect(puck(2.3).high).toBeLessThan(0.1)
  })

  it('puts the stick away in the finish, before the arms could hold it at the face', () => {
    for (const [sport, categoryId] of EQUIPMENT) {
      const whole = createPayoffSequencePlayer({ sport, categoryId })
      const player = createPayoffSequencePlayer({ sport, categoryId })
      const size = (b: Float32Array) => Math.hypot(...slot(b, 0).slice(0, 3))
      // Whole at the top of the finish.
      expect([sport, size(whole.packed(playTo(whole, 3.8)))]).toEqual([sport, expect.closeTo(1, 2)])
      let most = 0
      play(player, playTo(player, 4.25), 0.27, (b) => {
        most = Math.max(most, size(b))
      })
      // Gone for good: the blend to the first move's own piece must not bring it back.
      expect([sport, most < 0.01]).toEqual([sport, true])
    }
  })

  it('takes the stick away at once when a tap leads to a move that holds nothing', () => {
    for (const sport of ['field-hockey', 'ice-hockey', 'lacrosse']) {
      const player = createPayoffSequencePlayer({ sport })
      const t = playTo(player, 3.7)
      player.selectPhase('train')
      // The arms are a quarter of the way there. Any later and it cuts through the body.
      let left = true
      play(player, t, 0.12, (b) => {
        left = shown(slot(b, 0))
      })
      expect([sport, left]).toEqual([sport, false])
    }
  })

  it('keeps the lacrosse ball in the stick when a tap comes just before the shot', () => {
    for (const at of [3.25, 3.3, 3.35, 3.4]) {
      const player = createPayoffSequencePlayer({ sport: 'lacrosse' })
      const t = playTo(player, at)
      player.replay()
      let last: Float32Array | null = null
      let most = 0
      play(player, t, 0.3, (b) => {
        const ball = slot(b, 1).slice()
        if (last && Math.hypot(...ball.slice(0, 3)) > 0.1)
          most = Math.max(most, Math.hypot(...[12, 13, 14].map((k) => ball[k] - last![k])))
        last = ball
      })
      // The shot itself is 0.45 m a frame.
      expect([at, most < 0.4]).toEqual([at, true])
    }
  })

  it('has the ice and the skates there before the feet come down on them', () => {
    const player = createPayoffSequencePlayer({ sport: 'ice-hockey' })
    const faded: number[] = []
    const t = play(player, playTo(player, 2.5), 0.17)
    play(player, t, 0.3, (b) => faded.push(b[BONE_FLOATS + SCENE_HAIR + 1]))
    expect(Math.max(...faded)).toBeLessThan(0.02)
  })

  it('never lifts the skater without the skates when Sharpen is tapped', () => {
    // Train is tapped while its jump is on the floor.
    for (const from of ['build', 'train'] as const) {
      const player = createPayoffSequencePlayer({ sport: 'ice-hockey' })
      let t = playTo(player, 6)
      player.selectPhase(from)
      t = play(player, t, 2)
      player.selectPhase('sharpen')
      // How high the lower shoe is, over where it stands, while the skates are not half drawn.
      const height = (b: Float32Array) =>
        Math.min(...['ball_l', 'ball_r'].map((j) => apply(b, JOINT_NAMES.indexOf(j), REST[j])[2]))
      let stands = 0
      play(createPayoffSequencePlayer({ sport: 'ice-hockey' }), 0, 0.1, (b) => (stands = height(b)))
      let afloat = 0
      play(player, t, 0.7, (b) => {
        const drawn = shown(slot(b, 2)) && b[BONE_FLOATS + SCENE_HAIR + 1] < 0.5
        if (!drawn) afloat = Math.max(afloat, height(b) - stands)
      })
      expect([from, afloat < 0.035]).toEqual([from, true])
    }
  })

  it('draws goal posts as thick as their bar', () => {
    // The mouth's own paint keeps the net's cords out of it.
    const goals = [
      ['lacrosse', VENUE.lacrosse_goal.top, 26],
      ['ice-hockey', VENUE.ice_rink.goal.top, 28],
    ] as const
    for (const [sport, top, paint] of goals) {
      const { v, i } = meshesForClip(createPayoffSequencePlayer({ sport }).consts)[1]
      const at = (k: number) => [0, 1, 2].map((axis) => v[k * VERTEX_FLOATS + axis])
      // Where the long edges of each post cross half its height.
      const cut: number[][] = []
      for (let t = 0; t < i.length; t += 3) {
        if (v[i[t] * VERTEX_FLOATS + 3] !== paint) continue
        for (let e = 0; e < 3; e++) {
          const [a, b] = [at(i[t + e]), at(i[t + ((e + 1) % 3)])]
          if (a[2] > 0.1 || b[2] < top - 0.1) continue
          const u = (top / 2 - a[2]) / (b[2] - a[2])
          cut.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u])
        }
      }
      const left = Math.min(...cut.map(([x]) => x))
      const post = cut.filter(([x]) => x < left + 0.1)
      const wide = [0, 1].map((axis) => {
        const along = post.map((p) => p[axis])
        return Math.max(...along) - Math.min(...along)
      })
      expect([sport, Math.min(...wide) > 0.05]).toEqual([sport, true])
    }
  })

  it('stands the hockey player on skates that touch the ice', () => {
    for (const athlete of ['standard', 'female'] as const) {
      const player = createPayoffSequencePlayer({ sport: 'ice-hockey', athlete })
      const block = player.packed(playTo(player, 3))
      const blades = meshesForClip(player.consts, athlete).flatMap(({ v }) => {
        const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
        const heights: number[] = []
        for (let k = 0; k < v.length / VERTEX_FLOATS; k++) {
          const [first, foot, weight] = bytes.subarray(k * VERTEX_BYTES + 32)
          if (first !== BONE_ENV || foot >= BONE_PROP) continue
          expect(weight).toBe(255)
          const p = [0, 1, 2].map((axis) => v[k * VERTEX_FLOATS + axis]) as [number, number, number]
          heights.push(apply(block, foot, p)[2])
        }
        return heights
      })
      expect(blades.length).toBeGreaterThan(0)
      expect(Math.abs(Math.min(...blades))).toBeLessThan(0.012)
    }
  })

  it('swings the cricket bat clear of the wicket', () => {
    const motion = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64.cricket_drive))
    const { x, y } = VENUE.stumps
    let near = Infinity
    for (let t = 0.4; t < 2.4; t += 1 / 120) {
      const toe = sampleMotion(motion, t).propM!.map((row) => row[3] + 0.72 * row[2])
      if (toe[2] < 0.8) near = Math.min(near, Math.hypot(toe[0] - x, toe[1] - y))
    }
    // The wicket is 23 cm wide: half of it, half the bat, and daylight.
    expect(near).toBeGreaterThan(0.2)

    // Nor does it cross the wicket on screen, from the camera's 60 degrees.
    const across = (px: number, py: number) => 0.5 * px - 0.866 * py
    let gap = Infinity
    for (let t = 0.5; t < 1.3; t += 1 / 120) {
      const toe = sampleMotion(motion, t).propM!.map((row) => row[3] + 0.72 * row[2])
      if (toe[2] < 0.8) gap = Math.min(gap, across(toe[0], toe[1]) - across(x, y))
    }
    expect(gap).toBeGreaterThan(0.12)
  })

  it('throws the pass from behind the runner, toward the end zone they run into', () => {
    const caught = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64.gridiron_catch))
    const at = (t: number) => {
      const { joints, propM } = sampleMotion(caught, t)
      return { hips: joints.pelvis[1], ball: propM![1][3], height: propM![2][3] }
    }
    // They run toward -Y. The ball starts upfield of them and well overhead, and is caught in front.
    expect(at(0.5).ball - at(0.5).hips).toBeGreaterThan(1)
    expect(at(0.5).height).toBeGreaterThan(2.5)
    expect(at(1).ball).toBeLessThan(at(1).hips - 0.2)
    // Caught short of the goal line, then carried over it.
    expect(at(1).ball).toBeGreaterThan(VENUE.end_zone.y + 0.5)
    expect(at(1.8).ball).toBeLessThan(VENUE.end_zone.y - 0.5)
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
    const { joints } = sampleMotion(start, 0.68)
    VENUE.starting_blocks.pedals.forEach(([x, y], k) => {
      const [bx, by] = joints[k ? 'ball_r' : 'ball_l']
      expect(Math.hypot(bx - x, by - y)).toBeLessThan(0.16)
    })
  })

  it("sets the sprinter's fingertips on the track, behind the line", () => {
    const start = decodeMotion(base64ToBytes(PAYOFF_MOTION_BASE64.block_start))
    for (const t of [0.35, 0.45, 0.6, 0.69]) {
      const { joints } = sampleMotion(start, t)
      // Hips level with the shoulders at most. Any higher and the start looks comic.
      expect(joints.pelvis[2]).toBeLessThan(joints.upperarm_l[2] + 0.02)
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
    for (const sport of [
      'tennis',
      'pickleball',
      'badminton',
      'baseball',
      'softball',
      'golf',
      'cricket',
      'field-hockey',
      'ice-hockey',
      'lacrosse',
    ]) {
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

  it('never throws a hand across the body when a tap comes mid-swing', () => {
    // Taps that meet an arm pointing almost the other way in the new pose, and their neighbours,
    // with the most a hand may move against the hips in one frame, metres.
    for (const [sport, tap, limit] of [
      ['basketball', 2.87, 0.42],
      ['volleyball', 3.4, 0.5],
      ['soccer', 2.73, 0.25],
      ['weightlifting', 3.37, 0.35],
    ] as const)
      for (const near of [-2, -1, 0, 1, 2]) {
        const player = createPayoffSequencePlayer({ sport })
        const t = playTo(player, tap + near * FRAME)
        const hands = (b: Float32Array) => {
          const hips = apply(b, JOINT_NAMES.indexOf('pelvis'), REST.pelvis)
          return (['hand_l', 'hand_r'] as const).map((name) =>
            apply(b, JOINT_NAMES.indexOf(name), REST[name]).map((v, r) => v - hips[r])
          )
        }
        let last = hands(player.packed(t))
        player.selectPhase('train')
        let most = 0
        play(player, t, 0.35, (b) => {
          const now = hands(b)
          now.forEach((p, k) => {
            most = Math.max(most, Math.hypot(...p.map((v, r) => v - last[k][r])))
          })
          last = now
        })
        expect([sport, near, most < limit]).toEqual([sport, near, true])
      }
  })

  it('never flips the stick when the move is tapped again', () => {
    // The most the stick turns in one frame while it is big enough to see, in degrees.
    const turn = (player: PayoffSequencePlayer, from: number, seconds: number) => {
      let last: number[] | null = null
      let most = 0
      play(player, from, seconds, (b) => {
        const shaft = Array.from(slot(b, 0).slice(8, 11))
        const size = Math.hypot(...shaft)
        const now = size > 0.3 ? shaft.map((x) => x / size) : null
        if (last && now) {
          const cos = now.reduce((sum, x, k) => sum + x * last![k], 0)
          most = Math.max(most, (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI)
        }
        last = now
      })
      return most
    }
    for (const sport of [
      'tennis',
      'badminton',
      'pickleball',
      'baseball',
      'softball',
      ...EQUIPMENT.map(([sport]) => sport),
    ]) {
      const own = createPayoffSequencePlayer({ sport })
      const swing = turn(own, playTo(own, 2.7), 1.6)
      const flips: [PayoffPhase, number][] = []
      const equipped = EQUIPMENT.some(([name]) => name === sport)
      for (const phase of equipped ? PAYOFF_PHASES : (['sharpen'] as const))
        for (let tap = 2.7; tap < 4.3; tap += 0.05) {
          const player = createPayoffSequencePlayer({ sport })
          const t = playTo(player, tap)
          player.selectPhase(phase)
          // The arms may hurry back, but not faster than a swing. A flip is 90 degrees and more.
          if (turn(player, t, 0.35) > Math.max(swing, 40) + 3) flips.push([phase, +tap.toFixed(2)])
        }
      expect([sport, flips]).toEqual([sport, []])
    }
  }, 30_000)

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
          // Where it is on screen: a tap also takes the camera back to the start of the run.
          const s = b.subarray(BONE_FLOATS)
          const along = (o: number) => m[12] * s[o] + m[13] * s[o + 1] + m[14] * s[o + 2]
          const [across, up] = [along(0) - s[3], along(8) - s[7]]
          // Its center is in the picture, which is square here.
          const inside = Math.max(Math.abs(across), Math.abs(up)) * s[11] < 1
          const seen = inside && Math.hypot(m[0], m[1], m[2]) > 0.02
          const at = seen ? [across, up] : null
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
          // The hardest a ball changes speed is when it is hit, so a tap may not beat that.
          // Outside its own move the ball is gone within 0.6 s.
          const jump = steps(t, phase === 'sharpen' ? 1.5 : 0.7, player)
          expect([chain, tap, phase, jump < plain + 0.05]).toEqual([chain, tap, phase, true])
        }
    }
  }, 30_000)

  it('keeps the feet out of the box on the way up and the way down', () => {
    for (const sport of ['general-fitness', 'new-sport']) {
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
      ['football', 'gridiron_catch', 2.9],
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

  it('fades an athlete out only where the shader reads it as leaving', () => {
    // The exercise demos' shader reads the same number as the left side's glow.
    const left = CASES.filter(([, sport, categoryId]) => {
      let most = 0
      const watch = (b: Float32Array) => {
        most = Math.max(most, b[BONE_FLOATS + SCENE_HAIR + 2], b[BONE_FLOATS + SCENE_HAIR + 3])
      }
      play(createPayoffSequencePlayer({ sport, categoryId }), 0, 6, watch)
      // A tap in the middle of a run fades the athlete out too.
      const player = createPayoffSequencePlayer({ sport, categoryId })
      const t = play(player, 0, 1.5, watch)
      player.replay()
      play(player, t, 2, watch)
      return most > 0 && !hasSportGear(player.consts)
    })
    expect(left.map(([chain]) => chain)).toEqual([])
  })

  it('takes the wrestling dummy off its feet and lays it on its back', () => {
    const player = createPayoffSequencePlayer({ sport: 'wrestling', categoryId: 4 })
    const seen: { t: number; feet: number[]; head: number[] }[] = []
    const from = playTo(player, 2.8)
    play(player, from, 1.4, (b, t) =>
      seen.push({ t: from + t, feet: moved(b, 0, [0, 0, 0]), head: moved(b, 0, [0, 0, 1.375]) })
    )
    const at = (t: number) => seen.find((s) => s.t >= t)!
    // It stands still until the shoulder is there, then is lifted and tipped back at once.
    expect(Math.abs(at(2.8).feet[2])).toBeLessThan(0.002)
    for (const end of ['feet', 'head'] as const)
      for (const k of [0, 1, 2]) expect(at(3.1)[end][k]).toBeCloseTo(at(2.8)[end][k], 2)
    expect(at(3.44).feet[2]).toBeGreaterThan(0.1)
    expect(at(3.44).head[1]).toBeLessThan(at(2.8).head[1] - 0.6)
    // It ends flat on the mat, further back than it stood.
    const last = seen.at(-1)!
    expect(Math.abs(last.head[2] - last.feet[2])).toBeLessThan(0.01)
    expect(last.feet[2]).toBeGreaterThan(0.05)
    expect(last.feet[2]).toBeLessThan(0.15)
    expect(last.feet[1]).toBeLessThan(at(2.8).feet[1] - 0.4)
  })

  it('breaks the board when the foot lands', () => {
    const { board, hit } = VENUE.dojo_mat
    const player = createPayoffSequencePlayer({ sport: 'martial-arts', categoryId: 4 })
    // Where each half's middle is, by how long ago the foot landed.
    const halves = (b: Float32Array) =>
      (
        [
          [0, 1],
          [1, -1],
        ] as const
      ).map(([k, s]) =>
        moved(b, k, [board[0], board[1], board[2] + s * (VENUE.dojo_mat.half[2] / 2)])
      )
    const from = playTo(player, 3)
    const whole = halves(player.packed(from))
    const seen = new Map<number, number[][]>()
    play(player, from, 1.1, (b, t) => seen.set(Math.round(60 * (from + t - 2.1 - hit)), halves(b)))
    for (const [frame, at] of seen) if (frame < 0) expect(at).toEqual(whole)
    const [upper, lower] = seen.get(6)!
    expect(upper[2] - lower[2]).toBeGreaterThan(VENUE.dojo_mat.half[2] + 0.1)
    // They fly on the way the kick was going, and end up lying on the mat.
    const last = seen.get(Math.max(...seen.keys()))!
    for (const [i, at] of last.entries()) {
      expect(at[0]).toBeGreaterThan(whole[i][0] + 0.2)
      expect(at[2]).toBeGreaterThan(0)
    }
    expect(last[1][2]).toBeLessThan(0.03)
  })

  it.each([
    ['diving', 'dive_platform'],
    ['swimming', 'swim_block'],
  ] as const)('%s throws up a splash when the hands go in, and it falls back', (sport, env) => {
    const { entry, water, y } = VENUE[env]
    const player = createPayoffSequencePlayer({ sport, categoryId: 2 })
    const seen: { a: number; hands: number[]; tip: number[]; ring: number[] }[] = []
    play(player, 0, 4.15, (b, t) => {
      if (t < 3.2) return
      seen.push({
        a: t - 2.1 - entry,
        hands: apply(b, JOINT_NAMES.indexOf('middle_03_l'), REST.middle_03_l),
        tip: moved(b, 0, [0.6, 0, 4.7]),
        ring: moved(b, 1, [0.5, 0, 0]),
      })
    })
    const before = seen.filter(({ a }) => a < 0)
    // Nothing shows until then: everything is shrunk to one point.
    for (const { tip } of before) expect(tip).toEqual([0, y, 0].map((v) => expect.closeTo(v, 5)))
    const first = seen.find(({ a }) => a >= 0)!
    expect(Math.abs(first.hands[2] - water)).toBeLessThan(0.16)
    expect(Math.abs(first.hands[1] - y)).toBeLessThan(0.08)
    const after = seen.filter(({ a }) => a > 0)
    const top = after.reduce((p, q) => (q.tip[2] > p.tip[2] ? q : p))
    expect(top.tip[2] - water).toBeGreaterThan(0.3)
    expect(top.a).toBeLessThan(0.3)
    expect(after.at(-1)!.tip[2]).toBeLessThan(water + 0.1)
    // The ring runs out all the while.
    after.slice(1).forEach(({ ring }, i) => expect(ring[0]).toBeGreaterThan(after[i].ring[0]))
  })

  it('gives only the new gear the longer shader', () => {
    expect(CHALK_GEAR_SHADER).toContain('if(m>16.5){col=gearPaint(i32(m+.5)-17,p);}')
    // One added statement is enough for a GPU to round a demo's pixel differently.
    // Past the deck's edge the toes straighten as one, over 25 cm: by the sole, not by each vertex.
    expect(CHALK_GEAR_SHADER).toContain('if(scene.flags.x==3.){bend*=smoothstep(-.25,0.,sole.y);}')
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
