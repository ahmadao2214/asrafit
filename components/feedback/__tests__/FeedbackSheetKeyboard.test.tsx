import React from 'react'
import { Dimensions, Keyboard, Platform, StyleSheet, type ViewStyle } from 'react-native'
import { act, fireEvent, render, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'

let mockInsets = { top: 0, bottom: 34, left: 0, right: 0 }

jest.mock('convex/react', () => ({ useMutation: () => jest.fn() }))
jest.mock('../../../convex/_generated/api', () => ({ api: { feedback: {} } }))
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => mockInsets }))
jest.mock('@tamagui/toast', () => ({ useToastController: () => ({ show: jest.fn() }) }))
jest.mock('../../../lib/haptics', () => ({ selectionFeedback: jest.fn() }))
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

import { BugReportSheet } from '../BugReportSheet'
import { FeatureRequestSheet } from '../FeatureRequestSheet'
import { RatingFeedbackSheet } from '../RatingFeedbackSheet'

// Sheet mount + Tamagui animations take ~5s on a cold CI runner.
jest.setTimeout(20000)

const common = { open: true, onOpenChange: jest.fn(), scheme: 'chalkboard' } as const

const SHEETS = {
  Bug: {
    id: 'bug-report-sheet',
    field: 'bug-details-input',
    send: 'bug-submit-button',
    snap: 92,
    sheet: <BugReportSheet {...common} source="profile" screenRoute="profile" />,
  },
  Idea: {
    id: 'feature-request-sheet',
    field: 'feature-details-input',
    send: 'feature-submit-button',
    snap: 92,
    sheet: <FeatureRequestSheet {...common} screenRoute="profile" />,
  },
  Rating: {
    id: 'rating-feedback-sheet',
    field: 'rating-note-input',
    send: 'rating-submit-button',
    snap: 88,
    sheet: <RatingFeedbackSheet {...common} trigger="post_workout_prompt" screenRoute="today" />,
  },
} as const

type Name = keyof typeof SHEETS
type Node = ReturnType<ReturnType<typeof render>['getByTestId']>

const styleOf = (node: Node) =>
  (StyleSheet.flatten(node.props.style) ?? {}) as ViewStyle & { lineHeight?: number }
const num = (value: unknown) => (typeof value === 'number' ? value : 0)
/** The views under a node. Skips component wrappers, which repeat their view's style. */
const hostChildren = (node: Node): Node[] =>
  node.children
    .filter((child): child is Node => typeof child !== 'string')
    .flatMap((child) => (typeof child.type === 'string' ? [child] : hostChildren(child)))

/** Space a node takes in a column, from its rendered styles. Jest has no layout engine. */
function outerHeight(node: Node): number {
  const s = styleOf(node)
  const kids = hostChildren(node).map(outerHeight)
  const row = s.flexDirection === 'row'
  const inner = row ? Math.max(0, ...kids) : kids.reduce((sum, h) => sum + h, 0)
  const padding = num(s.paddingTop ?? s.paddingVertical) + num(s.paddingBottom ?? s.paddingVertical)
  const height =
    typeof s.height === 'number'
      ? s.height
      : Math.max(num(s.minHeight), num(s.lineHeight), inner + padding)
  return height + num(s.marginTop) + num(s.marginBottom)
}

