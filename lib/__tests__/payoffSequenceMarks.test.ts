import { createPayoffSequencePlayer } from '../exerciseFigure/chalk/payoffSequence'
import { BONE_ENV, hasSportGear } from '../exerciseFigure/chalk/apparatus'
import { meshesForClip } from '../exerciseFigure/chalk/meshes'
import { BONE_FLOATS, SCENE_HAIR } from '../exerciseFigure/chalk/renderer'
import { REST, apply } from '../exerciseFigure/chalk/pose'
import { VERTEX_BYTES, VERTEX_FLOATS } from '../exerciseFigure/chalk/sculpt'
import { JOINT_NAMES } from '../exerciseFigure/motion'
import {
  CHECKED,
  armRoom,
  gearCode,
  isWing,
  measure,
} from '../../scripts/exercise-figure/payoff-check'
import { CASES, play, slot, shown, waterAt } from './support/payoff'

describe('payoff pass marks', () => {
  // Foot slide, contact, grip, arms and size, as docs/signature-moves/SPEC.md and
  // docs/STEP6_SPORT_PAYOFF_DELTA.md set them.
  it.each(CHECKED.filter((sport) => sport !== 'basketball'))(
    '%s passes every mark',
    (sport) => {
      expect(measure(sport).wrong).toEqual([])
    },
    30_000
  )

  it('hands the GPU whole words: an odd count of 16-bit indices is refused', () => {
    const odd = CASES.flatMap(([chain, sport, categoryId]) =>
      meshesForClip(createPayoffSequencePlayer({ sport, categoryId }).consts)
        .filter(({ i }) => i.byteLength % 4)
        .map(() => chain)
    )
    expect(odd).toEqual([])
  })

  it('sees an arm inside the chest, and an elbow folded up beside the shoulder', () => {
    const player = createPayoffSequencePlayer({ sport: 'tennis', categoryId: 3 })
    const block = Float32Array.from(player.packed(0))
    const at = (name: keyof typeof REST) => apply(block, JOINT_NAMES.indexOf(name), REST[name])
    const move = (name: keyof typeof REST, to: number[]) => {
      const from = at(name)
      for (let k = 0; k < 3; k++) block[JOINT_NAMES.indexOf(name) * 16 + 12 + k] += to[k] - from[k]
    }
    expect(armRoom(block, 'l')).toBeGreaterThan(0)
    expect(isWing(block, 'l')).toBe(false)

    const [x, y, z] = at('upperarm_l')
    move('lowerarm_l', [x + 0.25, y, z + 0.1])
    move('hand_l', [x + 0.1, y, z - 0.1])
    expect(isWing(block, 'l')).toBe(true)
    move('hand_l', [x + 0.45, y, z])
    expect(isWing(block, 'l')).toBe(false)

    const [low, high] = [at('spine_02'), at('spine_05')]
    move(
      'lowerarm_l',
      low.map((v, k) => (v + high[k]) / 2)
    )
    expect(armRoom(block, 'l')).toBeLessThan(-5)
  })

  it('counts what a place brings with it, not only its own drawing code', () => {
    // The skates and the rink's measurements are 0.5 KB of the ice.
    expect(gearCode('ice_rink')).toBeGreaterThan(1600)
    expect(gearCode('golf_tee')).toBeGreaterThan(180)
  })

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
          const under = p[2] < waterAt(player, b)
          if (!under && !name.startsWith('hand') && Math.abs(high) > 0.97)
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
