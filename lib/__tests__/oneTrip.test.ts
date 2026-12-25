/** One trip: General Fitness's own move when the plan is made. */
import { createPayoffSequencePlayer } from '../exerciseFigure/chalk/payoffSequence'
import { REST, apply } from '../exerciseFigure/chalk/pose'
import { BLOCK_FLOATS } from '../exerciseFigure/chalk/renderer'
import { VERTEX_FLOATS } from '../exerciseFigure/chalk/sculpt'
import { JOINT_NAMES } from '../exerciseFigure/motion'
import { BAG, bagMesh } from '../liveMoves/bagArt'
import { BAGS, BAG_BONES, HANGS, bagScene } from '../liveMoves/bags'
import { MATERIAL } from '../liveMoves/paint'
import { ATHLETES, CASES, play, playTo } from './support/payoff'

const trip = (athlete: (typeof ATHLETES)[number] = 'standard') =>
  createPayoffSequencePlayer({ sport: 'general-fitness', categoryId: 2, athlete })
/** The bag's own axes and the middle of its rim, then the same for its handles. */
const boneAt = (block: Float32Array, bone: number) => {
  const m = block.subarray(BLOCK_FLOATS + bone * 16, BLOCK_FLOATS + bone * 16 + 16)
  const column = (c: number) => [m[c * 4], m[c * 4 + 1], m[c * 4 + 2]]
  return { x: column(0), y: column(1), z: column(2), at: column(3), shown: m[15] === 1 }
}
const along = (from: number[], way: number[], by: number) => from.map((v, i) => v + way[i] * by)
const apart = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]))
const joint = (block: Float32Array, name: keyof typeof REST) =>
  apply(block, JOINT_NAMES.indexOf(name as never), REST[name])
const size = (block: Float32Array) => Math.hypot(...boneAt(block, 0).x)
const middleOf = (block: Float32Array, bag: number) => {
  const { at, z } = boneAt(block, bag * 2)
  return along(at, z, -BAG.high / 2)
}
/** Where a bag's handles go over the hand or the arm. */
const heldAt = (block: Float32Array, bag: number) => {
  const { at, z } = boneAt(block, bag * 2 + 1)
  return along(at, z, 1)
}

