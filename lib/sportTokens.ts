import { contrastRatio } from './contrast'
import { getSportSlug } from './intakeUI'
import { channels, maxChroma, oklchToHex, type Oklch } from './oklch'

export { channels, maxChroma }

/**
 * Every seeded sport, by slug (getSportSlug of the Convex name). The keys match
 * SPORT_ANIMATIONS in lib/sportAnimations.ts. Decision 1B: each one gets its own board.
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
  'racquetball',
  'pickleball',
  'lacrosse',
  'field-hockey',
  'rugby',
  'ultimate-frisbee',
  'cricket',
  'ice-hockey',
  'swimming',
  'diving',
  'track-distance',
  'cross-country',
  'golf',
  'wrestling',
  'martial-arts',
  'gymnastics',
  'cheerleading',
  'weightlifting',
  'general-fitness',
] as const

/**
 * The three reference sports the play-final sketch drew. First Run, the
 * contact sheets and the stories still render these three. `track` is the
 * legacy name for `track-sprints-jumps`.
 */
export const SPORTS = ['basketball', 'soccer', 'track'] as const
export const SCHEMES = ['chalkboard', 'whiteboard'] as const

export type SportSlug = (typeof ALL_SPORTS)[number]
/** Any sport slug, plus the legacy `track` alias. */
export type Sport = SportSlug | (typeof SPORTS)[number]
export type Scheme = (typeof SCHEMES)[number]

export const DEFAULT_SPORT: SportSlug = 'basketball'

const LEGACY_ALIASES: ReadonlyMap<string, SportSlug> = new Map([['track', 'track-sprints-jumps']])

const SLUGS: ReadonlySet<string> = new Set(ALL_SPORTS)

export function isSportSlug(value: string): value is SportSlug {
  return SLUGS.has(value)
}

/**
 * A Convex display name ("Track (Sprints/Jumps)"), a slug ("track-sprints-jumps"),
 * or the legacy "track", as a canonical slug. Anything unknown is basketball.
 */
