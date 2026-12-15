import React from 'react'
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
import { ProgramMonthScreen } from '../ProgramMonthScreen'
import { lockTipPlacement } from '../LockTip'
import { cardSwipeWeek, pressedByKeyboard, ProgramScreen } from '../ProgramScreen'
import {
  EDGE_FADE,
  SNAP_BEZIER,
  SNAP_MS,
  trailTaper,
  WEEK_PITCH,
} from '../../../board/SeasonSlider'
import { edgePull, ProgramWeekScheduleScreen } from '../ProgramWeekScheduleScreen'
import {
  WEEK_SAVING,
  type ScheduleDay,
  type WeekScheduleData,
} from '../../../../lib/trainingScreens'
import {
  MONTH,
  MONTH_MOVING,
  MONTH_MOVING_NO_FREE_DAY,
  PROGRAM,
  PROGRAM_FIRST_WEEK,
  PROGRAM_LOCKED_WEEK,
  PROGRAM_LONGEST_NAMES,
  WEEK_SCHEDULE,
  WEEK_SCHEDULE_HELD_SWAP,
  WEEK_SCHEDULE_IN_PROGRESS,
  WEEK_SCHEDULE_MOVING,
  WEEK_SCHEDULE_REFUSED,
  weekAfterMove,
} from '../../../../stories/workbench/fixtures/todayProgram'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

const mockReduced = { value: false as boolean | null }
jest.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced.value,
}))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function flatStyle(node: { props: { style?: unknown } }): ViewStyle & TextStyle {
  return (StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {}) as ViewStyle &
    TextStyle
}

function screenText(rendered: ReturnType<typeof render>): string {
  return JSON.stringify(rendered.toJSON())
}

/**
 * A VoiceOver/TalkBack step on the season slider. Called on the handler: the
 * test renderer would route it through the strip's touch responder, which
 * (rightly) declines taps and vertical moves.
 */
function stepSeason(rendered: ReturnType<typeof render>, actionName: 'increment' | 'decrement') {
  const slider = rendered.getByTestId('program-season')
  act(() => slider.props.onAccessibilityAction({ nativeEvent: { actionName } }))
}

/**
 * A horizontal drag sample: the finger at x (was at prevX), at time t (the
 * previous sample at prevT), for the strip's responder handlers.
 */
function dragAt(x: number, prevX: number, t: number, prevT: number) {
  return {
    nativeEvent: {
      pageX: x,
      pageY: 100,
      locationX: x,
      locationY: 40,
      timestamp: t,
      touches: [{ pageX: x, pageY: 100 }],
      changedTouches: [{ pageX: x, pageY: 100 }],
    },
    touchHistory: {
      numberActiveTouches: 1,
      indexOfSingleActiveTouch: 0,
      mostRecentTimeStamp: t,
      touchBank: [
        {
          touchActive: true,
          startPageX: 200,
          startPageY: 100,
          startTimeStamp: 0,
          currentPageX: x,
          currentPageY: 100,
          currentTimeStamp: t,
          previousPageX: prevX,
          previousPageY: 100,
          previousTimeStamp: prevT,
        },
      ],
    },
  }
}

/** CSS cubic-bezier(x1, y1, x2, y2) as a function of progress, solved for x by bisection. */
function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const axis = (a: number, b: number, t: number) =>
    3 * a * t * (1 - t) ** 2 + 3 * b * t ** 2 * (1 - t) + t ** 3
  return (x: number) => {
    let lo = 0
    let hi = 1
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2
      if (axis(x1, x2, mid) < x) lo = mid
      else hi = mid
    }
    return axis(y1, y2, (lo + hi) / 2)
  }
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

describe('ProgramScreen', () => {
  it.each(SCHEMES)(
    'draws the scorebug, the season slider and this week on boardSurface on %s',
    (scheme) => {
      const theme = sportTheme('soccer', scheme)
      const words = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
      const onOpenWeekSchedule = jest.fn()
      const onOpenSession = jest.fn()
      const rendered = render(
        <ProgramScreen
          sport="soccer"
          scheme={scheme}
          {...PROGRAM}
          onOpenWeekSchedule={onOpenWeekSchedule}
          onOpenSession={onOpenSession}
        />,
        { wrapper: AllTheProviders }
      )

      expect(flatStyle(rendered.getByTestId('program')).backgroundColor).toBe(
        theme.boardSurface.hex
      )
      expect(rendered.getByTestId('program-scorebug-week-value')).toHaveTextContent('4')
      // Alive on Program: the numeral is the shown week's phase marker (Build here)
      expect(flatStyle(rendered.getByTestId('program-scorebug-week-value')).color).toBe(
        phaseMarker('soccer', scheme, 'Build').hex
      )
      // No court, no phase sheet, no list of weeks
      expect(rendered.queryByTestId('program-board')).toBeNull()
      expect(rendered.queryByTestId('program-scorebug-phase')).toBeNull()
      // On this week it is a plain summary: nothing to go back to
      expect(rendered.getByTestId('program-scorebug').props.accessibilityLabel).toBe('Week 4.')
      // The phase is still on the slider, its one place on Program
      expect(screenText(rendered)).toContain('BUILD')

      const slider = rendered.getByTestId('program-season')
      expect(slider.props.accessibilityRole).toBe('adjustable')
      expect(slider.props.accessibilityValue).toMatchObject({
        now: 4,
        text: 'Week 4, Build, this week',
      })
      expect(flatStyle(slider).height).toBeGreaterThanOrEqual(88)
      // The caret and the athlete's dot are drawn, hidden from the reader; the dot is in its phase ink
      expect(
        rendered.getByTestId('program-season-thumb', {
          includeHiddenElements: true,
        })
      ).toBeTruthy()
      const here = rendered.getByTestId('program-season-here', {
        includeHiddenElements: true,
      })
      expect(flatStyle(here).backgroundColor).toBe(phaseMarker('soccer', scheme, 'Build').hex)
      expect(
        rendered.getByTestId('program-season-tally', {
          includeHiddenElements: true,
        })
      ).toBeTruthy()

      expect(rendered.getByTestId('program-week-title').props.accessibilityLabel).toBe(
        'This week · Nov 23 – Nov 29'
      )
      expect(rendered.getByText('45 min · 5 exercises · Done')).toBeTruthy()
      expect(rendered.getByText('40 min · 5 exercises · Today')).toBeTruthy()
      expect(flatStyle(rendered.getByText('45 min · 5 exercises · Done')).color).toBe(words)
      expect(rendered.queryByText('Back to this week')).toBeNull()

      // No filled button; the schedule link is plain text and opens this week
      expect(rendered.queryByTestId('program-primary')).toBeNull()
      expect(rendered.getByText('Modify your schedule')).toBeTruthy()
      expect(rendered.queryByText('Week schedule')).toBeNull()
      fireEvent.press(rendered.getByTestId('program-view-week'))
      expect(onOpenWeekSchedule).toHaveBeenCalledWith(4)
      fireEvent.press(
        rendered.getByLabelText(
          'Wed, Nov 25, Upper Push/Pull, 40 min · 5 exercises, Today. Open workout.'
        )
      )
      expect(onOpenSession).toHaveBeenCalledWith('t-4-2')
      expectNoForbiddenCopy(rendered)
    }
  )
})

