import React, { useState } from 'react'
import { ScrollView } from 'react-native'
import { act, fireEvent, render, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { monthGrid, monthOf } from '../../../lib/monthCalendar'
import { dateToDayNumber } from '../../../lib/weeksOnPlan'
import { SystemThemeProvider, TextScalePreview } from '../../system'
import {
  MonthCalendar,
  dayAtPoint,
  pointOfDay,
  type CalendarMark,
  type CalendarSchedule,
  type MonthCalendarProps,
} from '../MonthCalendar'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../jest/reanimatedMock'))
let mockReduced = true
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced }))

const TODAY = dateToDayNumber('2026-12-17')
const FIRST = dateToDayNumber('2025-11-12')
const DECEMBER = monthOf(TODAY)
const day = (date: string) => `calendar-day-${dateToDayNumber(date)}`

function Calendar({ scale = 1, ...props }: Partial<MonthCalendarProps> & { scale?: number }) {
  const [month, setMonth] = useState(DECEMBER)
  const [choosing, setChoosing] = useState(false)
  return (
    <TamaguiProvider config={config}>
      <TextScalePreview scale={scale}>
        <SystemThemeProvider sport="basketball" scheme="chalkboard">
          <MonthCalendar
            today={TODAY}
            firstDay={FIRST}
            month={month}
            onChangeMonth={setMonth}
            choosing={choosing}
            onChoosing={setChoosing}
            selectedDay={null}
            onSelectDay={() => {}}
            onReturn={() => setMonth(DECEMBER)}
            returnLabel="This week"
            marksOf={() => []}
            doneIn={() => 0}
            labelOf={(d, marks) => `day ${d}, ${marks?.length ?? 'unknown'} marks`}
            {...props}
          />
        </SystemThemeProvider>
      </TextScalePreview>
    </TamaguiProvider>
  )
}

