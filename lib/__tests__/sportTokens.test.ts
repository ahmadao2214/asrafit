import { readFileSync } from 'node:fs'
import { contrastRatio } from '../contrast'
import { SPORT_ANIMATIONS } from '../sportAnimations'
import { boardGeometry } from '../sportBoards'
import {
  ALL_SPORTS,
  MUTED_ALPHA,
  SCHEMES,
  SPORTS,
  blendHex,
  channels,
  contrastFailure,
  phaseMarker,
  resolveSportSlug,
  sportContrastPairs,
  sportTheme,
} from '../sportTokens'
import type { Scheme, Sport } from '../sportTokens'

// The accent (Ember), and the neutral boards under it.
const EMBER = {
  chalkboard: {
    Build: '#e74416',
    Train: '#fb5d35',
    Sharpen: '#fca48d',
    board: '#181512',
  },
  whiteboard: {
    Build: '#c53911',
    Train: '#a92f0d',
    Sharpen: '#6e1c05',
    board: '#f4f1ee',
  },
} as const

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

  it('paints every sport the same: Ember on a neutral board', () => {
    const different = ALL_SPORTS.flatMap((sport) =>
      SCHEMES.filter((scheme) => {
        const { sport: painted, ...roles } = sportTheme(sport, scheme)
        const { sport: _, ...basketball } = sportTheme('basketball', scheme)
        return painted !== sport || JSON.stringify(roles) !== JSON.stringify(basketball)
      }).map((scheme) => `${sport} ${scheme}`)
    )
    expect(different).toEqual([])
    for (const scheme of SCHEMES) {
      const theme = sportTheme('basketball', scheme)
      expect([theme.marker.hex, theme.boardSurface.hex]).toEqual([
        EMBER[scheme].Train,
        EMBER[scheme].board,
      ])
      expect(theme.boardSurface.c).toBeLessThan(0.01)
    }
  })

  it('keeps a court of its own for every sport', () => {
    const courts = ALL_SPORTS.map((sport) => JSON.stringify(boardGeometry(sport, 'program').field))
    expect(new Set(courts).size).toBe(ALL_SPORTS.length)
  })

  it('draws the installed icon and launch art in the accent, readable on the launch ground', () => {
    const svg = (name: string) => readFileSync(`assets/images/brand/asrafit-${name}.svg`, 'utf8')
    const accent = sportTheme('basketball', 'chalkboard').marker.hex
    expect(svg('icon')).toContain(accent)
    expect(svg('splash-outline')).toContain(accent)
    for (const scheme of SCHEMES) {
      const theme = sportTheme('basketball', scheme)
      const contrast = contrastRatio(theme.marker.hex, theme.instrumentBackground.hex)
      expect(contrast).toBeGreaterThanOrEqual(4.5)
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
      ALL_SPORTS.length * SCHEMES.length * 5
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
    ['Cross Country', 'running'],
    ['Track (Distance)', 'running'],
    ['Diving', 'basketball'],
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

  it('gives every sport the same three inks, in order of strength', () => {
    const wrong = ALL_SPORTS.flatMap((sport) =>
      SCHEMES.filter((scheme) =>
        PHASE_WORDS.some((phase) => phaseMarker(sport, scheme, phase).hex !== EMBER[scheme][phase])
      ).map((scheme) => `${sport} ${scheme}`)
    )
    expect(wrong).toEqual([])
    for (const scheme of SCHEMES) {
      const board = sportTheme('basketball', scheme).boardSurface.hex
      const [build, train, sharpen] = PHASE_WORDS.map((phase) =>
        contrastRatio(phaseMarker('basketball', scheme, phase).hex, board)
      )
      expect(build).toBeLessThan(train)
      expect(train).toBeLessThan(sharpen)
    }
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
