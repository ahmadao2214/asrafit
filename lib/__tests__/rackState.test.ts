import { FULL_RULE, NO_WEIGHTS, type OwnedWeights, type RackUnit } from '../homeRack'
import { openRack, rackNext, rackRule, typingOn, type RackAction } from '../rackState'

const FULL: OwnedWeights = {
  fixed: Array.from({ length: 40 }, (_, i) => ({ lb: (i + 1) * 2.5, count: 1 as const })),
}
const POUND_RULE = '1 to 200 lb, in halves.'
const typed = (text: string): RackAction[] => [{ do: 'other' }, { do: 'type', text }]

/** A rack after some actions. A unit in the list is the switch over the kettlebells. */
function after(actions: (RackAction | RackUnit)[], start = NO_WEIGHTS) {
  const kind = 'kettlebell'
  let unit: RackUnit = 'lb'
  let at: ReturnType<typeof rackNext> = { rack: openRack(start), owned: start }
  for (const action of actions) {
    if (typeof action === 'string') unit = action
    else at = rackNext(at, action, { kind, unit })
  }
  return {
    pounds: at.owned.fixed.map(({ lb }) => lb),
    counts: at.owned.fixed.map(({ count }) => count),
    step: at.rack.step.is,
    text: typingOn(at.rack)?.text,
    rule: rackRule(at.rack, at.owned, unit),
    left: at.left ?? false,
  }
}

describe('a typed weight', () => {
  it('is in the unit on the screen when it is added, whichever it was typed in', () => {
    const done: RackAction = { do: 'leave', by: 'done' }
    expect(after([...typed('16'), 'kg', done]).pounds).toEqual([35])
    expect(after(['kg', ...typed('16'), 'lb', done]).pounds).toEqual([16])
    expect(after([...typed('16'), 'kg', { do: 'add' }]).pounds).toEqual([35])
  })

  it('stays with its rule on Done, and on Back until the rule has been shown', () => {
    for (const by of ['done', 'back'] as const) {
      const refused = after([...typed('22.3'), { do: 'leave', by }])
      expect(refused).toMatchObject({ left: false, text: '22.3', rule: POUND_RULE, pounds: [] })
    }
    const wrong = [...typed('250'), { do: 'leave', by: 'done' } as const]
    expect(after([...wrong, { do: 'leave', by: 'done' }]).left).toBe(false)
    expect(after([...wrong, { do: 'leave', by: 'back' }])).toMatchObject({ left: true, pounds: [] })
  })

  it('stays with the limit on a full rack, unless they own it already', () => {
    const full = after([...typed('101'), { do: 'leave', by: 'done' }], FULL)
    expect(full).toMatchObject({ left: false, text: '101', rule: FULL_RULE })
    expect(after([...typed('100'), { do: 'leave', by: 'done' }], FULL).left).toBe(true)
  })

  it('says the rule of the unit on the screen, until the weight is right', () => {
    const wrong: (RackAction | RackUnit)[] = [...typed('150.3'), { do: 'add' }]
    expect(after(wrong).rule).toBe(POUND_RULE)
    expect(after([...wrong, 'kg']).rule).toBe('1 to 90 kg, in halves.')
    expect(after([...wrong, { do: 'type', text: '150' }]).rule).toBeNull()
    expect(after(typed('150.3')).rule).toBeNull()
  })

  it('closes its field when that is empty and they do anything else', () => {
    const others: RackAction[] = [
      { do: 'blur' },
      { do: 'add' },
      { do: 'tap', lb: 25 },
      { do: 'count', count: 2 },
    ]
    for (const action of others) {
      expect([action.do, after([{ do: 'other' }, action]).step]).toEqual([action.do, 'resting'])
      if (action.do === 'add') continue
      expect([action.do, after([...typed('12'), action]).text]).toEqual([action.do, '12'])
    }
    expect(after([{ do: 'other' }, { do: 'leave', by: 'done' }]).left).toBe(true)
  })
})

describe('a slide', () => {
  const slide = (from: number, ...to: number[]): RackAction[] => [
    { do: 'slide', from },
    ...to.map((lb) => ({ do: 'slideTo' as const, lb })),
  ]

  it('leaves the field and what is typed in it as they were', () => {
    const across = [...typed('12'), ...slide(5, 15)]
    expect(after(across)).toMatchObject({ step: 'sliding', text: '12', pounds: [5, 10, 15] })
    const lifted = [...across, { do: 'lift' } as const]
    expect(after(lifted)).toMatchObject({ step: 'typing', text: '12' })
    expect(after([...lifted, { do: 'leave', by: 'done' }]).pounds).toEqual([5, 10, 12, 15])
  })

  it('takes no Pair or One from a second finger, and does once it is over', () => {
    const across = slide(5, 15)
    const pair: RackAction = { do: 'count', count: 2 }
    expect(after([...across, pair]).counts).toEqual([1, 1, 1])
    expect(after([...across, { do: 'lift' }, pair]).counts).toEqual([2, 2, 2])
  })

  it('is over only if it began: a finger that lifts elsewhere changes nothing', () => {
    expect(after([...typed('12'), { do: 'lift' }])).toMatchObject({ step: 'typing', text: '12' })
    expect(after([...typed('12'), { do: 'slideTo', lb: 50 }]).pounds).toEqual([])
  })
})

describe('a full rack', () => {
  it('says so when a tap or a slide finds no room, until the next thing they do', () => {
    // They own every weight in pounds here. In kilograms the 4 kg bell, 9 lb, is still free.
    const tapped: (RackAction | RackUnit)[] = ['kg', { do: 'tap', lb: 9 }]
    expect(after(tapped, FULL)).toMatchObject({ rule: FULL_RULE, pounds: expect.any(Array) })
    expect(after(tapped, FULL).pounds).toHaveLength(40)
    expect(after([...tapped, { do: 'tap', lb: 5 }], FULL).rule).toBeNull()
    const slid = after(['kg', { do: 'slide', from: 9 }, { do: 'slideTo', lb: 13 }], FULL)
    expect(slid.rule).toBe(FULL_RULE)
  })
})
