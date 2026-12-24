import React, { useState } from 'react'
import {
  AccessibilityInfo,
  Dimensions,
  ScrollView,
  StyleSheet,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { MUTED_ALPHA, phaseMarker, sportTheme, type Scheme } from '../../../../lib/sportTokens'
import { TextScalePreview } from '../../../system'
import { ProgramMonthScreen } from '../ProgramMonthScreen'
import { edgePull, ProgramWeekScheduleScreen } from '../ProgramWeekScheduleScreen'
import { swipeStep } from '../useWeekSwipe'
import {
  applyScheduleMove,
  monthScheduleFrom,
  WEEK_SAVING,
  weekScheduleFrom,
  type ScheduleMoveState,
} from '../../../../lib/trainingScreens'
import {
  MONTH,
  MONTH_CALENDAR,
  PICKED_WEDNESDAY,
  WEEK_SCHEDULE,
  WEEK_SCHEDULE_HELD_SWAP,
  WEEK_SCHEDULE_IN_PROGRESS,
  WEDNESDAY,
} from './fixtures/todayProgram'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

const mockReduced = { value: false as boolean | null }
jest.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced.value,
}))

/** At the phone's default text size, so the month's rows are where `middle` says. */
const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>
    <TextScalePreview scale={1}>{children}</TextScalePreview>
  </TamaguiProvider>
)

function flatStyle(node: { props: { style?: unknown } }): ViewStyle & TextStyle {
  return (StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {}) as ViewStyle &
    TextStyle
}

function screenText(rendered: ReturnType<typeof render>): string {
  return JSON.stringify(rendered.toJSON())
}

/** A one-finger touch at (x, y), at time t, for a view's responder handlers. */
function fingerAt(x: number, y: number, t: number) {
  return {
    nativeEvent: {
      pageX: x,
      pageY: y,
      locationX: x,
      locationY: y,
      timestamp: t,
      touches: [{ pageX: x, pageY: y }],
      changedTouches: [{ pageX: x, pageY: y }],
    },
    touchHistory: {
      numberActiveTouches: 1,
      indexOfSingleActiveTouch: 0,
      mostRecentTimeStamp: t,
      touchBank: [
        {
          touchActive: true,
          startPageX: x,
          startPageY: y,
          startTimeStamp: t,
          currentPageX: x,
          currentPageY: y,
          currentTimeStamp: t,
          previousPageX: x,
          previousPageY: y,
          previousTimeStamp: t,
        },
      ],
    },
  }
}

