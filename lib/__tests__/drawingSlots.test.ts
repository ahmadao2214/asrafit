import { ORIGINAL_PLAY } from '../originalPlay'
import { SPORT_ANIMATIONS } from '../sportAnimations'
import { ALL_SPORTS, SPORTS } from '../sportTokens'
import {
  NON_SCORING_FINISH,
  SHARED_SLOTS,
  SLOT_TABLE,
  SPORT_BOARDS,
  SURFACE_ARCHETYPES,
  slotFill,
  unsharedSlots,
} from '../drawingSlots'

const rowOf = (slot: string) => SLOT_TABLE.find((item) => item.slot === slot)

describe('drawing slots', () => {
  it('gives all 27 sports the same four shared slots', () => {
    expect(SLOT_TABLE.map((row) => row.slot)).toEqual([...SHARED_SLOTS, 'ball'])
    const gaps = ALL_SPORTS.flatMap((sport) =>
      SHARED_SLOTS.filter(
        (slot) => rowOf(slot)?.[sport] === undefined || rowOf(slot)?.[sport] === 'none'
      ).map((slot) => `${sport}.${slot}`)
    )
    expect(gaps).toEqual([])
    expect(ALL_SPORTS.filter((sport) => rowOf('athlete')?.[sport] !== 'dot')).toEqual([])
  })

  it('has a slot entry for every sport that has an animation', () => {
    const keys = Object.keys(SPORT_ANIMATIONS)
    expect(keys.filter((slug) => !(slug in SPORT_BOARDS))).toEqual([])
    for (const row of SLOT_TABLE) {
      expect(keys.filter((slug) => !(slug in row))).toEqual([])
    }
  })

  it('names the ball, the slot the sports do not share', () => {
    expect(unsharedSlots()).toEqual(['ball'])
    const ball = rowOf('ball')
    expect(ALL_SPORTS.filter((sport) => ball?.[sport] === 'none').sort()).toEqual(
      [
        'track-sprints-jumps',
        'swimming',
        'diving',
        'track-distance',
        'cross-country',
        'wrestling',
        'martial-arts',
        'gymnastics',
        'cheerleading',
        'weightlifting',
        'general-fitness',
      ].sort()
    )
  })

  it('finishes ball sports by scoring, lanes and mats on the line, courses on the flag', () => {
    expect(NON_SCORING_FINISH).toEqual(['line', 'flag'])
    const finish = rowOf('finish')
    expect([finish?.basketball, finish?.soccer, finish?.['track-sprints-jumps']]).toEqual([
      'scoring',
      'scoring',
      'line',
    ])
    expect(ALL_SPORTS.filter((sport) => finish?.[sport] === 'flag').sort()).toEqual([
      'cross-country',
      'golf',
    ])
    for (const sport of ALL_SPORTS) {
      const board = SPORT_BOARDS[sport]
      expect(SURFACE_ARCHETYPES).toContain(board.surface)
      if (board.finish === 'scoring')
        expect({ sport, ball: board.ball }).toEqual({ sport, ball: 'ball' })
      if (board.ball === 'none') expect(NON_SCORING_FINISH).toContain(board.finish)
    }
  })

  it('reads the legacy track as track-sprints-jumps', () => {
    expect(SPORTS).toEqual(['basketball', 'soccer', 'track'])
    expect([slotFill('track', 'finish'), slotFill('track', 'ball')]).toEqual(['line', 'none'])
    expect(slotFill('track', 'finish')).toBe(slotFill('track-sprints-jumps', 'finish'))
  })

  it('draws no new play', () => {
    expect(Object.keys(ORIGINAL_PLAY).sort()).toEqual(['basketball', 'viewBox'])
    expect(JSON.stringify(SLOT_TABLE)).not.toMatch(/[MQ]\d/)
  })
})