describe('feedback sheets with the Android keyboard open', () => {
  const originalWindow = Dimensions.get('window')
  const screen = Dimensions.get('screen')
  let listeners: Record<string, Array<(event?: unknown) => void>>

  beforeEach(() => {
    listeners = {}
    mockInsets = { top: 0, bottom: 34, left: 0, right: 0 }
    jest.replaceProperty(Platform, 'OS', 'android')
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((
      name: string,
      cb: (event?: unknown) => void
    ) => {
      ;(listeners[name] ??= []).push(cb)
      return { remove: () => {} }
    }) as never)
  })

  afterEach(() => {
    jest.restoreAllMocks()
    act(() => Dimensions.set({ window: originalWindow, screen }))
  })

  const emit = (name: string, event?: unknown) =>
    act(() => (listeners[name] ?? []).forEach((cb) => cb(event)))

  function openWithKeyboard(name: Name, pane: number, keyboard: number, portal = pane) {
    act(() => Dimensions.set({ window: { ...originalWindow, height: pane }, screen }))
    const view = render(<TamaguiProvider config={config}>{SHEETS[name].sheet}</TamaguiProvider>)
    const { id } = SHEETS[name]
    const layout = (height: number) =>
      fireEvent(view.getByTestId(`${id}-sheet-overlay`), 'layout', {
        nativeEvent: { layout: { height } },
      })
    layout(pane)
    emit('keyboardDidShow', { endCoordinates: { height: keyboard } })
    layout(portal)

    /** The nearest style around the dialog that matches: Tamagui sizes and pads the sheet there. */
    const around = (matches: (style: ViewStyle) => boolean) => {
      let node: Node | null = view.getByTestId(`${id}-sheet-dialog`)
      while (node && !matches(styleOf(node))) node = node.parent
      if (!node) throw new Error('No matching style around the sheet dialog')
      return styleOf(node)
    }
    /** The live snap point: Tamagui gives the sheet it as a percent minHeight. */
    const snap = () =>
      parseFloat(String(around((style) => typeof style.minHeight === 'string').minHeight))
    /** What is left for the scroll area under the fixed header and above the keyboard. */
    const viewport = () => {
      const frame = around((style) => num(style.borderTopWidth) > 0)
      const fixed = hostChildren(view.getByTestId(`${id}-sheet-dialog`))
        .filter((child) => child.props.testID !== `${id}-sheet-scroll`)
        .reduce((sum, child) => sum + outerHeight(child), 0)
      return (
        (portal * snap()) / 100 -
        num(frame.borderTopWidth) -
        num(frame.paddingTop) -
        fixed -
        num(styleOf(view.getByTestId(`${id}-sheet-scroll`)).marginBottom)
      )
    }
    return { ...view, layout, snap, viewport }
  }

  // 390 is the lower half of a common 800 dp phone. 266 + the 34 bar = a 300 dp overlap.
  it.each<[Name, number]>([
    ['Bug', 450],
    ['Idea', 450],
    ['Rating', 450],
    ['Bug', 390],
    ['Idea', 390],
    ['Rating', 390],
  ])('%s leaves room for the whole Send button in a %i dp pane', (name, pane) => {
    const { getByTestId, viewport } = openWithKeyboard(name, pane, 266)
    const send = outerHeight(getByTestId(SHEETS[name].send))
    expect(send).toBe(48)
    expect(viewport()).toBeGreaterThanOrEqual(send)
  })

  it.each<Name>(['Bug', 'Idea', 'Rating'])(
    '%s fits Send in a 390 dp pane with three-button navigation and a 284 dp keyboard',
    (name) => {
      mockInsets = { top: 0, bottom: 48, left: 0, right: 0 }
      const { getByTestId, viewport } = openWithKeyboard(name, 390, 284)
      // Scrolled to the end, the padding under Send must not push it out of view.
      const content = styleOf(getByTestId(`${SHEETS[name].id}-sheet-content`))
      expect(viewport() - num(content.paddingBottom)).toBeGreaterThanOrEqual(48)
    }
  )

  it.each<Name>(['Bug', 'Idea', 'Rating'])(
    '%s leaves room for Send when Android shrinks the portal instead',
    (name) => {
      const { viewport } = openWithKeyboard(name, 450, 266, 150)
      expect(viewport()).toBeGreaterThanOrEqual(48)
    }
  )

  it.each<Name>(['Bug', 'Idea', 'Rating'])(
    '%s keeps its snap point and fixed header where there is room',
    (name) => {
      const { getByTestId, snap } = openWithKeyboard(name, 800, 266)
      const { id } = SHEETS[name]
      expect(snap()).toBe(SHEETS[name].snap)
      expect(within(getByTestId(`${id}-sheet-scroll`)).queryByTestId(`${id}-close`)).toBeNull()
    }
  )

  it.each<[Name, number, number]>([
    ['Bug', 400, 400],
    ['Rating', 400, 400],
    ['Bug', 450, 150],
    ['Idea', 450, 150],
    ['Rating', 450, 150],
  ])('%s stays below the status bar in a %i dp pane with a %i dp portal', (name, pane, portal) => {
    mockInsets = { top: 24, bottom: 34, left: 0, right: 0 }
    const { snap, viewport } = openWithKeyboard(name, pane, pane === portal ? 200 : 266, portal)
    expect(portal * (1 - snap() / 100)).toBeCloseTo(24)
    expect(viewport()).toBeGreaterThanOrEqual(48)
  })

  // Android resizes the portal in steps, before or after it reports the keyboard.
  it.each([
    [570, 'show first', 1],
    [570, 'resize first', 1],
    [590, 'show first', 0],
    [590, 'resize first', 0],
  ] as const)(
    'moves the header at most once each way in a %i dp pane (%s)',
    (pane, order, switches) => {
      mockInsets = { top: 24, bottom: 48, left: 0, right: 0 }
      const { getByTestId, layout } = openWithKeyboard('Bug', pane, 252)
      emit('keyboardDidHide')
      const scrolls = () =>
        within(getByTestId('bug-report-sheet-sheet-scroll')).queryByTestId(
          'bug-report-sheet-close'
        ) !== null
      const seen = [scrolls()]
      const step = (run: () => void) => {
        run()
        seen.push(scrolls())
      }
      const count = () => seen.filter((value, i) => i > 0 && value !== seen[i - 1]).length
      const show = () => step(() => emit('keyboardDidShow', { endCoordinates: { height: 252 } }))
      const hide = () => step(() => emit('keyboardDidHide'))
      const sizes = [0, 100, 200, 300].map((by) => pane - by)

      if (order === 'show first') show()
      sizes.forEach((height) => step(() => layout(height)))
      if (order === 'resize first') show()
      expect(count()).toBe(switches)

      if (order === 'resize first') hide()
      sizes.reverse().forEach((height) => step(() => layout(height)))
      if (order === 'show first') hide()
      expect(count()).toBe(switches * 2)
      expect(scrolls()).toBe(false)
    }
  )

  // Measured in Expo Go 58 on Android 16: the safe area grows by the keyboard just
  // after keyboardDidShow, and the window height leaves out the system bars while the
  // portal does not. In a split, Android slides the pane up, so the navigation bar
  // leaves the window and the new inset is only the part Gboard still covers.
  it.each([
    ['full screen', 814.48, 914.29, 288.38, 336.38],
    ['an even split', 452.19, 452.19, 20.19, 20.19],
    ['an uneven split', 630, 630, 146, 146],
  ])(
    'counts the keyboard once when the safe area includes it (%s)',
    (_name, pane, portal, keyboard, inset) => {
      const setInset = (bottom: number) => (mockInsets = { top: 0, bottom, left: 0, right: 0 })
      setInset(48)
      const { getByTestId, layout } = openWithKeyboard('Rating', pane, 0, portal)
      const scroll = () => getByTestId('rating-feedback-sheet-sheet-scroll')
      // The second round starts from what the first one left behind.
      for (const round of [1, 2]) {
        // Each new height re-renders the sheet, so it reads the new inset.
        emit('keyboardDidHide')
        layout(portal + round)
        setInset(48)
        layout(portal)
        emit('keyboardDidShow', { endCoordinates: { height: keyboard } })
        setInset(inset)
        layout(portal + round)
        layout(portal)
        expect(num(styleOf(scroll()).marginBottom)).toBeCloseTo(inset + 12)
        expect(within(scroll()).queryByTestId('rating-feedback-sheet-close')).toBeNull()
      }
    }
  )

  it('adds a short keyboard toolbar to a navigation bar that is taller than it', () => {
    mockInsets = { top: 24, bottom: 48, left: 0, right: 0 }
    const { getByTestId } = openWithKeyboard('Idea', 900, 40)
    const scroll = getByTestId('feature-request-sheet-sheet-scroll')
    expect(num(styleOf(scroll).marginBottom)).toBe(100)
  })

  it('keeps the field mounted and Close in place as the keyboard opens and hides', () => {
    const { getByTestId } = openWithKeyboard('Bug', 450, 266)
    const scroll = () => within(getByTestId('bug-report-sheet-sheet-scroll'))
    const field = getByTestId('bug-details-input')
    expect(scroll().getByTestId('bug-report-sheet-close')).toBeTruthy()
    emit('keyboardDidHide')
    // A remount would drop the uncontrolled Android draft and the keyboard focus.
    expect(getByTestId('bug-details-input')).toBe(field)
    expect(scroll().queryByTestId('bug-report-sheet-close')).toBeNull()
    expect(getByTestId('bug-report-sheet-close')).toBeTruthy()
  })
})
