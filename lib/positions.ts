/**
 * Which positions each sport asks about, and the training category each one
 * trains in (#499). The intake, the finish, Profile and the server all read
 * this one map, so the plan an athlete is shown is the plan that is saved.
 *
 * A sport that isn't listed has no question: the sport alone sets its category.
 */
import { getSportSlug } from './intakeUI'
import { isSportSlug, type SportSlug } from './sportTokens'

/** The `gppCategoryId` of each training category. */
export const CATEGORY = {
  endurance: 1,
  power: 2,
  rotation: 3,
  strength: 4,
  speed: 5,
  defense: 6,
  keeper: 7,
} as const
export type CategoryId = (typeof CATEGORY)[keyof typeof CATEGORY]

/** What athletes read. The numbers stay off the screen. */
export const CATEGORY_NAMES: Readonly<Record<CategoryId, string>> = {
  1: 'Endurance',
  2: 'Power',
  3: 'Rotation',
  4: 'Strength',
  5: 'Speed',
  6: 'Defense',
  7: 'Keeper',
}

export function isCategoryId(id: number | null | undefined): id is CategoryId {
  return id != null && Object.hasOwn(CATEGORY_NAMES, id)
}

export interface PositionChoice {
  /** Stored with the plan. Never change one that has shipped. */
  id: string
  name: string
  /** The detail positions it covers, shown once it is picked. */
  covers?: string
  /** The First Run's top bar has room for ten letters. */
  short: string
  category: CategoryId
}

export interface PositionQuestion {
  title: string
  /** What Profile and the answers list call it. */
  label: 'Position' | 'Event' | 'Style'
  /** The way out for an athlete who can't pick one. It keeps the sport's category. */
  unsure: string
  choices: readonly PositionChoice[]
}

const PLAY = { title: 'What do you play most?', label: 'Position', unsure: 'Not sure yet' } as const

const pitcher = {
  id: 'pitcher',
  name: 'Pitcher',
  short: 'PITCHER',
  category: CATEGORY.rotation,
} as const
const catcher = {
  id: 'catcher',
  name: 'Catcher',
  short: 'CATCHER',
  category: CATEGORY.keeper,
} as const
const fielder = {
  id: 'fielder',
  name: 'Fielder',
  covers: 'Infield, outfield',
  short: 'FIELDER',
  category: CATEGORY.speed,
} as const

