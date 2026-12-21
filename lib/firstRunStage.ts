/**
 * The First Run stage: the scorebug, Back and the court, which stay up while
 * the questions change under them. Sizes come from the window alone, so the
 * stage and the page beneath it agree without measuring each other.
 */
import type { TripStep } from './sportBoards/trip'

/** The questions read as one column; wider windows leave the rest as ground. */
export const STAGE_MAX_WIDTH = 640
export const STAGE_GUTTER = 16
const TOP_GAP = 12
const SCOREBUG = 44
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

export interface StageLayout {
  /** The court's height now. */
  court: number
  /** The stage's height below the safe area. */
  total: number
}

export function stageLayout(
  window: { width: number; height: number },
  step: TripStep,
  collapsed = false
): StageLayout {
  const column = Math.min(window.width, STAGE_MAX_WIDTH) - (STAGE_GUTTER + BESIDE) * 2 + 32
  const widest = Math.max(MIN_COURT, column / STAGE_ASPECT)
  const court = collapsed
    ? 0
    : Math.round(Math.min(widest, MAX_COURT, Math.max(MIN_COURT, window.height * SHARE[step])))
  return {
    court,
    total: TOP_GAP + SCOREBUG + GAP + Math.max(STAGE_BACK_HEIGHT, court) + GAP,
  }
}

/** The height the court is drawn at. It is scaled down from here, never redrawn. */
export function stageDrawnHeight(window: { width: number; height: number }): number {
  return Math.max(...([1, 2, 3, 4, 5, 6] as const).map((s) => stageLayout(window, s).court))
}