function expectNoForbiddenCopy(rendered: ReturnType<typeof render>) {
  const text = screenText(rendered)
  expect(text).not.toMatch(/\b1[23]\s*weeks\b/i)
  expect(text).not.toMatch(/\$35\b/)
  expect(text).not.toMatch(/\b[GS]PP\b/)
  expect(text).not.toMatch(/\bSSP\b/)
  expect(text).not.toMatch(/#2563EB/i)
}

function expectNeutralButton(
  node: { props: { style?: unknown } },
  scheme: Scheme,
  sport = 'basketball'
) {
  const theme = sportTheme(sport as 'basketball', scheme)
  const style = flatStyle(node)
  expect(style.backgroundColor).toBe(theme.button.hex)
  expect(style.backgroundColor).not.toBe(theme.marker.hex)
  expect(style.height).toBe(48)
  expect(style.borderRadius).toBe(14)
}

const SCHEMES: readonly Scheme[] = ['chalkboard', 'whiteboard']

beforeEach(() => {
  mockReduced.value = false
})

// React Native's Jest setup already mocks sendAccessibilityEvent. Restoring a
// spy on it keeps its calls, so another test's move would count as this one's.
beforeEach(() => jest.clearAllMocks())

describe('ProgramWeekScheduleScreen', () => {
  it('lists Nov 22–28 with today lifted, a grip on each workout that can move, and Done in words', () => {
    const theme = sportTheme('basketball', 'chalkboard')
    const onPickUp = jest.fn()
    const onChangeView = jest.fn()
    const rendered = render(
      <ProgramWeekScheduleScreen
        sport="basketball"
        scheme="chalkboard"
        {...WEEK_SCHEDULE}
        onPickUp={onPickUp}
        onMoveTo={jest.fn()}
        onChangeView={onChangeView}
      />,
      { wrapper: AllTheProviders }
    )

    expect(flatStyle(rendered.getByTestId('program-week')).backgroundColor).toBe(
      theme.instrumentBackground.hex
    )
    expect(rendered.getByText('Nov 22 – 28')).toBeTruthy()
    expect(rendered.getByText('Build · Week 4 of 4')).toBeTruthy()
    // The grip and Move say it: no line repeats them, and nothing is docked
    expect(screenText(rendered)).not.toMatch(/tap Move|Drag a workout/)
    expect(rendered.queryByTestId('program-week-footer')).toBeNull()
    expect(rendered.getAllByText('Rest')).toHaveLength(2)
    expect(screenText(rendered)).not.toMatch(/drop/i)
    // A grip on the workouts that can move; none on the done ones
    expect(rendered.queryByTestId('program-week-day-23-grip')).toBeNull()
    expect(
      rendered.getByTestId('program-week-day-25-grip', {
        includeHiddenElements: true,
      })
    ).toBeTruthy()
    expect(
      rendered.getByTestId('program-week-day-28-grip', {
        includeHiddenElements: true,
      })
    ).toBeTruthy()
    for (const date of [22, 23, 24, 25, 26, 27, 28]) {
      expect(rendered.getByTestId(`program-week-day-${date}`)).toBeTruthy()
    }
    expect(rendered.getByTestId('program-week-day-23-done')).toHaveTextContent('Done')
    expect(rendered.getByTestId('program-week-day-24-done')).toHaveTextContent('Done')
    expect(flatStyle(rendered.getByTestId('program-week-day-25-today')).color).toBe(
      theme.marker.hex
    )

    fireEvent.press(rendered.getByTestId('program-week-day-25-move'))
    expect(onPickUp).toHaveBeenCalledWith(expect.objectContaining({ date: 25, status: 'today' }))
    fireEvent.press(rendered.getByTestId('program-week-view-month'))
    expect(onChangeView).toHaveBeenCalledWith('month')
    expect(rendered.getByTestId('program-week-view-week').props.accessibilityState).toMatchObject({
      selected: true,
    })
    expectNoForbiddenCopy(rendered)
  })
})

/** A touch the PanResponder reads: one finger at `y`, having been at `prevY`. */
let touchClock = 1
function touchAt(y: number, prevY = y, startY = y) {
  touchClock += 1
  return {
    nativeEvent: {
      touches: [{ pageY: y }],
      changedTouches: [{ pageY: y }],
      pageY: y,
      locationY: y,
    },
    touchHistory: {
      numberActiveTouches: 1,
      indexOfSingleActiveTouch: 0,
      mostRecentTimeStamp: touchClock,
      touchBank: [
        {
          touchActive: true,
          startPageX: 0,
          startPageY: startY,
          startTimeStamp: 0,
          currentPageX: 0,
          currentPageY: y,
          currentTimeStamp: touchClock,
          previousPageX: 0,
          previousPageY: prevY,
          previousTimeStamp: touchClock - 1,
        },
      ],
    },
  }
}

/** The rows' places, as the list lays them out: sessions 64 tall, rest days 44, 8 apart. */
function layOutWeek(rendered: ReturnType<typeof render>, heights: Record<number, number> = {}) {
  let y = 0
  for (const day of WEEK_SCHEDULE.days) {
    const height = heights[day.date] ?? (day.kind === 'session' ? 64 : 44)
    fireEvent(rendered.getByTestId(`program-week-day-${day.date}`), 'layout', {
      nativeEvent: { layout: { x: 0, y, width: 340, height } },
    })
    y += height + 8
  }
}

/** Picks Wednesday up by its grip and drags it `dy` down, then lets go. */
function dragWednesday(rendered: ReturnType<typeof render>, dy: number) {
  const grip = rendered.getByTestId('program-week-day-25-grip', {
    includeHiddenElements: true,
  })
  act(() => {
    grip.props.onResponderGrant(touchAt(300))
  })
  act(() => {
    grip.props.onResponderMove(touchAt(300 + dy / 2, 300, 300))
  })
  act(() => {
    grip.props.onResponderMove(touchAt(300 + dy, 300 + dy / 2, 300))
  })
  return {
    release: () =>
      act(() => {
        grip.props.onResponderRelease(touchAt(300 + dy, 300 + dy, 300))
      }),
  }
}

describe('ProgramWeekScheduleScreen: moving and swapping', () => {
  const wrap = { wrapper: AllTheProviders }

  it('shows every place the picked-up workout can go, in words that say what happens', () => {
    const onMoveTo = jest.fn()
    const onCancelMove = jest.fn()
    const rendered = render(
      <ProgramWeekScheduleScreen
        {...WEEK_SCHEDULE}
        move={PICKED_WEDNESDAY}
        onMoveTo={onMoveTo}
        onCancelMove={onCancelMove}
      />,
      wrap
    )
    expect(rendered.getByText('Pick a day for Lower Body Foundation')).toBeTruthy()
    expect(rendered.getByTestId('program-week-day-26-target-label')).toHaveTextContent(
      'Move to Thu, Nov 26'
    )
    expect(rendered.getByTestId('program-week-day-27-target-label')).toHaveTextContent(
      'Swap with Upper Push/Pull'
    )
    expect(rendered.getByTestId('program-week-day-28-target-label')).toHaveTextContent(
      'Swap with Power & Conditioning'
    )
    // Done days and the day that has passed are not places it can go
    expect(rendered.queryByTestId('program-week-day-23-target')).toBeNull()
    expect(rendered.queryByTestId('program-week-day-22-target')).toBeNull()
    expect(screenText(rendered)).not.toMatch(/drop/i)
    // Spoken: a swap says its day too
    expect(rendered.getByLabelText('Swap with Power & Conditioning, Sat, Nov 28')).toBeTruthy()

    fireEvent.press(rendered.getByTestId('program-week-day-28-target'))
    expect(onMoveTo).toHaveBeenCalledWith(
      expect.objectContaining({
        key: '2026-11-25',
        name: 'Lower Body Foundation',
      }),
      expect.objectContaining({ dateISO: '2026-11-28', kind: 'swap' })
    )
    fireEvent.press(rendered.getByTestId('program-week-day-26-target'))
    expect(onMoveTo).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: '2026-11-25' }),
      expect.objectContaining({ dateISO: '2026-11-26', kind: 'move' })
    )
    fireEvent.press(rendered.getByTestId('program-week-cancel-move'))
    expect(onCancelMove).toHaveBeenCalledTimes(1)
  })

  it('swaps when a workout is dragged onto another, and moves when dragged onto a free day', () => {
    const onMoveTo = jest.fn()
    const onNotice = jest.fn()
    const rendered = render(
      <ProgramWeekScheduleScreen {...WEEK_SCHEDULE} onMoveTo={onMoveTo} onNotice={onNotice} />,
      wrap
    )
    layOutWeek(rendered)
    // Wednesday (y 196) onto Saturday (y 392)
    const swap = dragWednesday(rendered, 196)
    // While held: every target shows itself, the one under it says what will happen
    expect(rendered.getByTestId('program-week-day-26-target-label')).toHaveTextContent(
      'Move to Thu, Nov 26'
    )
    expect(rendered.getByTestId('program-week-day-28-target-label')).toHaveTextContent(
      'Swap with Power & Conditioning'
    )
    expect(
      rendered.getByTestId('program-week-day-25-origin', {
        includeHiddenElements: true,
      })
    ).toBeTruthy()
    swap.release()
    expect(onMoveTo).toHaveBeenCalledWith(
      expect.objectContaining({ key: '2026-11-25' }),
      expect.objectContaining({ key: '2026-11-28' })
    )
    // Let go, the targets are gone
    expect(rendered.queryByTestId('program-week-day-28-target')).toBeNull()

    dragWednesday(rendered, 62).release()
    expect(onMoveTo).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: '2026-11-25' }),
      expect.objectContaining({ key: '2026-11-26' })
    )
    expect(onNotice).not.toHaveBeenCalledWith(expect.any(String))
  })

  it('springs back and says why when it is let go on a day that can’t take it', () => {
    const onMoveTo = jest.fn()
    const onNotice = jest.fn()
    const rendered = render(
      <ProgramWeekScheduleScreen {...WEEK_SCHEDULE} onMoveTo={onMoveTo} onNotice={onNotice} />,
      wrap
    )
    layOutWeek(rendered)
    // Up onto Tuesday, which is done: the held card says so before it is let go
    const held = dragWednesday(rendered, -72)
    expect(rendered.getByTestId('program-week-day-25-lift-note')).toHaveTextContent(
      'Upper Push/Pull is done, so it stays on its day.'
    )
    held.release()
    expect(onMoveTo).not.toHaveBeenCalled()
    expect(onNotice).toHaveBeenLastCalledWith('Upper Push/Pull is done, so it stays on its day.')
    // Back on its own row: it just goes back, no notice
    onNotice.mockClear()
    dragWednesday(rendered, 4).release()
    expect(onMoveTo).not.toHaveBeenCalled()
    expect(onNotice).not.toHaveBeenCalledWith(expect.any(String))
  })

  it('draws a held drag still for the workbench: lifted, over a swap target in the marker', () => {
    const theme = sportTheme('basketball', 'chalkboard')
    const rendered = render(
      <ProgramWeekScheduleScreen
        sport="basketball"
        scheme="chalkboard"
        {...WEEK_SCHEDULE}
        heldDrag={WEEK_SCHEDULE_HELD_SWAP}
        onMoveTo={jest.fn()}
      />,
      wrap
    )
    const over = flatStyle(rendered.getByTestId('program-week-day-28-target-box'))
    expect(over.borderTopColor).toBe(theme.marker.hex)
    expect(over.borderTopWidth).toBe(2)
    expect(over.borderStyle).toBe('solid')
    const idle = flatStyle(rendered.getByTestId('program-week-day-26-target-box'))
    expect(idle.borderStyle).toBe('dashed')
    // The held card covers the target, so it says what letting go does itself
    expect(rendered.getByTestId('program-week-day-25-lift-note')).toHaveTextContent(
      'Swap with Power & Conditioning'
    )
    expect(rendered.queryByTestId('program-week-day-25-move')).toBeNull()
    expect(rendered.getByTestId('program-week-day-28-target-label')).toHaveTextContent(
      'Swap with Power & Conditioning'
    )
  })

  it('keeps an in-progress workout on its day: no grip, no Move, and the reason on a long-press', () => {
    const onNotice = jest.fn()
    const rendered = render(
      <ProgramWeekScheduleScreen
        {...WEEK_SCHEDULE_IN_PROGRESS}
        onMoveTo={jest.fn()}
        onNotice={onNotice}
        onOpenWorkout={jest.fn()}
      />,
      wrap
    )
    expect(rendered.getByTestId('program-week-day-25-in-progress')).toHaveTextContent('In progress')
    expect(
      rendered.queryByTestId('program-week-day-25-grip', {
        includeHiddenElements: true,
      })
    ).toBeNull()
    expect(rendered.queryByTestId('program-week-day-25-move')).toBeNull()
    fireEvent(rendered.getByTestId('program-week-day-25-open'), 'longPress')
    expect(onNotice).toHaveBeenCalledWith(
      'Lower Body Foundation is in progress. Finish or end it before moving it.'
    )
  })

  it('gives screen readers Move earlier and Move later, to the nearest place each way', () => {
    const onMoveTo = jest.fn()
    const rendered = render(
      <ProgramWeekScheduleScreen {...WEEK_SCHEDULE} onMoveTo={onMoveTo} />,
      wrap
    )
    const row = rendered.getByTestId('program-week-day-25-open')
    // Nothing earlier can take it (Sunday has passed, Monday and Tuesday are done)
    expect(row.props.accessibilityActions).toEqual([
      { name: 'moveLater', label: 'Move later: Move to Thu, Nov 26' },
    ])
    act(() =>
      row.props.onAccessibilityAction({
        nativeEvent: { actionName: 'moveLater' },
      })
    )
    expect(onMoveTo).toHaveBeenCalledWith(
      expect.objectContaining({ key: '2026-11-25' }),
      expect.objectContaining({ key: '2026-11-26' })
    )
    const saturday = rendered.getByTestId('program-week-day-28-open')
    expect(saturday.props.accessibilityActions).toEqual([
      { name: 'moveEarlier', label: 'Move earlier: Swap with Upper Push/Pull' },
    ])
  })
})

