import React, { useState } from 'react'
import { ScrollView, StyleSheet } from 'react-native'
import { act, fireEvent, render, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { monthGrid, monthOf } from '../../../lib/monthCalendar'
import type { PhaseStart } from '../../../lib/trainingScreens'
import { dateToDayNumber } from '../../../lib/weeksOnPlan'
import { SystemThemeProvider, TextScalePreview } from '../../system'
import { hexWithAlpha, systemRoles } from '../../system/tokens'
import {
  MonthCalendar,
  dayAtPoint,
  monthRows,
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

const at = (date: string) => dateToDayNumber(date)
const schedule = (props: Partial<CalendarSchedule> = {}): CalendarSchedule => ({
  lastDay: at('2027-02-28'),
  wordOf: (d) =>
    d === at('2026-12-18')
      ? { word: 'Upper', faded: false, current: false }
      : d === at('2026-12-21')
        ? { word: 'Lower', faded: true, current: false }
        : null,
  plannedIn: (month) => (month === DECEMBER + 1 ? 3 : 0),
  phaseStarts: [],
  source: null,
  takes: () => false,
  over: null,
  held: false,
  onHold: jest.fn(),
  onLetGo: jest.fn(),
  frame: (pages) => pages,
  ...props,
})

/** A calendar that ends with this month and has nothing planned. */
const ENDS_TODAY = schedule({ lastDay: TODAY, wordOf: () => null, plannedIn: () => 0 })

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
            marks={[]}
            doneIn={() => 0}
            labelOf={(d) => `day ${d}`}
            schedule={ENDS_TODAY}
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

  it('says which day is picked', () => {
    const view = render(<Calendar selectedDay={TODAY - 2} />)
    expect(view.getByTestId(day('2026-12-15')).props.accessibilityState).toMatchObject({
      selected: true,
    })
  })

  it('turns the page by the arrows, never past the last month', () => {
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

    it('gives way to Today', () => {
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
    const view = render(<Calendar schedule={schedule()} selectedDay={TODAY} />)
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
    // The picked day's fill makes way for the outlines, and so does the tile
    expect(view.getByTestId(day('2026-12-18')).props.accessibilityState.selected).toBe(false)
    expect(
      StyleSheet.flatten(view.getByTestId(`${day('2026-12-18')}-tile`).props.style).backgroundColor
    ).toBeUndefined()
    expect(view.getByTestId(`${day('2026-12-18')}-word`)).toHaveTextContent('Upper')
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
    const rows = monthRows(DECEMBER, { height: 300, band: 20 }, [])
    for (const date of ['2026-11-29', '2026-12-05', '2026-12-17', '2027-01-02']) {
      const point = pointOfDay(rows, 402, at(date))!
      expect(dayAtPoint(rows, 402, point.x, point.y + 20)).toBe(at(date))
    }
    // The margins belong to the first and last column; above and below is no day
    expect(dayAtPoint(rows, 402, 2, 10)).toBe(at('2026-11-29'))
    expect(dayAtPoint(rows, 402, 400, 10)).toBe(at('2026-12-05'))
    expect(dayAtPoint(rows, 402, 200, -1)).toBeNull()
    expect(dayAtPoint(rows, 402, 200, 300)).toBeNull()
    expect(pointOfDay(rows, 402, at('2027-01-03'))).toBeNull()
  })

  describe('where a phase starts', () => {
    const train = (date: string, locked = false): PhaseStart => ({
      phase: 'SPP',
      word: 'Train',
      day: at(date),
      locked,
      current: false,
    })

    it('draws its name over that week, in that month only, at the same page height', () => {
      const phaseStarts = [train('2026-12-30')]
      const view = render(<Calendar schedule={schedule({ phaseStarts })} />)
      const height = () => view.getByTestId('calendar-page').props.style.height
      const line = () =>
        // Hidden from screen readers: the day's own label says it
        within(view.getByTestId('calendar-page')).queryByText('Train', {
          includeHiddenElements: true,
        })
      expect(line()).toBeTruthy()
      const december = height()
      // January's page begins with that week too, but the phase began in December
      fireEvent.press(view.getByTestId('calendar-next'))
      expect(line()).toBeNull()
      expect(height()).toBe(december)
    })

    it('puts the phase the athlete is in, and only that one, in the accent', () => {
      const { marker, words } = systemRoles('basketball', 'chalkboard')
      const build: PhaseStart = {
        phase: 'GPP',
        word: 'Build',
        day: at('2026-12-01'),
        locked: false,
        current: true,
      }
      const wordOf = (d: number) =>
        d === at('2026-12-18') || d === at('2026-12-30')
          ? { word: 'Upper', faded: false, current: d === at('2026-12-18') }
          : null
      const view = render(
        <Calendar
          schedule={schedule({
            wordOf,
            phaseStarts: [build, train('2026-12-29', true)],
          })}
        />
      )
      const page = within(view.getByTestId('calendar-page'))
      const inkOf = (name: string) =>
        StyleSheet.flatten(page.getByText(name, { includeHiddenElements: true }).props.style).color
      const wordInk = (date: string) =>
        StyleSheet.flatten(view.getByTestId(`${day(date)}-word`).props.style).color
      const fill = (date: string) =>
        StyleSheet.flatten(view.getByTestId(`${day(date)}-tile`).props.style).backgroundColor
      expect(inkOf('Build')).toBe(marker)
      expect(inkOf('Train')).toBe(hexWithAlpha(words, 0.72))
      expect(wordInk('2026-12-18')).toBe(marker)
      expect(wordInk('2026-12-30')).not.toBe(marker)
      expect(fill('2026-12-18')).toBe(hexWithAlpha(marker, 0.14))
      expect(fill('2026-12-30')).toBe(hexWithAlpha(words, 0.14))
    })

    it('finds every day where it is drawn, with one line or two on the page', () => {
      const size = { height: 300, band: 20 }
      for (const starts of [['2026-12-16'], ['2026-12-01', '2026-12-29']]) {
        const rows = monthRows(
          DECEMBER,
          size,
          starts.map((date) => train(date))
        )
        for (let d = at('2026-11-29'); d <= at('2027-01-02'); d++) {
          const { x, y } = pointOfDay(rows, 402, d)!
          expect(dayAtPoint(rows, 402, x, y + 1)).toBe(d)
          expect(dayAtPoint(rows, 402, x, y + rows.rowHeight - 1)).toBe(d)
        }
        // A workout let go on the line goes to the week under it
        const { x, y } = pointOfDay(rows, 402, at(starts[0]))!
        expect(dayAtPoint(rows, 402, x, y - 10)).toBe(at(starts[0]))
      }
    })
  })
})
