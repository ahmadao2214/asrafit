import { blendHex, ALL_SPORTS, HUE, SCHEMES, sportTheme } from '../sportTokens'
import { channels } from '../oklch'
import {
  DARK_SEAM_LUMA,
  deriveFigurePalette,
  FILL_SLOTS,
  JUDGED_COVERAGE,
  jerseySkinDeltaE,
  lerpHex,
  oklabDeltaE,
  packPalette,
  PALETTE_FLOATS,
  slotLuma,
} from '../exerciseFigure/palette'

/** The sports whose plain jersey reads too close to the skin on the Chalkboard (spec §4.3). */
const BOOSTED = [
  'basketball',
  'baseball',
  'cricket',
  'football',
  'pickleball',
  'softball',
  'tennis',
  'track-sprints-jumps',
  'ultimate-frisbee',
  'weightlifting',
  'wrestling',
]

const combos = SCHEMES.flatMap((scheme) => ALL_SPORTS.map((sport) => [sport, scheme] as const))

describe('lerpHex', () => {
  it('runs from a (t = 0) to b (t = 1), per sRGB channel', () => {
    expect(lerpHex('#000000', '#ffffff', 0)).toBe('#000000')
    expect(lerpHex('#000000', '#ffffff', 1)).toBe('#ffffff')
    expect(lerpHex('#000000', '#ffffff', 0.25)).toBe('#404040')
    expect(lerpHex('#110c08', '#eab992', 0.5)).toBe('#7e634d')
  })

  it('is not sportTokens.blendHex, whose arguments run the other way', () => {
    // blendHex(fg, bg, alpha) = fg * alpha + bg * (1 - alpha): the same mix needs 1 - t
    expect(lerpHex('#202020', '#e0e0e0', 0.25)).toBe(blendHex('#e0e0e0', '#202020', 0.25))
    expect(lerpHex('#202020', '#e0e0e0', 0.25)).not.toBe(blendHex('#202020', '#e0e0e0', 0.25))
  })
})

describe('oklabDeltaE', () => {
  it('is zero for one colour, symmetric, and the OKLab distance of lib/oklch', () => {
    expect(oklabDeltaE('#3e7855', '#3e7855')).toBe(0)
    expect(oklabDeltaE('#ffffff', '#000000')).toBeCloseTo(1, 3)
    expect(oklabDeltaE('#eb7017', '#303642')).toBeCloseTo(oklabDeltaE('#303642', '#eb7017'), 12)
    // agrees with lib/oklch's channels (L, C, h) turned back into a, b
    const lab = (hex: string) => {
      const { l, c, h } = channels(hex)
      const r = (h * Math.PI) / 180
      return [l, c * Math.cos(r), c * Math.sin(r)]
    }
    const [p, q] = [lab('#eab992'), lab('#2a569e')]
    expect(oklabDeltaE('#eab992', '#2a569e')).toBeCloseTo(
      Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]),
      9
    )
  })
})