const WEDNESDAY_9AM = new Date(2026, 10, 25, 9)

/** The week as the route draws it: moves land, the workout is put down, and focus can follow. */
function LiveWeek() {
  const [calendar, setCalendar] = React.useState(MONTH_CALENDAR)
  const [picked, setPicked] = React.useState<ScheduleMoveState['picked']>(null)
  return (
    <ProgramWeekScheduleScreen
      {...weekScheduleFrom({
        calendar,
        anchor: WEDNESDAY_9AM,
        today: WEDNESDAY_9AM,
        weeksPerPhase: 4,
      })}
      move={{ picked, notice: null, saving: false }}
      onPickUp={setPicked}
      onCancelMove={() => setPicked(null)}
      onMoveTo={(source, target) => {
        setPicked(null)
        setCalendar((now) =>
          applyScheduleMove(now, {
            slot: source.slot!,
            toISO: target.dateISO,
            swap: target.swap?.slot,
          })
        )
      }}
      onOpenWorkout={jest.fn()}
    />
  )
}

describe('ProgramWeekScheduleScreen: review fixes', () => {
  const wrap = { wrapper: AllTheProviders }
  // Spies made here are restored here, one by one, so a later test's spy starts clean.
  const spies: { mockRestore: () => void }[] = []
  const spy = <T extends { mockRestore: () => void }>(made: T): T => {
    spies.push(made)
    return made
  }
  afterEach(() => {
    while (spies.length) spies.pop()?.mockRestore()
    jest.useRealTimers()
  })

  it('measures the edge zones from the visible list, below a top inset, the same size at both ends', () => {
    // A Dynamic Island iPhone: the list is visible from 59 down to 800 (the tab bar below)
    expect(edgePull(400, 59, 800)).toBe(0)
    expect(edgePull(100, 59, 800)).toBeLessThan(0)
    expect(edgePull(30, 59, 800)).toBe(-1)
    expect(edgePull(780, 59, 800)).toBeGreaterThan(0)
    expect(edgePull(59 + 44, 59, 800)).toBeCloseTo(-edgePull(800 - 44, 59, 800))
    // Just outside each zone, nothing
    expect(edgePull(59 + 89, 59, 800)).toBe(0)
    expect(edgePull(800 - 89, 59, 800)).toBe(0)
    // A short list: the zones never meet
    expect(edgePull(150, 100, 250)).toBe(0)
  })

  it('auto-scrolls under the held card near the bottom and near the top below the inset', () => {
    jest.useFakeTimers()
    const rendered = render(
      <ProgramWeekScheduleScreen {...WEEK_SCHEDULE} onMoveTo={jest.fn()} />,
      wrap
    )
    layOutWeek(rendered)
    const scroll = rendered.getByTestId('program-week-scroll')
    fireEvent(scroll, 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 402, height: 760 } },
    })
    fireEvent(scroll, 'contentSizeChange', 402, 1600)
    fireEvent(scroll, 'scroll', {
      nativeEvent: { contentOffset: { x: 0, y: 300 } },
    })
    const list = rendered.UNSAFE_getByType(ScrollView).instance as unknown as {
      measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void
      scrollTo: jest.Mock
    }
    // The list fills the window from its top edge; the safe area (44, mocked) covers its top
    list.measureInWindow = (cb) => cb(0, 0, 402, 760)
    const scrollTo = jest.fn()
    list.scrollTo = scrollTo
    const grip = rendered.getByTestId('program-week-day-25-grip', {
      includeHiddenElements: true,
    })
    act(() => grip.props.onResponderGrant(touchAt(400)))
    // The middle of the list: no scroll
    act(() => grip.props.onResponderMove(touchAt(420, 400, 400)))
    act(() => jest.advanceTimersByTime(100))
    expect(scrollTo).not.toHaveBeenCalled()
    // Near the bottom: it scrolls down
    act(() => grip.props.onResponderMove(touchAt(740, 420, 400)))
    act(() => jest.advanceTimersByTime(100))
    const down = scrollTo.mock.calls.map(([arg]) => arg.y)
    expect(down.length).toBeGreaterThan(0)
    expect(Math.max(...down)).toBeGreaterThan(300)
    // 70pt from the window top is 26pt below the inset: inside the top zone, it scrolls up
    scrollTo.mockClear()
    act(() => grip.props.onResponderMove(touchAt(70, 740, 400)))
    act(() => jest.advanceTimersByTime(300))
    const up = scrollTo.mock.calls.map(([arg]) => arg.y)
    expect(up.length).toBeGreaterThan(0)
    expect(up[up.length - 1]).toBeLessThan(up[0])
    act(() => grip.props.onResponderRelease(touchAt(70, 70, 400)))
  })

  it('goes to the top of the list when Program is tapped again', () => {
    const onSelectTab = jest.fn()
    const rendered = render(
      <ProgramWeekScheduleScreen {...WEEK_SCHEDULE} onSelectTab={onSelectTab} />,
      wrap
    )
    const scrollTo = jest.fn()
    Object.assign(rendered.UNSAFE_getByType(ScrollView).instance, { scrollTo })
    fireEvent.press(rendered.getByTestId('tab-today'))
    expect(scrollTo).not.toHaveBeenCalled()
    fireEvent.press(rendered.getByTestId('tab-program'))
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: 0 }))
    expect(onSelectTab.mock.calls).toEqual([['today'], ['program']])
  })

  it('keeps every target box at the height of the row it replaces', () => {
    const rendered = render(
      <ProgramWeekScheduleScreen {...WEEK_SCHEDULE} onMoveTo={jest.fn()} />,
      wrap
    )
    // Saturday's card is taller than 64 (a long name wraps), Thursday is a rest row
    layOutWeek(rendered, { 28: 88 })
    const held = dragWednesday(rendered, 0)
    expect(flatStyle(rendered.getByTestId('program-week-day-28-target-box')).minHeight).toBe(88)
    expect(flatStyle(rendered.getByTestId('program-week-day-26-target-box')).minHeight).toBe(44)
    held.release()
  })

  it('makes a new move wait while the last one saves, by drag, tap, or screen reader, and says so', () => {
    const announce = spy(jest.spyOn(AccessibilityInfo, 'announceForAccessibility'))
    const onMoveTo = jest.fn()
    const onNotice = jest.fn()
    const rendered = render(
      <ProgramWeekScheduleScreen
        {...WEEK_SCHEDULE}
        move={{ picked: null, notice: null, saving: true }}
        onMoveTo={onMoveTo}
        onNotice={onNotice}
        onOpenWorkout={jest.fn()}
      />,
      wrap
    )
    layOutWeek(rendered)
    // Drag: nothing lifts, no targets
    dragWednesday(rendered, 196).release()
    expect(rendered.queryByTestId('program-week-day-28-target')).toBeNull()
    expect(onNotice).toHaveBeenLastCalledWith(WEEK_SAVING)
    // Screen reader
    act(() =>
      rendered.getByTestId('program-week-day-25-open').props.onAccessibilityAction({
        nativeEvent: { actionName: 'moveLater' },
      })
    )
    // Tap, while picked up with Move
    rendered.rerender(
      <ProgramWeekScheduleScreen
        {...WEEK_SCHEDULE}
        move={{ ...PICKED_WEDNESDAY, saving: true }}
        onMoveTo={onMoveTo}
        onNotice={onNotice}
      />
    )
    fireEvent.press(rendered.getByTestId('program-week-day-26-target'))
    expect(onMoveTo).not.toHaveBeenCalled()
    expect(onNotice.mock.calls.filter(([n]) => n === WEEK_SAVING)).toHaveLength(3)
    expect(announce).toHaveBeenCalledWith(WEEK_SAVING)
  })

  it('does not wait on a move the route declined to save', () => {
    const onMoveTo = jest.fn()
    const props = { ...WEEK_SCHEDULE, onMoveTo }
    const rendered = render(<ProgramWeekScheduleScreen {...props} move={PICKED_WEDNESDAY} />, wrap)
    fireEvent.press(rendered.getByTestId('program-week-day-26-target'))
    // The route never started saving it (the next render still says not saving)
    rendered.rerender(
      <ProgramWeekScheduleScreen {...props} move={{ ...PICKED_WEDNESDAY, notice: 'Why not.' }} />
    )
    fireEvent.press(rendered.getByTestId('program-week-day-27-target'))
    expect(onMoveTo).toHaveBeenCalledTimes(2)
  })

  it('lets go of a held workout that stops being one that can move, so the list scrolls again', () => {
    const rendered = render(
      <ProgramWeekScheduleScreen {...WEEK_SCHEDULE} onMoveTo={jest.fn()} />,
      wrap
    )
    layOutWeek(rendered)
    const grip = rendered.getByTestId('program-week-day-25-grip', {
      includeHiddenElements: true,
    })
    act(() => grip.props.onResponderGrant(touchAt(300)))
    act(() => grip.props.onResponderMove(touchAt(360, 300, 300)))
    expect(rendered.getByTestId('program-week-day-28-target')).toBeTruthy()
    expect(rendered.UNSAFE_getByType(ScrollView).props.scrollEnabled).toBe(false)
    // The week comes back with Wednesday's workout done
    rendered.rerender(
      <ProgramWeekScheduleScreen
        {...WEEK_SCHEDULE}
        days={WEEK_SCHEDULE.days.map((d) =>
          d.key === '2026-11-25' && d.kind === 'session'
            ? {
                ...d,
                status: 'done' as const,
                fixed: 'done' as const,
              }
            : d
        )}
        onMoveTo={jest.fn()}
      />
    )
    expect(rendered.queryByTestId('program-week-day-28-target')).toBeNull()
    expect(rendered.UNSAFE_getByType(ScrollView).props.scrollEnabled).toBe(true)
  })

  it('puts focus on the moved workout after a tap move', () => {
    const focus = spy(
      jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {})
    )
    const rendered = render(<LiveWeek />, wrap)
    const focused = () =>
      (focus.mock.lastCall?.[0] as unknown as { props?: { testID?: string } })?.props?.testID
    // Move leaves when it is pressed: focus goes to Cancel, and back to the workout from there
    fireEvent.press(rendered.getByTestId('program-week-day-25-move'))
    expect(focused()).toBe('program-week-cancel-move')
    fireEvent.press(rendered.getByTestId('program-week-cancel-move'))
    expect(focused()).toBe('program-week-day-25-open')
    fireEvent.press(rendered.getByTestId('program-week-day-25-move'))
    fireEvent.press(rendered.getByTestId('program-week-day-26-target'))
    expect(rendered.getByTestId('program-week-day-26')).toHaveTextContent(/Lower Body Foundation/)
    // On the moved workout's own button
    expect(focused()).toBe('program-week-day-26-open')
    expect(focus.mock.lastCall?.[1]).toBe('focus')
  })

  it('says why a day won’t take the picked-up workout when that day is tapped, and opens nothing', () => {
    const onNotice = jest.fn()
    const onOpenWorkout = jest.fn()
    const rendered = render(
      <ProgramWeekScheduleScreen
        {...WEEK_SCHEDULE}
        move={PICKED_WEDNESDAY}
        onMoveTo={jest.fn()}
        onNotice={onNotice}
        onOpenWorkout={onOpenWorkout}
      />,
      wrap
    )
    fireEvent.press(rendered.getByTestId('program-week-day-24-open'))
    expect(onNotice).toHaveBeenCalledWith('Upper Push/Pull is done, so it stays on its day.')
    expect(onOpenWorkout).not.toHaveBeenCalled()
  })

  it('takes a workout picked up in another week', () => {
    const onMoveTo = jest.fn()
    const picked = {
      ...WEDNESDAY,
      key: '2026-12-02',
      dateISO: '2026-12-02',
      dateLabel: 'Wed, Dec 2',
    }
    const rendered = render(
      <ProgramWeekScheduleScreen
        {...WEEK_SCHEDULE}
        move={{ ...PICKED_WEDNESDAY, picked }}
        onMoveTo={onMoveTo}
      />,
      wrap
    )
    // This week's Wednesday is another day to it
    expect(rendered.getByTestId('program-week-day-25-target')).toBeTruthy()
    fireEvent.press(rendered.getByTestId('program-week-day-26-target'))
    expect(onMoveTo).toHaveBeenCalledWith(
      picked,
      expect.objectContaining({ dateISO: '2026-11-26' })
    )
  })

  it('speaks a refused drop and a workout that stays put, not only shows them', () => {
    const announce = spy(jest.spyOn(AccessibilityInfo, 'announceForAccessibility'))
    const rendered = render(
      <ProgramWeekScheduleScreen
        {...WEEK_SCHEDULE_IN_PROGRESS}
        onMoveTo={jest.fn()}
        onNotice={jest.fn()}
        onOpenWorkout={jest.fn()}
      />,
      wrap
    )
    fireEvent(rendered.getByTestId('program-week-day-25-open'), 'longPress')
    expect(announce).toHaveBeenCalledWith(
      'Lower Body Foundation is in progress. Finish or end it before moving it.'
    )
    const other = render(
      <ProgramWeekScheduleScreen {...WEEK_SCHEDULE} onMoveTo={jest.fn()} onNotice={jest.fn()} />,
      wrap
    )
    layOutWeek(other)
    dragWednesday(other, -72).release()
    expect(announce).toHaveBeenCalledWith('Upper Push/Pull is done, so it stays on its day.')
  })
})