describe('ProgramWeekScheduleScreen', () => {
  it('lists Nov 22–28 with today lifted, a grip on each workout that can move, and Done in words', () => {
    const theme = sportTheme('basketball', 'chalkboard')
    const onMoveWorkout = jest.fn()
    const onChangeView = jest.fn()
    const rendered = render(
      <ProgramWeekScheduleScreen
        sport="basketball"
        scheme="chalkboard"
        {...WEEK_SCHEDULE}
        onMoveWorkout={onMoveWorkout}
        onMoveTo={jest.fn()}
        onChangeView={onChangeView}
      />,
      { wrapper: AllTheProviders }
    )

    expect(flatStyle(rendered.getByTestId('program-week')).backgroundColor).toBe(
      theme.instrumentBackground.hex
    )
    expect(rendered.getByText('Nov 22 – 28, 2026')).toBeTruthy()
    expect(rendered.getByText('Week 4 of 4')).toBeTruthy()
    expect(rendered.getByText('Drag a workout to another day, or tap Move.')).toBeTruthy()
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
    expect(onMoveWorkout).toHaveBeenCalledWith(
      expect.objectContaining({ date: 25, status: 'today' })
    )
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
        {...WEEK_SCHEDULE_MOVING}
        onMoveTo={onMoveTo}
        onCancelMove={onCancelMove}
      />,
      wrap
    )
    expect(rendered.getByText('Drag it, or tap a day to move or swap.')).toBeTruthy()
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
    // Spoken: which workout goes where
    expect(
      rendered.getByLabelText(
        'Swap Lower Body Foundation with Power & Conditioning, on Sat, Nov 28'
      )
    ).toBeTruthy()

    fireEvent.press(rendered.getByTestId('program-week-day-28-target'))
    expect(onMoveTo).toHaveBeenCalledWith(
      expect.objectContaining({
        key: '2026-11-25',
        name: 'Lower Body Foundation',
      }),
      expect.objectContaining({
        key: '2026-11-28',
        name: 'Power & Conditioning',
      })
    )
    fireEvent.press(rendered.getByTestId('program-week-day-26-target'))
    expect(onMoveTo).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: '2026-11-25' }),
      expect.objectContaining({ key: '2026-11-26', kind: 'rest' })
    )
    fireEvent.press(rendered.getByTestId('program-week-cancel-move'))
    expect(onCancelMove).toHaveBeenCalledTimes(1)
  })

  it('says when nothing this week can take it', () => {
    const rendered = render(<ProgramWeekScheduleScreen {...WEEK_SCHEDULE_MOVING} noTarget />, wrap)
    expect(rendered.getByText('No free day or workout to swap with this week.')).toBeTruthy()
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

  it('shows why the last move did not take', () => {
    const rendered = render(<ProgramWeekScheduleScreen {...WEEK_SCHEDULE_REFUSED} />, wrap)
    expect(rendered.getByTestId('program-week-notice')).toHaveTextContent(
      'Upper Push/Pull is done, so it stays on its day.'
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

/** The week as the route draws it: moves land, the mode ends, and focus can follow. */
function LiveWeek({ onMoveTo }: { onMoveTo?: jest.Mock }) {
  const [week, setWeek] = React.useState<WeekScheduleData>(WEEK_SCHEDULE)
  return (
    <ProgramWeekScheduleScreen
      {...week}
      onMoveWorkout={(day) => setWeek((w) => ({ ...w, moving: true, movingKey: day.key }))}
      onCancelMove={() => setWeek((w) => ({ ...w, moving: false, movingKey: null }))}
      onMoveTo={(source: ScheduleDay, target: ScheduleDay) => {
        onMoveTo?.(source, target)
        setWeek((w) => weekAfterMove(w, source, target))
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
        saving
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
        {...WEEK_SCHEDULE_MOVING}
        saving
        onMoveTo={onMoveTo}
        onNotice={onNotice}
      />
    )
    fireEvent.press(rendered.getByTestId('program-week-day-26-target'))
    expect(onMoveTo).not.toHaveBeenCalled()
    expect(onNotice.mock.calls.filter(([n]) => n === WEEK_SAVING)).toHaveLength(3)
    expect(announce).toHaveBeenCalledWith(WEEK_SAVING)
  })

  it('takes one move per save, and the next once it has saved', () => {
    const onMoveTo = jest.fn()
    const onNotice = jest.fn()
    const props = { ...WEEK_SCHEDULE_MOVING, onMoveTo, onNotice }
    const rendered = render(<ProgramWeekScheduleScreen {...props} saving={false} />, wrap)
    fireEvent.press(rendered.getByTestId('program-week-day-26-target'))
    expect(onMoveTo).toHaveBeenCalledTimes(1)
    // The route starts saving; a second tap before it re-renders waits too
    rendered.rerender(<ProgramWeekScheduleScreen {...props} saving />)
    fireEvent.press(rendered.getByTestId('program-week-day-27-target'))
    expect(onMoveTo).toHaveBeenCalledTimes(1)
    expect(onNotice).toHaveBeenLastCalledWith(WEEK_SAVING)
    // Saved: the next move goes
    rendered.rerender(<ProgramWeekScheduleScreen {...props} saving={false} />)
    fireEvent.press(rendered.getByTestId('program-week-day-27-target'))
    expect(onMoveTo).toHaveBeenCalledTimes(2)
  })

  it('does not wait on a move the route declined to save', () => {
    const onMoveTo = jest.fn()
    const props = { ...WEEK_SCHEDULE_MOVING, onMoveTo }
    const rendered = render(<ProgramWeekScheduleScreen {...props} saving={false} />, wrap)
    fireEvent.press(rendered.getByTestId('program-week-day-26-target'))
    // The route never started saving it (the next render still says not saving)
    rendered.rerender(<ProgramWeekScheduleScreen {...props} saving={false} notice="Why not." />)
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
                canMove: false,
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
    fireEvent.press(rendered.getByTestId('program-week-day-25-move'))
    fireEvent.press(rendered.getByTestId('program-week-day-26-target'))
    expect(rendered.getByTestId('program-week-day-26')).toHaveTextContent(/Lower Body Foundation/)
    // On the moved workout's own button
    expect(focus).toHaveBeenCalledTimes(1)
    expect(focus.mock.calls[0][1]).toBe('focus')
    expect(
      (focus.mock.calls[0][0] as unknown as { props?: { testID?: string } }).props?.testID
    ).toBe('program-week-day-26-open')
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
  it('draws November 2026 with weekday letters, every date, and today ringed in marker', () => {
    const theme = sportTheme('basketball', 'whiteboard')
    const rendered = render(
      <ProgramMonthScreen sport="basketball" scheme="whiteboard" {...MONTH} />,
      {
        wrapper: AllTheProviders,
      }
    )

    expect(flatStyle(rendered.getByTestId('program-month')).backgroundColor).toBe(
      theme.instrumentBackground.hex
    )
    expect(rendered.getByText('November 2026')).toBeTruthy()
    for (let date = 1; date <= 30; date++) {
      expect(rendered.getByTestId(`program-month-date-${date}`)).toBeTruthy()
    }
    expect(rendered.getByTestId('program-month-date-25').props.accessibilityLabel).toBe(
      'Wed, Nov 25, Today'
    )
    expect(rendered.getByTestId('program-month-date-2').props.accessibilityLabel).toBe(
      'Mon, Nov 2, Done'
    )
    // The letter row is hidden from screen readers; each date reads its weekday instead.
    const hidden = { includeHiddenElements: true }
    expect(rendered.getByTestId('program-month-weekday-0', hidden)).toHaveTextContent('S')
    expect(rendered.getByTestId('program-month-weekday-6', hidden)).toHaveTextContent('S')
    expect(rendered.getByText('Week')).toBeTruthy()
    expect(rendered.getByText('Month')).toBeTruthy()
    expect(rendered.getByTestId('program-month-view-month').props.accessibilityState).toMatchObject(
      {
        selected: true,
      }
    )
    expectNoForbiddenCopy(rendered)
  })
})

describe('Program: lock tip, the way back, no finish word', () => {
  const wrap = { wrapper: AllTheProviders }

  it('opens a tip from the lock saying when and why, and closes it on a tap anywhere else', () => {
    const rendered = render(<ProgramScreen {...PROGRAM} week={PROGRAM_LOCKED_WEEK} />, wrap)
    const button = rendered.getByTestId('program-week-lock-button')
    expect(button.props.accessibilityRole).toBe('button')
    expect(button.props.accessibilityLabel).toBe('Why is this week locked?')
    expect(button.props.accessibilityHint).toBe('Shows when it unlocks.')
    expect(button.props.accessibilityState).toMatchObject({ expanded: false })
    // A 44pt target that starts where the title ends (never over it), the glyph 6pt in,
    // pulled back on the other sides so the row keeps its height
    const box = flatStyle(button)
    expect(box.width).toBe(44)
    expect(box.height).toBe(44)
    expect(box.marginVertical).toBe(-15)
    expect(box.marginRight).toBe(-24)
    expect(box.marginLeft ?? 0).toBe(0)
    expect(box.paddingLeft).toBe(6)
    // The title is its own header, so the lock reads as a separate button
    expect(rendered.getByTestId('program-week-title').props.accessibilityRole).toBe('header')
    expect(rendered.queryByTestId('program-week-lock-tip')).toBeNull()

    fireEvent.press(button)
    const tip = rendered.getByTestId('program-week-lock-tip')
    // One sentence: the unlock line stays under the card, so the tip doesn't say it twice
    expect(tip.props.accessibilityLabel).toBe(
      'Each phase builds on the one before, so Sharpen opens once you finish your Train check-in.'
    )
    expect(
      rendered.getByText(
        'Each phase builds on the one before, so Sharpen opens once you finish your Train check-in.'
      )
    ).toBeTruthy()
    expect(rendered.getByTestId('program-week-lock-button').props.accessibilityState).toMatchObject(
      { expanded: true }
    )
    // The tip floats: the line under the card is still there, nothing moved
    expect(rendered.getByTestId('program-week-locked')).toHaveTextContent(
      'Unlocks after your Train check-in.'
    )
    expectNoForbiddenCopy(rendered)

    fireEvent.press(rendered.getByTestId('program-week-lock-tip-dismiss'))
    expect(rendered.queryByTestId('program-week-lock-tip')).toBeNull()

    // The screen reader's escape gesture closes it too
    fireEvent.press(rendered.getByTestId('program-week-lock-button'))
    act(() => rendered.getByTestId('program-week-lock-tip').props.onAccessibilityEscape())
    expect(rendered.queryByTestId('program-week-lock-tip')).toBeNull()
  })

  it('places the tip under the lock inside the gutters, and over it near the bottom', () => {
    const screen = { width: 402, height: 874 }
    const under = lockTipPlacement({ x: 200, y: 300, width: 44, height: 44 }, screen)
    expect(under).toMatchObject({ origin: 'top', top: 348, width: 280 })
    expect(under.left).toBe(222 - 140)
    // Near the right edge it stays 16pt in
    const right = lockTipPlacement({ x: 380, y: 300, width: 44, height: 44 }, screen)
    expect(right.left).toBe(402 - 16 - 280)
    // On a narrow screen it narrows to the gutters
    const narrow = lockTipPlacement(
      { x: 10, y: 300, width: 44, height: 44 },
      { width: 300, height: 600 }
    )
    expect(narrow).toMatchObject({ width: 268, left: 16 })
    // Low on the screen it opens upwards
    const over = lockTipPlacement({ x: 200, y: 700, width: 44, height: 44 }, screen)
    expect(over).toMatchObject({ origin: 'bottom', bottom: 874 - 700 + 4 })
  })

  it('keeps the tip inside the screen: never taller than the room under or over the lock', () => {
    const screen = { width: 402, height: 874 }
    const under = lockTipPlacement({ x: 200, y: 300, width: 44, height: 44 }, screen)
    expect(under.maxHeight).toBe(874 - 348 - 16)
    const over = lockTipPlacement({ x: 200, y: 700, width: 44, height: 44 }, screen)
    expect(over.maxHeight).toBe(700 - 4 - 16)
  })

  it('sends screen-reader focus back to the lock only after the tip has gone', () => {
    jest.useFakeTimers()
    const focus = jest
      .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
      .mockImplementation(() => {})
    try {
      const rendered = render(<ProgramScreen {...PROGRAM} week={PROGRAM_LOCKED_WEEK} />, wrap)
      // Nothing on mount: the tip was never open
      act(() => jest.advanceTimersByTime(500))
      expect(focus).not.toHaveBeenCalled()
      fireEvent.press(rendered.getByTestId('program-week-lock-button'))
      fireEvent.press(rendered.getByTestId('program-week-lock-tip-dismiss'))
      // While the modal is still closing the event would be dropped
      expect(focus).not.toHaveBeenCalled()
      act(() => jest.advanceTimersByTime(150))
      expect(focus).toHaveBeenCalledTimes(1)
      expect(focus.mock.calls[0][1]).toBe('focus')
    } finally {
      focus.mockRestore()
      jest.useRealTimers()
    }
  })

  it('puts the way back under the title at large text sizes, where one row would not fit', () => {
    // React Native's Jest setup reports a font scale of 2, so both sizes are set here
    const at = (fontScale: number) => {
      const dims = jest
        .spyOn(Dimensions, 'get')
        .mockReturnValue({ width: 375, height: 812, scale: 3, fontScale })
      try {
        const rendered = render(<ProgramScreen {...PROGRAM} week={7} />, wrap)
        expect(rendered.getByTestId('program-this-week')).toBeTruthy()
        return flatStyle(rendered.getByTestId('program-week-head')).flexDirection
      } finally {
        dims.mockRestore()
      }
    }
    expect(at(1)).toBe('row')
    expect(at(1.3)).toBe('column')
  })

  it('puts "Back to this week" at the end of the title row, right under the slider, and Week schedule under the card', () => {
    const rendered = render(<ProgramScreen {...PROGRAM} week={7} />, wrap)
    const tree = screenText(rendered)
    const at = (id: string) => tree.indexOf(`"testID":"${id}"`)
    expect(at('program-season')).toBeGreaterThan(-1)
    expect(at('program-season')).toBeLessThan(at('program-week-title'))
    expect(at('program-week-title')).toBeLessThan(at('program-this-week'))
    expect(at('program-this-week')).toBeLessThan(at('program-sessions'))
    expect(at('program-sessions')).toBeLessThan(at('program-week-locked'))
    expect(at('program-week-locked')).toBeLessThan(at('program-view-week'))
    // On the athlete's own week the row has only the title; its 44pt height is the same
    const home = render(<ProgramScreen {...PROGRAM} />, wrap)
    expect(home.queryByTestId('program-this-week')).toBeNull()
    expect(flatStyle(rendered.getByTestId('program-this-week')).minHeight).toBe(44)
  })

  it('fades the way back in after a scrub, and just shows it under Reduce Motion', () => {
    const scrub = (r: ReturnType<typeof render>) =>
      fireEvent.press(r.getByTestId('program-season-tap', { includeHiddenElements: true }), {
        nativeEvent: { locationX: 185 + 3 * 34 },
      })
    const moving = render(<ProgramScreen {...PROGRAM} />, wrap)
    scrub(moving)
    // The first frame of the fade (the stand-in never re-renders mid-animation)
    expect(flatStyle(moving.getByTestId('program-this-week-fade')).opacity).toBe(0)
    mockReduced.value = true
    const still = render(<ProgramScreen {...PROGRAM} />, wrap)
    scrub(still)
    expect(flatStyle(still.getByTestId('program-this-week-fade')).opacity).toBe(1)
  })

  it.each(['basketball', 'soccer', 'track-sprints-jumps', 'swimming'])(
    'writes no "First game" or "First meet" at the end of the %s strip',
    (sport) => {
      const rendered = render(<ProgramScreen sport={sport} {...PROGRAM} />, wrap)
      const text = screenText(rendered)
      expect(text).not.toMatch(/first\s+(game|meet)/i)
      expect(text).toContain('SHARPEN')
      expectNoForbiddenCopy(rendered)
    }
  )
})

describe('Program worst cases', () => {
  const wrap = { wrapper: AllTheProviders }

  it('shows the welcome line and a first week that runs into December, with nothing Done', () => {
    const rendered = render(<ProgramScreen {...PROGRAM_FIRST_WEEK} />, wrap)
    expect(rendered.getByText('Up next · Tomorrow · Lower Body Foundation')).toBeTruthy()
    expect(rendered.getByText('Nov 26 – Dec 2')).toBeTruthy()
    expect(rendered.getByLabelText(/^Mon, Nov 30, Power & Conditioning/)).toBeTruthy()
    expect(rendered.queryByText(/Done/)).toBeNull()
    expectNoForbiddenCopy(rendered)
  })

  it('steps the slider with the screen reader, a week at a time, with no total in its value', () => {
    const onShowWeek = jest.fn()
    const rendered = render(<ProgramScreen {...PROGRAM} onShowWeek={onShowWeek} />, wrap)
    const slider = rendered.getByTestId('program-season')
    expect(slider.props.accessibilityActions).toEqual([
      { name: 'increment' },
      { name: 'decrement' },
    ])
    stepSeason(rendered, 'increment')
    expect(onShowWeek).toHaveBeenLastCalledWith(5)
    const stepped = rendered.getByTestId('program-season')
    expect(stepped.props.accessibilityValue.text).toBe('Week 5, Train, locked')
    expect(stepped.props.accessibilityValue.text).not.toMatch(/of \d/)
    stepSeason(rendered, 'decrement')
    stepSeason(rendered, 'decrement')
    expect(onShowWeek).toHaveBeenLastCalledWith(3)
    expect(rendered.getByTestId('program-week-title').props.accessibilityLabel).toBe(
      'Week 3 · Nov 16 – Nov 22'
    )
    // Nothing before week 1
    stepSeason(rendered, 'decrement')
    stepSeason(rendered, 'decrement')
    stepSeason(rendered, 'decrement')
    expect(rendered.getByTestId('program-season').props.accessibilityValue.now).toBe(1)
  })

  it('goes to the week under a tap, measured from the caret in the middle', () => {
    const rendered = render(<ProgramScreen {...PROGRAM} />, wrap)
    // 370pt wide: the caret is at 185 on week 4, weeks 34pt apart; 340 is 4.6 weeks right
    fireEvent.press(rendered.getByTestId('program-season-tap', { includeHiddenElements: true }), {
      nativeEvent: { locationX: 340 },
    })
    expect(rendered.getByTestId('program-season').props.accessibilityValue.now).toBe(9)
  })

  it('takes a sideways drag from the scroll but leaves a vertical one alone', () => {
    // Whether the strip claims a finger that moved (dx, dy) from where it went down
    const claims = (dx: number, dy: number) => {
      const rendered = render(<ProgramScreen {...PROGRAM} />, wrap)
      const capture = rendered.getByTestId('program-season').props
        .onMoveShouldSetResponderCapture as (e: unknown) => boolean
      return capture({
        nativeEvent: { locationX: 100 + dx, touches: [], changedTouches: [] },
        touchHistory: {
          numberActiveTouches: 1,
          indexOfSingleActiveTouch: 0,
          mostRecentTimeStamp: 1,
          touchBank: [
            {
              touchActive: true,
              startPageX: 100,
              startPageY: 100,
              startTimeStamp: 0,
              currentPageX: 100 + dx,
              currentPageY: 100 + dy,
              currentTimeStamp: 1,
              previousPageX: 100,
              previousPageY: 100,
              previousTimeStamp: 0,
            },
          ],
        },
      })
    }
    expect(claims(3, 30)).toBe(false)
    expect(claims(20, 30)).toBe(false)
    expect(claims(4, 1)).toBe(false)
    expect(claims(30, 5)).toBe(true)
    expect(claims(-30, 5)).toBe(true)
  })

  it('opens a scrubbed week: its own schedule, its sessions, and a way back to this week', () => {
    const onOpenWeekSchedule = jest.fn()
    const rendered = render(
      <ProgramScreen {...PROGRAM} week={7} onOpenWeekSchedule={onOpenWeekSchedule} />,
      wrap
    )
    expect(rendered.getByTestId('program-week-title').props.accessibilityLabel).toBe(
      'Week 7 · Dec 14 – Dec 20, locked'
    )
    fireEvent.press(rendered.getByTestId('program-view-week'))
    expect(onOpenWeekSchedule).toHaveBeenCalledWith(7)
    expect(rendered.getByText('Back to this week')).toBeTruthy()
  })

  it('keeps the scorebug on the shown week: words at 0.72 when locked, a tap brings it home', () => {
    const theme = sportTheme('basketball', 'chalkboard')
    const rendered = render(<ProgramScreen {...PROGRAM} />, wrap)
    stepSeason(rendered, 'increment')
    // Week 5 is Train, locked: the numeral is in the words at 0.72, never a phase ink
    expect(
      rendered.getByTestId('program-scorebug-week-value', { includeHiddenElements: true })
    ).toHaveTextContent('5')
    const value = flatStyle(
      rendered.getByTestId('program-scorebug-week-value', { includeHiddenElements: true })
    )
    expect(value.color).toBe(theme.chalk.hex)
    expect(value.opacity).toBe(MUTED_ALPHA)
    // A keyboard or reader step swaps the number with no wipe
    expect(
      rendered.queryByTestId('program-scorebug-week-value-leaving', {
        includeHiddenElements: true,
      })
    ).toBeNull()
    // The card drops "Week 5": the scorebug says it. The reader still hears it.
    expect(rendered.getByText('Nov 30 – Dec 6')).toBeTruthy()
    expect(rendered.getByTestId('program-week-title').props.accessibilityLabel).toBe(
      'Week 5 · Nov 30 – Dec 6, locked'
    )
    const bug = rendered.getByTestId('program-scorebug')
    expect(bug.props.accessibilityLabel).toBe('Week 5. Back to this week.')
    expect(
      rendered.queryByTestId('program-scorebug-chevron', {
        includeHiddenElements: true,
      })
    ).toBeNull()
    fireEvent.press(bug)
    expect(rendered.getByTestId('program-season').props.accessibilityValue.now).toBe(4)
    expect(rendered.getByTestId('program-scorebug').props.accessibilityLabel).toBe('Week 4.')
  })

  it("gives the locked week's tally mark the phase ink, and everything else on it the words", () => {
    const rendered = render(<ProgramScreen {...PROGRAM} week={6} />, wrap)
    const tally = rendered.getByTestId('program-season-tally', {
      includeHiddenElements: true,
    })
    const train = phaseMarker('basketball', 'chalkboard', 'Train').hex
    const words = sportTheme('basketball', 'chalkboard').chalk.hex
    // Both passes of the tally carry Train's ink, though Train is locked
    expect(tally.findAll((n) => n.props.stroke === train).length).toBeGreaterThanOrEqual(2)
    expect(tally.findAll((n) => n.props.stroke === words)).toHaveLength(0)
    // The trail is cut by phase: locked Train in the words at 0.52, unlocked Build in its ink
    const trainTrail = rendered.getByTestId('program-season-trail-train', {
      includeHiddenElements: true,
    })
    expect(flatStyle(trainTrail).backgroundColor).toBe(words)
    expect(flatStyle(trainTrail).opacity).toBe(0.52)
    const buildTrail = rendered.getByTestId('program-season-trail-build', {
      includeHiddenElements: true,
    })
    expect(flatStyle(buildTrail).backgroundColor).toBe(
      phaseMarker('basketball', 'chalkboard', 'Build').hex
    )
  })

  it('keeps words you read on a locked phase at 0.72, never fainter', () => {
    const rendered = render(<ProgramScreen {...PROGRAM} />, wrap)
    const words = sportTheme('basketball', 'chalkboard').chalk.hex
    const tape = rendered.getByTestId('program-season-tape-words', {
      includeHiddenElements: true,
    })
    const wordsText = tape.findAll(
      (n) => n.props.fill === words && typeof n.props.fillOpacity === 'number'
    )
    // Phase names and week numbers: at least TRAIN, SHARPEN and the locked weeks
    expect(wordsText.length).toBeGreaterThan(8)
    expect(Math.min(...wordsText.map((n) => n.props.fillOpacity as number))).toBeGreaterThanOrEqual(
      MUTED_ALPHA
    )
  })

  it('steps a week with a sideways swipe on the week card, and the ruler follows', () => {
    // dx from touch-down; a short quick flick counts too; vertical and tiny moves don't
    expect(cardSwipeWeek(4, -80, 0, 1, 12)).toBe(5)
    expect(cardSwipeWeek(4, 80, 0, 1, 12)).toBe(3)
    expect(cardSwipeWeek(4, -55, 0, 1, 12)).toBe(5)
    expect(cardSwipeWeek(4, -30, -0.6, 1, 12)).toBe(5)
    expect(cardSwipeWeek(4, -30, -0.1, 1, 12)).toBe(4)
    expect(cardSwipeWeek(4, -20, -2, 1, 12)).toBe(4)
    expect(cardSwipeWeek(12, -80, 0, 1, 12)).toBe(12)
    expect(cardSwipeWeek(1, 80, 0, 1, 12)).toBe(1)

    const onShowWeek = jest.fn()
    const rendered = render(<ProgramScreen {...PROGRAM} onShowWeek={onShowWeek} />, wrap)
    const card = () => rendered.getByTestId('program-week-swipe').props
    // A 55pt flick to the left: the card takes it after 12pt, and the
    // whole 55 from touch-down counts, not the 40 after the take.
    act(() => {
      card().onStartShouldSetResponderCapture(fingerAt(200, 100, 0))
    })
    expect(card().onMoveShouldSetResponder(fingerAt(185, 101, 16))).toBe(true)
    act(() => {
      card().onResponderGrant(fingerAt(185, 101, 16))
      card().onResponderMove(fingerAt(150, 101, 40))
      card().onResponderRelease(fingerAt(145, 101, 44))
    })
    expect(onShowWeek).toHaveBeenLastCalledWith(5)
    expect(rendered.getByTestId('program-season').props.accessibilityValue.now).toBe(5)

    // A vertical swipe stays the scroll's
    onShowWeek.mockClear()
    act(() => {
      card().onStartShouldSetResponderCapture(fingerAt(200, 100, 100))
    })
    expect(card().onMoveShouldSetResponder(fingerAt(206, 170, 130))).toBe(false)
    expect(onShowWeek).not.toHaveBeenCalled()
  })

  it('jumps to the week under a web click that has no locationX, and never emits NaN', () => {
    const onShowWeek = jest.fn()
    const rendered = render(<ProgramScreen {...PROGRAM} onShowWeek={onShowWeek} />, wrap)
    const tap = () => rendered.getByTestId('program-season-tap', { includeHiddenElements: true })
    // 370pt wide: the caret at 185 is on week 4; 300 is 115pt right, three weeks and a bit
    fireEvent.press(tap(), {
      nativeEvent: { clientX: 320 },
      currentTarget: { getBoundingClientRect: () => ({ left: 20 }) },
    })
    expect(onShowWeek).toHaveBeenLastCalledWith(7)
    // No coordinates at all: nothing happens
    onShowWeek.mockClear()
    fireEvent.press(tap(), { nativeEvent: {} })
    expect(onShowWeek).not.toHaveBeenCalled()
    expect(rendered.getByTestId('program-season').props.accessibilityValue.now).toBe(7)
  })

  it('moves with no motion after a keyboard or screen-reader step, and traces after a touch', () => {
    const rendered = render(<ProgramScreen {...PROGRAM} />, wrap)
    const fade = () =>
      flatStyle(rendered.getByTestId('program-this-week-fade', { includeHiddenElements: true }))
    const passOffset = () =>
      rendered
        .getByTestId('program-season-tally', { includeHiddenElements: true })
        .findAll((n) => typeof n.props.strokeDashoffset === 'number')[0]?.props.strokeDashoffset
    // A screen-reader step: Back to this week shows at once, the tally is already drawn
    stepSeason(rendered, 'increment')
    expect(fade().opacity).toBe(1)
    expect(passOffset()).toBe(0)
    // A keyboard press on Back to this week: no cross-fade, no wipe
    fireEvent.press(rendered.getByText('Back to this week'), { nativeEvent: { type: 'keyup' } })
    expect(rendered.getByTestId('program-season').props.accessibilityValue.now).toBe(4)
    expect(
      rendered.queryAllByTestId('cross-fade-leaving', { includeHiddenElements: true })
    ).toEqual([])
    expect(
      rendered.queryByTestId('program-scorebug-week-value-leaving', {
        includeHiddenElements: true,
      })
    ).toBeNull()
    // A tap: the tally traces from its start, the card cross-fades, the number wipes
    fireEvent.press(rendered.getByTestId('program-season-tap', { includeHiddenElements: true }), {
      nativeEvent: { locationX: 185 + 34 },
    })
    expect(rendered.getByTestId('program-season').props.accessibilityValue.now).toBe(5)
    expect(passOffset()).toBeGreaterThan(0)
    expect(fade().opacity).toBe(0)
    expect(
      rendered.queryAllByTestId('cross-fade-leaving', { includeHiddenElements: true }).length
    ).toBeGreaterThan(0)
    expect(
      rendered.getByTestId('program-scorebug-week-value-leaving', { includeHiddenElements: true })
    ).toHaveTextContent('4')
    // A touch on Back to this week (from outside the ruler) traces the Double Pass too
    fireEvent.press(rendered.getByText('Back to this week'), { nativeEvent: { type: 'press' } })
    expect(rendered.getByTestId('program-season').props.accessibilityValue.now).toBe(4)
    expect(passOffset()).toBeGreaterThan(0)
  })

  it('writes Back to this week in the live phase ink, already shown when Program opens away', () => {
    const rendered = render(<ProgramScreen {...PROGRAM} week={7} />, wrap)
    expect(flatStyle(rendered.getByText('Back to this week')).color).toBe(
      phaseMarker('basketball', 'chalkboard', 'Build').hex
    )
    // Back from a schedule on week 7: the way home is there, not fading in
    expect(
      flatStyle(rendered.getByTestId('program-this-week-fade', { includeHiddenElements: true }))
        .opacity
    ).toBe(1)
    expect(WEEK_PITCH).toBe(34)
  })

  it('snaps with a 220ms ease-out that never overshoots, even retargeted mid-flight', () => {
    expect(SNAP_MS).toBeLessThan(300)
    // y control points in [0, 1]: the curve can't leave its range
    expect([SNAP_BEZIER[1], SNAP_BEZIER[3]].every((y) => y >= 0 && y <= 1)).toBe(true)
    const ease = cubicBezier(...SNAP_BEZIER)
    // withTiming: from where the tape is to the target over SNAP_MS, with no carried velocity
    const run = (from: number, to: number, ms: number) =>
      Array.from({ length: ms + 1 }, (_, t) => from + (to - from) * ease(Math.min(1, t / SNAP_MS)))
    // Uninterrupted, 4 to 7: lands at 220ms, never past 7
    const straight = run(4, 7, SNAP_MS)
    expect(Math.max(...straight)).toBeLessThanOrEqual(7 + 1e-9)
    expect(straight[SNAP_MS]).toBeCloseTo(7, 6)
    // Retargeted at 60ms to 5: starts again from where it is, lands 220ms later, never past 5
    const before = run(4, 7, 60)
    const at = before[60]
    const after = run(at, 5, SNAP_MS)
    expect(after[SNAP_MS]).toBeCloseTo(5, 6)
    const overshoot = Math.max(0, ...after.map((v) => (at > 5 ? 5 - v : v - 5)))
    expect(overshoot).toBeLessThan(1e-9)
  })

  it('ignores the click a mouse drag leaves behind, and still takes a plain tap', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(10_000)
    try {
      const onShowWeek = jest.fn()
      const rendered = render(<ProgramScreen {...PROGRAM} onShowWeek={onShowWeek} />, wrap)
      const strip = () => rendered.getByTestId('program-season').props
      const tap = () => rendered.getByTestId('program-season-tap', { includeHiddenElements: true })
      // Drag left from week 4 to week 7, slowing to a stop before letting go
      act(() => {
        strip().onStartShouldSetResponderCapture(dragAt(200, 200, 0, 0))
        strip().onResponderGrant(dragAt(200, 200, 10, 10))
        strip().onResponderMove(dragAt(150, 200, 20, 10))
        strip().onResponderMove(dragAt(98, 150, 30, 20))
        strip().onResponderMove(dragAt(98, 98, 300, 30))
        strip().onResponderRelease(dragAt(98, 98, 300, 300))
      })
      expect(onShowWeek).toHaveBeenLastCalledWith(7)
      // The browser's trailing click lands on the tape's left side: ignored
      onShowWeek.mockClear()
      fireEvent.press(tap(), { nativeEvent: { locationX: 20 } })
      expect(onShowWeek).not.toHaveBeenCalled()
      expect(rendered.getByTestId('program-season').props.accessibilityValue.now).toBe(7)
      // A plain tap a moment later works: 20 is 4.9 weeks left of the caret on week 7
      now.mockReturnValue(10_500)
      fireEvent.press(tap(), { nativeEvent: { locationX: 20 } })
      expect(onShowWeek).toHaveBeenLastCalledWith(2)
    } finally {
      now.mockRestore()
    }
  })

  it('steps a week on a 24pt flick in 20ms with a single move', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(5_000)
    try {
      const onShowWeek = jest.fn()
      const rendered = render(<ProgramScreen {...PROGRAM} onShowWeek={onShowWeek} />, wrap)
      const card = () => rendered.getByTestId('program-week-swipe').props
      act(() => {
        card().onStartShouldSetResponderCapture(fingerAt(200, 100, 0))
      })
      now.mockReturnValue(5_020)
      expect(card().onMoveShouldSetResponder(fingerAt(176, 101, 20))).toBe(true)
      act(() => {
        card().onResponderGrant(fingerAt(176, 101, 20))
        card().onResponderRelease(fingerAt(176, 101, 20))
      })
      expect(onShowWeek).toHaveBeenLastCalledWith(5)
    } finally {
      now.mockRestore()
    }
  })

  it('tells a keyboard press from a click, and keeps the trail tapered and the words clear of the fade', () => {
    expect(pressedByKeyboard({ nativeEvent: { type: 'keyup' } })).toBe(true)
    expect(pressedByKeyboard({ nativeEvent: { type: 'click', detail: 0 } })).toBe(true)
    expect(pressedByKeyboard({ nativeEvent: { type: 'click', detail: 1 } })).toBe(false)
    expect(pressedByKeyboard({ nativeEvent: {} })).toBe(false)
    // Broad when slow, sleek when fast, within bounds
    expect(trailTaper(0)).toBeGreaterThan(trailTaper(1))
    expect(trailTaper(0)).toBeLessThanOrEqual(1.25)
    expect(trailTaper(-10)).toBeGreaterThanOrEqual(0.55)
    // The fade is narrow and covers only the marks: the words are a layer above it
    expect(EDGE_FADE).toBeLessThanOrEqual(18)
    const rendered = render(<ProgramScreen {...PROGRAM} />, wrap)
    const marks = rendered.getByTestId('program-season-tape', { includeHiddenElements: true })
    const wordsLayer = rendered.getByTestId('program-season-tape-words', {
      includeHiddenElements: true,
    })
    const hasNumber = (n: { props: { children?: unknown } }) => n.props.children === '4'
    expect(marks.findAll(hasNumber)).toHaveLength(0)
    expect(wordsLayer.findAll(hasNumber).length).toBeGreaterThan(0)
    // A keyboard step leaves no trail behind
    stepSeason(rendered, 'increment')
    const trail = rendered.getByTestId('program-season-trail-build', {
      includeHiddenElements: true,
    })
    expect(flatStyle(trail).width).toBe(0)
  })

  it('clears an in-flight drag trail at once when returning home by keyboard', () => {
    const reanimated =
      jest.requireMock<typeof import('../../../../jest/reanimatedMock')>('react-native-reanimated')
    const cancelSpy = jest.spyOn(reanimated, 'cancelAnimation')
    // Keep trailTail mid-flight (lagging behind trailHead) when its 270ms wipe runs.
    const timingSpy = jest
      .spyOn(reanimated, 'withTiming')
      .mockImplementation((to: unknown, cfg?: { duration?: number }) => {
        return typeof to === 'number' && cfg?.duration === 270 && to > 5 ? 4.5 : to
      })
    try {
      const rendered = render(<ProgramScreen {...PROGRAM} />, wrap)
      const strip = () => rendered.getByTestId('program-season').props
      const dragToWeek7 = () => {
        act(() => {
          strip().onStartShouldSetResponderCapture(dragAt(200, 200, 0, 0))
          strip().onResponderGrant(dragAt(200, 200, 10, 10))
          strip().onResponderMove(dragAt(150, 200, 20, 10))
          strip().onResponderMove(dragAt(98, 150, 30, 20))
          strip().onResponderMove(dragAt(98, 98, 300, 30))
          strip().onResponderRelease(dragAt(98, 98, 300, 300))
        })
      }
      const trailWidths = () => [
        flatStyle(
          rendered.getByTestId('program-season-trail-build', { includeHiddenElements: true })
        ).width,
        flatStyle(
          rendered.getByTestId('program-season-trail-train', { includeHiddenElements: true })
        ).width,
      ]

      // Drag from Week 4 to Week 7: a trail is mid-flight across Train
      dragToWeek7()
      expect(rendered.getByTestId('program-season').props.accessibilityValue.now).toBe(7)
      expect(Math.max(...trailWidths().map((w) => Number(w ?? 0)))).toBeGreaterThan(0)

      // Keyboard activation (detail: 0) on Back to this week clears the in-flight trail immediately
      cancelSpy.mockClear()
      fireEvent.press(rendered.getByText('Back to this week'), {
        nativeEvent: { type: 'click', detail: 0 },
      })
      // Re-render so the Jest Reanimated mock re-evaluates useAnimatedStyle after the effect ran.
      rendered.rerender(<ProgramScreen {...PROGRAM} />)
      expect(rendered.getByTestId('program-season').props.accessibilityValue.now).toBe(4)
      expect(cancelSpy).toHaveBeenCalled()
      expect(trailWidths()).toEqual([0, 0])

      // Same when returning home via keyboard on the Scorebug
      dragToWeek7()
      rendered.rerender(<ProgramScreen {...PROGRAM} />)
      expect(Math.max(...trailWidths().map((w) => Number(w ?? 0)))).toBeGreaterThan(0)
      cancelSpy.mockClear()
      fireEvent.press(rendered.getByTestId('program-scorebug'), {
        nativeEvent: { type: 'click', detail: 0 },
      })
      rendered.rerender(<ProgramScreen {...PROGRAM} />)
      expect(rendered.getByTestId('program-season').props.accessibilityValue.now).toBe(4)
      expect(cancelSpy).toHaveBeenCalled()
      expect(trailWidths()).toEqual([0, 0])
    } finally {
      timingSpy.mockRestore()
      cancelSpy.mockRestore()
    }
  })

  it('brings the slider home from "Back to this week" and from the Program tab', () => {
    const onSelectTab = jest.fn()
    const rendered = render(<ProgramScreen {...PROGRAM} onSelectTab={onSelectTab} />, wrap)
    const step = () => stepSeason(rendered, 'increment')
    step()
    step()
    expect(rendered.getByTestId('program-week-title').props.accessibilityLabel).toBe(
      'Week 6 · Dec 7 – Dec 13, locked'
    )
    fireEvent.press(rendered.getByText('Back to this week'))
    expect(rendered.getByTestId('program-week-title').props.accessibilityLabel).toBe(
      'This week · Nov 23 – Nov 29'
    )
    expect(rendered.queryByText('Back to this week')).toBeNull()
    step()
    fireEvent.press(rendered.getByTestId('tab-program'))
    expect(onSelectTab).toHaveBeenCalledWith('program')
    expect(rendered.getByTestId('program-season').props.accessibilityValue.now).toBe(4)
  })

  it('marks a locked week: lock glyph in the words, one line naming the check-in, muted rows that still open', () => {
    const theme = sportTheme('basketball', 'whiteboard')
    const onOpenSession = jest.fn()
    const rendered = render(
      <ProgramScreen
        sport="basketball"
        scheme="whiteboard"
        {...PROGRAM}
        week={PROGRAM_LOCKED_WEEK}
        onOpenSession={onOpenSession}
      />,
      wrap
    )
    expect(rendered.getByTestId('program-week-title').props.accessibilityLabel).toBe(
      'Week 9 · Dec 28 – Jan 3, locked'
    )
    const lock = rendered.getByTestId('program-week-lock', {
      includeHiddenElements: true,
    })
    // The words colour, never the marker
    expect(String(lock.props.stroke ?? lock.props.color)).toBe(theme.ink.hex)
    expect(String(lock.props.stroke ?? lock.props.color)).not.toBe(theme.marker.hex)
    expect(rendered.getByTestId('program-week-locked')).toHaveTextContent(
      'Unlocks after your Train check-in.'
    )
    expect(rendered.getByTestId('program-season').props.accessibilityValue.text).toBe(
      'Week 9, Sharpen, locked'
    )
    const row = rendered.getByLabelText(
      'Mon, Dec 28, Lower Body Foundation, 45 min · 5 exercises, locked. Open workout.'
    )
    expect(flatStyle(rendered.getByText('Lower Body Foundation')).opacity).toBe(0.72)
    fireEvent.press(row)
    expect(onOpenSession).toHaveBeenCalledWith('t-9-1')
    expectNoForbiddenCopy(rendered)
  })

  it('wraps the longest names inside their rows', () => {
    const rendered = render(<ProgramScreen {...PROGRAM_LONGEST_NAMES} />, wrap)
    const name = rendered.getByText('Total Body Power, Conditioning & Single-Leg Stability')
    expect(name.props.numberOfLines).toBe(2)
    expect(rendered.getByText('Upper Body Push/Pull Strength & Anti-Rotation Core')).toBeTruthy()
  })

  it('cross-fades a tap on the strip, and just swaps a screen-reader step or under Reduce Motion', () => {
    const rendered = render(<ProgramScreen {...PROGRAM} />, wrap)
    const titles = () =>
      rendered.getAllByTestId('program-week-title', {
        includeHiddenElements: true,
      })
    fireEvent.press(
      rendered.getByTestId('program-season-tap', {
        includeHiddenElements: true,
      }),
      {
        nativeEvent: { locationX: 340 },
      }
    )
    // The week it left fades out above, hidden from touch and the screen reader
    expect(titles()).toHaveLength(2)
    expect(rendered.getAllByTestId('program-week-title')).toHaveLength(1)
    // A step from the screen reader (or the arrow keys) swaps with no fade
    stepSeason(rendered, 'decrement')
    expect(titles()).toHaveLength(1)

    mockReduced.value = true
    const still = render(<ProgramScreen {...PROGRAM} />, wrap)
    fireEvent.press(still.getByTestId('program-season-tap', { includeHiddenElements: true }), {
      nativeEvent: { locationX: 340 },
    })
    expect(
      still.getAllByTestId('program-week-title', {
        includeHiddenElements: true,
      })
    ).toHaveLength(1)
  })

  it('clips the week fading out to the height of the week coming in, then stops clipping', () => {
    jest.useFakeTimers()
    try {
      clipsTheLeavingWeek()
    } finally {
      jest.useRealTimers()
    }
  })

  function clipsTheLeavingWeek() {
    const rendered = render(<ProgramScreen {...PROGRAM} />, wrap)
    const frames = () => rendered.getAllByTestId('cross-fade', { includeHiddenElements: true })
    const overflow = (node: { props: { style?: StyleProp<ViewStyle> } }) =>
      StyleSheet.flatten(node.props.style)?.overflow
    expect(frames().map(overflow)).toEqual(['visible', 'visible'])
    fireEvent.press(
      rendered.getByTestId('program-season-tap', {
        includeHiddenElements: true,
      }),
      {
        nativeEvent: { locationX: 340 },
      }
    )
    // While the old week fades out over the new one, the frame (sized by the
    // week coming in, the one layer in the flow) hides what spills past it
    expect(
      rendered.getAllByTestId('cross-fade-leaving', {
        includeHiddenElements: true,
      })
    ).toHaveLength(2)
    expect(frames().map(overflow)).toEqual(['hidden', 'hidden'])
    act(() => jest.advanceTimersByTime(500))
    expect(
      rendered.queryAllByTestId('cross-fade-leaving', {
        includeHiddenElements: true,
      })
    ).toHaveLength(0)
    expect(frames().map(overflow)).toEqual(['visible', 'visible'])
  }

  it('shows no lock on an open week', () => {
    const rendered = render(<ProgramScreen {...PROGRAM} week={2} />, wrap)
    expect(rendered.getByTestId('program-week-title').props.accessibilityLabel).toBe(
      'Week 2 · Nov 9 – Nov 15'
    )
    expect(
      rendered.queryByTestId('program-week-lock', {
        includeHiddenElements: true,
      })
    ).toBeNull()
    expect(rendered.queryByTestId('program-week-locked')).toBeNull()
  })

  it('points to the Week view when the week has no free day on this month', () => {
    const onChangeView = jest.fn()
    const onCancelMove = jest.fn()
    const rendered = render(
      <ProgramMonthScreen
        {...MONTH_MOVING_NO_FREE_DAY}
        onChangeView={onChangeView}
        onCancelMove={onCancelMove}
      />,
      wrap
    )
    expect(rendered.getByTestId('program-month-move-hint')).toHaveTextContent(
      'No free day this week in November.'
    )
    const action = rendered.getByTestId('program-month-move-in-week')
    expect(action).toHaveTextContent('Use the Week view')
    expect(action.props.accessibilityLabel).toBe('Move Power & Conditioning in the Week view')
    fireEvent.press(action)
    expect(onChangeView).toHaveBeenCalledWith('week')
    fireEvent.press(rendered.getByTestId('program-month-cancel-move'))
    expect(onCancelMove).toHaveBeenCalledTimes(1)
  })

  it('reschedules on the month: Reschedule picks the workout up, a free date takes it', () => {
    const onReschedule = jest.fn()
    const idle = render(
      <ProgramMonthScreen
        {...MONTH}
        selected={{ ...MONTH.selected!, canMove: true }}
        onReschedule={onReschedule}
      />,
      wrap
    )
    fireEvent.press(idle.getByTestId('program-month-reschedule'))
    expect(onReschedule).toHaveBeenCalledTimes(1)
    expect(idle.queryByTestId('program-month-drop-26')).toBeNull()
    idle.unmount()

    const onDropOnDate = jest.fn()
    const onCancelMove = jest.fn()
    const onSelectDate = jest.fn()
    const moving = render(
      <ProgramMonthScreen
        {...MONTH_MOVING}
        onDropOnDate={onDropOnDate}
        onCancelMove={onCancelMove}
        onSelectDate={onSelectDate}
      />,
      wrap
    )
    expect(moving.getByTestId('program-month-move-hint')).toHaveTextContent(
      'Tap a free day this week (Sun–Sat) to move it.'
    )
    expect(moving.queryByTestId('program-month-reschedule')).toBeNull()
    expect(moving.getByTestId('program-month-drop-26').props.accessibilityLabel).toBe(
      'Move Lower Body Foundation to Thu, Nov 26'
    )
    fireEvent.press(moving.getByTestId('program-month-drop-26'))
    expect(onDropOnDate).toHaveBeenCalledWith(26)
    // A date with a session can't be picked while moving, and a past date isn't a drop
    fireEvent.press(moving.getByTestId('program-month-date-27'))
    expect(onSelectDate).not.toHaveBeenCalled()
    expect(moving.queryByTestId('program-month-drop-19')).toBeNull()
    // A free day in the next week isn't a drop: a workout only moves within its week
    expect(moving.queryByTestId('program-month-drop-29')).toBeNull()
    fireEvent.press(moving.getByTestId('program-month-cancel-move'))
    expect(onCancelMove).toHaveBeenCalledTimes(1)
  })

  it('offers no Reschedule for a workout that cannot move', () => {
    const rendered = render(
      <ProgramMonthScreen {...MONTH} selected={{ ...MONTH.selected!, canMove: false }} />,
      wrap
    )
    expect(rendered.queryByTestId('program-month-reschedule')).toBeNull()
  })

  it('shows no selected-day card in a month with nothing left to do', () => {
    const rendered = render(<ProgramMonthScreen {...MONTH} today={null} selected={null} />, wrap)
    expect(rendered.queryByTestId('program-month-selected-day')).toBeNull()
    expect(rendered.getByTestId('program-month-date-25').props.accessibilityLabel).toBe(
      'Wed, Nov 25'
    )
  })
})
