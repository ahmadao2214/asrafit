import {
  ALL_SPORTS,
  SCHEMES,
  sportTheme,
  type Scheme,
  type SportSlug as TokenSportSlug,
  type SportTheme,
} from '../../../lib/sportTokens'

/**
 * Every sport the app seeds, by slug (the keys of SPORT_ANIMATIONS in
 * lib/sportAnimations.ts), with the name the toolbar shows.
 */
export const SPORT_NAMES = {
  basketball: 'Basketball',
  soccer: 'Soccer',
  'track-sprints-jumps': 'Track (Sprints/Jumps)',
  football: 'Football',
  baseball: 'Baseball',
  softball: 'Softball',
  volleyball: 'Volleyball',
  tennis: 'Tennis',
  badminton: 'Badminton',
  racquetball: 'Racquetball',
  lacrosse: 'Lacrosse',
  'field-hockey': 'Field Hockey',
  rugby: 'Rugby',
  'ultimate-frisbee': 'Ultimate Frisbee',
  cricket: 'Cricket',
  'ice-hockey': 'Ice Hockey',
  swimming: 'Swimming',
  diving: 'Diving',
  'track-distance': 'Track (Distance)',
  'cross-country': 'Cross Country',
  golf: 'Golf',
  wrestling: 'Wrestling',
  'martial-arts': 'Martial Arts',
  gymnastics: 'Gymnastics',
  cheerleading: 'Cheerleading',
  weightlifting: 'Weightlifting',
  'general-fitness': 'General Fitness',
} as const

export type SportSlug = keyof typeof SPORT_NAMES
export const SPORT_SLUGS = Object.keys(SPORT_NAMES) as SportSlug[]
export const DEFAULT_SPORT: SportSlug = 'basketball'
export const DEFAULT_SCHEME: Scheme = 'chalkboard'
export { SCHEMES, type Scheme }

export function isSportSlug(value: unknown): value is SportSlug {
  return typeof value === 'string' && value in SPORT_NAMES
}

export function isScheme(value: unknown): value is Scheme {
  return typeof value === 'string' && (SCHEMES as readonly string[]).includes(value)
}

/** Every seeded sport has its own OKLCH tokens in lib/sportTokens.ts. */
export function tokenSport(slug: SportSlug): TokenSportSlug {
  return (ALL_SPORTS as readonly string[]).includes(slug) ? (slug as TokenSportSlug) : 'basketball'
}

/** The sport's colours for a scheme from lib/sportTokens.ts. */
export function themeFor(slug: SportSlug, scheme: Scheme): SportTheme {
  return sportTheme(tokenSport(slug), scheme)
}
