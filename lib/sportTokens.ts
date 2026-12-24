import { contrastRatio } from './contrast'
import { getSportSlug } from './intakeUI'
import { channels, maxChroma, oklchToHex, type Oklch } from './oklch'

export { channels, maxChroma }

/**
 * Every seeded sport, by slug (getSportSlug of the Convex name). The keys match
 * SPORT_ANIMATIONS in lib/sportAnimations.ts. Each one gets its own board.
 */
export const ALL_SPORTS = [
  'basketball',
  'soccer',
  'track-sprints-jumps',
  'football',
  'baseball',
  'softball',
  'volleyball',
  'tennis',
  'badminton',
  'pickleball',
  'lacrosse',
  'field-hockey',
  'rugby',
  'ultimate-frisbee',
  'cricket',
  'ice-hockey',
  'swimming',
  'running',
  'golf',
  'wrestling',
  'martial-arts',
  'gymnastics',
  'cheerleading',
  'weightlifting',
  'general-fitness',
] as const

/**
 * The first three sport names. `Sport` reads this list for `track`, the legacy
 * name for `track-sprints-jumps`; every sport is in `ALL_SPORTS`.
 */
export const SPORTS = ['basketball', 'soccer', 'track'] as const
export const SCHEMES = ['chalkboard', 'whiteboard'] as const

export type SportSlug = (typeof ALL_SPORTS)[number]
/** Any sport slug, plus the legacy `track` alias. */
export type Sport = SportSlug | (typeof SPORTS)[number]
export type Scheme = (typeof SCHEMES)[number]

export const DEFAULT_SPORT: SportSlug = 'basketball'

/**
 * Names a sport went by before. Cross Country and Track (Distance) are Running now, and
 * a deployment keeps their rows for the athletes who picked them.
 */
const LEGACY_ALIASES: ReadonlyMap<string, SportSlug> = new Map([
  ['track', 'track-sprints-jumps'],
  ['cross-country', 'running'],
  ['track-distance', 'running'],
])

const SLUGS: ReadonlySet<string> = new Set(ALL_SPORTS)

export function isSportSlug(value: string): value is SportSlug {
  return SLUGS.has(value)
}

/**
 * A Convex display name ("Track (Sprints/Jumps)"), a slug ("track-sprints-jumps"),
 * or a name the sport had before ("track", "Cross Country"), as a canonical slug.
 * Null for a sport the app doesn't know.
 */
export function knownSportSlug(input: string | null | undefined): SportSlug | null {
  if (!input) return null
  const slug = getSportSlug(input)
  return isSportSlug(slug) ? slug : (LEGACY_ALIASES.get(slug) ?? null)
}

/** A stored sport's name as the app says it now: an athlete who picked Cross Country trains for Running. */
export function currentSportName(name: string | null | undefined): string | null {
  if (!name) return null
  return LEGACY_ALIASES.get(getSportSlug(name)) === 'running' ? 'Running' : name
}

/** `knownSportSlug`, with basketball for anything unknown. */
export function resolveSportSlug(input: string | null | undefined): SportSlug {
  return knownSportSlug(input) ?? DEFAULT_SPORT
}

export type Token = Oklch & { hex: string }

export type SportTheme = {
  sport: Sport
  scheme: Scheme
  marker: Token
  boardSurface: Token
  ink: Token
  chalk: Token
  button: Token
  instrumentBackground: Token
}

/**
 * Ember, the one AsraFit accent, for every sport: the pen on each board, and its
 * three phase strengths. Train is the pen itself. The sport changes the court,
 * never the colour.
 */
const ACCENT = {
  chalkboard: { build: '#e74416', train: '#fb5d35', sharpen: '#fca48d' },
  whiteboard: { build: '#c53911', train: '#a92f0d', sharpen: '#6e1c05' },
} as const satisfies Record<Scheme, Record<'build' | 'train' | 'sharpen', string>>

/** The board carries no accent, so the pen is the only colour on it. */
const BOARD = {
  chalkboard: '#181512',
  whiteboard: '#f4f1ee',
} as const satisfies Record<Scheme, string>

/**
 * The F in the app icon and the launch drawing. Both are part of the installed
 * app, so they stay copper until a native build redraws them. Use it only beside
 * that artwork.
 */
export const LAUNCH_COPPER = {
  chalkboard: '#d8875b',
  whiteboard: '#884b28',
} as const satisfies Record<Scheme, string>

const NEUTRAL_HUE = 70

const NEUTRAL_RECIPE = {
  chalkboard: { inkL: 0.27, chalkL: 0.93, instrumentL: 0.16, neutralC: 0.012 },
  whiteboard: { inkL: 0.25, chalkL: 0.95, instrumentL: 0.98, neutralC: 0.01 },
} as const

function token(hex: string): Token {
  return { ...channels(hex), hex }
}

function neutralColor(l: number, c: number): Token {
  return { l, c, h: NEUTRAL_HUE, hex: oklchToHex(l, c, NEUTRAL_HUE) }
}

