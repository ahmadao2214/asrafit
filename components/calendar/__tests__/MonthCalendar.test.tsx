import React, { useState } from 'react'
import { act, fireEvent, render, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { monthGrid, monthOf } from '../../../lib/monthCalendar'
import { dateToDayNumber } from '../../../lib/weeksOnPlan'
import { SystemThemeProvider, TextScalePreview } from '../../system'
import { MonthCalendar, type CalendarMark, type MonthCalendarProps } from '../MonthCalendar'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../jest/reanimatedMock'))
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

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
    const december = view.getByRole('button', { name: 'December 2026, not loaded' })
    // Native reads the state, the web only this attribute
    expect(december.props['aria-pressed'] ?? december.props.accessibilityState).toBeTruthy()
  })

  it('draws two crosses finished since the last visit, and holds both back until then', () => {
    const marks: CalendarMark[] = ['a', 'b', 'c'].map((id) => ({ id, day: TODAY, status: 'done' }))
    const drawing = (crossOff: MonthCalendarProps['crossOff']) => {
      const view = render(<Calendar marksOf={() => marks} crossOff={crossOff} />)
      const hidden = { includeHiddenElements: true }
      const count = view.queryAllByTestId('calendar-cross-drawing', hidden).length
      view.unmount()
      return count
    }
    expect(drawing({ sessionIds: ['a', 'b'], drawing: false })).toBe(0)
    expect(drawing({ sessionIds: ['a', 'b'], drawing: true })).toBe(2)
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
