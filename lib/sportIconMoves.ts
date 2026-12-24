import { spiralSeam, type SpiralSeam } from './ballSpiral'
import { GOLF_CLUB, HOCKEY_STICK, PUNCH_LINES, RACKET, RUNNER, type MoveLayer } from './moveProps'
import * as poses from './sportIconPoses'
import type { IconPose } from './sportIconPoses'
import { RUNNING_MARK, SPORT_MARKS, type SportMarkLayer } from './sportMarks'
import type { SportSlug } from './sportTokens'

/**
 * Every sport's icon as parts, and the one move it makes after it is drawn on
 * in the First Run's sport step. The motion is in sportIconPoses.ts.
 */
export interface IconPart {
  /** What the move calls it in its poses. */
  id: string
  layers: readonly MoveLayer[]
  /** What it turns and scales about. The mark's centre by default. */
  pivot?: readonly [x: number, y: number]
  /** Only there during the move, and may reach far past the mark. */
  prop?: boolean
  /** The layer is drawn again on every frame, this way. */
  redraw?: { kind: 'seam'; seam: SpiralSeam } | { kind: 'ring'; length: number } | { kind: 'path' }
}

export interface IconMove {
  ms: number
  parts: readonly IconPart[]
  /** A worklet. Only for `t` inside 0 to 1: at either end the icon is its drawing. */
  pose: (t: number) => IconPose
}

/** Running comes with #562. Its icon is ready for it. */
export type IconSport = SportSlug | 'running'

const pick = (mark: readonly SportMarkLayer[], ...layers: number[]) => layers.map((i) => mark[i])
const whole = (mark: readonly SportMarkLayer[]): IconPart[] => [{ id: 'all', layers: mark }]

/** Round a closed line of straight pieces. */
function around(d: string): number {
  const at = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)])
  return at.reduce((sum, [x, y], i) => {
    const [nx, ny] = at[(i + 1) % at.length]
    return sum + Math.hypot(nx - x, ny - y)
  }, 0)
}

const { football, rugby } = SPORT_MARKS
const disc = SPORT_MARKS['ultimate-frisbee']
const GRIP = [72, 9] as const

