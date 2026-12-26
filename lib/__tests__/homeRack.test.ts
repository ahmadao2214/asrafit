import { changeHomeWeights } from '../../convex/homeWeights'
import {
  FULL_RULE,
  NO_WEIGHTS,
  addWeights,
  changeSince,
  changedWeights,
  countFor,
  countOf,
  withCount,
  isFull,
  moveEnd,
  nearestEnd,
  ownedWords,
  rackSlots,
  removeWeights,
  sameWeights,
  setCount,
  sharedCount,
  slideTo,
  slotAt,
  slotLabel,
  startSlide,
  touchedWords,
  typedWeight,
  weightNumber,
  type HomeWeights,
  type OwnedWeights,
} from '../homeRack'

const pairs = (...weights: number[]): OwnedWeights => addWeights(NO_WEIGHTS, weights, 'dumbbell')
const pounds = ({ fixed }: OwnedWeights) => fixed.map(({ lb }) => lb)

describe('the weights on the rack', () => {
  it('starts with three shelves and adds one once they own the heaviest', () => {
    expect(rackSlots(NO_WEIGHTS, 'lb')).toHaveLength(15)
    expect(rackSlots(pairs(70), 'lb')).toHaveLength(15)
    expect(rackSlots(pairs(75), 'lb')).toHaveLength(20)
    expect(rackSlots(pairs(100), 'lb').at(-1)).toBe(100)
  })

  it('keeps a weight of theirs that is not a usual one, in its place', () => {
    expect(rackSlots(pairs(12.5), 'lb').slice(0, 4)).toEqual([5, 10, 12.5, 15])
    // Saved in pounds, then read in kilograms
    const kg = rackSlots(pairs(25), 'kg')
    expect(kg).toContain(25)
    expect(weightNumber(25, 'kg')).toBe(11.5)
  })

  it('shows a kettlebell as the kilograms on it and saves the pounds it is sold as', () => {
    expect(rackSlots(NO_WEIGHTS, 'kg').map((lb) => weightNumber(lb, 'kg'))).toEqual([
      4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48,
    ])
    expect(typedWeight('16', 'kg')).toBe(35)
    expect(typedWeight('24', 'kg')).toBe(53)
  })
})

describe('a tap', () => {
  it('adds dumbbells in pairs and kettlebells one at a time, lightest first', () => {
    expect(addWeights(pairs(25), [10], 'dumbbell').fixed).toEqual([
      { lb: 10, count: 2 },
      { lb: 25, count: 2 },
    ])
    expect(addWeights(NO_WEIGHTS, [35], 'kettlebell').fixed).toEqual([{ lb: 35, count: 1 }])
  })

  it('leaves the count of one they already have, and the adjustable, alone', () => {
    const owned = {
      ...setCount(pairs(10), [10], 1),
      adjustable: { from: 5, to: 50, count: 2 as const },
    }
    const next = addWeights(owned, [10, 15], 'dumbbell')
    expect(countOf(next, 10)).toBe(1)
    expect(next.adjustable).toEqual(owned.adjustable)
    expect(removeWeights(next, [10, 15])).toEqual({ fixed: [], adjustable: owned.adjustable })
  })

  it('adds a next weight as a pair for a lift that takes two, and takes it back', () => {
    const one: OwnedWeights = { fixed: [{ lb: 30, count: 1 }] }
    expect(countFor(one, 30, 'dumbbell', true)).toBe(2)
    expect(countFor(one, 30, 'dumbbell', false)).toBe(1)
    expect(countFor(NO_WEIGHTS, 30, 'dumbbell', false)).toBe(2)
    expect(countFor(NO_WEIGHTS, 30, 'kettlebell', false)).toBe(1)
    const more = withCount(pairs(25), 30, 2)
    expect(more).toEqual(pairs(25, 30))
    expect(withCount(more, 30, 0)).toEqual(pairs(25))
  })

  it('stops at as many as the server takes', () => {
    const all = pairs(...Array.from({ length: 45 }, (_, i) => i + 1))
    expect(isFull(all)).toBe(true)
    expect(FULL_RULE).toContain(String(all.fixed.length))
    expect(() => changeHomeWeights(undefined, { dumbbell: all })).not.toThrow()
  })

  it('says one count only when every weight has it', () => {
    const mixed = setCount(pairs(10, 15), [10], 1)
    expect(sharedCount(mixed, [10])).toBe(1)
    expect(sharedCount(mixed, [10, 15])).toBeNull()
    expect(sharedCount(mixed, [])).toBeNull()
  })
})

