/**
 * Where Tab goes when the browser's own move would leave the open dialog. `null`: let it move.
 *
 * Focus can be on something Tab never stops at, before the first control: the dialog itself, or
 * a title that a new step moved focus to. Backward from there is out of the dialog too.
 */
export function wrappedTab(
  dialog: HTMLElement,
  focusables: readonly HTMLElement[],
  active: HTMLElement | null,
  backward: boolean
): HTMLElement | null {
  if (focusables.length === 0) return dialog
  const first = focusables[0]
  const last = focusables[focusables.length - 1]
  if (!active || !dialog.contains(active)) return backward ? last : first
  if (!backward) return active === last ? first : null
  const isBeforeFirst =
    (first.compareDocumentPosition(active) & first.DOCUMENT_POSITION_PRECEDING) !== 0
  return active === first || isBeforeFirst ? last : null
}