describe('MonthCalendar', () => {
  it('lets the athlete tap from their first day to today, and nothing outside', () => {
    const onSelectDay = jest.fn()
    const view = render(<Calendar onSelectDay={onSelectDay} />)
    fireEvent.press(view.getByTestId(day('2026-12-17')))
    // The last days of November finish December's first week
    fireEvent.press(view.getByTestId(day('2026-11-30')))
    expect(onSelectDay.mock.calls).toEqual([[TODAY], [dateToDayNumber('2026-11-30')]])
    expect(view.queryByTestId(day('2026-12-18'))).toBeNull()
  })

  it('stops at the first day of the first month', () => {
    const november = monthOf(FIRST)
    const view = render(<Calendar month={november} />)
    expect(view.getByTestId(day('2025-11-12'))).toBeTruthy()
    expect(view.queryByTestId(day('2025-11-11'))).toBeNull()
    expect(view.getByTestId('calendar-previous').props.accessibilityState).toMatchObject({
      disabled: true,
    })
  })

  it('gives each day its own marks to say', () => {
    const marks: CalendarMark[] = [
      { id: 'a', day: TODAY, status: 'not-finished' },
      { id: 'b', day: TODAY, status: 'done' },
      { id: 'c', day: TODAY - 1, status: 'done' },
    ]
    const view = render(<Calendar marksOf={(month) => (month === DECEMBER ? marks : [])} />)
    const label = (id: string) => view.getByTestId(id).props.accessibilityLabel
    expect([label(day('2026-12-17')), label(day('2026-12-16')), label(day('2026-12-15'))]).toEqual([
      `day ${TODAY}, 2 marks`,
      `day ${TODAY - 1}, 1 marks`,
      `day ${TODAY - 2}, 0 marks`,
    ])
  })

  it('says which day is picked, and offers the way back', () => {
    const onReturn = jest.fn()
    const view = render(<Calendar selectedDay={TODAY - 2} onReturn={onReturn} />)
    expect(view.getByTestId(day('2026-12-15')).props.accessibilityState).toMatchObject({
      selected: true,
    })
    fireEvent.press(view.getByTestId('calendar-return'))
    expect(onReturn).toHaveBeenCalledTimes(1)
  })

  it('turns the page by the arrows, never past today', () => {
    const view = render(<Calendar />)
    expect(view.getByTestId('calendar-next').props.accessibilityState).toMatchObject({
      disabled: true,
    })
    expect(view.queryByTestId('calendar-return')).toBeNull()
    fireEvent.press(view.getByTestId('calendar-previous'))
    expect(view.getByTestId('calendar-title')).toHaveTextContent('November 2026')
    fireEvent.press(view.getByTestId('calendar-next'))
    expect(view.getByTestId('calendar-title')).toHaveTextContent('December 2026')
  })

  it('turns the page by a swipe, once it comes to rest', () => {
    jest.useFakeTimers()
    try {
      const onChangeMonth = jest.fn()
      const view = render(<Calendar onChangeMonth={onChangeMonth} />)
      const pager = view.getByTestId('calendar-pager')
      const width = view.getByTestId('calendar-page').props.style.width as number
      const months = DECEMBER - monthOf(FIRST)
      const scrollTo = (page: number) =>
        fireEvent.scroll(pager, { nativeEvent: { contentOffset: { x: page * width, y: 0 } } })
      fireEvent(pager, 'scrollBeginDrag')
      scrollTo(months - 0.6)
      expect(onChangeMonth).not.toHaveBeenCalled()
      scrollTo(months - 1)
      jest.advanceTimersByTime(200)
      expect(onChangeMonth.mock.calls).toEqual([[DECEMBER - 1]])
    } finally {
      jest.useRealTimers()
    }
  })

  describe('where the pages are', () => {
    beforeEach(() => jest.useFakeTimers())
    afterEach(() => {
      jest.useRealTimers()
      mockReduced = true
    })
    const pagerOf = (view: ReturnType<typeof render>) => {
      const pager = view.getByTestId('calendar-pager')
      const { instance } = view
        .UNSAFE_getAllByType(ScrollView)
        .find((node) => node.props.testID === 'calendar-pager')!
      const scrollTo = instance.scrollTo as jest.Mock
      scrollTo.mockClear()
      return {
        scrollTo,
        resize: (width: number) =>
          fireEvent(pager, 'layout', { nativeEvent: { layout: { width } } }),
        scroll: (x: number) =>
          fireEvent.scroll(pager, { nativeEvent: { contentOffset: { x, y: 0 } } }),
        touch: () => {
          fireEvent(pager, 'touchStart')
          fireEvent(pager, 'touchEnd')
        },
        drag: () => fireEvent(pager, 'scrollBeginDrag'),
      }
    }
    const shown = (view: ReturnType<typeof render>) => [
      view.getByTestId('calendar-title').props.children,
      view.getByTestId('calendar-page').props.style.width,
    ]
    const PAGES = DECEMBER - monthOf(FIRST)

    it('slides one month, and jumps further or with Reduce Motion', () => {
      mockReduced = false
      const view = render(<Calendar />)
      const { scrollTo, resize, scroll } = pagerOf(view)
      resize(400)
      scroll(PAGES * 400)
      scrollTo.mockClear()
      fireEvent.press(view.getByTestId('calendar-previous'))
      expect(scrollTo.mock.calls).toEqual([[{ x: (PAGES - 1) * 400, animated: true }]])
      scroll((PAGES - 1) * 400)
      scrollTo.mockClear()
      fireEvent.press(view.getByTestId('calendar-choose-month'))
      fireEvent.press(view.getByTestId(`calendar-month-${monthOf(FIRST)}`))
      expect(scrollTo.mock.calls).toEqual([[{ x: 0, animated: false }]])
      scroll(0)
      scrollTo.mockClear()
      mockReduced = true
      fireEvent.press(view.getByTestId('calendar-next'))
      expect(scrollTo.mock.calls).toEqual([[{ x: 400, animated: false }]])
    })

    it('ends a turn exactly on its page when it stops short', () => {
      mockReduced = false
      const view = render(<Calendar />)
      const { scrollTo, resize, scroll } = pagerOf(view)
      resize(400)
      scroll(PAGES * 400)
      fireEvent.press(view.getByTestId('calendar-previous'))
      scroll((PAGES - 0.94) * 400)
      scrollTo.mockClear()
      act(() => jest.advanceTimersByTime(1000))
      expect(scrollTo.mock.calls).toEqual([[{ x: (PAGES - 1) * 400, animated: false }]])
    })

    it.each(['touch', 'drag'] as const)(
      'stays on its month when a %s comes before a new width has settled',
      (hand) => {
        const view = render(<Calendar />)
        const pager = pagerOf(view)
        pager.resize(750)
        pager.scroll(PAGES * 750)
        pager.scrollTo.mockClear()
        pager.resize(375)
        expect(pager.scrollTo.mock.calls).toEqual([[{ x: PAGES * 375, animated: false }]])
        pager[hand]()
        act(() => jest.advanceTimersByTime(2000))
        expect(shown(view)).toEqual(['Dec 2026', 375])
      }
    )

    it.each(['touch', 'drag'] as const)(
      'stays on its month when a %s comes as an earlier month appears',
      (hand) => {
        const view = render(<Calendar firstDay={TODAY} />)
        const pager = pagerOf(view)
        pager.resize(400)
        pager.scrollTo.mockClear()
        view.rerender(<Calendar firstDay={TODAY - 20} />)
        expect(pager.scrollTo.mock.calls).toEqual([[{ x: 400, animated: false }]])
        pager[hand]()
        act(() => jest.advanceTimersByTime(2000))
        expect(shown(view)).toEqual(['December 2026', 400])
      }
    )

    it('never lands past the last month', () => {
      const view = render(<Calendar />)
      const pager = pagerOf(view)
      pager.resize(400)
      pager.drag()
      pager.scroll((PAGES + 3) * 400)
      act(() => jest.advanceTimersByTime(2000))
      expect(shown(view)).toEqual(['December 2026', 400])
    })
  })

  describe('a swipe still settling', () => {
    beforeEach(() => jest.useFakeTimers())
    afterEach(() => jest.useRealTimers())

    /** The calendar on October, with a swipe to September just let go. */
    const swiping = (props: Partial<MonthCalendarProps> = {}) => {
      const view = render(<Calendar {...props} />)
      fireEvent.press(view.getByTestId('calendar-previous'))
      fireEvent.press(view.getByTestId('calendar-previous'))
      act(() => jest.advanceTimersByTime(1000))
      const pager = view.getByTestId('calendar-pager')
      const width = view.getByTestId('calendar-page').props.style.width as number
      const first = monthOf(props.firstDay ?? FIRST)
      const scrollTo = (month: number) =>
        fireEvent.scroll(pager, {
          nativeEvent: { contentOffset: { x: (month - first) * width, y: 0 } },
        })
      fireEvent(pager, 'scrollBeginDrag')
      scrollTo(DECEMBER - 3)
      return { view, scrollTo }
    }
    const title = (view: ReturnType<typeof render>) => view.getByTestId('calendar-title')

    it('gives way to This week', () => {
      const { view, scrollTo } = swiping()
      fireEvent.press(view.getByTestId('calendar-return'))
      scrollTo(DECEMBER)
      act(() => jest.advanceTimersByTime(2000))
      expect(title(view)).toHaveTextContent('December 2026')
    })

    it('gives way to an earlier first month, and stays on the month shown', () => {
      const { view } = swiping()
      view.rerender(<Calendar firstDay={FIRST - 90} />)
      act(() => jest.advanceTimersByTime(2000))
      expect(title(view)).toHaveTextContent('October 2026')
    })

    it('counts from where it stops when it interrupts a turn', () => {
      const { view, scrollTo } = swiping()
      fireEvent.press(view.getByTestId('calendar-return'))
      // Caught on the way back, and let go on November
      fireEvent(view.getByTestId('calendar-pager'), 'scrollBeginDrag')
      scrollTo(DECEMBER - 1)
      act(() => jest.advanceTimersByTime(200))
      expect(title(view)).toHaveTextContent('November 2026')
    })
  })

  it('never calls a day empty when its month did not load', () => {
    const view = render(<Calendar marksOf={() => undefined} doneIn={() => null} />)
    expect(view.getByTestId(day('2026-12-17')).props.accessibilityLabel).toBe(
      `day ${TODAY}, unknown marks`
    )
    fireEvent.press(view.getByTestId('calendar-choose-month'))
    expect(view.getByRole('button', { name: 'December 2026, not loaded' })).toBeTruthy()
  })

  it('says which month is shown in the list, on the web too', () => {
    const view = render(<Calendar />)
    fireEvent.press(view.getByTestId('calendar-choose-month'))
    // Native reads the state, the web only `aria-pressed`
    const said = [DECEMBER, DECEMBER - 1].map((month) => {
      const id = `calendar-month-${month}`
      const [button] = view.UNSAFE_root.findAll(
        (node) => node.props.testID === id && 'aria-pressed' in node.props
      )
      return [button.props['aria-pressed'], button.props.accessibilityState]
    })
    expect(said).toEqual([
      [true, { selected: true }],
      [false, { selected: false }],
    ])
  })

  it('draws one cross at a time', () => {
    const marks: CalendarMark[] = ['a', 'b', 'c'].map((id) => ({ id, day: TODAY, status: 'done' }))
    const drawing = (crossOff: MonthCalendarProps['crossOff']) => {
      const view = render(<Calendar marksOf={() => marks} crossOff={crossOff} />)
      const hidden = { includeHiddenElements: true }
      const count = view.queryAllByTestId('calendar-cross-drawing', hidden).length
      view.unmount()
      return count
    }
    expect(drawing({ heldBack: ['a', 'b'], drawing: null })).toBe(0)
    expect(drawing({ heldBack: ['b'], drawing: 'a' })).toBe(1)
  })

  it('lists every month, newest year first, with what each finished', () => {
    const view = render(<Calendar doneIn={(month) => (month === DECEMBER ? 0 : 12)} />)
    const open = view.getByTestId('calendar-choose-month')
    expect(open.props.accessibilityLabel).toBe('December 2026. Choose a month')
    fireEvent.press(open)
    const list = within(view.getByTestId('calendar-months'))
    expect(list.getAllByRole('button')).toHaveLength(14)
    expect(list.getAllByRole('header').map((h) => h.props.children)).toEqual(['2026', '2025'])
    expect(list.getByText('None')).toBeTruthy()
    // The days are behind the list and out of reach
    expect(view.queryByTestId(day('2026-12-17'))).toBeNull()
    fireEvent.press(list.getByRole('button', { name: 'November 2025, 12 workouts done' }))
    expect(view.queryByTestId('calendar-months')).toBeNull()
    expect(view.getByTestId('calendar-title')).toHaveTextContent('November 2025')
  })

  it('has nothing to turn to in the first month', () => {
    const view = render(<Calendar firstDay={TODAY - 3} />)
    for (const id of ['choose-month', 'previous', 'next']) {
      expect(view.queryByTestId(`calendar-${id}`)).toBeNull()
    }
    expect(view.getByTestId('calendar-title')).toHaveTextContent('December 2026')
  })

  it('keeps one height for five and six weeks, and grows with large text', () => {
    const height = (props: React.ComponentProps<typeof Calendar>) => {
      const view = render(<Calendar {...props} />)
      const found = view.getByTestId('calendar-page').props.style.height as number
      view.unmount()
      return found
    }
    const august = DECEMBER - 4
    expect([monthGrid(august).weeks, monthGrid(DECEMBER).weeks]).toEqual([6, 5])
    expect(height({ month: august })).toBe(height({ month: DECEMBER }))
    expect(height({ scale: 2 })).toBeGreaterThan(height({ scale: 1 }))
  })
})

