import { ALL_SPORTS, resolveSportSlug, type Sport, type SportSlug } from './sportTokens'

// Decision 11. Surface, marker, finish, and the athlete dot are on every sport.
// Ball sports finish by scoring. Track finishes on the line from play-final.html.
// A sport with no ball may finish on a line or a flag. The route stays in originalPlay.
export const SHARED_SLOTS = ['surface', 'marker', 'finish', 'athlete'] as const
export const NON_SCORING_FINISH = ['line', 'flag'] as const

type SharedSlot = (typeof SHARED_SLOTS)[number]
type NonScoringFinish = (typeof NON_SCORING_FINISH)[number]
type Finish = 'scoring' | NonScoringFinish
type Ball = 'ball' | 'none'
type Fill = 'surface' | 'marker' | 'dot' | Ball | Finish

/** Decision 1B: the surface archetype each sport's board is drawn on. */
export const SURFACE_ARCHETYPES = [
  'court',
  'pitch',
  'diamond',
  'oval',
  'pool',
  'course',
  'mat',
] as const
export type SurfaceArchetype = (typeof SURFACE_ARCHETYPES)[number]

export type SportBoard = { surface: SurfaceArchetype; finish: Finish; ball: Ball }

/** How each of the boards finishes, and whether it carries a ball. */
export const SPORT_BOARDS: Readonly<Record<SportSlug, SportBoard>> = {
  basketball: { surface: 'court', finish: 'scoring', ball: 'ball' },
  soccer: { surface: 'pitch', finish: 'scoring', ball: 'ball' },
  'track-sprints-jumps': { surface: 'oval', finish: 'line', ball: 'none' },
  football: { surface: 'pitch', finish: 'scoring', ball: 'ball' },
  baseball: { surface: 'diamond', finish: 'scoring', ball: 'ball' },
  softball: { surface: 'diamond', finish: 'scoring', ball: 'ball' },
  volleyball: { surface: 'court', finish: 'scoring', ball: 'ball' },
  tennis: { surface: 'court', finish: 'scoring', ball: 'ball' },
  badminton: { surface: 'court', finish: 'scoring', ball: 'ball' },
  racquetball: { surface: 'court', finish: 'scoring', ball: 'ball' },
  pickleball: { surface: 'court', finish: 'scoring', ball: 'ball' },
  lacrosse: { surface: 'pitch', finish: 'scoring', ball: 'ball' },
  'field-hockey': { surface: 'pitch', finish: 'scoring', ball: 'ball' },
  rugby: { surface: 'pitch', finish: 'scoring', ball: 'ball' },
  'ultimate-frisbee': { surface: 'pitch', finish: 'scoring', ball: 'ball' },
  cricket: { surface: 'diamond', finish: 'scoring', ball: 'ball' },
  'ice-hockey': { surface: 'court', finish: 'scoring', ball: 'ball' },
  swimming: { surface: 'pool', finish: 'line', ball: 'none' },
  diving: { surface: 'pool', finish: 'line', ball: 'none' },
  'track-distance': { surface: 'oval', finish: 'line', ball: 'none' },
  'cross-country': { surface: 'course', finish: 'flag', ball: 'none' },
  golf: { surface: 'course', finish: 'flag', ball: 'ball' },
  wrestling: { surface: 'mat', finish: 'line', ball: 'none' },
  'martial-arts': { surface: 'mat', finish: 'line', ball: 'none' },
  gymnastics: { surface: 'mat', finish: 'line', ball: 'none' },
  cheerleading: { surface: 'mat', finish: 'line', ball: 'none' },
  weightlifting: { surface: 'mat', finish: 'line', ball: 'none' },
  'general-fitness': { surface: 'mat', finish: 'line', ball: 'none' },
}

export type Slot = SharedSlot | 'ball'
export type SlotRow = { slot: Slot } & Record<SportSlug, Fill>

function row(slot: Slot, fill: (board: SportBoard) => Fill): SlotRow {
  const cells = Object.fromEntries(
    ALL_SPORTS.map((sport) => [sport, fill(SPORT_BOARDS[sport])])
  ) as Record<SportSlug, Fill>
  return { slot, ...cells }
}

export const SLOT_TABLE: readonly SlotRow[] = [
  row('surface', () => 'surface'),
  row('marker', () => 'marker'),
  row('finish', (board) => board.finish),
  row('athlete', () => 'dot'),
  row('ball', (board) => board.ball),
]

/** What a sport draws in a slot. Takes the legacy `track` too. */
export function slotFill(sport: Sport, slot: Slot): Fill | undefined {
  return SLOT_TABLE.find((item) => item.slot === slot)?.[resolveSportSlug(sport)]
}

export function unsharedSlots(): Slot[] {
  return SLOT_TABLE.filter((item) => ALL_SPORTS.some((sport) => item[sport] === 'none')).map(
    (item) => item.slot
  )
}
