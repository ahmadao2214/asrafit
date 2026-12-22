import React from 'react'
import {
  Dimensions,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  type ViewStyle,
} from 'react-native'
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

const SCREEN = 1000
/**
 * What React Native reports: `height` leaves out the navigation bar, and `screenY` is the
 * keyboard's top edge on the screen. The pane ends at the screen's bottom edge, unless
 * Android lifted it.
 */
const shown = (height: number, bar: number, lifted = 0) => ({
  endCoordinates: { height, screenY: SCREEN - lifted - height - bar, screenX: 0, width: 400 },
})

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

  const resize = (height: number) =>
    act(() =>
      Dimensions.set({
        window: { ...originalWindow, height },
        screen: { ...screen, height: SCREEN },
      })
    )

  const emit = (name: string, event?: unknown) =>
    act(() => (listeners[name] ?? []).forEach((cb) => cb(event)))

  function openWithKeyboard(name: Name, pane: number, keyboard: number, portal = pane) {
    resize(pane)
    const bar = mockInsets.bottom
    const view = render(<TamaguiProvider config={config}>{SHEETS[name].sheet}</TamaguiProvider>)
    const { id } = SHEETS[name]
    const layout = (height: number) =>
      fireEvent(view.getByTestId(`${id}-sheet-overlay`), 'layout', {
        nativeEvent: { layout: { height } },
      })
    layout(pane)
    emit('keyboardDidShow', shown(keyboard, bar))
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
    /**
     * Where Send can be, against the keyboard's real top edge. `keyboardTop` comes from the
     * keyboard and the bar the test chose, never from the margin the sheet applied.
     */
    const expectSendReachable = (keyboardTop = pane - keyboard - bar) => {
      const frame = around((style) => num(style.borderTopWidth) > 0)
      const fixed = hostChildren(view.getByTestId(`${id}-sheet-dialog`))
        .filter((child) => child.props.testID !== `${id}-sheet-scroll`)
        .reduce((sum, child) => sum + outerHeight(child), 0)
      const scrollTop =
        portal * (1 - snap() / 100) + num(frame.borderTopWidth) + num(frame.paddingTop) + fixed
      const scrollBottom =
        portal - num(styleOf(view.getByTestId(`${id}-sheet-scroll`)).marginBottom)
      // Scrolled to the end, Send sits on the padding below it.
      const send = outerHeight(view.getByTestId(SHEETS[name].send))
      const sendBottom =
        scrollBottom - num(styleOf(view.getByTestId(`${id}-sheet-content`)).paddingBottom)
      expect(send).toBe(48)
      expect(sendBottom).toBeLessThanOrEqual(keyboardTop + 0.01)
      expect(sendBottom - send).toBeGreaterThanOrEqual(scrollTop - 0.01)
    }
    const margin = () => num(styleOf(view.getByTestId(`${id}-sheet-scroll`)).marginBottom)
    /** The sheet reads a new safe area when it next renders. */
    const setInset = (bottom: number) => {
      mockInsets = { ...mockInsets, bottom }
      // A new element, or React skips the render.
      view.rerender(
        <TamaguiProvider config={config}>{React.cloneElement(SHEETS[name].sheet)}</TamaguiProvider>
      )
    }
    return { ...view, layout, snap, margin, setInset, expectSendReachable }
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
    openWithKeyboard(name, pane, 266).expectSendReachable()
  })

  it.each<Name>(['Bug', 'Idea', 'Rating'])(
    '%s fits Send in a 390 dp pane with three-button navigation and a 284 dp keyboard',
    (name) => {
      mockInsets = { top: 0, bottom: 48, left: 0, right: 0 }
      openWithKeyboard(name, 390, 284).expectSendReachable()
    }
  )

  it.each<Name>(['Bug', 'Idea', 'Rating'])(
    '%s leaves room for Send when Android shrinks the portal instead',
    (name) => {
      openWithKeyboard(name, 450, 266, 150).expectSendReachable()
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
    const { snap, expectSendReachable } = openWithKeyboard(
      name,
      pane,
      pane === portal ? 200 : 266,
      portal
    )
    expect(portal * (1 - snap() / 100)).toBeCloseTo(24)
    expectSendReachable()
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
      const show = () => step(() => emit('keyboardDidShow', shown(252, 48)))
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
    ['full screen', 814.48, 914.29, 288.38, 336.38, 0],
    ['an even split', 452.19, 452.19, 20.19, 20.19, 316.19],
    ['an uneven split', 630, 630, 146, 146, 190.38],
  ])(
    'counts the keyboard once when the safe area includes it (%s)',
    (_name, pane, portal, keyboard, inset, lifted) => {
      mockInsets = { top: 0, bottom: 48, left: 0, right: 0 }
      const { getByTestId, setInset, margin } = openWithKeyboard('Rating', pane, 0, portal)
      const scroll = () => getByTestId('rating-feedback-sheet-sheet-scroll')
      // The second round starts from what the first one left behind.
      for (const _round of [1, 2]) {
        emit('keyboardDidHide')
        setInset(48)
        emit('keyboardDidShow', shown(keyboard, inset - keyboard, lifted))
        setInset(inset)
        expect(margin()).toBeCloseTo(inset + 12)
        expect(within(scroll()).queryByTestId('rating-feedback-sheet-close')).toBeNull()
      }
    }
  )

  // Expo Go can grow the safe area on either side of keyboardDidShow. In a hurry it can
  // also reopen the keyboard before the safe area has shrunk back.
  describe.each([
    ['three-button navigation', 48],
    ['no navigation bar', 0],
  ])('when the safe area takes in the keyboard, with %s', (_bar, bar) => {
    it.each([
      ['before keyboardDidShow', true],
      ['after keyboardDidShow', false],
    ])('keeps Send in a 390 dp pane, growing %s', (_order, insetFirst) => {
      mockInsets = { top: 0, bottom: bar, left: 0, right: 0 }
      const { margin, setInset, expectSendReachable } = openWithKeyboard('Bug', 390, 284)
      const show = () => emit('keyboardDidShow', shown(284, bar))
      const grow = () => setInset(284 + bar)
      const check = () => {
        expect(margin()).toBe(284 + bar)
        expectSendReachable()
      }
      emit('keyboardDidHide')
      for (const step of insetFirst ? [grow, show] : [show, grow]) step()
      check()

      // Hide and reopen while the safe area still holds the keyboard.
      emit('keyboardDidHide')
      expect(margin()).toBe(0)
      show()
      check()
      // And once more after it settled.
      emit('keyboardDidHide')
      setInset(bar)
      for (const step of insetFirst ? [grow, show] : [show, grow]) step()
      check()
    })

    it.each<Name>(['Bug', 'Idea', 'Rating'])(
      '%s keeps Send when it mounts with the keyboard already up',
      (name) => {
        const { endCoordinates } = shown(284, bar)
        jest.spyOn(Keyboard, 'metrics').mockReturnValue(endCoordinates)
        for (const inset of [bar, 284 + bar]) {
          mockInsets = { top: 0, bottom: inset, left: 0, right: 0 }
          resize(390)
          const { getByTestId, unmount } = render(
            <TamaguiProvider config={config}>{SHEETS[name].sheet}</TamaguiProvider>
          )
          const scroll = getByTestId(`${SHEETS[name].id}-sheet-scroll`)
          expect(num(styleOf(scroll).marginBottom)).toBe(284 + bar)
          unmount()
        }
      }
    )
  })

  it('catches a keyboard that opened while the sheet was mounting', () => {
    const { endCoordinates } = shown(284, 48)
    mockInsets = { top: 0, bottom: 48, left: 0, right: 0 }
    jest.spyOn(Keyboard, 'metrics').mockReturnValueOnce(undefined).mockReturnValue(endCoordinates)
    resize(390)
    const { getByTestId } = render(
      <TamaguiProvider config={config}>{SHEETS.Bug.sheet}</TamaguiProvider>
    )
    expect(num(styleOf(getByTestId('bug-report-sheet-sheet-scroll')).marginBottom)).toBe(332)
  })

  it('never counts a keyboard twice over the whole pane, even with an old screen position', () => {
    mockInsets = { top: 0, bottom: 332, left: 0, right: 0 }
    const { margin } = openWithKeyboard('Bug', 390, 0)
    emit('keyboardDidShow', { endCoordinates: { ...shown(284, 0).endCoordinates, screenY: 0 } })
    expect(margin()).toBe(332)
  })

  // A hardware keyboard leaves only a toolbar, which can be shorter than the bar under it.
  it.each([40, 48])('adds a %i dp keyboard toolbar to a 48 dp navigation bar', (toolbar) => {
    mockInsets = { top: 24, bottom: 48, left: 0, right: 0 }
    expect(openWithKeyboard('Idea', 900, toolbar).margin()).toBe(48 + toolbar + 12)
  })

  it('adds the navigation bar to an open toolbar when the pane reaches the bottom', () => {
    mockInsets = { top: 24, bottom: 0, left: 0, right: 0 }
    const { layout, margin, setInset } = openWithKeyboard('Idea', 450, 40)
    expect(margin()).toBe(40 + 12)
    // The toolbar's height is unchanged, so React Native repeats no keyboard event.
    resize(900)
    layout(900)
    setInset(48)
    expect(margin()).toBe(100)
  })

  // The recorded miss: the header joins the scroll area as the keyboard opens, after
  // Android already scrolled to the field.
  describe('the edited line', () => {
    const FIELD = { y: 190, height: 128 }
    const ROOM = 58

    function editRating() {
      jest.useFakeTimers()
      const view = openWithKeyboard('Rating', 390, 284)
      emit('keyboardDidHide')
      const field = view.getByTestId('rating-note-input')
      jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({
        measureLayout: (_to: unknown, done: (...rect: number[]) => void) =>
          done(0, FIELD.y, 320, FIELD.height),
      } as never)
      const native = view.UNSAFE_getByType(ScrollView).instance
      native.getInnerViewRef = () => ({})
      const scrollTo = (native.scrollTo = jest.fn())
      const scroll = () => view.getByTestId('rating-feedback-sheet-sheet-scroll')
      const scrolledBy = (y: number) =>
        fireEvent(scroll(), 'scroll', { nativeEvent: { contentOffset: { y } } })
      const open = () => {
        emit('keyboardDidShow', shown(284, 48))
        fireEvent(scroll(), 'layout', { nativeEvent: { layout: { height: ROOM } } })
      }
      const wrap = (...lines: string[]) =>
        fireEvent(
          view.getByTestId('caret-line-probe', { includeHiddenElements: true }),
          'textLayout',
          { nativeEvent: { lines: lines.map((text, i) => ({ text, y: i * 24, height: 24 })) } }
        )
      const moveTo = (end: number) =>
        fireEvent(field, 'selectionChange', { nativeEvent: { selection: { start: end, end } } })
      /** Puts the caret on this line of a draft with one character a line, from 0. */
      const caretOnLine = (line: number) => {
        fireEvent(field, 'focus', { nativeEvent: {} })
        fireEvent.changeText(field, 'a\nb\nc\nd')
        wrap('a\n', 'b\n', 'c\n', 'd\u200B')
        moveTo(line * 2)
      }
      const settle = () => act(() => jest.advanceTimersByTime(500))
      return {
        ...view,
        field,
        scroll,
        scrollTo,
        scrolledBy,
        open,
        wrap,
        moveTo,
        caretOnLine,
        settle,
      }
    }

    beforeEach(() => {
      mockInsets = { top: 0, bottom: 48, left: 0, right: 0 }
    })
    afterEach(() => jest.useRealTimers())

    it.each([
      ['below the view', 100, 2],
      ['above the view', 300, 2],
      ['below the view, further down', 100, 3],
    ])('comes back above the keyboard when it is %s', (_where, offset, line) => {
      const { getByTestId, field, open, caretOnLine, scrolledBy, scrollTo, settle } = editRating()
      const lineBottom = 13 + (line + 1) * 24
      caretOnLine(line)
      scrolledBy(offset)
      open()
      expect(scrollTo).not.toHaveBeenCalled()
      settle()
      expect(scrollTo).toHaveBeenCalledTimes(1)
      const { y } = scrollTo.mock.calls[0][0]
      expect(FIELD.y + lineBottom).toBeLessThanOrEqual(y + ROOM)
      expect(FIELD.y + lineBottom - 24).toBeGreaterThanOrEqual(y)
      // Same input: a remount would drop the draft.
      expect(getByTestId('rating-note-input')).toBe(field)
    })

    it('is left alone when it is already in view', () => {
      const { open, caretOnLine, scrolledBy, scrollTo, settle } = editRating()
      caretOnLine(0)
      scrolledBy(190)
      open()
      settle()
      expect(scrollTo).not.toHaveBeenCalled()
    })

    it('does not pull the athlete back once they start to scroll', () => {
      const { open, caretOnLine, scroll, scrollTo, settle } = editRating()
      caretOnLine(0)
      open()
      fireEvent(scroll(), 'scrollBeginDrag', { nativeEvent: {} })
      settle()
      expect(scrollTo).not.toHaveBeenCalled()
    })

    it('does not pull them back when the layout changes during that scroll', () => {
      const { open, caretOnLine, scroll, scrollTo, settle } = editRating()
      caretOnLine(3)
      open()
      fireEvent(scroll(), 'scrollBeginDrag', { nativeEvent: {} })
      fireEvent(scroll(), 'layout', { nativeEvent: { layout: { height: ROOM - 4 } } })
      settle()
      expect(scrollTo).not.toHaveBeenCalled()
      // The next time the keyboard opens, the edited line comes back as usual.
      emit('keyboardDidHide')
      open()
      settle()
      expect(scrollTo).toHaveBeenCalledTimes(1)
    })

    it('brings the edited line back after a scroll once they move to another field', () => {
      const { open, caretOnLine, scroll, scrollTo, settle } = editRating()
      caretOnLine(3)
      open()
      fireEvent(scroll(), 'scrollBeginDrag', { nativeEvent: {} })
      // On Android the new field's focus event bubbles up to the scroll area.
      fireEvent(scroll(), 'focus', { nativeEvent: {} })
      fireEvent(scroll(), 'layout', { nativeEvent: { layout: { height: ROOM - 4 } } })
      settle()
      expect(scrollTo).toHaveBeenCalledTimes(1)
      const { y } = scrollTo.mock.calls[0][0]
      expect(FIELD.y + 13 + 4 * 24).toBeLessThanOrEqual(y + ROOM - 4)
    })

    it('lets taps through the hidden copy of the draft to the field', () => {
      const { getByTestId, caretOnLine, open } = editRating()
      caretOnLine(3)
      open()
      const probe = getByTestId('caret-line-probe', { includeHiddenElements: true })
      // Android drops pointerEvents on text, so a view around it has to carry it.
      const blocksTaps = (node: typeof probe | null): boolean =>
        !node ||
        (!(String(node.type) === 'View' && node.props.pointerEvents === 'none') &&
          blocksTaps(node.parent))
      expect(blocksTaps(probe)).toBe(false)
    })

    // Text without spaces wraps in the middle: a long link, or Chinese.
    it.each([
      ['a link', 'https://exam', 'ple.com/a/lo', 'ng/path/to/a', '/page\u200B'],
      [
        'Chinese',
        '休息计时器在十秒时停',
        '止了然后重新开始计时',
        '所以我不得不自己数完',
        '最后一组\u200B',
      ],
    ])('finds the caret near the start of %s that wraps without spaces', (_name, ...lines) => {
      const { field, open, wrap, moveTo, scrolledBy, scrollTo, settle } = editRating()
      fireEvent(field, 'focus', { nativeEvent: {} })
      fireEvent.changeText(field, lines.join('').replace('\u200B', ''))
      wrap(...lines)
      moveTo(3)
      scrolledBy(300)
      open()
      settle()
      expect(scrollTo).toHaveBeenCalledTimes(1)
      const { y } = scrollTo.mock.calls[0][0]
      const top = FIELD.y + 13
      expect(top).toBeGreaterThanOrEqual(y)
      expect(top + 24).toBeLessThanOrEqual(y + ROOM)
    })

    it('puts a caret at a wrap on the line it is drawn on, and the end on the last line', () => {
      const { field, open, wrap, moveTo, scrollTo, settle } = editRating()
      fireEvent(field, 'focus', { nativeEvent: {} })
      fireEvent.changeText(field, 'aaaabbbbcccc')
      wrap('aaaa', 'bbbb', 'cccc\u200B')
      const shownAt = (caret: number) => {
        scrollTo.mockClear()
        moveTo(caret)
        emit('keyboardDidHide')
        open()
        settle()
        return scrollTo.mock.calls[0]?.[0].y
      }
      const [atWrap, nextLine, atEnd] = [shownAt(4), shownAt(5), shownAt(12)]
      expect(atWrap).toBe(nextLine)
      expect(atEnd).toBe(atWrap + 24)
    })
  })

  it.each([
    ['Bug', 'bug-details-input'],
    ['Idea', 'feature-details-input'],
    ['Rating', 'rating-note-input'],
  ] as const)(
    'lets the %s draft grow, so its field never scrolls inside the sheet',
    (name, testID) => {
      // A capped field scrolls its own text: it keeps the drag that should reach Send,
      // and its lines are no longer where the caret probe finds them.
      const field = openWithKeyboard(name, 390, 284).getByTestId(testID)
      expect(field.props.multiline).toBe(true)
      expect(field.props.numberOfLines).toBeUndefined()
      expect(field.props.style.maxHeight).toBeUndefined()
      expect(field.props.style.height).toBeUndefined()
      expect(field.props.style.minHeight).toBe(104)
    }
  )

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
