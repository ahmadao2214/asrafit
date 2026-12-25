/**
 * The First Run stage: the scorebug, which stays up while the questions change
 * under it. Sizes come from the window and text size alone,
 * so the stage and the page beneath it agree without measuring each other.
 */
import type { FirstRunQuestion } from './firstRunScreens'
import { MAX_FONT_SCALE, TYPE_SCALE } from './typeScale'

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
/** Room above and below a row's two lines: 44pt inside the border, a finger's height. */
const SCOREBUG_ROW_ROOM = 12
const SCOREBUG_BORDER = 2
/** What one line takes besides its text: the border, and five cells' padding and rule. */
const SCOREBUG_LINE_ROOM = SCOREBUG_BORDER + 5 * 10
/** The widest five values at standard size: a long sport name, 14 DAYS, 7/WK, NONE and 18-35. */
const SCOREBUG_LINE_TEXT = 225
const GAP = 8

/**
 * Each cell's share of a row. A share is what the widest words that cell can
 * show take (BASKETBALL, 14 DAYS, 4/WK, NONE, 18-35), with its padding and rule. It
 * never follows the words in it, so an answer can't move its neighbours.
 */
export const SCOREBUG_SHARE: Readonly<Record<Exclude<FirstRunQuestion, 'position'>, number>> = {
  sport: 84,
  season: 56,
  days: 45,
  equipment: 45,
  about: 46,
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

/** The step tile's width: a finger's, with room for Back's chevron beside the step. */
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

/** The scorebug's height: every line at the size it is drawn. 46pt at standard text. */
export function scorebugHeight(window: Omit<StageWindow, 'height'>): number {
  const lines = SCOREBUG_LABEL.lineHeight + SCOREBUG_VALUE.lineHeight
  const row = Math.ceil(lines * scorebugScale(window.fontScale)) + SCOREBUG_ROW_ROOM
  return row * scorebugRows(window) + SCOREBUG_BORDER
}

/** The stage's height below the safe area. */
export function stageHeight(window: Omit<StageWindow, 'height'>): number {
  return TOP_GAP + scorebugHeight(window) + GAP
}

/** The page under the stage: its padding, and a title of one line with the gap below it. */
const PAGE_PAD = 8 + 16
const TITLE_GAP = 12
/** The footer: rule, padding and Continue, above the home indicator. */
const FOOTER = 1 + 12 + 48 + 16

/** A line under the title and its gap: one line on a phone at standard text, two past that. */
function supportingRoom({ width, fontScale }: StageWindow): number {
  const lines = fontScale > 1 || width < 360 ? 2 : 1
  const scale = Math.min(Math.max(fontScale, 1), MAX_FONT_SCALE.running)
  return 6 + lines * TYPE_SCALE.supporting.lineHeight * scale
}

/** What is left for a question's own controls before the page scrolls. */
export function questionRoom(
  window: StageWindow,
  insets: { top: number; bottom: number },
  /** The page has a line under its title. */
  supporting = false
): number {
  const title = TYPE_SCALE.display.lineHeight * Math.min(window.fontScale, MAX_FONT_SCALE.display)
  return (
    window.height -
    insets.top -
    insets.bottom -
    stageHeight(window) -
    FOOTER -
    PAGE_PAD -
    title -
    TITLE_GAP -
    (supporting ? supportingRoom(window) : 0)
  )
}

/** One of `count` equal choices sharing `room`, inside its limits. */
export function shareRoom(room: number, count: number, min: number, max: number): number {
  return Math.floor(Math.min(max, Math.max(min, room / count)))
}
