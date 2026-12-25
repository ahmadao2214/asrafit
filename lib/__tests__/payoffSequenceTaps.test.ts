import { PAYOFF_PHASES, createPayoffSequencePlayer } from '../exerciseFigure/chalk/payoffSequence'
import { REST, apply } from '../exerciseFigure/chalk/pose'
import { BONE_FLOATS, SCENE_HAIR, SCENE_TAIL } from '../exerciseFigure/chalk/renderer'
import { VENUE } from '../exerciseFigure/rig/constants'
import { JOINT_NAMES } from '../exerciseFigure/motion'
import { CASES, FIELD, FRAME, RUNS, faded, play, playTo, slot, waterAt } from './support/payoff'

/** The sports whose body does the move: it folds, flips or lies down, so a tap can find it anywhere. */
const BODY = CASES.slice(-9)
/** When the opening starts the sport's own move. */
const MOVE = 2.1
const OVER_WATER = ['swimming']
const PARTS = ['head', 'calf_l', 'calf_r', 'ball_l', 'ball_r', 'hand_l', 'hand_r'] as const
/**
 * The most a part may move against the hips in one frame, metres. The kick's own foot does 0.35, and a
 * gymnast's hands 0.46 when Train catches them overhead.
 */
const MOST = {
  head: 0.2,
  calf_l: 0.45,
  calf_r: 0.45,
  ball_l: 0.45,
  ball_r: 0.45,
  hand_l: 0.48,
  hand_r: 0.48,
  tail: 0.09,
}

const at = (b: Float32Array, name: (typeof PARTS)[number] | 'pelvis') =>
  apply(b, JOINT_NAMES.indexOf(name), REST[name])

/** Where each part is against the hips, and the ponytail's tip against its tie. */
function read(b: Float32Array) {
  const hips = at(b, 'pelvis')
  const head = JOINT_NAMES.indexOf('head') * 16
  const o = BONE_FLOATS + SCENE_TAIL
  const parts = PARTS.map((name) => at(b, name).map((v, r) => v - hips[r]))
  const tip = [0, 1, 2].map(
    (r) => b[o + 36 + r] - (b[head + 12 + r] + 0.046 * b[head + 4 + r] + 0.798 * b[head + 8 + r])
  )
  return [...parts, tip]
}

/**
 * Taps at `tap`, on the opening's clock. The move is reached from a tap on Sharpen, which starts it at
 * once: playing the opening before every tap takes twice as long. With
 * `again`, Replay is tapped that many frames later. Returns how near anything came to its limit, and what: over 1 is a snap. */
function tapped(
  sport: string,
  categoryId: number | null,
  to: string,
  tap: number,
  again = Infinity
) {
  const player = createPayoffSequencePlayer({ sport, categoryId, athlete: 'female' })
  player.selectPhase('sharpen')
  const t = playTo(player, tap - MOVE)
  let last = read(player.packed(t))
  if (to === 'replay') player.replay()
  else player.selectPhase(to as (typeof PAYOFF_PHASES)[number])
  let worst = { by: 0, what: '' }
  const watch = (b: Float32Array, s: number) => {
    const now = read(b)
    const say = (by: number, what: string) => {
      if (by > worst.by)
        worst = { by, what: `${sport} ${to} ${tap.toFixed(2)} ${what} +${s.toFixed(2)}` }
    }
    if (faded(b) < 0.5)
      now.forEach((p, k) => {
        const name = PARTS[k] ?? 'tail'
        say(Math.hypot(...p.map((v, r) => v - last[k][r])) / MOST[name], name)
      })
    // Over water, the floor is back only once nobody drawn has a foot below it.
    if (OVER_WATER.includes(sport) && faded(b) < 0.98 && waterAt(player, b) === -Infinity)
      for (const name of ['ball_l', 'ball_r'] as const)
        if (at(b, name)[2] < -0.01) say(2, `${name} under the floor`)
    last = now
  }
  let from = t
  if (again < Infinity) {
    from = play(player, t, again * FRAME, watch)
    player.replay()
  }
  play(player, from, 0.36, watch)
  return worst
}

