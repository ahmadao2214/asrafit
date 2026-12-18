import { contrastRatio } from '../contrast'
import { SPORT_ANIMATIONS } from '../sportAnimations'
import {
  ALL_SPORTS,
  HUE,
  MUTED_ALPHA,
  SCHEMES,
  SPORTS,
  blendHex,
  blueProbe,
  channels,
  contrastFailure,
  maxChroma,
  phaseMarker,
  resolveSportSlug,
  sportContrastPairs,
  sportTheme,
} from '../sportTokens'
import type { Scheme, Sport, Token } from '../sportTokens'

// play-final.html marker inks. The tokens keep these hues.
const SKETCH: Record<(typeof SPORTS)[number], string> = {
  basketball: '#E8762D',
  soccer: '#45C27A',
  track: '#EE5D47',
}

function chromaFraction(token: Token): number {
  const ceiling = maxChroma(token.l, token.h)
  return token.c / ceiling
}

function pairs(scheme: Scheme, sport: Sport) {
  const theme = sportTheme(sport, scheme)
  const body = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
  const label = scheme === 'chalkboard' ? theme.ink.hex : theme.chalk.hex
  return [
    ['body-on-board', body, theme.boardSurface.hex, 4.5],
    ['body-on-instrument', body, theme.instrumentBackground.hex, 4.5],
    ['button-label', label, theme.button.hex, 4.5],
    ['marker-line-on-board', theme.marker.hex, theme.boardSurface.hex, 3],
    ['hero-on-instrument', theme.marker.hex, theme.instrumentBackground.hex, 4.5],
  ] as const
}