const MOVES: Readonly<Record<IconSport, IconMove>> = {
  basketball: { ms: 520, parts: whole(SPORT_MARKS.basketball), pose: poses.basketball },
  soccer: { ms: 520, parts: whole(SPORT_MARKS.soccer), pose: poses.rollForward },
  baseball: { ms: 520, parts: whole(SPORT_MARKS.baseball), pose: poses.rollForward },
  softball: { ms: 520, parts: whole(SPORT_MARKS.softball), pose: poses.rollBack },
  cricket: { ms: 520, parts: whole(SPORT_MARKS.cricket), pose: poses.rollForward },
  pickleball: { ms: 520, parts: whole(SPORT_MARKS.pickleball), pose: poses.rollBack },
  volleyball: { ms: 620, parts: whole(SPORT_MARKS.volleyball), pose: poses.volleyball },
  tennis: { ms: 600, parts: whole(SPORT_MARKS.tennis), pose: poses.tennis },
  football: {
    ms: 1000,
    parts: [
      { id: 'ball', layers: pick(football, 0, 1) },
      {
        id: 'seam',
        layers: pick(football, 2),
        redraw: {
          kind: 'seam',
          seam: spiralSeam(football[0], football[2], -36, [0, 90, 180, 270]),
        },
      },
      {
        id: 'laces',
        layers: pick(football, 3),
        redraw: { kind: 'seam', seam: spiralSeam(football[0], football[3], -36, [0]) },
      },
    ],
    pose: poses.football,
  },
  rugby: {
    ms: 1000,
    parts: [
      { id: 'ball', layers: pick(rugby, 0) },
      {
        id: 'seam',
        layers: pick(rugby, 1),
        redraw: { kind: 'seam', seam: spiralSeam(rugby[0], rugby[1], -30, [0, 180]) },
      },
      {
        id: 'second',
        layers: pick(rugby, 2),
        redraw: { kind: 'seam', seam: spiralSeam(rugby[0], rugby[2], -30, [0, 180]) },
      },
    ],
    pose: poses.rugby,
  },
  'ultimate-frisbee': {
    ms: 900,
    parts: [
      { id: 'disc', layers: pick(disc, 1, 0) },
      {
        id: 'ring',
        layers: pick(disc, 2),
        redraw: { kind: 'ring', length: around(disc[2].d) },
      },
      { id: 'middle', layers: pick(disc, 3) },
    ],
    pose: poses.ultimate,
  },
  'track-sprints-jumps': {
    ms: 900,
    parts: [
      { id: 'oval', layers: SPORT_MARKS['track-sprints-jumps'] },
      { id: 'runner', layers: RUNNER, prop: true },
    ],
    pose: poses.track,
  },
  weightlifting: {
    ms: 1150,
    parts: [
      { id: 'bar', layers: pick(SPORT_MARKS.weightlifting, 0) },
      { id: 'left', layers: pick(SPORT_MARKS.weightlifting, 1, 2) },
      { id: 'right', layers: pick(SPORT_MARKS.weightlifting, 3, 4) },
    ],
    pose: poses.weightlifting,
  },
  'general-fitness': {
    ms: 1050,
    parts: whole(SPORT_MARKS['general-fitness']),
    pose: poses.generalFitness,
  },
  badminton: {
    ms: 1050,
    parts: [
      { id: 'shuttle', layers: SPORT_MARKS.badminton },
      { id: 'racket', layers: RACKET, pivot: [80, 62], prop: true },
    ],
    pose: poses.badminton,
  },
  'field-hockey': {
    ms: 1000,
    parts: [
      { id: 'stick', layers: pick(SPORT_MARKS['field-hockey'], 0, 1), pivot: GRIP },
      { id: 'ball', layers: pick(SPORT_MARKS['field-hockey'], 2), pivot: [72, 80] },
    ],
    pose: poses.fieldHockey,
  },
  'ice-hockey': {
    ms: 1050,
    parts: [
      { id: 'puck', layers: SPORT_MARKS['ice-hockey'] },
      { id: 'stick', layers: HOCKEY_STICK, pivot: GRIP, prop: true },
    ],
    pose: poses.iceHockey,
  },
  golf: {
    ms: 1150,
    parts: [
      { id: 'tee', layers: pick(SPORT_MARKS.golf, 0), pivot: [50, 93] },
      { id: 'ball', layers: pick(SPORT_MARKS.golf, 1, 2) },
      { id: 'club', layers: GOLF_CLUB, pivot: [50, -46], prop: true },
    ],
    pose: poses.golf,
  },
  lacrosse: {
    ms: 1050,
    parts: [
      { id: 'ball', layers: pick(SPORT_MARKS.lacrosse, 3) },
      { id: 'stick', layers: pick(SPORT_MARKS.lacrosse, 2, 0, 1), pivot: [16, 86] },
    ],
    pose: poses.lacrosse,
  },
  gymnastics: {
    ms: 1300,
    parts: [
      { id: 'left', layers: pick(SPORT_MARKS.gymnastics, 0, 1, 2), pivot: [28, 4] },
      { id: 'right', layers: pick(SPORT_MARKS.gymnastics, 3, 4, 5), pivot: [72, 4] },
    ],
    pose: poses.gymnastics,
  },
  cheerleading: {
    ms: 900,
    parts: [
      { id: 'left', layers: pick(SPORT_MARKS.cheerleading, 0, 1), pivot: [31, 32] },
      { id: 'right', layers: pick(SPORT_MARKS.cheerleading, 2, 3), pivot: [68, 66] },
    ],
    pose: poses.cheerleading,
  },
  'martial-arts': {
    ms: 760,
    parts: [
      { id: 'glove', layers: SPORT_MARKS['martial-arts'], pivot: [20, 52] },
      { id: 'air', layers: PUNCH_LINES, pivot: [92, 43], prop: true },
    ],
    pose: poses.martialArts,
  },
  swimming: {
    ms: 1500,
    parts: [
      { id: 'rope', layers: pick(SPORT_MARKS.swimming, 0), redraw: { kind: 'path' } },
      { id: 'floats', layers: pick(SPORT_MARKS.swimming, 1), redraw: { kind: 'path' } },
      { id: 'near', layers: pick(SPORT_MARKS.swimming, 2), redraw: { kind: 'path' } },
      { id: 'far', layers: pick(SPORT_MARKS.swimming, 3), redraw: { kind: 'path' } },
    ],
    pose: poses.swimming,
  },
  wrestling: {
    ms: 900,
    parts: [
      { id: 'mat', layers: pick(SPORT_MARKS.wrestling, 0) },
      { id: 'outer', layers: pick(SPORT_MARKS.wrestling, 1) },
      { id: 'inner', layers: pick(SPORT_MARKS.wrestling, 2) },
    ],
    pose: poses.wrestling,
  },
  running: { ms: 1050, parts: whole(RUNNING_MARK), pose: poses.running },
  // These three leave with #562, so they borrow Running's stride and a plain spring.
  'track-distance': {
    ms: 1050,
    parts: whole(SPORT_MARKS['track-distance']),
    pose: poses.running,
  },
  'cross-country': { ms: 1050, parts: whole(SPORT_MARKS['cross-country']), pose: poses.running },
  diving: {
    ms: 700,
    parts: [
      { id: 'water', layers: pick(SPORT_MARKS.diving, 0, 2, 3) },
      { id: 'board', layers: pick(SPORT_MARKS.diving, 1), pivot: [26, 33] },
    ],
    pose: poses.diving,
  },
}

export function iconMove(sport: IconSport): IconMove {
  return MOVES[sport]
}