describe('a tap in the middle of a move', () => {
  const TAPS = BODY.flatMap(([chain, sport, categoryId]) =>
    [...PAYOFF_PHASES, 'replay'].map((to) => ({ chain, to, sport, categoryId }))
  )
  it.each(TAPS)('$chain to $to: nothing snaps, whenever it comes', ({ to, sport, categoryId }) => {
    // Coarse steps over the whole move, then every frame around the worst of them.
    const worst = { by: 0, what: '', tap: 0 }
    const tryAt = (tap: number) => {
      const got = tapped(sport, categoryId, to, tap)
      if (got.by > worst.by) Object.assign(worst, got, { tap })
    }
    for (let tap = 2.6; tap < 4.2; tap += 0.1) tryAt(tap)
    const near = worst.tap
    for (let k = -3; k <= 3; k++) if (k) tryAt(near + k * FRAME)
    if (process.env.TAPS) console.log(worst.by.toFixed(2), worst.what)
    expect(worst.by > 1 ? worst.what : 'calm').toBe('calm')
  })

  it.each([
    [
      'martial-arts',
      0,
      [VENUE.dojo_mat.board[0], VENUE.dojo_mat.board[1], VENUE.dojo_mat.board[2] + 0.07],
    ],
    [
      'martial-arts',
      1,
      [VENUE.dojo_mat.board[0], VENUE.dojo_mat.board[1], VENUE.dojo_mat.board[2] - 0.07],
    ],
    ['wrestling', 0, [0, 0, 0]],
  ])('%s: moving part %i is out of sight before it is put back', (sport, part, middle) => {
    const wrong: string[] = []
    // Broken or knocked over by now, and still in the picture.
    for (const tap of [3.35, 3.5, 3.8])
      for (const to of ['sharpen', 'train', 'replay'] as const) {
        const player = createPayoffSequencePlayer({ sport, categoryId: 4 })
        const t = playTo(player, tap)
        const see = (b: Float32Array) => {
          const m = slot(b, part)
          const place = 1 - b[BONE_FLOATS + SCENE_HAIR + 1]
          return {
            drawn: place * Math.hypot(m[0], m[1], m[2]),
            at: [0, 1, 2].map(
              (r) => m[12 + r] + m[r] * middle[0] + m[4 + r] * middle[1] + m[8 + r] * middle[2]
            ),
          }
        }
        let last = see(player.packed(t))
        expect(last.drawn).toBeGreaterThan(0.99)
        if (to === 'replay') player.replay()
        else player.selectPhase(to)
        play(player, t, 0.5, (b, s) => {
          const now = see(b)
          const moved = Math.hypot(...now.at.map((v, i) => v - last.at[i]))
          const say = (what: string) => wrong.push(`${to} ${tap} ${what} at ${s.toFixed(2)}`)
          if (Math.min(now.drawn, last.drawn) > 0.05 && moved > 0.15)
            say(`jumps ${moved.toFixed(2)}`)
          if (Math.abs(now.drawn - last.drawn) > 0.35)
            say(`pops ${last.drawn.toFixed(2)}-${now.drawn.toFixed(2)}`)
          last = now
        })
      }
    expect(wrong).toEqual([])
  })

  it('swings each hand against its own knee in the high knees', () => {
    for (const [chain, sport, categoryId] of CASES.filter(([c]) =>
      [...FIELD, ...RUNS].includes(c)
    )) {
      const player = createPayoffSequencePlayer({ sport, categoryId })
      let [same, all] = [0, 0]
      play(player, playTo(player, 1.4), 0.75, (b) => {
        // How far the left one is in front of the right (the athlete faces -Y).
        const [hands, knees] = (['hand', 'calf'] as const).map(
          (n) => at(b, `${n}_r`)[1] - at(b, `${n}_l`)[1]
        )
        if (Math.abs(hands) < 0.1 || Math.abs(knees) < 0.1) return
        all++
        if (hands * knees > 0) same++
      })
      expect([chain, all > 15, same]).toEqual([chain, true, 0])
    }
  })

  it('a kick tapped twice in a row does not snap either', () => {
    const snaps: string[] = []
    for (let tap = 2.95; tap < 3.35; tap += FRAME) {
      const got = tapped('martial-arts', 4, 'build', tap, 5)
      if (got.by > 1) snaps.push(got.what)
    }
    expect(snaps).toEqual([])
  })
})