/** In the order a screen reader and the arrow keys go through them. */
const QUESTIONS = {
  soccer: {
    ...PLAY,
    choices: [
      {
        id: 'striker',
        name: 'Striker',
        covers: 'Center forward, winger',
        short: 'STRIKER',
        category: CATEGORY.speed,
      },
      {
        id: 'midfielder',
        name: 'Midfielder',
        covers: 'Defensive, central, attacking',
        short: 'MIDFIELD',
        category: CATEGORY.endurance,
      },
      {
        id: 'defender',
        name: 'Defender',
        covers: 'Center back, fullback, sweeper',
        short: 'DEFENDER',
        category: CATEGORY.defense,
      },
      { id: 'goalkeeper', name: 'Goalkeeper', short: 'KEEPER', category: CATEGORY.keeper },
    ],
  },
  'field-hockey': {
    ...PLAY,
    choices: [
      { id: 'forward', name: 'Forward', short: 'FORWARD', category: CATEGORY.speed },
      { id: 'midfielder', name: 'Midfielder', short: 'MIDFIELD', category: CATEGORY.endurance },
      { id: 'defender', name: 'Defender', short: 'DEFENDER', category: CATEGORY.defense },
      { id: 'goalkeeper', name: 'Goalkeeper', short: 'KEEPER', category: CATEGORY.keeper },
    ],
  },
  lacrosse: {
    ...PLAY,
    choices: [
      { id: 'attacker', name: 'Attacker', short: 'ATTACKER', category: CATEGORY.speed },
      {
        id: 'midfielder',
        name: 'Midfielder',
        covers: 'Includes faceoff',
        short: 'MIDFIELD',
        category: CATEGORY.endurance,
      },
      { id: 'defender', name: 'Defender', short: 'DEFENDER', category: CATEGORY.defense },
      { id: 'goalie', name: 'Goalie', short: 'GOALIE', category: CATEGORY.keeper },
    ],
  },
  'ice-hockey': {
    ...PLAY,
    choices: [
      {
        id: 'forward',
        name: 'Forward',
        covers: 'Center, winger',
        short: 'FORWARD',
        category: CATEGORY.speed,
      },
      { id: 'defender', name: 'Defender', short: 'DEFENDER', category: CATEGORY.defense },
      { id: 'goalie', name: 'Goalie', short: 'GOALIE', category: CATEGORY.keeper },
    ],
  },
  basketball: {
    ...PLAY,
    choices: [
      { id: 'center', name: 'Center', short: 'CENTER', category: CATEGORY.strength },
      {
        id: 'forward',
        name: 'Forward',
        covers: 'Small, power',
        short: 'FORWARD',
        category: CATEGORY.power,
      },
      {
        id: 'guard',
        name: 'Guard',
        covers: 'Point, shooting',
        short: 'GUARD',
        category: CATEGORY.speed,
      },
    ],
  },
  football: {
    ...PLAY,
    unsure: 'Not sure, or none of these',
    choices: [
      { id: 'linebacker', name: 'Linebacker', short: 'LINEBACK', category: CATEGORY.defense },
      {
        id: 'lineman',
        name: 'Lineman',
        covers: 'Offense, defense, tight end',
        short: 'LINEMAN',
        category: CATEGORY.strength,
      },
      { id: 'quarterback', name: 'Quarterback', short: 'QB', category: CATEGORY.rotation },
      {
        id: 'backs-receivers',
        name: 'Backs and receivers',
        covers: 'Running back, receiver,\ncornerback, safety',
        short: 'BACK/REC',
        category: CATEGORY.speed,
      },
    ],
  },
  volleyball: {
    ...PLAY,
    choices: [
      {
        id: 'hitter',
        name: 'Hitter',
        covers: 'Outside, opposite,\nmiddle blocker',
        short: 'HITTER',
        category: CATEGORY.power,
      },
      { id: 'setter', name: 'Setter', short: 'SETTER', category: CATEGORY.speed },
      { id: 'libero', name: 'Libero', short: 'LIBERO', category: CATEGORY.keeper },
    ],
  },
  baseball: { ...PLAY, choices: [fielder, pitcher, catcher] },
  softball: { ...PLAY, choices: [fielder, pitcher, catcher] },
  cricket: {
    ...PLAY,
    choices: [
      {
        id: 'wicketkeeper',
        name: 'Wicketkeeper',
        short: 'KEEPER',
        category: CATEGORY.keeper,
      },
      { id: 'batter', name: 'Batter', short: 'BATTER', category: CATEGORY.rotation },
      {
        id: 'bowler',
        name: 'Bowler',
        covers: 'Fast, spin',
        short: 'BOWLER',
        category: CATEGORY.power,
      },
    ],
  },
  rugby: {
    ...PLAY,
    choices: [
      {
        id: 'forward',
        name: 'Forward',
        covers: 'Front row, lock, back row',
        short: 'FORWARD',
        category: CATEGORY.strength,
      },
      {
        id: 'back',
        name: 'Back',
        covers: 'Halfback, center, wing, fullback',
        short: 'BACK',
        category: CATEGORY.speed,
      },
    ],
  },
  'track-sprints-jumps': {
    title: 'What’s your main event?',
    label: 'Event',
    unsure: PLAY.unsure,
    choices: [
      {
        id: 'sprints',
        name: 'Sprints',
        covers: '100m to 400m, hurdles',
        short: 'SPRINTS',
        category: CATEGORY.speed,
      },
      {
        id: 'jumps',
        name: 'Jumps',
        covers: 'Long, triple,\nhigh jump, pole vault',
        short: 'JUMPS',
        category: CATEGORY.power,
      },
    ],
  },
  cheerleading: {
    title: 'What do you do most?',
    label: 'Position',
    unsure: PLAY.unsure,
    choices: [
      {
        id: 'base',
        name: 'Base',
        covers: 'Includes backspot',
        short: 'BASE',
        category: CATEGORY.strength,
      },
      { id: 'flyer', name: 'Flyer', short: 'FLYER', category: CATEGORY.rotation },
      { id: 'tumbler', name: 'Tumbler', short: 'TUMBLER', category: CATEGORY.power },
    ],
  },
  'martial-arts': {
    title: 'What’s your style?',
    label: 'Style',
    unsure: PLAY.unsure,
    choices: [
      {
        id: 'striking',
        name: 'Striking',
        covers: 'Boxing, kickboxing, Muay Thai, karate, taekwondo',
        short: 'STRIKING',
        category: CATEGORY.rotation,
      },
      {
        id: 'grappling',
        name: 'Grappling',
        covers: 'Jiu-jitsu, judo',
        short: 'GRAPPLE',
        category: CATEGORY.strength,
      },
      {
        id: 'mixed',
        name: 'Mixed',
        covers: 'MMA',
        short: 'MIXED',
        category: CATEGORY.endurance,
      },
    ],
  },
  swimming: {
    title: 'What do you race most?',
    label: 'Event',
    unsure: PLAY.unsure,
    choices: [
      {
        id: 'sprint',
        name: 'Sprint',
        covers: '50m, 100m',
        short: 'SPRINT',
        category: CATEGORY.speed,
      },
      {
        id: 'distance',
        name: 'Distance',
        covers: '200m and up',
        short: 'DISTANCE',
        category: CATEGORY.endurance,
      },
    ],
  },
  weightlifting: {
    title: 'How do you compete?',
    label: 'Style',
    unsure: PLAY.unsure,
    choices: [
      {
        id: 'olympic',
        name: 'Olympic lifting',
        covers: 'Snatch, clean and jerk',
        short: 'OLYMPIC',
        category: CATEGORY.power,
      },
      {
        id: 'powerlifting',
        name: 'Powerlifting',
        covers: 'Squat, bench press, deadlift',
        short: 'POWER',
        category: CATEGORY.strength,
      },
    ],
  },
} as const satisfies Partial<Record<SportSlug, PositionQuestion>>