export function resolveSportSlug(input: string | null | undefined): SportSlug {
  if (!input) return DEFAULT_SPORT
  const slug = getSportSlug(input)
  if (isSportSlug(slug)) return slug
  return LEGACY_ALIASES.get(slug) ?? DEFAULT_SPORT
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

// The first three are the play-final marker inks and stay exact:
// basketball #E8762D, soccer #45C27A, track #EE5D47.
export const HUE: Readonly<Record<SportSlug, number>> = {
  basketball: 49.013,
  soccer: 154.358,
  'track-sprints-jumps': 31.072,
  football: 58,
  baseball: 26,
  softball: 102,
  volleyball: 252,
  tennis: 118,
  badminton: 188,
  racquetball: 268,
  pickleball: 127,
  lacrosse: 215,
  'field-hockey': 168,
  rugby: 142,
  'ultimate-frisbee': 42,
  cricket: 22,
  'ice-hockey': 232,
  swimming: 222,
  diving: 205,
  'track-distance': 244,
  'cross-country': 148,
  golf: 138,
  wrestling: 18,
  'martial-arts': 285,
  gymnastics: 322,
  cheerleading: 352,
  weightlifting: 35,
  'general-fitness': 178,
}

const BLUE_HUE = 250
const NEUTRAL_HUE = 70

const RECIPE = {
  chalkboard: {
    markerL: 0.7,
    markerFraction: 0.62,
    boardL: 0.2,
    boardFraction: 0.22,
    inkL: 0.27,
    chalkL: 0.93,
    instrumentL: 0.16,
    neutralC: 0.012,
  },
  whiteboard: {
    markerL: 0.48,
    markerFraction: 0.75,
    boardL: 0.96,
    boardFraction: 0.12,
    inkL: 0.25,
    chalkL: 0.95,
    instrumentL: 0.98,
    neutralC: 0.01,
  },
} as const

function sportColor(l: number, fraction: number, h: number): Token {
  const c = fraction * maxChroma(l, h)
  return { l, c, h, hex: oklchToHex(l, c, h) }
}

function neutralColor(l: number, c: number): Token {
  return { l, c, h: NEUTRAL_HUE, hex: oklchToHex(l, c, NEUTRAL_HUE) }
}

function neutralsFor(scheme: Scheme) {
  const recipe = RECIPE[scheme]
  return {
    ink: neutralColor(recipe.inkL, recipe.neutralC),
    chalk: neutralColor(recipe.chalkL, recipe.neutralC),
    instrumentBackground: neutralColor(recipe.instrumentL, recipe.neutralC),
  }
}

const NEUTRALS: Record<Scheme, ReturnType<typeof neutralsFor>> = {
  chalkboard: neutralsFor('chalkboard'),
  whiteboard: neutralsFor('whiteboard'),
}

export function sportTheme(sport: Sport, scheme: Scheme): SportTheme {
  const recipe = RECIPE[scheme]
  const hue = HUE[resolveSportSlug(sport)]
  const neutrals = NEUTRALS[scheme]
  // Decision 5: the button face is chalk on a chalkboard and ink on a whiteboard.
  const button = scheme === 'chalkboard' ? neutrals.chalk : neutrals.ink
  return {
    sport,
    scheme,
    marker: sportColor(recipe.markerL, recipe.markerFraction, hue),
    boardSurface: sportColor(recipe.boardL, recipe.boardFraction, hue),
    ink: neutrals.ink,
    chalk: neutrals.chalk,
    button,
    instrumentBackground: neutrals.instrumentBackground,
  }
}

export function blueProbe(scheme: Scheme): Token {
  const recipe = RECIPE[scheme]
  return sportColor(recipe.markerL, recipe.markerFraction, BLUE_HUE)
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
 * The AA pairs every sport board must clear: the four sport pairs, then muted
 * body text on the board.
 */
export function sportContrastPairs(sport: Sport, scheme: Scheme): readonly ContrastPair[] {
  const theme = sportTheme(sport, scheme)
  const body = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
  return [
    ['body-on-board', body, theme.boardSurface.hex, 4.5],
    ['body-on-instrument', body, theme.instrumentBackground.hex, 4.5],
    ['marker-line-on-board', theme.marker.hex, theme.boardSurface.hex, 3],
    ['hero-on-instrument', theme.marker.hex, theme.instrumentBackground.hex, 4.5],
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
 * How far Build and Sharpen move the marker's lightness from Train's, per
 * scheme. Train is the marker itself. Only lightness moves: the hue and the
 * chroma fraction stay the sport's.
 */
export const PHASE_MARKER_SHIFT: Readonly<Record<Scheme, readonly [number, number, number]>> = {
  whiteboard: [0.06, 0, -0.14],
  chalkboard: [-0.08, 0, 0.12],
}

/** The phase marker clears this against the board: it colours a numeral and a tally mark. */
export const PHASE_MARKER_MINIMUM = 4.5

/**
 * Program's one phase allowance (DESIGN.md): the sport's marker, stepped in
 * lightness across Build, Train and Sharpen on the sport's one hue. Used only
 * by the season ruler and the scorebug's numeral; never a phase fill. Every
 * step is repaired, lightness only, until it reads at 4.5:1 on the board.
 */
export function phaseMarker(sport: Sport | string, scheme: Scheme, phase: PhaseKey): Token {
  const slug = resolveSportSlug(sport)
  const theme = sportTheme(slug, scheme)
  const recipe = RECIPE[scheme]
  const shift = PHASE_MARKER_SHIFT[scheme][PHASE_STEP[phase] ?? 1]
  const l = Math.round((recipe.markerL + shift) * 1000) / 1000
  const shifted = shift === 0 ? theme.marker : sportColor(l, recipe.markerFraction, theme.marker.h)
  const board = theme.boardSurface.hex
  if (contrastRatio(shifted.hex, board) >= PHASE_MARKER_MINIMUM) return shifted
  // Walk lightness away from the board, with the same recipe the colour is made from.
  const away = theme.boardSurface.l > l ? -1 : 1
  const h = theme.marker.h
  const repaired =
    walk(l, away, h, recipe.markerFraction, board, PHASE_MARKER_MINIMUM) ??
    walk(l, -away, h, recipe.markerFraction, board, PHASE_MARKER_MINIMUM)
  return repaired === null ? shifted : sportColor(repaired, recipe.markerFraction, h)
}