describe('a slide', () => {
  const slots = rackSlots(NO_WEIGHTS, 'lb')

  it('adds everything between its ends, either way, and lets go of what it backs off', () => {
    const slide = startSlide(NO_WEIGHTS, slots, 20)
    expect(pounds(slideTo(slide, 35, 'dumbbell').owned)).toEqual([20, 25, 30, 35])
    expect(pounds(slideTo(slide, 10, 'dumbbell').owned)).toEqual([10, 15, 20])
    expect(slideTo(slide, 20, 'dumbbell').touched).toEqual([20])
  })

  it('takes away when it starts on one they own, and gives back what it backs off', () => {
    const slide = startSlide(pairs(10, 15, 20), slots, 10)
    expect(slideTo(slide, 20, 'dumbbell')).toMatchObject({ owned: { fixed: [] }, touched: [] })
    expect(pounds(slideTo(slide, 15, 'dumbbell').owned)).toEqual([20])
  })

  it('finds the weight under a finger, and none beside or under the shelves', () => {
    const cell = { width: 60, height: 70 }
    expect(slotAt({ x: 1, y: 1 }, cell, slots)).toBe(5)
    expect(slotAt({ x: 299, y: 71 }, cell, slots)).toBe(50)
    expect(slotAt({ x: -1, y: 1 }, cell, slots)).toBeNull()
    expect(slotAt({ x: 301, y: 1 }, cell, slots)).toBeNull()
    expect(slotAt({ x: 1, y: 211 }, cell, slots)).toBeNull()
  })
})

describe('a typed weight', () => {
  it.each([
    ['12.5', 'lb', 12.5],
    [' 7,5 ', 'lb', 7.5],
    ['200', 'lb', 200],
    ['12.3', 'lb', null],
    ['0.5', 'lb', null],
    ['201', 'lb', null],
    ['', 'lb', null],
    ['1e2', 'lb', null],
    ['90', 'kg', 198.5],
    ['91', 'kg', null],
  ] as const)('%s %s is %s', (text, unit, lb) => {
    expect(typedWeight(text, unit)).toBe(lb)
  })

  it('never lets through a weight the server refuses', () => {
    for (const unit of ['lb', 'kg'] as const)
      for (let typed = 0; typed <= 210; typed += 0.5) {
        const lb = typedWeight(String(typed), unit)
        if (lb !== null)
          expect(() =>
            changeHomeWeights(undefined, { kettlebell: { fixed: [{ lb, count: 1 }] } })
          ).not.toThrow()
      }
  })
})

describe('in words', () => {
  it('says what they own on one line', () => {
    const adjustable = { from: 5, to: 52.5, count: 2 as const }
    expect(ownedWords(NO_WEIGHTS)).toBe('')
    expect(ownedWords(pairs(25))).toBe('25 lb pair')
    expect(ownedWords(setCount(pairs(25), [25], 1))).toBe('25 lb')
    expect(ownedWords(pairs(5, 10, 15, 20))).toBe('5–20 lb')
    expect(ownedWords(pairs(10, 25))).toBe('10, 25 lb')
    expect(ownedWords(pairs(10, 20, 30, 45))).toBe('4 weights')
    expect(ownedWords({ fixed: [], adjustable })).toBe('5–52.5 lb')
    expect(ownedWords({ ...pairs(60), adjustable })).toBe('60 lb pair + 5–52.5 lb')
  })

  it('says what was just touched', () => {
    const slots = rackSlots(NO_WEIGHTS, 'lb')
    expect(touchedWords([25], slots, 'lb')).toBe('25 lb')
    expect(touchedWords([15, 5, 10], slots, 'lb')).toBe('5–15 lb')
    expect(touchedWords([5, 15], slots, 'lb')).toBe('5, 15 lb')
    expect(touchedWords([5, 15, 25, 35, 45], slots, 'lb')).toBe('5 weights')
    expect(touchedWords([35], rackSlots(NO_WEIGHTS, 'kg'), 'kg')).toBe('16 kg')
  })

  it('reads a weight out with how many they have', () => {
    expect(slotLabel(25, 0, 'lb')).toBe('25 pounds')
    expect(slotLabel(25, 2, 'lb')).toBe('25 pounds, pair')
    expect(slotLabel(35, 1, 'kg')).toBe('16 kilograms, 35 pounds, one')
  })
})

