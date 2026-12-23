/**
 * The drawing on a screen that failed to load: the athlete's own kit, broken.
 * Try again mends it. One drawing per sport, all made with the shared pen, so web
 * and native draw the same picture.
 */
import type { Pen } from '../boardInk/pen'
import { rgba } from '../boardInk/pen'
import type { SportSlug } from '../sportTokens'
import { DEFAULT_SPORT } from '../sportTokens'
import { crackedBallKit, offTheTeeKit, openSeamKit, splitBallKit } from './balls'
import { rolledMatKit, untiedBeltKit, untiedLaceKit } from './cloth'
import { drawPoints } from './drawing'
import {
  brokenWicketKit,
  discInTreeKit,
  fallenHurdleKit,
  fallenSignKit,
  sunkenRopeKit,
} from './field'
import { flatBallKit } from './flatBall'
import {
  limpBoardKit,
  limpPomKit,
  spilledPlatesKit,
  tippedKettlebellKit,
  tornStrapKit,
} from './gym'
import type { Kit, KitBoard, KitMoment } from './kit'
import { lostFeathersKit, poppedStringsKit } from './rackets'
import { ballOf } from './prop'
import { headOffKit, looseGripKit, snappedBatKit, snappedStickKit } from './sticks'

export type { KitBoard, KitMoment } from './kit'

/** Every sport has its own; a new sport fails the typecheck until it has one too. */
const KITS: Readonly<Record<SportSlug, Kit>> = {
  basketball: flatBallKit(ballOf('basketball')),
  soccer: flatBallKit(ballOf('soccer')),
  football: flatBallKit(ballOf('football')),
  volleyball: flatBallKit(ballOf('volleyball')),
  rugby: flatBallKit(ballOf('rugby')),
  baseball: snappedBatKit,
  softball: openSeamKit,
  tennis: poppedStringsKit,
  badminton: lostFeathersKit,
  racquetball: splitBallKit,
  pickleball: crackedBallKit,
  lacrosse: headOffKit,
  'field-hockey': looseGripKit,
  'ice-hockey': snappedStickKit,
  'ultimate-frisbee': discInTreeKit,
  cricket: brokenWicketKit,
  golf: offTheTeeKit,
  'track-sprints-jumps': fallenHurdleKit,
  'track-distance': untiedLaceKit,
  'cross-country': fallenSignKit,
  swimming: sunkenRopeKit,
  diving: limpBoardKit,
  gymnastics: tornStrapKit,
  cheerleading: limpPomKit,
  wrestling: rolledMatKit,
  'martial-arts': untiedBeltKit,
  weightlifting: spilledPlatesKit,
  'general-fitness': tippedKettlebellKit,
}

/**
 * When the slowest fix has settled: the pump's fourth stroke, on the flat balls.
 * A test holds every other kit to it.
 */
export const KIT_FIX_MS = 2400

/**
 * When every kit has finished breaking or mending. After it, only a kit that reads
 * `clock` still moves enough to see.
 */
export const KIT_REST_MS = 4000

/** Below this there is no room for any of the drawings, such as before the first layout. */
const SMALLEST_BOARD = { width: 120, floor: 40 }

/** Draws the floor and the sport's broken kit on it. No sport draws the basketball. */
export function drawBrokenKit(
  pen: Pen,
  sport: SportSlug | null,
  board: KitBoard,
  moment: KitMoment
): void {
  const { width, floor, colors } = board
  if (width < SMALLEST_BOARD.width || floor < SMALLEST_BOARD.floor) return
  const floorLine = [
    [24, floor],
    [width - 24, floor],
  ] as const
  drawPoints(pen, floorLine, rgba(colors.ink, 0.3), 1.4)
  KITS[sport ?? DEFAULT_SPORT](pen, board, moment)
}