describe('MonthCalendar with a schedule', () => {
  const at = (date: string) => dateToDayNumber(date)
  const schedule = (props: Partial<CalendarSchedule> = {}): CalendarSchedule => ({
    lastDay: at('2027-02-28'),
    wordOf: (d) =>
      d === at('2026-12-18')
        ? { word: 'Upper', faded: false }
        : d === at('2026-12-21')
          ? { word: 'Lower', faded: true }
          : null,
    plannedIn: (month) => (month === DECEMBER + 1 ? 3 : 0),
    source: null,
    takes: () => false,
    over: null,
    held: false,
    onHold: jest.fn(),
    onLetGo: jest.fn(),
    frame: (pages) => pages,
    ...props,
  })

  it('goes on past today to the schedule’s last day, with a word on each planned one', () => {
    const onSelectDay = jest.fn()
    const view = render(<Calendar schedule={schedule()} onSelectDay={onSelectDay} />)
    fireEvent.press(view.getByTestId(day('2026-12-18')))
    expect(onSelectDay).toHaveBeenCalledWith(at('2026-12-18'))
    expect(view.getByTestId(`${day('2026-12-18')}-word`)).toHaveTextContent('Upper')
    expect(view.queryByTestId(`${day('2026-12-19')}-word`)).toBeNull()
    fireEvent.press(view.getByTestId('calendar-next'))
    expect(view.getByTestId('calendar-title')).toHaveTextContent('January 2027')
    fireEvent.press(view.getByTestId('calendar-choose-month'))
    expect(view.getByRole('button', { name: 'January 2027, 3 workouts planned' })).toBeTruthy()
  })

  it('shows the way back only on another month: the listed day is always there', () => {
    const view = render(<Calendar schedule={schedule()} selectedDay={TODAY} returnLabel="Today" />)
    expect(view.queryByTestId('calendar-return')).toBeNull()
    fireEvent.press(view.getByTestId('calendar-next'))
    fireEvent.press(view.getByTestId('calendar-return'))
    expect(view.getByTestId('calendar-title')).toHaveTextContent('December 2026')
    expect(view.queryByTestId('calendar-return')).toBeNull()
  })

  it('marks the moving workout’s day and the one under it, and outlines the days that take it', () => {
    const view = render(
      <Calendar
        selectedDay={at('2026-12-18')}
        schedule={schedule({
          source: at('2026-12-18'),
          over: at('2026-12-20'),
          takes: (d) => d > at('2026-12-18'),
        })}
      />
    )
    expect(view.getByTestId(`${day('2026-12-18')}-marked`)).toBeTruthy()
    expect(view.getByTestId(`${day('2026-12-20')}-marked`)).toBeTruthy()
    expect(view.getByTestId(`${day('2026-12-19')}-takes`)).toBeTruthy()
    expect(view.queryByTestId(`${day('2026-12-16')}-takes`)).toBeNull()
    // The picked day's fill makes way for the outlines
    expect(view.getByTestId(day('2026-12-18')).props.accessibilityState.selected).toBe(false)
  })

  it('stops swipes and keeps the held workout’s page drawn while pages turn', () => {
    const held = schedule({ source: at('2026-12-18'), held: true })
    const view = render(<Calendar schedule={held} />)
    const hidden = { includeHiddenElements: true }
    expect(view.getByTestId('calendar-pager').props.scrollEnabled).toBe(false)
    fireEvent.press(view.getByTestId('calendar-next'))
    fireEvent.press(view.getByTestId('calendar-next'))
    expect(view.getByTestId('calendar-title')).toHaveTextContent('February 2027')
    expect(view.getByTestId(day('2026-12-18'), hidden)).toBeTruthy()
    view.rerender(<Calendar schedule={schedule()} />)
    expect(view.queryByTestId(day('2026-12-18'), hidden)).toBeNull()
  })

  it('keeps the page a workout was picked up on, not its own month’s page', () => {
    // January 1 is also drawn at the end of December's page
    const view = render(<Calendar schedule={schedule()} />)
    view.rerender(<Calendar schedule={schedule({ source: at('2027-01-01'), held: true })} />)
    fireEvent.press(view.getByTestId('calendar-next'))
    fireEvent.press(view.getByTestId('calendar-next'))
    expect(view.getByTestId('calendar-title')).toHaveTextContent('February 2027')
    expect(view.getByTestId(day('2026-12-18'), { includeHiddenElements: true })).toBeTruthy()
  })

  it('finds the day at a point, and the point of a day', () => {
    const size = { width: 402, height: 280 }
    for (const date of ['2026-11-29', '2026-12-05', '2026-12-17', '2027-01-02']) {
      const point = pointOfDay(DECEMBER, size, at(date))!
      expect(dayAtPoint(DECEMBER, size, point.x, point.y + 20)).toBe(at(date))
    }
    // The margins belong to the first and last column; above and below is no day
    expect(dayAtPoint(DECEMBER, size, 2, 10)).toBe(at('2026-11-29'))
    expect(dayAtPoint(DECEMBER, size, 400, 10)).toBe(at('2026-12-05'))
    expect(dayAtPoint(DECEMBER, size, 200, -1)).toBeNull()
    expect(dayAtPoint(DECEMBER, size, 200, 280)).toBeNull()
    expect(pointOfDay(DECEMBER, size, at('2027-01-03'))).toBeNull()
  })
})
