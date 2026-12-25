import { wrappedTab } from '../focusTrap'

/** Stand-ins for a sheet's elements, in document order: the dialog holds the rest. */
const order = ['page', 'dialog', 'title', 'back', 'field', 'continue'] as const
type Name = (typeof order)[number]
const elements = Object.fromEntries(
  order.map((name, at) => [
    name,
    {
      name,
      DOCUMENT_POSITION_PRECEDING: 2,
      compareDocumentPosition: (other: { name: Name }) => (order.indexOf(other.name) < at ? 2 : 4),
      contains: (other: { name: Name }) => order.indexOf(other.name) >= at,
    },
  ])
) as unknown as Record<Name, HTMLElement>

const tab = (
  active: Name | null,
  backward: boolean,
  stops: Name[] = ['back', 'field', 'continue']
) => {
  const to = wrappedTab(
    elements.dialog,
    stops.map((name) => elements[name]),
    active && elements[active],
    backward
  )
  return to && (to as unknown as { name: Name }).name
}

describe('Tab in an open dialog', () => {
  it.each([
    // A new step moves focus to its title, which Tab itself skips.
    ['title', 'continue'],
    ['dialog', 'continue'],
    ['back', 'continue'],
    ['field', null],
    ['page', 'continue'],
    [null, 'continue'],
  ] as const)('Shift+Tab from %s goes to %s', (from, to) => {
    expect(tab(from, true)).toBe(to)
  })

  it.each([
    ['title', null],
    ['back', null],
    ['continue', 'back'],
    ['page', 'back'],
  ] as const)('Tab from %s goes to %s', (from, to) => {
    expect(tab(from, false)).toBe(to)
  })

  it('stays on a dialog with nothing to stop at', () => {
    expect([tab('title', true, []), tab('title', false, [])]).toEqual(['dialog', 'dialog'])
  })
})