describe('ProgramMonthScreen', () => {
  const wrap = { wrapper: AllTheProviders }
  const hidden = { includeHiddenElements: true }
  /** A date in November 2026 on the calendar. */
  const cell = (date: number) => `program-month-calendar-day-${Date.UTC(2026, 10, date) / 864e5}`
  const label = (rendered: ReturnType<typeof render>, date: number) =>
    rendered.getByTestId(cell(date)).props.accessibilityLabel

  it('shows the calendar with the workouts ahead on it, and today’s workout under it', () => {
    const theme = sportTheme('basketball', 'whiteboard')
    const onPickUp = jest.fn()
    const rendered = render(
      <ProgramMonthScreen sport="basketball" scheme="whiteboard" {...MONTH} onPickUp={onPickUp} />,
      wrap
    )
    expect(flatStyle(rendered.getByTestId('program-month')).backgroundColor).toBe(
      theme.instrumentBackground.hex
    )
    expect(rendered.getByTestId('program-month-calendar-title')).toHaveTextContent('November 2026')
    // The workout's first word, bold when it can move; a locked one is muted
    expect(rendered.getByTestId(`${cell(27)}-word`)).toHaveTextContent('Upper')
    expect(flatStyle(rendered.getByTestId(`${cell(27)}-word`)).opacity).toBe(1)
    expect(flatStyle(rendered.getByTestId(`${cell(30)}-word`)).opacity).toBe(MUTED_ALPHA)
    // A finished one is a cross, not a word
    expect(rendered.queryByTestId(`${cell(23)}-word`)).toBeNull()
    expect(label(rendered, 25)).toBe('Today, Wednesday, November 25, Lower Body Foundation')
    expect(label(rendered, 23)).toBe('Monday, November 23, Power & Conditioning, Done')
    expect(label(rendered, 30)).toBe(
      'Monday, November 30, Lower Body Strength, Locked, Train starts'
    )
    expect(label(rendered, 26)).toBe('Thursday, November 26, Rest')

    expect(rendered.getByTestId('program-month-selected-day')).toHaveTextContent(
      /Wed, Nov 25.*Lower Body Foundation/
    )
    fireEvent.press(rendered.getByTestId('program-month-workout-0-move'))
    expect(onPickUp).toHaveBeenCalledWith(expect.objectContaining({ dateISO: '2026-11-25' }))
    expect(rendered.getByTestId('program-month-view-month').props.accessibilityState).toMatchObject(
      { selected: true }
    )
    expect(screenText(rendered)).not.toMatch(/streak/i)
    expectNoForbiddenCopy(rendered)
  })

  it('colors the current phase’s workouts by their own phase, wherever they were moved', () => {
    const { marker } = sportTheme('basketball', 'whiteboard')
    // A Build workout moved to Dec 1, after Train starts on Nov 30
    const days = MONTH.days.map((d) =>
      d.kind === 'rest' && d.dateISO === '2026-12-01'
        ? {
            ...MONTH.days.find((from) => from.dateISO === '2026-11-27')!,
            key: 'moved',
            dateISO: '2026-12-01',
          }
        : d
    )
    const rendered = render(
      <ProgramMonthScreen sport="basketball" scheme="whiteboard" {...MONTH} days={days} />,
      wrap
    )
    const ink = (date: number) => flatStyle(rendered.getByTestId(`${cell(date)}-word`)).color
    expect(ink(27)).toBe(marker.hex)
    expect(ink(31)).toBe(marker.hex)
    expect(ink(30)).not.toBe(marker.hex)
  })

  it('offers no Move for a workout that is done or locked, and says Rest on a free day', () => {
    const on = (date: number) =>
      render(<ProgramMonthScreen {...MONTH} selectedDay={Date.UTC(2026, 10, date) / 864e5} />, wrap)
    expect(on(23).queryByTestId('program-month-workout-0-move')).toBeNull()
    expect(on(30).queryByTestId('program-month-workout-0-move')).toBeNull()
    expect(on(26).getByTestId('program-month-selected-day')).toHaveTextContent(/Rest/)
  })

  describe('a day with a workout done or not finished', () => {
    const calendar = {
      ...MONTH_CALENDAR,
      '2026-11-23': {
        workouts: [
          {
            ...MONTH_CALENDAR['2026-11-23'].workouts[0],
            sessionId: 's1',
            totalDurationSeconds: 2520,
          },
        ],
      },
      // Done and planned on one day
      '2026-11-27': {
        workouts: [
          {
            ...MONTH_CALENDAR['2026-11-24'].workouts[0],
            loggedOnly: true,
            sessionId: 's2',
            name: 'Upper Strength',
          },
          ...MONTH_CALENDAR['2026-11-27'].workouts,
        ],
      },
    }
    const started = (date: string, day: number, name: string) => ({
      sessionId: `q-${day}`,
      templateId: `t-4-${day}`,
      slot: { phase: 'GPP' as const, week: 4, day },
      name,
      date,
    })
    const unfinished = [
      // Its workout is still on that day, and one started on a rest day
      started('2026-11-19', 6, 'Missed Mobility'),
      started('2026-11-20', 4, 'Upper Push/Pull'),
    ]
    const show = (
      date: number,
      props: Partial<React.ComponentProps<typeof ProgramMonthScreen>> = {}
    ) => {
      const selectedDay = Date.UTC(2026, 10, date) / 864e5
      const { month } = MONTH
      const today = WEDNESDAY_9AM
      const actions = {
        onOpenWorkout: jest.fn(),
        onSeeInHistory: jest.fn(),
        onPickUp: jest.fn(),
      }
      const rendered = render(
        <ProgramMonthScreen
          {...monthScheduleFrom({
            calendar,
            unfinished,
            today,
            month,
            selectedDay,
            phaseStarts: [],
          })}
          {...actions}
          {...props}
        />,
        wrap
      )
      return { ...rendered, ...actions, selectedDay }
    }
    const listed = (rendered: ReturnType<typeof show>) =>
      rendered.getByTestId('program-month-selected-day')

    it('lists a finished one by its name and length, to open or to see in History', () => {
      const view = show(23)
      expect(listed(view)).toHaveTextContent('Mon, Nov 23Power & Conditioning42 minSee in History')
      expect(view.queryByTestId('program-month-workout-0-open')).toBeNull()
      fireEvent.press(
        view.getByRole('button', { name: 'Power & Conditioning, 42 min. Done. Open review.' })
      )
      expect(view.onOpenWorkout).toHaveBeenCalledWith(
        expect.objectContaining({ templateId: 't-4-1', sessionId: 's1' })
      )
      fireEvent.press(view.getByText('See in History'))
      expect(view.onSeeInHistory).toHaveBeenCalledWith(view.selectedDay)
    })

    it('draws and lists a started workout once, still able to move', () => {
      const view = show(19)
      expect(label(view, 19)).toBe('Thursday, November 19, Missed Mobility, Not finished')
      expect(view.queryByTestId(`${cell(19)}-word`)).toBeNull()
      expect(listed(view)).toHaveTextContent(
        'Thu, Nov 19Missed MobilityNot finishedMoveSee in History'
      )
      fireEvent.press(view.getByRole('button', { name: 'Move Missed Mobility' }))
      expect(view.onPickUp).toHaveBeenCalledWith(expect.objectContaining({ dateISO: '2026-11-19' }))
    })

    it('lists one started on a free day, with nothing to move there', () => {
      const view = show(20)
      expect(label(view, 20)).toBe('Friday, November 20, Upper Push/Pull, Not finished')
      expect(view.queryByRole('button', { name: /^Move/ })).toBeNull()
      fireEvent.press(
        view.getByRole('button', { name: 'Upper Push/Pull. Not finished. Open workout.' })
      )
      expect(view.onOpenWorkout).toHaveBeenCalledWith(
        expect.objectContaining({ templateId: 't-4-4', slot: { phase: 'GPP', week: 4, day: 4 } })
      )
      expect(view.onOpenWorkout.mock.calls[0][0].sessionId).toBeUndefined()
    })

    it('lists what was done, one link, then what is planned on the same day', () => {
      const view = show(27)
      expect(label(view, 27)).toBe('Friday, November 27, Upper Strength, Done, Upper Push/Pull')
      expect(view.getByTestId(`${cell(27)}-word`)).toHaveTextContent('Upper')
      expect(listed(view)).toHaveTextContent(
        /^Fri, Nov 27Upper StrengthSee in HistoryUpper Push\/Pull.*Move$/
      )
      expect(view.getAllByText('See in History')).toHaveLength(1)
    })

    it('takes a tap on a cross as the move while a workout is picked up', () => {
      const [onSelectDay, onNotice] = [jest.fn(), jest.fn()]
      const view = show(25, { move: PICKED_WEDNESDAY, onSelectDay, onNotice })
      fireEvent.press(view.getByTestId(cell(23)))
      expect(onNotice).toHaveBeenLastCalledWith(
        'Power & Conditioning is done, so it stays on its day.'
      )
      expect(onSelectDay).not.toHaveBeenCalled()
    })

    it('picks up the workout the tile names, not one already started that day', () => {
      const lower = MONTH_CALENDAR['2026-11-25'].workouts[0]
      const upper = MONTH_CALENDAR['2026-11-27'].workouts[0]
      const day = Date.UTC(2026, 10, 25) / 864e5
      const month = monthScheduleFrom({
        phaseStarts: [],
        calendar: { '2026-11-25': { workouts: [lower, upper] } },
        unfinished: [started('2026-11-25', lower.day, lower.name)],
        today: WEDNESDAY_9AM,
        month: MONTH.month,
        selectedDay: day,
      })
      const onMoveTo = jest.fn()
      const view = show(25, { ...month, onMoveTo })
      expect(view.getByTestId(`${cell(25)}-word`)).toHaveTextContent('Upper')
      const drag = holdDate(view, 25)
      drag.to(...middle(26))
      drag.release()
      expect(onMoveTo).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Upper Push/Pull' }),
        expect.objectContaining({ dateISO: '2026-11-26' })
      )
    })

    it('has no way to History before the first finished workout: it is empty', () => {
      const days = { '2026-11-25': MONTH_CALENDAR['2026-11-25'] }
      const month = monthScheduleFrom({
        phaseStarts: [],
        calendar: days,
        unfinished,
        today: WEDNESDAY_9AM,
        month: MONTH.month,
        selectedDay: Date.UTC(2026, 10, 20) / 864e5,
      })
      const view = show(20, month)
      expect(listed(view)).toHaveTextContent('Fri, Nov 20Upper Push/PullNot finished')
      expect(view.queryByTestId('program-month-see-in-history')).toBeNull()
    })
  })

  it('outlines and speaks every day that takes the picked-up workout, and says why another won’t', () => {
    const onMoveTo = jest.fn()
    const onNotice = jest.fn()
    const onCancelMove = jest.fn()
    const onSelectDay = jest.fn()
    const rendered = render(
      <ProgramMonthScreen
        {...MONTH}
        move={PICKED_WEDNESDAY}
        onMoveTo={onMoveTo}
        onNotice={onNotice}
        onCancelMove={onCancelMove}
        onSelectDay={onSelectDay}
      />,
      wrap
    )
    expect(rendered.getByTestId('program-month-moving')).toHaveTextContent(
      'Pick a day for Lower Body Foundation'
    )
    // The list and its Move make room for the calendar
    expect(rendered.queryByTestId('program-month-selected-day')).toBeNull()
    expect(rendered.queryByTestId('program-month-helper')).toBeNull()
    expect(rendered.getByTestId(`${cell(25)}-marked`)).toBeTruthy()
    for (const date of [26, 27, 28, 29, 30]) {
      expect(rendered.getByTestId(`${cell(date)}-takes`)).toBeTruthy()
    }
    for (const date of [19, 20, 23, 24]) {
      expect(rendered.queryByTestId(`${cell(date)}-takes`)).toBeNull()
    }
    expect(label(rendered, 26)).toBe('Move to Thu, Nov 26')
    expect(label(rendered, 27)).toBe('Swap with Upper Push/Pull, Fri, Nov 27')
    // A locked phase's day takes a move, not a swap
    expect(label(rendered, 30)).toBe('Move to Mon, Nov 30')

    fireEvent.press(rendered.getByTestId(cell(27)))
    expect(onMoveTo).toHaveBeenCalledWith(
      PICKED_WEDNESDAY.picked,
      expect.objectContaining({ dateISO: '2026-11-27', kind: 'swap' })
    )
    fireEvent.press(rendered.getByTestId(cell(24)))
    expect(onNotice).toHaveBeenLastCalledWith('Upper Push/Pull is done, so it stays on its day.')
    fireEvent.press(rendered.getByTestId(cell(20)))
    expect(onNotice).toHaveBeenLastCalledWith('Fri, Nov 20 has passed.')
    expect(onMoveTo).toHaveBeenCalledTimes(1)
    // Its own day puts it down, and so does Cancel
    fireEvent.press(rendered.getByTestId(cell(25)))
    fireEvent.press(rendered.getByTestId('program-month-cancel-move'))
    expect(onCancelMove).toHaveBeenCalledTimes(2)
    expect(onSelectDay).not.toHaveBeenCalled()
  })

  /** Holds a date, with the calendar 402 wide at (0, 100) in the window, and drags from there. */
  function holdDate(rendered: ReturnType<typeof render>, date: number) {
    const grid = rendered.getByTestId('program-month-grid')
    const host = rendered.UNSAFE_getAllByProps({ testID: 'program-month-grid' })
    for (const { instance } of host) {
      if (instance) {
        instance.measureInWindow = (cb: (x: number, y: number, w: number, h: number) => void) =>
          cb(0, 100, 402, 280)
      }
    }
    act(() => {
      grid.props.onStartShouldSetResponderCapture(fingerAt(200, 300, 1))
    })
    fireEvent(rendered.getByTestId(cell(date)), 'longPress', fingerAt(200, 300, 1))
    return {
      to: (x: number, y: number, t = 2) =>
        act(() => {
          grid.props.onResponderMove(fingerAt(x, y, t))
        }),
      release: () => act(() => grid.props.onResponderRelease(fingerAt(0, 0, 99))),
    }
  }
  /**
   * The middle of a November date: the 1st is a Sunday, and the month has five
   * weeks. Build's line is over the first and Train's over the last, 20 each.
   */
  const middle = (date: number) => {
    const row = Math.floor((date - 1) / 7)
    const lines = row === 4 ? 40 : 20
    return [19 + (((date - 1) % 7) + 0.5) * 52, 100 + lines + (row + 0.5) * 52] as const
  }

  it('answers a slow press like a tap while a workout is picked up', () => {
    const [onMoveTo, onCancelMove] = [jest.fn(), jest.fn()]
    const month = (move?: typeof PICKED_WEDNESDAY) => (
      <ProgramMonthScreen {...MONTH} move={move} onMoveTo={onMoveTo} onCancelMove={onCancelMove} />
    )
    // Pressable swallows the tap after a hold only when a day listens for one
    const holds = (rendered: ReturnType<typeof render>, date: number) =>
      rendered
        .UNSAFE_getAllByProps({ testID: cell(date) })
        .some((node) => typeof node.props.onLongPress === 'function')
    const rendered = render(month(), wrap)
    expect(holds(rendered, 27)).toBe(true)
    rendered.rerender(month(PICKED_WEDNESDAY))
    expect([26, 27].map((date) => holds(rendered, date))).toEqual([false, false])
    fireEvent.press(rendered.getByTestId(cell(27)))
    expect(onCancelMove).not.toHaveBeenCalled()
    expect(onMoveTo).toHaveBeenCalledWith(
      PICKED_WEDNESDAY.picked,
      expect.objectContaining({ dateISO: '2026-11-27', kind: 'swap' })
    )
  })

  it('puts focus back on the listed workout after Cancel', () => {
    const focus = jest
      .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
      .mockImplementation(() => {})
    function LiveMonth() {
      const [picked, setPicked] = useState<typeof PICKED_WEDNESDAY.picked>(null)
      return (
        <ProgramMonthScreen
          {...MONTH}
          move={{ ...PICKED_WEDNESDAY, picked }}
          onPickUp={setPicked}
          onCancelMove={() => setPicked(null)}
        />
      )
    }
    try {
      const rendered = render(<LiveMonth />, wrap)
      const focused = () =>
        (focus.mock.lastCall?.[0] as unknown as { props?: { testID?: string } })?.props?.testID
      fireEvent.press(rendered.getByTestId('program-month-workout-0-move'))
      expect(focused()).toBe('program-month-cancel-move')
      fireEvent.press(rendered.getByTestId('program-month-cancel-move'))
      expect(focused()).toBe('program-month-workout-0-open')
    } finally {
      focus.mockRestore()
    }
  })

  it('drags a held workout onto another to swap, and onto a free day to move', () => {
    const onMoveTo = jest.fn()
    const rendered = render(<ProgramMonthScreen {...MONTH} onMoveTo={onMoveTo} />, wrap)
    const drag = holdDate(rendered, 25)
    drag.to(...middle(27))
    expect(rendered.getByTestId('program-month-held-note', hidden)).toHaveTextContent(
      'Swap with Upper Push/Pull'
    )
    expect(rendered.getByTestId(`${cell(27)}-marked`)).toBeTruthy()
    expect(rendered.UNSAFE_getAllByType(ScrollView)[0].props.scrollEnabled).toBe(false)
    drag.release()
    expect(onMoveTo).toHaveBeenLastCalledWith(
      expect.objectContaining({ dateISO: '2026-11-25' }),
      expect.objectContaining({ dateISO: '2026-11-27', kind: 'swap' })
    )
    const again = holdDate(rendered, 28)
    again.to(...middle(26), 3)
    again.release()
    expect(onMoveTo).toHaveBeenLastCalledWith(
      expect.objectContaining({ dateISO: '2026-11-28' }),
      expect.objectContaining({ dateISO: '2026-11-26', kind: 'move' })
    )
  })

  it('springs back and says why, and lists a done workout that is held', () => {
    const onMoveTo = jest.fn()
    const onNotice = jest.fn()
    const onSelectDay = jest.fn()
    const rendered = render(
      <ProgramMonthScreen
        {...MONTH}
        onMoveTo={onMoveTo}
        onNotice={onNotice}
        onSelectDay={onSelectDay}
      />,
      wrap
    )
    const drag = holdDate(rendered, 25)
    drag.to(...middle(20))
    drag.release()
    expect(onNotice).toHaveBeenLastCalledWith('Fri, Nov 20 has passed.')
    // A slow tap on a crossed-off day lists it, like a quick one
    expect(onSelectDay).not.toHaveBeenCalled()
    fireEvent(rendered.getByTestId(cell(23)), 'longPress', fingerAt(0, 0, 4))
    expect(onSelectDay).toHaveBeenCalledWith(Date.UTC(2026, 10, 23) / 864e5)
    expect(onNotice).toHaveBeenLastCalledWith('Fri, Nov 20 has passed.')
    // A missed workout swaps with nobody, but any free day takes it
    const missed = holdDate(rendered, 19)
    missed.to(...middle(27), 5)
    missed.release()
    expect(onNotice).toHaveBeenLastCalledWith('A missed workout can only go to a free day.')
    expect(onMoveTo).not.toHaveBeenCalled()
    const free = holdDate(rendered, 19)
    free.to(...middle(26), 6)
    free.release()
    expect(onMoveTo).toHaveBeenCalledTimes(1)
  })

  it('turns the page when the held workout rests at the side, and drops it in the next month', () => {
    jest.useFakeTimers()
    try {
      const onMoveTo = jest.fn()
      const Live = () => {
        const [month, setMonth] = React.useState(MONTH.month)
        return (
          <ProgramMonthScreen
            {...monthScheduleFrom({
              phaseStarts: [],
              calendar: MONTH_CALENDAR,
              today: WEDNESDAY_9AM,
              month,
              selectedDay: null,
            })}
            onChangeMonth={setMonth}
            onMoveTo={onMoveTo}
          />
        )
      }
      const rendered = render(<Live />, wrap)
      const title = () => rendered.getByTestId('program-month-calendar-title')
      const drag = holdDate(rendered, 25)
      drag.to(395, 300)
      act(() => jest.advanceTimersByTime(400))
      expect(title()).toHaveTextContent('November 2026')
      act(() => jest.advanceTimersByTime(200))
      expect(title()).toHaveTextContent('December 2026')
      // December's second row, on Wednesday the 9th
      drag.to(19 + 3.5 * 52, 100 + 1.5 * 56, 7)
      drag.release()
      expect(onMoveTo).toHaveBeenCalledWith(
        expect.objectContaining({ dateISO: '2026-11-25' }),
        expect.objectContaining({ dateISO: '2026-12-09', kind: 'move' })
      )
    } finally {
      jest.useRealTimers()
    }
  })
})

