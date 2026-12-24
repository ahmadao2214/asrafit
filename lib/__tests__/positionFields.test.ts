import { POSITION_SPORTS, positionQuestion } from '../positions'
import { positionField, zoneAt } from '../positionFields'

const WORDS = ['cheerleading', 'martial-arts', 'swimming', 'weightlifting']

describe('positionField', () => {
  it('draws every sport that asks, except the four with nowhere to stand', () => {
    expect(POSITION_SPORTS.filter((sport) => !positionField(sport, false)).sort()).toEqual(WORDS)
    expect(positionField('pickleball', false)).toBeNull()
  })

  const drawn = POSITION_SPORTS.filter((sport) => !WORDS.includes(sport))
  it.each(drawn.flatMap((sport) => [false, true].map((short) => [sport, short] as const)))(
    '%s (short: %s): each name sits in its own zone, in view',
    (sport, short) => {
      const field = positionField(sport, short)!
      const [x, y, w, h] = field.crop
      expect(field.zones.map((zone) => zone.id)).toEqual(
        positionQuestion(sport)!.choices.map((choice) => choice.id)
      )
      for (const zone of field.zones) {
        const [cx, cy] = zone.at
        expect([zone.id, zoneAt(field, { x: cx, y: cy })]).toEqual([zone.id, zone.id])
        expect(cx > x && cx < x + w && cy > y && cy < y + h).toBe(true)
        // A finger's height at the smallest size a phone draws it
        expect(zone.bounds.y1 - zone.bounds.y0).toBeGreaterThanOrEqual(48)
        // A screen reader presses the middle of the control: that is the name's own spot.
        const { x0, y0, x1, y1 } = zone.control
        expect([(x0 + x1) / 2, (y0 + y1) / 2]).toEqual([expect.closeTo(cx), expect.closeTo(cy)])
      }
    }
  )

  it('gives a tap to the zone inside, not the one around it', () => {
    const soccer = positionField('soccer', false)!
    expect(zoneAt(soccer, { x: 170, y: 540 })).toBe('goalkeeper')
    expect(zoneAt(soccer, { x: 40, y: 540 })).toBe('defender')
    const baseball = positionField('baseball', false)!
    expect(zoneAt(baseball, { x: 170, y: 323 })).toBe('pitcher')
    expect(zoneAt(baseball, { x: 225, y: 323 })).toBe('fielder')
    expect(zoneAt(baseball, { x: 14, y: 440 })).toBeNull()
  })
})
