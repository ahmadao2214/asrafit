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

it('keeps the words under a picked name on the field, and off the other names', () => {
  // Plus Jakarta Sans Medium runs about 6.5pt a letter at 13pt, Barlow Condensed Bold 0.43 of its size.
  const wrong: string[] = []
  for (const sport of POSITION_SPORTS)
    for (const { width, tall, scale } of [
      { width: 288, tall: 330, scale: 1.15 },
      { width: 328, tall: 400, scale: 1.3 },
      { width: 358, tall: 560, scale: 1.3 },
    ]) {
      const field = positionField(sport, tall < 400)
      const { choices } = positionQuestion(sport)!
      if (!field) continue
      const [x, y, w, h] = field.crop
      const k = Math.min(width / w, tall / h)
      const size = Math.min(29, Math.max(20, (27 * tall) / 450)) * (field.smallNames ? 0.8 : 1)
      const row = Math.ceil(size * 1.08) + 4
      const spot = (id: string) => {
        const zone = field.zones.find((each) => each.id === id)!
        return {
          x: (width - w * k) / 2 + (zone.at[0] - x) * k,
          y: (zone.at[1] - y) * k,
          stack: zone.stack,
        }
      }
      for (const { id, covers } of choices) {
        if (!covers) continue
        const lines = covers.split('\n')
        const half = (Math.max(...lines.map((line) => line.length)) * 6.5 * scale + 12) / 2
        const height = lines.length * 17 * scale
        const at = spot(id)
        const top = at.y + row / 2 - (at.stack ? 0 : height / 2)
        if (at.x - half < -8 || at.x + half > width + 8) wrong.push(`${sport} ${id} at ${width}`)
        for (const other of choices) {
          if (other.id === id) continue
          const name = spot(other.id)
          const reach = (other.name.length * size * 0.43 + 16) / 2
          const beside = Math.abs(name.x - at.x) < half + reach
          const level = name.y - row / 2 + 4 < top + height && name.y + row / 2 - 4 > top
          if (beside && level) wrong.push(`${sport} ${id} over ${other.id} at ${width}`)
        }
      }
    }
  expect(wrong).toEqual([])
})
