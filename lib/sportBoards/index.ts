import { SPORT_BOARDS } from '../drawingSlots'
import { resolveSportSlug, type Sport, type SportSlug } from '../sportTokens'
import { buildBoard, type BuildOptions } from './build'
import { badmintonBoard } from './sports/badminton'
import { baseballBoard } from './sports/baseball'
import { basketballBoard } from './sports/basketball'
import { cheerleadingBoard } from './sports/cheerleading'
import { cricketBoard } from './sports/cricket'
import { crossCountryBoard } from './sports/cross-country'
import { divingBoard } from './sports/diving'
import { fieldHockeyBoard } from './sports/field-hockey'
import { footballBoard } from './sports/football'
import { generalFitnessBoard } from './sports/general-fitness'
import { golfBoard } from './sports/golf'
import { gymnasticsBoard } from './sports/gymnastics'
import { iceHockeyBoard } from './sports/ice-hockey'
import { lacrosseBoard } from './sports/lacrosse'
import { martialArtsBoard } from './sports/martial-arts'
import { pickleballBoard } from './sports/pickleball'
import { racquetballBoard } from './sports/racquetball'
import { rugbyBoard } from './sports/rugby'
import { soccerBoard } from './sports/soccer'
import { softballBoard } from './sports/softball'
import { swimmingBoard } from './sports/swimming'
import { tennisBoard } from './sports/tennis'
import { trackDistanceBoard } from './sports/track-distance'
import { trackSprintsJumpsBoard } from './sports/track-sprints-jumps'
import { ultimateFrisbeeBoard } from './sports/ultimate-frisbee'
import { volleyballBoard } from './sports/volleyball'
import { weightliftingBoard } from './sports/weightlifting'
import { wrestlingBoard } from './sports/wrestling'
import type { BoardGeometry, BoardVariant, SportBoardSpec } from './types'

export * from './types'
export {
  boardLettering,
  buildBoard,
  cropBleed,
  cropFor,
  dayTickPoints,
  frameContent,
  labelBox,
  placeLabels,
  routeLegs,
  turn,
  turnBox,
  LABEL_SIZE,
  MAX_BLEED,
  PHASE_WORDS,
  ROUTE_WIDTH,
  ATHLETE_R,
  TURN_TRANSFORM,
} from './build'
export { athletePointAt, drawEase, pointAlong, progressAt } from './timing'
export { seededRandom, sample, flatten, wobble, toD, boundsOf, pathPoints } from './wobble'

/** The five Gate 2 pilot sports (featured in the compact Pilot Contact Sheet). */
export const PILOT_SPORTS = [
  'basketball',
  'soccer',
  'track-sprints-jumps',
  'baseball',
  'swimming',
] as const satisfies readonly SportSlug[]

/** Every seeded sport has its own bespoke declarative board spec (Decision 1B). */
export const BOARD_SPECS: Readonly<Record<SportSlug, SportBoardSpec>> = {
  basketball: basketballBoard,
  soccer: soccerBoard,
  'track-sprints-jumps': trackSprintsJumpsBoard,
  football: footballBoard,
  baseball: baseballBoard,
  softball: softballBoard,
  volleyball: volleyballBoard,
  tennis: tennisBoard,
  badminton: badmintonBoard,
  racquetball: racquetballBoard,
  pickleball: pickleballBoard,
  lacrosse: lacrosseBoard,
  'field-hockey': fieldHockeyBoard,
  rugby: rugbyBoard,
  'ultimate-frisbee': ultimateFrisbeeBoard,
  cricket: cricketBoard,
  'ice-hockey': iceHockeyBoard,
  swimming: swimmingBoard,
  diving: divingBoard,
  'track-distance': trackDistanceBoard,
  'cross-country': crossCountryBoard,
  golf: golfBoard,
  wrestling: wrestlingBoard,
  'martial-arts': martialArtsBoard,
  gymnastics: gymnasticsBoard,
  cheerleading: cheerleadingBoard,
  weightlifting: weightliftingBoard,
  'general-fitness': generalFitnessBoard,
}

export function hasBespokeBoard(sport: Sport | string | null | undefined): boolean {
  return BOARD_SPECS[resolveSportSlug(sport)] !== undefined
}

/** The bespoke board spec for a sport (aliases and unknowns resolve via resolveSportSlug). */
export function boardSpecFor(sport: Sport | string | null | undefined): SportBoardSpec {
  return BOARD_SPECS[resolveSportSlug(sport)]
}

const cache = new Map<string, BoardGeometry>()

/** Board geometry for a sport and variant. Pure and memoised: the same input draws the same board on every platform. */
export function boardGeometry(
  sport: Sport | string | null | undefined,
  variant: BoardVariant,
  options: BuildOptions = {}
): BoardGeometry {
  const spec = boardSpecFor(sport)
  const days = options.dayMarks?.join('.') ?? 'default'
  const key = `${spec.sport}:${variant}:${options.nextLeg ?? 1}:${days}:${options.rings ?? 0}:${options.shot === false ? 0 : 1}`
  let g = cache.get(key)
  if (!g) {
    g = buildBoard(spec, variant, options)
    cache.set(key, g)
  }
  return g
}

const LEG_PHASE_LABELS = ['Build', 'Train', 'Sharpen'] as const

/** The one plain sentence a board reads aloud (DESIGN.md: Read aloud). */
export function boardAccessibilityLabel(
  sport: Sport | string | null | undefined,
  variant: BoardVariant,
  nextLeg: 0 | 1 | 2 = 1
): string {
  const slug = resolveSportSlug(sport)
  const own = BOARD_SPECS[slug]
  const name = own ? own.name : sportName(slug)
  const event = own
    ? own.firstEvent.toLowerCase()
    : SPORT_BOARDS[slug].finish === 'scoring'
      ? 'first game'
      : 'first meet'
  switch (variant) {
    case 'stage1':
      return `${name} board with your starting spot.`
    case 'stage2':
      return `${name} training play with the first leg drawn.`
    case 'stage3':
      return `${name} training play with your training days marked along the first two legs.`
    case 'stage4':
      return `${name} training play approaching your ${event}.`
    case 'finishStrip':
      return `${name} training play with the first leg done.`
    case 'nextLeg': {
      const phase = LEG_PHASE_LABELS[nextLeg] ?? 'Train'
      return `${name} training play moved to ${phase}, leg ${nextLeg + 1} of 3.`
    }
    default:
      return `${name} training play showing Build, Train, and Sharpen leading to your ${event}.`
  }
}

function sportName(slug: SportSlug): string {
  return slug
    .split('-')
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ')
}
