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

// Off the bat.
const offTheBat: PositionMove = {
  ms: 1050,
  tool: 'bat',
  pose: poses.offTheBat,
}
// A throw on a line.
const throwOnALine: PositionMove = { ms: 420, pose: poses.throwOnALine }
// A riseball.
const riseball: PositionMove = { ms: 480, pose: poses.riseball }

const MOVES: Readonly<Record<PositionSport, SportMoves>> = {
  volleyball: {
    // An outside hit.
    hitter: {
      ms: 920,
      hit: { at: 0.62, under: 58 },
      pose: poses.outsideHit,
    },
    // A set.
    setter: { ms: 1150, pose: poses.set },
    // A dig.
    libero: { ms: 900, hit: { at: 0.36, under: -13 }, pose: poses.dig },
  },
  // A bending pass.
  soccer: { ms: 580, pose: poses.bendingPass },
  // A bounce pass.
  basketball: { ms: 560, floor: 30, pose: poses.bouncePass },
  // A tight spiral.
  football: { ms: 720, pose: poses.footballSpiral },
  baseball: { fielder: offTheBat, pitcher: throwOnALine, catcher: throwOnALine },
  softball: { fielder: offTheBat, pitcher: riseball, catcher: riseball },
  // A ball off the pitch.
  cricket: { ms: 500, floor: 22, pose: poses.offThePitch },
  // A slap shot.
  'ice-hockey': {
    ms: 900,
    tool: 'slap',
    trail: true,
    pose: poses.slapShot,
  },
  // A hit along the turf.
  'field-hockey': {
    ms: 900,
    tool: 'stick',
    pose: poses.alongTheTurf,
  },
  // Stick to stick.
  lacrosse: { ms: 540, pose: poses.stickToStick },
  // A spiral pass.
  rugby: { ms: 760, pose: poses.rugbySpiral },
  'track-sprints-jumps': {
    sprints: { ms: 720, pose: poses.sprint },
    // Hop, step and jump.
    jumps: { ms: 820, pose: poses.hopStepJump },
  },
  cheerleading: {
    base: { ms: 1000, pose: poses.baseLift, word: poses.baseName },
    flyer: { ms: 900, pose: poses.flyer, word: poses.flyerName },
    tumbler: {
      ms: 1100,
      pose: poses.tumbler,
      letter: poses.tumblerLetter,
    },
  },
  'martial-arts': {
    // A punch.
    striking: {
      ms: 820,
      hit: { at: 0.5, under: 0, side: true },
      pose: poses.punch,
      word: poses.punchedName,
    },
    // A throw.
    grappling: { ms: 1150, pose: poses.flip, word: poses.flippedName },
    // A punch, then a throw.
    mixed: {
      ms: 1400,
      hit: { at: 0.34, under: 0, side: true },
      pose: poses.punchThenFlip,
      word: poses.punchedThenFlippedName,
    },
  },
  swimming: {
    // One length, flat out.
    sprint: { ms: 1350, rope: poses.oneLength },
    // There and back.
    distance: { ms: 2600, rope: poses.thereAndBack },
  },
  weightlifting: {
    // Floor to overhead.
    olympic: {
      ms: 1700,
      pose: poses.floorToOverhead,
      word: poses.liftedName,
    },
    // A squat.
    powerlifting: { ms: 1500, pose: poses.squat, word: poses.squattingName },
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
