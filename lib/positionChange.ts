import { categoryForPosition } from './positions'

/** What the Position sheet opened on. */
export interface SavedPosition {
  /** An id in `lib/positions`, or null for an athlete who hasn't given one. */
  position: string | null
  /** The category the plan trains now, and the one the sport alone gives. */
  categoryId: number
  sportCategoryId: number
}

/**
 * What an answer does to the plan, as the Position sheet says it before the
 * athlete saves. The category comes from the same map the server saves by
 * (`changePosition`), so the sheet can't promise another plan.
 * `saves` is false when there is nothing to send, and `action` is null while
 * there is nothing to press for.
 */
export function positionChangePreview(
  sport: string,
  saved: SavedPosition,
  choice: string | null | undefined
): { note: string; action: string | null; saves: boolean } {
  const starts = 'Starts with your next workout.\nYou keep your week and maxes.'
  const stays = 'Your plan stays the same.'
  if (choice === undefined) return { note: starts, action: null, saves: false }
  const category = categoryForPosition(sport, choice, saved.sportCategoryId)
  const note = category === saved.categoryId ? stays : starts
  if (choice === saved.position) {
    return choice === null
      ? { note: stays, action: 'Keep my plan', saves: false }
      : { note: starts, action: null, saves: false }
  }
  return { note, action: note === stays ? 'Save' : 'Switch my plan', saves: true }
}