describe('sport token contract', () => {
  it('reads black, white, and the sRGB primaries', () => {
    expect(channels('#ffffff').l).toBeCloseTo(1, 2)
    expect(channels('#ffffff').c).toBeCloseTo(0, 3)
    expect(channels('#000000').l).toBeCloseTo(0, 2)
    const red = channels('#ff0000')
    expect(red.l).toBeCloseTo(0.62796, 4)
    expect(red.c).toBeCloseTo(0.25768, 4)
    expect(red.h).toBeCloseTo(29.234, 2)
  })

  it('covers basketball, soccer, and track on a chalkboard and a whiteboard', () => {
    expect([...SPORTS]).toEqual(['basketball', 'soccer', 'track'])
    expect([...SCHEMES]).toEqual(['chalkboard', 'whiteboard'])
  })

  it('shares one marker lightness and one chroma fraction inside a scheme', () => {
    for (const scheme of SCHEMES) {
      const markers = SPORTS.map((sport) => sportTheme(sport, scheme).marker)
      const boards = SPORTS.map((sport) => sportTheme(sport, scheme).boardSurface)
      const markerFractions = markers.map(chromaFraction)
      const boardFractions = boards.map(chromaFraction)

      expect(new Set(markers.map((token) => token.l)).size).toBe(1)
      expect(new Set(boards.map((token) => token.l)).size).toBe(1)
      expect(new Set(markers.map((token) => token.hex)).size).toBe(3)
      for (const fraction of markerFractions.slice(1)) {
        expect(fraction).toBeCloseTo(markerFractions[0], 4)
      }
      for (const fraction of boardFractions.slice(1)) {
        expect(fraction).toBeCloseTo(boardFractions[0], 4)
      }
      for (const token of [...markers, ...boards]) {
        expect(chromaFraction(token)).toBeGreaterThan(0)
        expect(chromaFraction(token)).toBeLessThanOrEqual(1)
        const back = channels(token.hex)
        expect(Math.abs(back.l - token.l)).toBeLessThanOrEqual(0.01)
        expect(Math.abs(back.c - token.c)).toBeLessThanOrEqual(0.01)
      }
    }
  })

  it('keeps each marker on its sketch hue', () => {
    for (const sport of SPORTS) {
      const hue = channels(SKETCH[sport]).h
      for (const scheme of SCHEMES) {
        const theme = sportTheme(sport, scheme)
        expect(Math.abs(theme.marker.h - hue)).toBeLessThanOrEqual(1)
        expect(Math.abs(theme.boardSurface.h - hue)).toBeLessThanOrEqual(1)
      }
    }
  })

  it('uses a less vivid marker on the chalkboard than on the whiteboard', () => {
    for (const sport of SPORTS) {
      const dark = chromaFraction(sportTheme(sport, 'chalkboard').marker)
      const light = chromaFraction(sportTheme(sport, 'whiteboard').marker)
      expect(dark).toBeLessThan(light)
    }
  })

  it('paints the button with the scheme neutral, and keeps the board off the instrument', () => {
    for (const scheme of SCHEMES) {
      const themes = SPORTS.map((sport) => sportTheme(sport, scheme))
      const [first] = themes
      for (const theme of themes) {
        expect(theme.ink.hex).toBe(first.ink.hex)
        expect(theme.chalk.hex).toBe(first.chalk.hex)
        expect(theme.instrumentBackground.hex).toBe(first.instrumentBackground.hex)
        expect(theme.boardSurface.hex).not.toBe(theme.instrumentBackground.hex)
        expect(theme.button.hex).not.toBe(theme.marker.hex)
        if (scheme === 'chalkboard') {
          expect(theme.button.hex).toBe(theme.chalk.hex)
          expect(theme.button.l).toBeGreaterThan(theme.boardSurface.l)
        } else {
          expect(theme.button.hex).toBe(theme.ink.hex)
          expect(theme.button.l).toBeLessThan(theme.boardSurface.l)
        }
        for (const neutral of [theme.ink, theme.chalk, theme.instrumentBackground]) {
          expect(neutral.h).toBeGreaterThanOrEqual(40)
          expect(neutral.h).toBeLessThanOrEqual(100)
          expect(neutral.c).toBeGreaterThan(0)
          expect(neutral.c).toBeLessThan(0.04)
        }
      }
    }
  })

  it('clears 4.5:1 for text and 3:1 for marker lines', () => {
    for (const scheme of SCHEMES) {
      for (const sport of SPORTS) {
        for (const [name, foreground, background, minimum] of pairs(scheme, sport)) {
          expect({
            sport,
            scheme,
            name,
            ok: contrastRatio(foreground, background) >= minimum,
          }).toEqual({
            sport,
            scheme,
            name,
            ok: true,
          })
        }
      }
    }
  })

  it('checks the warm neutrals against a blue sport', () => {
    for (const scheme of SCHEMES) {
      const probe = blueProbe(scheme)
      const theme = sportTheme('basketball', scheme)
      const marker = theme.marker
      expect(probe.h).toBeGreaterThanOrEqual(240)
      expect(probe.h).toBeLessThanOrEqual(260)
      expect(probe.l).toBeCloseTo(marker.l, 4)
      expect(chromaFraction(probe)).toBeCloseTo(chromaFraction(marker), 4)
      expect(contrastRatio(probe.hex, theme.instrumentBackground.hex)).toBeGreaterThanOrEqual(3)
      const body = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
      expect(contrastRatio(body, theme.instrumentBackground.hex)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('names the sport and the lightness change when a pair fails', () => {
    const message = contrastFailure('basketball', 'marker-on-board', '#5A534C', '#6B645C', 3)
    expect(message).toMatch(
      /^basketball marker-on-board: lightness \d+\.\d{2} → \d+\.\d{2} \([+-]\d+\.\d{2}\)$/
    )
  })

  it('tries white before it reports that a pair cannot reach the ratio', () => {
    const message = contrastFailure('basketball', 'marker-on-board', '#888888', '#595959', 7)
    expect(message).toMatch(
      /^basketball marker-on-board: lightness \d+\.\d{2} → 1\.00 \(\+\d+\.\d{2}\)$/
    )
  })

  it('stays quiet when a shipped pair already clears', () => {
    for (const scheme of SCHEMES) {
      for (const sport of SPORTS) {
        for (const [name, foreground, background, minimum] of pairs(scheme, sport)) {
          expect(contrastFailure(sport, name, foreground, background, minimum)).toBeNull()
        }
      }
    }
  })
})

describe('every sport', () => {
  it('covers every sport that has an animation, and no other', () => {
    expect([...ALL_SPORTS].sort()).toEqual(Object.keys(SPORT_ANIMATIONS).sort())
    expect(new Set(ALL_SPORTS).size).toBe(ALL_SPORTS.length)
  })

  it('gives every sport a hue in [0, 360) and keeps the three reference hues exact', () => {
    const missing = ALL_SPORTS.filter((sport) => !(HUE[sport] >= 0 && HUE[sport] < 360))
    expect(missing).toEqual([])
    expect([HUE.basketball, HUE.soccer, HUE['track-sprints-jumps']]).toEqual([
      49.013, 154.358, 31.072,
    ])
    expect(Object.keys(HUE).sort()).toEqual([...ALL_SPORTS].sort())
  })

  // The marker carries the sport, so no two markers share a hex. The board is
  // near-neutral (low chroma), so neighbouring hues can round to the same
  // 8-bit board hex; it still sits on its sport's hue.
  it('paints each sport its own marker, and keeps marker and board on the sport hue', () => {
    for (const scheme of SCHEMES) {
      const themes = ALL_SPORTS.map((sport) => sportTheme(sport, scheme))
      expect(new Set(themes.map((t) => t.marker.hex)).size).toBe(ALL_SPORTS.length)
      expect(new Set(themes.map((t) => t.marker.l)).size).toBe(1)
      expect(new Set(themes.map((t) => t.boardSurface.l)).size).toBe(1)
      const offHue = themes
        .filter((t) => {
          const hue = HUE[resolveSportSlug(t.sport)]
          return t.marker.h !== hue || t.boardSurface.h !== hue
        })
        .map((t) => t.sport)
      expect(offHue).toEqual([])
    }
  })

  it('clears AA on every sport pair, and muted body text on every board', () => {
    const checked: string[] = []
    const failures = ALL_SPORTS.flatMap((sport) =>
      SCHEMES.flatMap((scheme) =>
        sportContrastPairs(sport, scheme).map(([name, foreground, background, minimum]) => {
          checked.push(`${sport} ${scheme} ${name}`)
          return contrastFailure(`${sport} ${scheme}`, name, foreground, background, minimum)
        })
      )
    ).filter((failure) => failure !== null)
    expect(failures).toEqual([])
    expect(checked.filter((name) => !name.endsWith('muted-on-board'))).toHaveLength(
      ALL_SPORTS.length * SCHEMES.length * 4
    )
    expect(checked.filter((name) => name.endsWith('muted-on-board'))).toHaveLength(
      ALL_SPORTS.length * SCHEMES.length
    )
  })

  it('checks muted text at 0.72 alpha over the board', () => {
    expect(MUTED_ALPHA).toBe(0.72)
    const pair = sportContrastPairs('basketball', 'chalkboard').find(
      ([name]) => name === 'muted-on-board'
    )
    const theme = sportTheme('basketball', 'chalkboard')
    expect(pair?.[1]).toBe(blendHex(theme.chalk.hex, theme.boardSurface.hex, 0.72))
    expect(blendHex('#ffffff', '#000000', 0.5)).toBe('#808080')
    expect(blendHex('#123456', '#abcdef', 1)).toBe('#123456')
  })
})

describe('resolveSportSlug', () => {
  it.each([
    ['Track (Sprints/Jumps)', 'track-sprints-jumps'],
    ['track-sprints-jumps', 'track-sprints-jumps'],
    ['track', 'track-sprints-jumps'],
    ['Track', 'track-sprints-jumps'],
    ['Ice Hockey', 'ice-hockey'],
    ['Basketball', 'basketball'],
    ['Ultimate Frisbee', 'ultimate-frisbee'],
    ['Curling', 'basketball'],
    ['constructor', 'basketball'],
    ['toString', 'basketball'],
    ['__proto__', 'basketball'],
    ['', 'basketball'],
    [null, 'basketball'],
    [undefined, 'basketball'],
  ])('%p → %p', (input, slug) => {
    expect(resolveSportSlug(input)).toBe(slug)
  })

  it('reads every slug back as itself', () => {
    expect(ALL_SPORTS.filter((sport) => resolveSportSlug(sport) !== sport)).toEqual([])
  })

  it('paints legacy track exactly as track-sprints-jumps', () => {
    for (const scheme of SCHEMES) {
      const legacy = sportTheme('track', scheme)
      const slug = sportTheme('track-sprints-jumps', scheme)
      expect([legacy.marker.hex, legacy.boardSurface.hex]).toEqual([
        slug.marker.hex,
        slug.boardSurface.hex,
      ])
      expect(legacy.sport).toBe('track')
    }
  })
})

describe('phaseMarker', () => {
  const PHASE_WORDS = ['Build', 'Train', 'Sharpen'] as const

  it('reads at 4.5:1 on the board for every sport, both schemes, all three phases', () => {
    const failures: string[] = []
    for (const sport of ALL_SPORTS) {
      for (const scheme of SCHEMES) {
        const board = sportTheme(sport, scheme).boardSurface.hex
        for (const phase of PHASE_WORDS) {
          const ratio = contrastRatio(phaseMarker(sport, scheme, phase).hex, board)
          if (ratio < 4.5) failures.push(`${sport} ${scheme} ${phase} ${ratio.toFixed(2)}`)
        }
      }
    }
    expect(failures).toEqual([])
  })

  it('keeps Train as the canonical marker', () => {
    const changed = ALL_SPORTS.flatMap((sport) =>
      SCHEMES.filter(
        (scheme) => phaseMarker(sport, scheme, 'Train').hex !== sportTheme(sport, scheme).marker.hex
      ).map((scheme) => `${sport} ${scheme}`)
    )
    expect(changed).toEqual([])
  })

  it("stays on the sport hue and steps lightness only, in each scheme's direction", () => {
    const wrong: string[] = []
    for (const sport of ALL_SPORTS) {
      for (const scheme of SCHEMES) {
        const [build, train, sharpen] = PHASE_WORDS.map((phase) =>
          phaseMarker(sport, scheme, phase)
        )
        if (build.h !== train.h || sharpen.h !== train.h) wrong.push(`${sport} ${scheme} hue`)
        // Whiteboard: Build lighter, Sharpen darker. Chalkboard: the other way round.
        const ordered =
          scheme === 'whiteboard'
            ? build.l > train.l && sharpen.l < train.l
            : build.l < train.l && sharpen.l > train.l
        if (!ordered) wrong.push(`${sport} ${scheme} order`)
        // Three distinct inks.
        if (new Set([build.hex, train.hex, sharpen.hex]).size !== 3)
          wrong.push(`${sport} ${scheme} distinct`)
      }
    }
    expect(wrong).toEqual([])
  })

  it('takes the stored phase codes and Convex sport names', () => {
    expect(phaseMarker('Basketball', 'chalkboard', 'GPP')).toEqual(
      phaseMarker('basketball', 'chalkboard', 'Build')
    )
    expect(phaseMarker('track', 'whiteboard', 'SSP')).toEqual(
      phaseMarker('track-sprints-jumps', 'whiteboard', 'Sharpen')
    )
  })
})
