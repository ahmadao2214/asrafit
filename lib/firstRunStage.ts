/**
 * The First Run stage: the scorebug, Back and the court, which stay up while
 * the questions change under them. Sizes come from the window and text size alone, so the
 * stage and the page beneath it agree without measuring each other.
 */
import type { TripStep } from './sportBoards/trip'
import { MAX_FONT_SCALE } from './typeScale'

/** The questions read as one column; wider windows leave the rest as ground. */
export const STAGE_MAX_WIDTH = 640
export const STAGE_GUTTER = 16
const TOP_GAP = 12
/** The scorebug's label over its value, and the room around them. */
export const SCOREBUG_LABEL = { size: 12, lineHeight: 14 } as const
export const SCOREBUG_VALUE = { size: 15, lineHeight: 18 } as const
/**
 * Six cells share one line, so its text stops growing at the size the app's
 * other small capitals do. A screen reader gets the whole bar in words.
 */
export const SCOREBUG_FONT_CAP = MAX_FONT_SCALE.overline
const SCOREBUG_ROOM = 12
const GAP = 8
/** Back sits beside the court, and holds this height when the court folds away. */
export const STAGE_BACK_HEIGHT = 44
/** Kept clear each side of the court for Back. */
const BESIDE = 68
/** The boards' own shape (BOARD_FRAMES.stage). */
export const STAGE_ASPECT = 370 / 360

const MIN_COURT = 124
const MAX_COURT = 380

/** The court's share of the window. The step with two wheels gives some up; the finish takes more. */
const SHARE: Readonly<Record<TripStep, number>> = {
  1: 0.27,
  2: 0.27,
  3: 0.32,
  4: 0.27,
  5: 0.2,
  6: 0.36,
}

/** What the stage is sized from: the window, and the text size the phone draws at. */
export interface StageWindow {
  width: number
  height: number
  fontScale: number
}

/** How much larger than standard the scorebug's text is drawn. */
export function scorebugScale(fontScale: number): number {
  return Math.min(Math.max(fontScale, 1), SCOREBUG_FONT_CAP)
}

/** The scorebug's height: both lines at the size they are drawn. 44pt at standard text. */
export function scorebugHeight(fontScale: number): number {
  const lines = SCOREBUG_LABEL.lineHeight + SCOREBUG_VALUE.lineHeight
  return Math.ceil(lines * scorebugScale(fontScale)) + SCOREBUG_ROOM
}

export interface StageLayout {
  /** The court's height now. */
  court: number
  /** The stage's height below the safe area. */
  total: number
}

export function stageLayout(window: StageWindow, step: TripStep, collapsed = false): StageLayout {
  const column = Math.min(window.width, STAGE_MAX_WIDTH) - (STAGE_GUTTER + BESIDE) * 2 + 32
  const widest = Math.max(MIN_COURT, column / STAGE_ASPECT)
  const court = collapsed
    ? 0
    : Math.round(Math.min(widest, MAX_COURT, Math.max(MIN_COURT, window.height * SHARE[step])))
  return {
    court,
    total:
      TOP_GAP + scorebugHeight(window.fontScale) + GAP + Math.max(STAGE_BACK_HEIGHT, court) + GAP,
  }
}

/** The height the court is drawn at. It is scaled down from here, never redrawn. */
export function stageDrawnHeight(window: StageWindow): number {
  return Math.max(...([1, 2, 3, 4, 5, 6] as const).map((s) => stageLayout(window, s).court))
}