describe('One trip', () => {
  it('has the groceries out for its own move only, and nobody else carries any', () => {
    const seen: Record<string, boolean> = {}
    play(trip(), 0, 6, (b, at) => {
      seen[at.toFixed(2)] = boneAt(b, 0).shown
    })
    expect(['1.00', '2.20', '2.70', '3.20', '4.00', '4.40', '6.00'].map((t) => seen[t])).toEqual([
      false,
      false,
      true,
      true,
      true,
      false,
      false,
    ])
    const others = CASES.filter(([chain]) => chain !== 'fitness').map(
      ([, sport, categoryId]) => createPayoffSequencePlayer({ sport, categoryId }).packed(0).length
    )
    expect(new Set(others)).toEqual(new Set([BLOCK_FLOATS]))
  })

  it.each(ATHLETES)('throws them up with both arms out, off the floor: %s', (athlete) => {
    const player = trip(athlete)
    let highest = 0
    let widest = 0
    play(player, 0, 4, (b, at) => {
      if (at < 2.8) return
      highest = Math.max(highest, Math.min(joint(b, 'ball_l')[2], joint(b, 'ball_r')[2]))
      widest = Math.max(widest, joint(b, 'hand_l')[0] - joint(b, 'hand_r')[0])
    })
    expect(highest).toBeGreaterThan(0.15)
    expect(widest).toBeGreaterThan(1.1)
  })

  it.each(ATHLETES)(
    'never lets a bag off its arm, or through the floor or the body: %s',
    (athlete) => {
      const wrong: string[] = []
      const check = (b: Float32Array, at: number) => {
        const k = size(b)
        if (k < 0.99) return
        BAGS.forEach(({ side, arm }, i) => {
          const middle = middleOf(b, i)
          const held = heldAt(b, i)
          const [elbow, wrist] = [joint(b, `lowerarm_${side}`), joint(b, `hand_${side}`)]
          // On the forearm it is on the line from elbow to wrist. In the fist it is by the knuckles
          const off = arm
            ? apart(held, elbow) + apart(held, wrist) - apart(elbow, wrist)
            : apart(held, joint(b, `middle_01_${side}`)) - 0.05
          if (off > 0.01) wrong.push(`${at.toFixed(2)} bag ${i} is ${off} off the arm`)
          if (apart(middle, held) > HANGS + 0.01) wrong.push(`${at.toFixed(2)} strap ${i} is long`)
          const { z } = boneAt(b, i * 2)
          const lowest = middle[2] - (BAG.high / 2) * Math.abs(z[2])
          if (lowest < -0.005) wrong.push(`${at.toFixed(2)} bag ${i} is under the floor`)
          if (apart(middle, joint(b, 'head')) < 0.2)
            wrong.push(`${at.toFixed(2)} bag ${i} hits the head`)
          const chest = joint(b, 'spine_04')
          if (
            Math.hypot(middle[0] - chest[0], middle[1] - chest[1]) < 0.17 &&
            middle[2] < chest[2] + 0.2
          )
            wrong.push(`${at.toFixed(2)} bag ${i} is in the body`)
        })
      }
      play(trip(athlete), 0, 6, check)
      expect(wrong).toEqual([])
    }
  )

  // Before the heave, off the floor, and with the arms out
  it.each(
    [2.7, 3.1, 3.6].flatMap((tap) =>
      (['open', 'build', 'sharpen'] as const).map((to) => [tap, to] as const)
    )
  )('keeps every bag with its hand when a tap comes at %s s: %s', (tap, to) => {
    const player = trip()
    const t = playTo(player, tap)
    if (to === 'open') player.replay()
    else player.selectPhase(to)
    let last: { size: number; held: number[][]; hand: number[] } | null = null
    let jump = 0
    let grew = 0
    play(player, t, 0.6, (b) => {
      const now = {
        size: size(b),
        held: BAGS.map((_, i) => heldAt(b, i)),
        hand: joint(b, 'hand_r'),
      }
      if (last && last.size > 0.05 && now.size > 0.05) {
        const hand = apart(now.hand, last.hand)
        now.held.forEach((at, i) => {
          if (BAGS[i].side === 'r') jump = Math.max(jump, apart(at, last!.held[i]) - hand)
        })
      }
      if (last) grew = Math.max(grew, Math.abs(now.size - last.size))
      last = now
    })
    expect(jump).toBeLessThan(0.06)
    // They grow and shrink. They never blink
    expect(grew).toBeLessThan(0.3)
  })

  it('holds the arms out with the bags up under Reduce Motion', () => {
    const player = createPayoffSequencePlayer({
      sport: 'general-fitness',
      categoryId: 2,
      reduceMotion: true,
    })
    expect(boneAt(player.packed(0), 0).shown).toBe(false)
    player.selectPhase('sharpen')
    const held = player.packed(1)
    expect(size(held)).toBeCloseTo(1, 3)
    expect(joint(held, 'hand_l')[0] - joint(held, 'hand_r')[0]).toBeGreaterThan(1.1)
    expect(joint(held, 'ball_l')[2]).toBeLessThan(0.03)
    expect(Array.from(player.packed(5))).toEqual(Array.from(held))
  })

  it('names its moments in order', () => {
    const beats: string[] = []
    const player = createPayoffSequencePlayer({
      sport: 'general-fitness',
      categoryId: 2,
      onChange: ({ beat }) => {
        if (beats.at(-1) !== beat) beats.push(beat)
      },
    })
    play(player, 0, 5)
    expect(beats).toEqual(['jump', 'load', 'heave', 'carry', 'land'])
  })
})

describe('the groceries', () => {
  it('make a mesh the GPU can take', () => {
    const { mesh, paint } = bagScene()
    expect(paint.bones).toBe(BAG_BONES)
    expect(mesh.i.length % 2).toBe(0)
    expect(Math.max(...mesh.i)).toBeLessThan(mesh.v.length / VERTEX_FLOATS)
    // Bone numbers are packed as bytes, which can read as no number at all. The places can't
    const places = mesh.v.filter((_, k) => k % VERTEX_FLOATS < 8)
    expect(places.every(Number.isFinite)).toBe(true)
  })

  it('are inside their bags below the rim', () => {
    const paper: number[] = [MATERIAL.kraft, MATERIAL.kraftDark, MATERIAL.dark]
    const through = BAGS.flatMap(({ items }) => {
      const { v } = bagMesh(items)
      const out: string[] = []
      for (let k = 0; k < v.length; k += 8) {
        const [x, y, z, material] = v.slice(k, k + 4)
        if (paper.includes(material) || z > -0.012) continue
        const taper = 1 - (0.07 * -z) / BAG.high
        if (Math.abs(x) > (BAG.wide / 2) * taper || Math.abs(y) > (BAG.deep / 2) * taper)
          out.push(`${items.join(' and ')} at ${[x, y, z].map((n) => n.toFixed(3))}`)
      }
      return out
    })
    expect(through).toEqual([])
  })
})