describe('ProgramWeekScheduleScreen: where the week is', () => {
  const wrap = { wrapper: AllTheProviders }
  const week = (props: Partial<React.ComponentProps<typeof ProgramWeekScheduleScreen>> = {}) => (
    <ProgramWeekScheduleScreen {...WEEK_SCHEDULE} onOpenWorkout={jest.fn()} {...props} />
  )

  it('has a way back only away from this week, in a row that is always there', () => {
    const onReturnToThisWeek = jest.fn()
    const view = render(week({ onReturnToThisWeek }), wrap)
    expect(view.queryByText('Back to this week')).toBeNull()
    const row = () => view.getByTestId('program-week-under-dates')
    expect(flatStyle(row()).minHeight).toBe(44)
    view.rerender(week({ onReturnToThisWeek, thisWeek: false }))
    expect(flatStyle(row()).minHeight).toBe(44)
    fireEvent.press(view.getByRole('button', { name: 'Back to this week' }))
    expect(onReturnToThisWeek).toHaveBeenCalledTimes(1)
  })

  it('shows the welcome line on this week, and the way back in its place on another', () => {
    const welcome = 'Up next · Tomorrow · Lower Body Foundation'
    const view = render(week({ welcome }), wrap)
    expect(view.getByTestId('program-week-welcome')).toHaveTextContent(welcome)
    view.rerender(week({ welcome, thisWeek: false }))
    expect(view.queryByTestId('program-week-welcome')).toBeNull()
    expect(view.getByText('Back to this week')).toBeTruthy()
  })

  it('says when a locked week opens, and its workouts still open but never move', () => {
    const onOpenWorkout = jest.fn()
    const lockNote = 'Unlocks after your Build check-in.'
    const days = WEEK_SCHEDULE.days.map((day) =>
      day.kind === 'session'
        ? { ...day, status: 'scheduled' as const, fixed: 'locked' as const }
        : day
    )
    const view = render(
      week({ days, lockNote, thisWeek: false, onOpenWorkout, onMoveTo: jest.fn() }),
      wrap
    )
    expect(view.getByTestId('program-week-locked')).toHaveTextContent(lockNote)
    expect(view.queryByText('Move')).toBeNull()
    const [open] = view.getAllByRole('button', { name: /, Locked$/ })
    expect(flatStyle(view.getAllByText('Power & Conditioning')[0]).opacity).toBe(MUTED_ALPHA)
    fireEvent.press(open)
    expect(onOpenWorkout).toHaveBeenCalledWith(expect.objectContaining({ date: 23 }))
  })

  it('steps a week with a sideways swipe, and leaves a tap and a scroll alone', () => {
    // Far, or short and quick; anything less is not a swipe
    const steps = [
      [-80, 0],
      [80, 0],
      [-30, 0.6],
      [-30, 0.1],
      [-20, 2],
    ].map(([dx, speed]) => swipeStep(dx, speed))
    expect(steps).toEqual([1, -1, 1, 0, 0])

    const [onPreviousWeek, onNextWeek] = [jest.fn(), jest.fn()]
    const view = render(week({ onPreviousWeek, onNextWeek }), wrap)
    const list = view.getByTestId('program-week-days').props
    const from = (x: number, y: number) => list.onStartShouldSetResponderCapture(fingerAt(x, y, 1))
    expect(from(200, 300)).toBe(false)
    expect(list.onMoveShouldSetResponder(fingerAt(205, 300, 20))).toBe(false)
    expect(list.onMoveShouldSetResponder(fingerAt(206, 360, 30))).toBe(false)
    const swipe = (to: number) => {
      from(200, 300)
      expect(list.onMoveShouldSetResponder(fingerAt(to, 302, 20))).toBe(true)
      act(() => {
        list.onResponderGrant(fingerAt(to, 302, 20))
        list.onResponderRelease(fingerAt(to, 302, 40))
      })
    }
    swipe(120)
    expect([onPreviousWeek, onNextWeek].map((step) => step.mock.calls.length)).toEqual([0, 1])
    swipe(290)
    expect([onPreviousWeek, onNextWeek].map((step) => step.mock.calls.length)).toEqual([1, 1])
  })
})

describe('ProgramMonthScreen: where a phase starts', () => {
  it('says so on the day, and that it is locked', () => {
    const view = render(<ProgramMonthScreen {...MONTH} />, { wrapper: AllTheProviders })
    const label = (iso: string) =>
      view.getByTestId(`program-month-calendar-day-${Date.parse(iso) / 864e5}`).props
        .accessibilityLabel
    expect(label('2026-11-30')).toBe(
      'Monday, November 30, Lower Body Strength, Locked, Train starts'
    )
    expect(label('2026-11-25')).toBe('Today, Wednesday, November 25, Lower Body Foundation')
  })
})