describe('what Save sends', () => {
  it('is only the kinds that changed, and an emptied one as empty', () => {
    const saved = { dumbbell: pairs(10), kettlebell: pairs(35) }
    expect(changedWeights(saved, saved, ['dumbbell', 'kettlebell'])).toBeNull()
    expect(
      changedWeights(saved, { ...saved, dumbbell: NO_WEIGHTS }, ['dumbbell', 'kettlebell'])
    ).toEqual({ dumbbell: { fixed: [] } })
    // Dumbbells no longer picked
    expect(changedWeights(saved, { dumbbell: pairs(20) }, [])).toBeNull()
  })

  it('sees a changed count and a changed range', () => {
    const one = { fixed: [], adjustable: { from: 5, to: 50, count: 2 as const } }
    expect(sameWeights(undefined, NO_WEIGHTS)).toBe(true)
    expect(sameWeights(pairs(10), setCount(pairs(10), [10], 1))).toBe(false)
    expect(sameWeights(one, { ...one, adjustable: { ...one.adjustable, to: 52.5 } })).toBe(false)
  })
})

describe('two phones changing the weights (regression)', () => {
  const start = { dumbbell: pairs(15, 20) }
  /** What is saved once this phone's draft arrives, with `now` saved by then. */
  const send = (now: HomeWeights | undefined, draft: HomeWeights, ...since: HomeWeights[]) => {
    const change = changeSince(since, draft)
    return change ? changeHomeWeights(now, change.homeWeights, change.from) : now
  }

  it('sends only the kinds this phone changed', () => {
    const kettlebell = pairs(35)
    expect(changeSince([start], { dumbbell: pairs(15, 20, 40) })).toEqual({
      homeWeights: { dumbbell: pairs(15, 20, 40) },
      from: start,
    })
    expect(send({ ...start, kettlebell }, { dumbbell: pairs(15, 20, 40) }, start)).toEqual({
      dumbbell: pairs(15, 20, 40),
      kettlebell,
    })
    expect(changeSince([start], start)).toBeNull()
  })

  it('keeps what both added, and takes away what either took away', () => {
    expect(send({ dumbbell: pairs(15, 20, 35) }, { dumbbell: pairs(15, 20, 40) }, start)).toEqual({
      dumbbell: pairs(15, 20, 35, 40),
    })
    expect(send({ dumbbell: pairs(20, 35) }, { dumbbell: pairs(15) }, start)).toEqual({
      dumbbell: pairs(35),
    })
    // One they emptied here keeps what the other phone added
    expect(send({ dumbbell: pairs(15, 20, 35) }, { dumbbell: NO_WEIGHTS }, start)).toEqual({
      dumbbell: pairs(35),
    })
    // First weights, on both phones at once
    expect(send({ dumbbell: pairs(35) }, { dumbbell: pairs(40) }, {})).toEqual({
      dumbbell: pairs(35, 40),
    })
  })

  it('keeps the other phone’s range and pairs unless this one changed them', () => {
    const adjustable = { from: 5, to: 50, count: 2 as const }
    const now = { dumbbell: { ...setCount(pairs(15, 20), [15], 1), adjustable } }
    const added = { dumbbell: pairs(15, 20, 40) }
    expect(send(now, added, start)).toEqual({
      dumbbell: { ...setCount(pairs(15, 20, 40), [15], 1), adjustable },
    })
    expect(send(now, start, now)).toEqual(start)
  })

  it('changes what it sent before, whether or not that arrived', () => {
    const first = { dumbbell: pairs(15, 20, 40) }
    const other = { dumbbell: pairs(15, 20, 35) }
    const both = { dumbbell: pairs(15, 20, 35, 40) }
    // 40 added and sent, then taken off again
    for (const now of [other, both]) expect(send(now, start, start, first)).toEqual(other)
    // 40 added and sent, then 45 as well
    for (const now of [other, both])
      expect(send(now, { dumbbell: pairs(15, 20, 40, 45) }, start, first)).toEqual({
        dumbbell: pairs(15, 20, 35, 40, 45),
      })
  })
})

describe('the adjustable range', () => {
  const range = { from: 5, to: 50, count: 2 as const }

  it('moves in steps, inside its limits, and never past the other end', () => {
    expect(moveEnd(range, 'to', 53.1).to).toBe(52.5)
    expect(moveEnd(range, 'to', 900).to).toBe(100)
    expect(moveEnd(range, 'to', 0).to).toBe(10)
    expect(moveEnd(range, 'from', 90).from).toBe(45)
    expect(moveEnd(range, 'from', -5).from).toBe(2.5)
  })

  it('takes hold of the nearer end', () => {
    expect(nearestEnd(range, 10)).toBe('from')
    expect(nearestEnd(range, 40)).toBe('to')
  })
})