describe('deriveFigurePalette', () => {
  it('keeps every sport x 2 schemes jersey clear of the skin (composited OKLab >= 0.11)', () => {
    expect(combos).toHaveLength(ALL_SPORTS.length * SCHEMES.length)
    const close = combos
      .map(([sport, scheme]) => ({
        sport,
        scheme,
        de: jerseySkinDeltaE(deriveFigurePalette(sport, scheme)),
      }))
      .filter((c) => !(c.de >= 0.11))
    expect(close).toEqual([])
  })

  it('judges the jersey against the skin as both are rubbed into the board', () => {
    const p = deriveFigurePalette('soccer', 'chalkboard')
    const cov = JUDGED_COVERAGE.dark
    expect(jerseySkinDeltaE(p)).toBe(
      oklabDeltaE(lerpHex(p.bg, p.top, cov), lerpHex(p.bg, p.skin, cov))
    )
  })

  it('boosts exactly the warm and tan sports on the Chalkboard, and none on the Whiteboard', () => {
    const boosted = (scheme: (typeof SCHEMES)[number]) =>
      ALL_SPORTS.filter((sport) => {
        const theme = sportTheme(sport, scheme)
        const raw = lerpHex(theme.marker.hex, '#ffffff', scheme === 'chalkboard' ? 0.14 : 0.08)
        return deriveFigurePalette(sport, scheme).top !== raw
      }).sort()
    expect(boosted('chalkboard')).toEqual([...BOOSTED].sort())
    expect(boosted('whiteboard')).toEqual([])
  })

  it('gives a boosted sport its own hue, slate shorts and a matching sole', () => {
    const hues = new Set<number>()
    for (const sport of BOOSTED) {
      const p = deriveFigurePalette(sport, 'chalkboard')
      expect([sport, p.shorts, p.sole]).toEqual([sport, '#303642', p.top])
      const h = channels(p.top).h
      // within a few degrees of the sport's hue (hex rounding)
      const diff = Math.abs(((h - HUE[sport as keyof typeof HUE] + 540) % 360) - 180)
      expect([sport, diff < 3]).toEqual([sport, true])
      hues.add(Math.round(h))
    }
    expect(hues.size).toBe(BOOSTED.length)
  })

  it('takes an unboosted sport from its marker: lifted jersey, deepened shorts, marker sole', () => {
    const theme = sportTheme('soccer', 'whiteboard')
    const p = deriveFigurePalette('soccer', 'whiteboard')
    expect(p.top).toBe(lerpHex(theme.marker.hex, '#ffffff', 0.08))
    expect(p.shorts).toBe(lerpHex(theme.marker.hex, '#1a1613', 0.34))
    expect(p.sole).toBe(theme.marker.hex)
  })

  it('draws on the scheme: board background, chalk or ink lines', () => {
    const dark = deriveFigurePalette('soccer', 'chalkboard')
    expect([dark.lightBg, dark.bg, dark.line, dark.inner]).toEqual([
      false,
      '#110c08',
      '#ede7df',
      '#ede7df',
    ])
    const light = deriveFigurePalette('soccer', 'whiteboard')
    expect([light.lightBg, light.bg, light.line, light.inner]).toEqual([
      true,
      '#fdf7f1',
      '#ffffff',
      '#25211d',
    ])
  })

  it('reads a display name or legacy alias as its sport, and anything unknown as basketball', () => {
    expect(deriveFigurePalette('Track (Sprints/Jumps)', 'chalkboard')).toEqual(
      deriveFigurePalette('track-sprints-jumps', 'chalkboard')
    )
    expect(deriveFigurePalette('track', 'whiteboard')).toEqual(
      deriveFigurePalette('track-sprints-jumps', 'whiteboard')
    )
    expect(deriveFigurePalette('curling', 'chalkboard')).toEqual(
      deriveFigurePalette('basketball', 'chalkboard')
    )
  })

  it('lets earned kit override exactly the slots it names, after the sport', () => {
    const base = deriveFigurePalette('basketball', 'chalkboard')
    const kit = {
      top: '#123456',
      shorts: '#234567',
      shoe: '#345678',
      sole: '#456789',
      sock: '#56789a',
    }
    expect(deriveFigurePalette('basketball', 'chalkboard', kit)).toEqual({ ...base, ...kit })
    expect(deriveFigurePalette('basketball', 'chalkboard', { shoe: '#ff0000' })).toEqual({
      ...base,
      shoe: '#ff0000',
    })
    // explicit undefined in overrides must preserve derived defaults and pack cleanly
    const withUndef = deriveFigurePalette('basketball', 'chalkboard', { shoe: undefined })
    expect(withUndef).toEqual(base)
    expect(() => packPalette(withUndef)).not.toThrow()
  })
})

describe('packPalette: per-material seam polarity', () => {
  it('packs 12 vec4 of sRGB 0..1, with bg.w marking the Whiteboard', () => {
    const light = packPalette(deriveFigurePalette('soccer', 'whiteboard'))
    expect(light).toHaveLength(PALETTE_FLOATS)
    expect(Array.from(light.slice(0, 4))).toEqual(
      [0xfd / 255, 0xf7 / 255, 0xf1 / 255, 1].map(Math.fround)
    )
    expect(packPalette(deriveFigurePalette('soccer', 'chalkboard'))[3]).toBe(0)
  })

  it('draws charcoal seams on the white shoe and sock on the Chalkboard, and chalk seams elsewhere', () => {
    const w = (sport: string, scheme: (typeof SCHEMES)[number]) => {
      const packed = packPalette(deriveFigurePalette(sport, scheme))
      return Object.fromEntries(FILL_SLOTS.map((slot, i) => [slot, packed[(4 + i) * 4 + 3]]))
    }
    for (const sport of ALL_SPORTS) {
      expect(w(sport, 'chalkboard')).toEqual({
        skin: 0,
        top: 0,
        shorts: 0,
        shoe: 1,
        sole: 0,
        sock: 1,
        load: 0,
        handle: 0,
      })
      // the Whiteboard's ink is dark already
      expect(Object.values(w(sport, 'whiteboard')).every((v) => v === 0)).toBe(true)
    }
    // the split: skin, handle and every jersey below the threshold, sock and shoe above
    expect(slotLuma('#eab992')).toBeCloseTo(0.755, 3)
    expect(slotLuma('#c4bcb0')).toBeCloseTo(0.741, 3)
    expect(slotLuma('#f8f4ee')).toBeCloseTo(0.958, 3)
    expect(slotLuma('#ffffff')).toBe(1)
    const tops = ALL_SPORTS.map((s) => slotLuma(deriveFigurePalette(s, 'chalkboard').top))
    expect(Math.max(...tops)).toBeLessThan(DARK_SEAM_LUMA)
  })

  it('flips a pale earned colourway to charcoal seams on the Chalkboard', () => {
    const packed = packPalette(deriveFigurePalette('soccer', 'chalkboard', { top: '#f4f4f4' }))
    expect(packed[(4 + FILL_SLOTS.indexOf('top')) * 4 + 3]).toBe(1)
  })

  it('reuses the buffer it is given', () => {
    const out = new Float32Array(PALETTE_FLOATS).fill(Number.NaN)
    expect(packPalette(deriveFigurePalette('soccer', 'chalkboard'), out)).toBe(out)
    expect(out.every(Number.isFinite)).toBe(true)
  })
})