export type PositionSport = keyof typeof QUESTIONS
export const POSITION_SPORTS = Object.keys(QUESTIONS) as PositionSport[]

/** The sport's question, or null for one whose category comes from the sport alone. */
export function positionQuestion(sport: string | null | undefined): PositionQuestion | null {
  if (!sport || !Object.hasOwn(QUESTIONS, sport)) return null
  return QUESTIONS[sport as PositionSport]
}

/** The board slug for a Convex sport name, or null for a name the boards don't know. */
export function slugForSportName(name: string): SportSlug | null {
  const slug = getSportSlug(name)
  if (isSportSlug(slug)) return slug
  return slug === 'track' ? 'track-sprints-jumps' : null
}

/** A name as the big capitals of a sport with no field: the first word, then the rest under it. */
export function bigWords(name: string): string[] {
  return name.toUpperCase().replace(' ', '\n').split('\n')
}

/** The choice with this id, or null for none, "Not sure yet", or another sport's position. */
export function positionChoice(
  sport: string | null | undefined,
  position: string | null | undefined
): PositionChoice | null {
  if (!position) return null
  return positionQuestion(sport)?.choices.find((choice) => choice.id === position) ?? null
}

/** The category an athlete trains in: their position's, or their sport's without one. */
export function categoryForPosition(
  sport: string | null | undefined,
  position: string | null | undefined,
  sportCategoryId: number
): number {
  return positionChoice(sport, position)?.category ?? sportCategoryId
}
