import { rowWeight, shelfFor } from '../rowWeight'
import { PAIR_STEP, SHELF_HEIGHT, heightOf, outlineScale, shelfOf, widthOf } from '../weightShelf'
import { rackStep, RACK_SAVED, type RackSaving } from '../rackSaving'

const pairs = (...weights: number[]) => ({
  fixed: weights.map((lb) => ({ lb, count: 2 as const })),
})

describe('what a row says about its weight', () => {
  it('is the weight they own, and the planned one only where theirs is too light', () => {
    const fit = (suggested: number) => ({ suggested, gear: 'dumbbell' as const })
    const at = (suggested: number, targetWeight = 25) =>
      rowWeight({ targetWeight, eachHand: true, ownedFit: fit(suggested), isBodyweight: false })!
    expect(at(40)).toEqual({
      text: '25 lb × 2',
      spoken: '25 pounds, two of them, the plan wants 40',
      kind: 'dumbbell',
      lb: 25,
      isPair: true,
      plan: 40,
    })
    // Within 10%, and one step over
    for (const suggested of [27.5, 25, 20]) expect(at(suggested).plan).toBeUndefined()
  })

  it('is plain at the gym, the effort with no number, and nothing without gear', () => {
    const rpeTarget = { min: 7, max: 7 }
    expect(rowWeight({ targetWeight: 175, isBodyweight: false })).toMatchObject({
      text: '175 lb',
      kind: undefined,
    })
    expect(rowWeight({ rpeTarget, weightKind: 'dumbbell', isBodyweight: false })).toMatchObject({
      text: 'RPE 7',
      kind: 'dumbbell',
    })
    expect(rowWeight({ rpeTarget, isBodyweight: false })).toBeNull()
    expect(rowWeight({ rpeTarget, weightKind: 'dumbbell', isBodyweight: true })).toBeNull()
    expect(rowWeight(undefined)).toBeNull()
  })

  it('has a shelf only for a weight of a kind they filled in', () => {
    const weight = rowWeight({
      targetWeight: 25,
      weightKind: 'dumbbell',
      isBodyweight: false,
    })
    expect(shelfFor(weight, { dumbbell: pairs(25) })).toMatchObject({ kind: 'dumbbell', lb: 25 })
    expect(shelfFor(weight, { kettlebell: pairs(25) })).toBeNull()
    expect(shelfFor(weight, null)).toBeNull()
  })

  it('has the next weight up on that shelf, while there is room for one', () => {
    const weight = rowWeight({
      targetWeight: 25,
      nextWeight: 30,
      weightKind: 'dumbbell',
      isBodyweight: false,
    })
    expect(shelfFor(weight, { dumbbell: pairs(25) })).toMatchObject({ lb: 25, next: 30 })
    const full = pairs(...Array.from({ length: 40 }, (_, i) => i + 1))
    expect(shelfFor(weight, { dumbbell: full })?.next).toBeUndefined()
  })
})

