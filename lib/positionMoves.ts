import type { PositionTool } from './moveProps'
import * as poses from './positionPoses'
import type { NamePose, RopePose, Trip, TripPose } from './positionPoses'
import { iconMove, type IconPart } from './sportIconMoves'
import { positionQuestion, type PositionSport } from './positions'
import { SPORT_BALLS, SPORT_MARKS, SPORT_MOVERS, type SportMarkLayer } from './sportMarks'

/**
 * The move that takes the ball or the icon to each position: a set for a
 * setter, a slap shot in ice hockey. One for a sport, or one for each of its
 * positions. The motion is in positionPoses.ts, and all of it is worklets.
 */
export interface PositionMove {
  /** What it is in the sport. Never on the screen. */
  name: string
  ms: number
  /** Where the mark is. Without one it has become the rope. */
  pose?: (t: number, trip: Trip) => TripPose
  /** What hits it at `STRIKE`, where it lies. */
  tool?: PositionTool
  /** When something lands hard, how far under the mark, and whether that is on the name's side. */
  hit?: { at: number; under: number; side?: boolean }
  /** How far under its line the ball's floor is. */
  floor?: number
  /** Leaves a streak behind it. */
  trail?: boolean
  /** What the picked name does. */
  word?: (t: number, trip: Trip) => NamePose
  /** What each letter does, by how far along the name it is. */
  letter?: (t: number, place: number) => number
  rope?: (t: number) => RopePose
}

type SportMoves = PositionMove | Readonly<Record<string, PositionMove>>

const offTheBat: PositionMove = {
  name: 'Off the bat',
  ms: 1050,
  tool: 'bat',
  pose: poses.offTheBat,
}
const throwOnALine: PositionMove = { name: 'A throw on a line', ms: 420, pose: poses.throwOnALine }
const riseball: PositionMove = { name: 'A riseball', ms: 480, pose: poses.riseball }

const MOVES: Readonly<Record<PositionSport, SportMoves>> = {
  volleyball: {
    hitter: {
      name: 'An outside hit',
      ms: 920,
      hit: { at: 0.62, under: 58 },
      pose: poses.outsideHit,
    },
    setter: { name: 'A set', ms: 1150, pose: poses.set },
    libero: { name: 'A dig', ms: 900, hit: { at: 0.36, under: -13 }, pose: poses.dig },
  },
  soccer: { name: 'A bending pass', ms: 580, pose: poses.bendingPass },
  basketball: { name: 'A bounce pass', ms: 560, floor: 30, pose: poses.bouncePass },
  football: { name: 'A tight spiral', ms: 720, pose: poses.footballSpiral },
  baseball: { fielder: offTheBat, pitcher: throwOnALine, catcher: throwOnALine },
  softball: { fielder: offTheBat, pitcher: riseball, catcher: riseball },
  cricket: { name: 'A ball off the pitch', ms: 500, floor: 22, pose: poses.offThePitch },
  'ice-hockey': {
    name: 'A slap shot',
    ms: 900,
    tool: 'slap',
    trail: true,
    pose: poses.slapShot,
  },
  'field-hockey': {
    name: 'A hit along the turf',
    ms: 900,
    tool: 'stick',
    pose: poses.alongTheTurf,
  },
  lacrosse: { name: 'Stick to stick', ms: 540, pose: poses.stickToStick },
  rugby: { name: 'A spiral pass', ms: 760, pose: poses.rugbySpiral },
  'track-sprints-jumps': {
    sprints: { name: 'A sprint', ms: 720, pose: poses.sprint },
    jumps: { name: 'Hop, step and jump', ms: 820, pose: poses.hopStepJump },
  },
  cheerleading: {
    base: { name: 'The base', ms: 1000, pose: poses.baseLift, word: poses.baseName },
    flyer: { name: 'The flyer', ms: 900, pose: poses.flyer, word: poses.flyerName },
    tumbler: {
      name: 'The tumbler',
      ms: 1100,
      pose: poses.tumbler,
      letter: poses.tumblerLetter,
    },
  },
  'martial-arts': {
    striking: {
      name: 'A punch',
      ms: 820,
      hit: { at: 0.5, under: 0, side: true },
      pose: poses.punch,
      word: poses.punchedName,
    },
    grappling: { name: 'A throw', ms: 1150, pose: poses.flip, word: poses.flippedName },
    mixed: {
      name: 'A punch, then a throw',
      ms: 1400,
      hit: { at: 0.34, under: 0, side: true },
      pose: poses.punchThenFlip,
      word: poses.punchedThenFlippedName,
    },
  },
  swimming: {
    sprint: { name: 'One length, flat out', ms: 1350, rope: poses.oneLength },
    distance: { name: 'There and back', ms: 2600, rope: poses.thereAndBack },
  },
  weightlifting: {
    olympic: {
      name: 'Floor to overhead',
      ms: 1700,
      pose: poses.floorToOverhead,
      word: poses.liftedName,
    },
    powerlifting: { name: 'A squat', ms: 1500, pose: poses.squat, word: poses.squattingName },
  },
}

const isMove = (moves: SportMoves): moves is PositionMove => typeof moves.ms === 'number'

/** The move for each of a sport's positions, by id. */
export function positionMoves(sport: PositionSport): Readonly<Record<string, PositionMove>> {
  const moves = MOVES[sport]
  return Object.fromEntries(
    positionQuestion(sport)!.choices.flatMap(({ id }) => {
      const move = isMove(moves) ? moves : moves[id]
      return move ? [[id, move]] : []
    })
  )
}

/** What travels between a sport's positions: its ball alone, a shoe on the track, or its mark. */
export function traveller(sport: PositionSport): {
  layers: readonly SportMarkLayer[]
  parts: readonly IconPart[]
} {
  const mark = SPORT_MARKS[sport]
  const { parts } = iconMove(sport)
  // A thrown ball needs its seams apart to turn, and an icon beside a word its moving parts.
  const inParts = sport in SPORT_BALLS ? parts.some(({ redraw }) => redraw) : true
  const layers = SPORT_MOVERS[sport] ?? SPORT_BALLS[sport] ?? mark
  return inParts && !SPORT_MOVERS[sport]
    ? { layers: mark, parts: parts.filter(({ prop }) => !prop) }
    : { layers, parts: [{ id: 'all', layers }] }
}