function paletteFor(scheme: Scheme) {
  const recipe = NEUTRAL_RECIPE[scheme]
  const accent = ACCENT[scheme]
  const ink = neutralColor(recipe.inkL, recipe.neutralC)
  const chalk = neutralColor(recipe.chalkL, recipe.neutralC)
  return {
    phases: [token(accent.build), token(accent.train), token(accent.sharpen)] as const,
    roles: {
      marker: token(accent.train),
      boardSurface: token(BOARD[scheme]),
      ink,
      chalk,
      // The button face is chalk on a chalkboard and ink on a whiteboard.
      button: scheme === 'chalkboard' ? chalk : ink,
      instrumentBackground: neutralColor(recipe.instrumentL, recipe.neutralC),
    },
  }
}

const PALETTE: Readonly<Record<Scheme, ReturnType<typeof paletteFor>>> = {
  chalkboard: paletteFor('chalkboard'),
  whiteboard: paletteFor('whiteboard'),
}

/** The six paint roles. Only the scheme changes them; the sport is passed through. */
export function sportTheme(sport: Sport, scheme: Scheme): SportTheme {
  return { sport, scheme, ...PALETTE[scheme].roles }
}

// Move lightness only. Chroma stays the same fraction of the ceiling at the new lightness.
function repairedLightness(foreground: string, background: string, minimum: number): number | null {
  const source = channels(foreground)
  const ceiling = maxChroma(source.l, source.h)
  const fraction = ceiling > 1e-8 ? Math.min(1, source.c / ceiling) : 0
  const away = channels(background).l > source.l ? -1 : 1
  return (
    walk(source.l, away, source.h, fraction, background, minimum) ??
    walk(source.l, -away, source.h, fraction, background, minimum)
  )
}

function walk(
  start: number,
  direction: number,
  h: number,
  fraction: number,
  background: string,
  minimum: number
): number | null {
  for (let step = 1; step <= 100; step++) {
    const l = Math.round((start + direction * step * 0.01) * 100) / 100
    if (l < 0 || l > 1) return null
    const hex = oklchToHex(l, fraction * maxChroma(l, h), h)
    if (contrastRatio(hex, background) >= minimum) return l
  }
  return null
}

export function contrastFailure(
  sport: string,
  pairName: string,
  foreground: string,
  background: string,
  minimum: number
): string | null {
  if (contrastRatio(foreground, background) >= minimum) return null
  const shownFrom = channels(foreground).l.toFixed(2)
  const repaired = repairedLightness(foreground, background, minimum)
  if (repaired === null) {
    return `${sport} ${pairName}: lightness ${shownFrom} cannot reach ${minimum}:1`
  }
  const shownTo = repaired.toFixed(2)
  const delta = (Number(shownTo) - Number(shownFrom)).toFixed(2)
  const signed = Number(delta) >= 0 ? `+${delta}` : delta
  return `${sport} ${pairName}: lightness ${shownFrom} → ${shownTo} (${signed})`
}

/** Muted body text is the body colour at this alpha over the board. */
export const MUTED_ALPHA = 0.72

/** `foreground` at `alpha` over an opaque `background`, as #rrggbb. */
export function blendHex(foreground: string, background: string, alpha: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
  return `#${[0, 1, 2]
    .map((i) => Math.round(channel(foreground, i) * alpha + channel(background, i) * (1 - alpha)))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`
}

export type ContrastPair = readonly [
  name: string,
  foreground: string,
  background: string,
  minimum: number,
]

/**
 * The AA pairs both boards must clear: the four paint pairs, the label on the
 * one filled accent (Today's LIVE tag), then muted body text on the board.
 */
export function sportContrastPairs(sport: Sport, scheme: Scheme): readonly ContrastPair[] {
  const theme = sportTheme(sport, scheme)
  const body = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
  const label = scheme === 'chalkboard' ? theme.ink.hex : theme.chalk.hex
  return [
    ['body-on-board', body, theme.boardSurface.hex, 4.5],
    ['body-on-instrument', body, theme.instrumentBackground.hex, 4.5],
    ['marker-line-on-board', theme.marker.hex, theme.boardSurface.hex, 3],
    ['hero-on-instrument', theme.marker.hex, theme.instrumentBackground.hex, 4.5],
    ['live-label-on-marker', label, theme.marker.hex, 4.5],
    [
      'muted-on-board',
      blendHex(body, theme.boardSurface.hex, MUTED_ALPHA),
      theme.boardSurface.hex,
      4.5,
    ],
  ]
}

/** Build, Train or Sharpen, by stored code or by word. */
export type PhaseKey = 'GPP' | 'SPP' | 'SSP' | 'Build' | 'Train' | 'Sharpen'

const PHASE_STEP: Readonly<Record<PhaseKey, 0 | 1 | 2>> = {
  GPP: 0,
  Build: 0,
  SPP: 1,
  Train: 1,
  SSP: 2,
  Sharpen: 2,
}

/**
 * The one phase allowance (DESIGN.md): the accent at three strengths, one per
 * phase. Used by History's strip, the line where a phase starts on Program's
 * month, and Your plan; never a phase fill. Each reads at 4.5:1 on the board and the same for every sport.
 */
export function phaseMarker(_sport: Sport | string, scheme: Scheme, phase: PhaseKey): Token {
  return PALETTE[scheme].phases[PHASE_STEP[phase] ?? 1]
}