describe('the shelf of an open row', () => {
  it('stands their weights in order, bigger as they get heavier, the one to take in colour', () => {
    const { weights, width } = shelfOf(
      'dumbbell',
      pairs(5, 10, 15, 20, 25),
      { lb: 15, isPair: true },
      300
    )
    expect(weights.map(({ lb }) => lb)).toEqual([5, 10, 15, 20, 25])
    expect(weights.filter(({ isTaken }) => isTaken).map(({ lb }) => lb)).toEqual([15])
    for (const [i, weight] of weights.slice(1).entries()) {
      expect(weight.height).toBeGreaterThan(weights[i].height)
      expect(weight.x).toBeGreaterThan(weights[i].x)
    }
    expect(width).toBeLessThanOrEqual(300)
  })

  it('leaves out the ones furthest off where there is no room, never the one to take', () => {
    const all = pairs(...Array.from({ length: 40 }, (_, i) => 5 * (i + 1)))
    for (const lb of [5, 100, 200]) {
      const { weights, width } = shelfOf('dumbbell', all, { lb, isPair: true }, 250)
      expect(weights.map((one) => one.lb)).toContain(lb)
      expect(weights.length).toBeLessThan(40)
      expect(width).toBeLessThanOrEqual(250)
    }
    const { weights } = shelfOf('dumbbell', all, { lb: 200, isPair: true }, 20)
    expect(weights.map((one) => one.lb)).toEqual([200])
  })

  it('shows an adjustable one at the weight it is set to', () => {
    const owned = { fixed: [], adjustable: { from: 5, to: 50, count: 2 as const } }
    const { weights } = shelfOf('dumbbell', owned, { lb: 35, isPair: false }, 300)
    expect(weights.map(({ lb }) => lb)).toEqual([35])
  })

  it('never outgrows its row, and the outline behind stays a hint', () => {
    expect(heightOf('dumbbell', 200)).toBe(SHELF_HEIGHT)
    expect(widthOf('dumbbell', 10) * (1 + PAIR_STEP)).toBeGreaterThan(widthOf('dumbbell', 20))
    expect(outlineScale(25, 27)).toBe(1.22)
    expect(outlineScale(10, 80)).toBe(1.3)
  })
})

describe('saving the weights changed from a workout', () => {
  const saved = { dumbbell: pairs(20) }
  const a = { dumbbell: pairs(20, 25) }
  const b = { dumbbell: pairs(20, 25, 30) }
  const change = (draft: typeof a, now = saved) => ({ type: 'CHANGE' as const, draft, saved: now })
  const after = (...events: Parameters<typeof rackStep>[1][]) =>
    events.reduce<RackSaving>(rackStep, RACK_SAVED)

  it('goes out once, and is saved when the answer names what was sent', () => {
    const sent = after(change(a), { type: 'SEND', draft: a })
    expect(sent).toEqual({ is: 'saving', draft: a, since: [saved, a] })
    expect(rackStep(sent, { type: 'SEND', draft: a })).toBe(sent)
    expect(rackStep(sent, { type: 'STORED', draft: a })).toBe(RACK_SAVED)
  })

  it('remembers what was saved at the first change, whatever is saved later (regression)', () => {
    const other = { dumbbell: pairs(20, 40) }
    expect(after(change(a), change(b, other))).toEqual({ is: 'changing', draft: b, since: [saved] })
  })

  it('keeps a change made while an older one was on its way', () => {
    const changed = after(change(a), { type: 'SEND', draft: a }, change(b))
    expect(rackStep(changed, { type: 'FAILED', draft: a })).toBe(changed)
    expect(changed).toEqual({ is: 'changing', draft: b, since: [saved, a] })
    // That one arrived: what they change now, they change from it
    expect(rackStep(changed, { type: 'STORED', draft: a })).toEqual({
      is: 'changing',
      draft: b,
      since: [a],
    })
  })

  it('sends what it says, not a change that came just before (regression)', () => {
    const typed = after(change(a), change(b), { type: 'SEND', draft: a })
    expect(typed).toEqual({ is: 'changing', draft: b, since: [saved, a] })
    expect(rackStep(typed, { type: 'SAME', draft: a })).toBe(typed)
    const both = after(change(a), change(b), { type: 'SEND', draft: a }, { type: 'SEND', draft: b })
    const heard = rackStep(both, { type: 'STORED', draft: a })
    expect(heard).toMatchObject({ is: 'saving', draft: b, since: [a, b] })
    expect(rackStep(heard, { type: 'STORED', draft: b })).toBe(RACK_SAVED)
  })

  it('keeps what failed, to send again', () => {
    const failed = after(change(a), { type: 'SEND', draft: a }, { type: 'FAILED', draft: a })
    expect(failed).toMatchObject({ is: 'failed', draft: a })
    expect(rackStep(failed, { type: 'SEND', draft: a })).toMatchObject({ is: 'saving', draft: a })
    expect(after({ type: 'SEND', draft: a })).toBe(RACK_SAVED)
  })
})
