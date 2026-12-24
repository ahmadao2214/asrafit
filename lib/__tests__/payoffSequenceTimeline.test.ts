import {
  PAYOFF_PHASES,
  PAYOFF_TIMES,
  createPayoffSequencePlayer,
  type PayoffSequencePlayer,
} from '../exerciseFigure/chalk/payoffSequence'
import { BONE_FLOATS, SCENE_HAIR, SCENE_TAIL } from '../exerciseFigure/chalk/renderer'
import { JOINT_NAMES } from '../exerciseFigure/motion'
import {
  CASES,
  ATHLETES,
  LEAVERS,
  LIERS,
  faded,
  play,
  playTo,
  firstBad,
  yaw,
  slot,
  shown,
  waterAt,
} from './support/payoff'

/**
 * Every bone stays a rotation, and the hips never jump on screen. Someone who sprints out of the
 * picture crosses it at up to 7.4 m/s, or 0.124 m a frame.
 */
function watchBody(player: PayoffSequencePlayer, sport: string) {
  const leaves = LEAVERS.includes(sport)
  const lowest = LIERS.includes(sport) ? 0.1 : 0.3
  const pelvis = JOINT_NAMES.indexOf('pelvis') * 16
  let last: number | null = null
  let step = 0
  let skew = 0
  let low = Infinity
  return {
    see(b: Float32Array, clock: number) {
      for (let o = 0; o < BONE_FLOATS; o += 16) {
        const dot = (p: number, q: number) =>
          b[o + p] * b[o + q] + b[o + p + 1] * b[o + q + 1] + b[o + p + 2] * b[o + q + 2]
        skew = Math.max(skew, Math.abs(dot(0, 0) - 1), Math.abs(dot(8, 8) - 1), Math.abs(dot(0, 8)))
      }
      // where the hips are on screen, metres
      const [x, y, z] = b.subarray(pelvis + 12, pelvis + 15)
      const at = x * b[BONE_FLOATS] + y * b[BONE_FLOATS + 1] - b[BONE_FLOATS + 3]
      if (last !== null && faded(b) < 0.5) {
        const running = leaves && clock > 3 && clock < 4.2
        step = Math.max(step, Math.abs(at - last) / (running ? 0.13 : 0.05))
      }
      last = at
      // Under the water is where a dive goes.
      if (waterAt(player, b) === -Infinity) low = Math.min(low, z)
    },
    wrong: () => ({
      skewed: skew > 1e-5,
      jumped: step > 1,
      sunk: !(low > lowest),
    }),
  }
}

/** The ponytail stays tied to the head, keeps its length and never whips. */
function watchTail() {
  const head = JOINT_NAMES.indexOf('head') * 16
  let tip: number[] | null = null
  let step = 0
  let root = 0
  let reach = 0
  return {
    see(b: Float32Array) {
      const point = (k: number) => [0, 1, 2].map((r) => b[BONE_FLOATS + SCENE_TAIL + k * 4 + r])
      const tie = [0, 1, 2].map(
        (r) => b[head + 12 + r] + 0.046 * b[head + 4 + r] + 0.798 * b[head + 8 + r]
      )
      const from = (p: number[]) => p.map((v, r) => v - tie[r])
      root = Math.max(root, Math.hypot(...from(point(0))))
      const now = from(point(9))
      reach = Math.max(reach, Math.hypot(...now))
      if (tip && faded(b) < 0.5)
        step = Math.max(step, Math.hypot(...now.map((v, r) => v - tip![r])))
      tip = now
    },
    wrong: () => ({ loose: root > 0.02, stretched: reach > 0.42, whipped: step > 0.09 }),
  }
}

describe('payoff timeline', () => {
  it.each(
    CASES.flatMap(([chain, sport, category]) =>
      ATHLETES.map((a) => [chain, a, sport, category] as const)
    )
  )(
    '%s (%s) stays finite and whole through the opening, every phase, a replay and Reduce Motion',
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
      const body = watchBody(player, sport)
      const tail = athlete === 'female' ? watchTail() : null
      const opening = check('open')
      let t = play(player, 0, 8, (block, at) => {
        opening(block, at)
        body.see(block, at)
        tail?.see(block)
        if (tail && block[BONE_FLOATS + SCENE_HAIR] !== 1) bad ??= `no hair @${at.toFixed(3)}`
      })
      expect(body.wrong()).toEqual({ skewed: false, jumped: false, sunk: false })
      if (tail) expect(tail.wrong()).toEqual({ loose: false, stretched: false, whipped: false })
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

  it.each(CASES)(
    '%s keeps the ponytail calm when its move is tapped again while it plays',
    (_chain, sport, categoryId) => {
      for (const tap of [2.65, 3.2]) {
        const player = createPayoffSequencePlayer({ sport, categoryId, athlete: 'female' })
        const t = playTo(player, tap)
        player.selectPhase('sharpen')
        const tail = watchTail()
        play(player, t, 0.6, (b) => tail.see(b))
        expect([tap, tail.wrong().whipped]).toEqual([tap, false])
      }
    },
    // Well under a second a sport alone, but a busy Mac has passed 5 s.
    30_000
  )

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
})
