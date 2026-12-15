import {
  ALL_SPORTS,
  DEFAULT_SPORT,
  SCHEMES,
  resolveSportSlug,
  sportTheme,
  type Scheme,
  type Sport,
  type SportSlug,
} from './sportTokens'

/** The Tamagui theme names for a sport's two schemes (issue #208). */
export const SPORT_THEME_NAMES = {
  chalkboard: 'chalkboard',
  whiteboard: 'whiteboard',
} as const satisfies Record<Scheme, string>

export type SportThemeName = (typeof SPORT_THEME_NAMES)[Scheme]

/**
 * The keys a sport theme owns. Every value comes from sportTheme(sport, scheme):
 * the ground, the words, the neutral button and the marker pen.
 */
export function sportThemeOverrides(sport: Sport, scheme: Scheme) {
  const t = sportTheme(sport, scheme)
  const text = scheme === 'chalkboard' ? t.chalk.hex : t.ink.hex
  return {
    // The ground
    background: t.instrumentBackground.hex,
    // The words
    color: text,
    colorHover: text,
    colorPress: text,
    colorFocus: text,
    color12: text,
    // The neutral button (chalk on a chalkboard, ink on a whiteboard), not the marker
    primary: t.button.hex,
    primaryHover: t.button.hex,
    primaryPress: t.button.hex,
    primaryFocus: t.button.hex,
    primaryText: t.button.hex,
    // The pen, and only the pen
    marker: t.marker.hex,
  }
}

/**
 * A full Tamagui theme for a sport. `base` (light for whiteboard, dark for
 * chalkboard) only fills keys this theme does not own; the overrides win.
 */
export function sportTamaguiTheme<Base extends Record<string, string>>(
  sport: Sport,
  scheme: Scheme,
  base: Base
): SportTamaguiTheme<Base> {
  return { ...base, ...sportThemeOverrides(sport, scheme) }
}

type Overrides = ReturnType<typeof sportThemeOverrides>
export type SportTamaguiTheme<Base> = Omit<Base, keyof Overrides> & Overrides

// Option A2 (Experiment A): one full theme per scheme, then a nested sub-theme
// per sport that carries only the two keys that change with the sport. The 54
// sub-themes compile to about 31 KB of CSS where 54 full themes were about 473 KB.

/** `ice-hockey` → `icehockey`, at the type level. */
type Unhyphenated<S extends string> = S extends `${infer Head}-${infer Tail}`
  ? `${Head}${Unhyphenated<Tail>}`
  : S

export type SportThemeKey = Unhyphenated<SportSlug>
export type SportSubThemeName = `${Scheme}_${SportThemeKey}`

/**
 * A sport slug or Convex display name as one lowercase alphanumeric segment.
 * Tamagui nests sub-themes on `_` (`chalkboard_icehockey`), so the key holds
 * no `_` and no `-`. An unknown sport is basketball's key.
 */
export function sportThemeKey(sport: Sport | string | null | undefined): SportThemeKey {
  return resolveSportSlug(sport).replace(/[^a-z0-9]/g, '') as SportThemeKey
}

/** The nested Tamagui theme name for a sport on a scheme, e.g. `whiteboard_tracksprintsjumps`. */
export function sportSubThemeName(
  sport: Sport | string | null | undefined,
  scheme: Scheme
): SportSubThemeName {
  return `${scheme}_${sportThemeKey(sport)}`
}

export type SportSubTheme = { marker: string; boardSurface: string }

/** Only the two keys a sport changes: the pen and the board. */
export function sportSubThemeOverrides(sport: Sport, scheme: Scheme): SportSubTheme {
  const t = sportTheme(sport, scheme)
  return { marker: t.marker.hex, boardSurface: t.boardSurface.hex }
}

export type AllSportTamaguiThemes<BaseDark, BaseLight> = {
  chalkboard: SportTamaguiTheme<BaseDark> & { boardSurface: string }
  whiteboard: SportTamaguiTheme<BaseLight> & { boardSurface: string }
} & Record<SportSubThemeName, SportSubTheme>

/**
 * The full chalkboard and whiteboard themes (basketball by default), plus
 * `chalkboard_<key>` and `whiteboard_<key>` for all 27 sports.
 */
export function buildAllSportTamaguiThemes<
  BaseDark extends Record<string, string>,
  BaseLight extends Record<string, string>,
>(darkBase: BaseDark, lightBase: BaseLight): AllSportTamaguiThemes<BaseDark, BaseLight> {
  const subThemes = Object.fromEntries(
    SCHEMES.flatMap((scheme) =>
      ALL_SPORTS.map(
        (sport) =>
          [sportSubThemeName(sport, scheme), sportSubThemeOverrides(sport, scheme)] as const
      )
    )
  ) as Record<SportSubThemeName, SportSubTheme>
  return {
    chalkboard: {
      ...sportTamaguiTheme(DEFAULT_SPORT, 'chalkboard', darkBase),
      boardSurface: sportSubThemeOverrides(DEFAULT_SPORT, 'chalkboard').boardSurface,
    },
    whiteboard: {
      ...sportTamaguiTheme(DEFAULT_SPORT, 'whiteboard', lightBase),
      boardSurface: sportSubThemeOverrides(DEFAULT_SPORT, 'whiteboard').boardSurface,
    },
    ...subThemes,
  }
}
