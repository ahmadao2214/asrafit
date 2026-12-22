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
/** Its text stops growing where the app's other small capitals do. A screen reader gets the bar in words. */
export const SCOREBUG_FONT_CAP = MAX_FONT_SCALE.overline
const SCOREBUG_TILE = 48
/** Room above and below a row's two lines: the padding, and the marker or the rule between rows. */
const SCOREBUG_ROW_ROOM = 10
const SCOREBUG_BORDER = 2
/** One row at standard text. */
const SCOREBUG_STANDARD = 44
/** What one line takes besides its text: the border, and five cells' padding and rule. */
const SCOREBUG_LINE_ROOM = SCOREBUG_BORDER + 5 * 10
/** The widest five values at standard size: RACQUETBALL, 14 DAYS, 7/WK, NONE and 18-35. */
const SCOREBUG_LINE_TEXT = 225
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
function scorebugScale(fontScale: number): number {
  return Math.min(Math.max(fontScale, 1), SCOREBUG_FONT_CAP)
}

/** The step tile's width. */
export function scorebugTile(fontScale: number): number {
  return Math.round(SCOREBUG_TILE * scorebugScale(fontScale))
}

function stageColumn(width: number): number {
  return Math.min(width, STAGE_MAX_WIDTH) - STAGE_GUTTER * 2
}

/** Two rows of answers beside the tile where one line can't hold them: larger text, or a very narrow phone. */
export function scorebugRows({ width, fontScale }: Omit<StageWindow, 'height'>): 1 | 2 {
  const scale = scorebugScale(fontScale)
  const line = SCOREBUG_LINE_ROOM + scorebugTile(fontScale) + SCOREBUG_LINE_TEXT * scale
  return line > stageColumn(width) ? 2 : 1
}

/** The scorebug's height: every line at the size it is drawn. 44pt at standard text. */
export function scorebugHeight(window: Omit<StageWindow, 'height'>): number {
  const lines = SCOREBUG_LABEL.lineHeight + SCOREBUG_VALUE.lineHeight
  const row = Math.ceil(lines * scorebugScale(window.fontScale)) + SCOREBUG_ROW_ROOM
  return row * scorebugRows(window) + SCOREBUG_BORDER
}

export interface StageLayout {
  /** The court's height now. */
  court: number
  /** The stage's height below the safe area. */
  total: number
}

export function stageLayout(window: StageWindow, step: TripStep, collapsed = false): StageLayout {
  const widest = Math.max(
    MIN_COURT,
    (Math.min(window.width, STAGE_MAX_WIDTH) - BESIDE * 2) / STAGE_ASPECT
  )
  const scorebug = scorebugHeight(window)
  // The court pays for a taller scorebug first, so larger text leaves the question its room.
  const share = window.height * SHARE[step] - (scorebug - SCOREBUG_STANDARD)
  const court = collapsed ? 0 : Math.round(Math.min(widest, MAX_COURT, Math.max(MIN_COURT, share)))
  return { court, total: TOP_GAP + scorebug + GAP + Math.max(STAGE_BACK_HEIGHT, court) + GAP }
}

/** The height the court is drawn at. It is scaled down from here, never redrawn. */
export function stageDrawnHeight(window: StageWindow): number {
  return Math.max(...([1, 2, 3, 4, 5, 6] as const).map((s) => stageLayout(window, s).court))
}
