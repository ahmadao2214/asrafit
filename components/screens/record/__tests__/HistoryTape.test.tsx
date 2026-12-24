import React from 'react'
import { StyleSheet, useWindowDimensions } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import type { HistorySessionRow } from '../../../../lib/historyScreen'
import { dateToDayNumber, weekOf } from '../../../../lib/weeksOnPlan'
import { HistoryScreen } from '../HistoryScreen'
import { HISTORY_PLAN, HISTORY_ROWS, historyData, historyRow, progressOf } from './fixtures/history'

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(),
}))
const phone = (width: number) =>
  jest
    .mocked(useWindowDimensions)
    .mockReturnValue({ width, height: 844, scale: 3, fontScale: 1 } as never)

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)
const screen = (props: Parameters<typeof historyData>[0] = {}) => (
  <HistoryScreen sport="basketball" scheme="chalkboard" {...historyData(props)} />
)
const renderIt = (props: Parameters<typeof historyData>[0] = {}) =>
  render(screen(props), { wrapper: AllTheProviders })

const weekOn = (date: string) => weekOf(dateToDayNumber(date))
const HIDDEN = { includeHiddenElements: true }
const widthOf = (view: ReturnType<typeof render>, testID: string) =>
  StyleSheet.flatten(view.getByTestId(testID).props.style).width
const offsetOf = (view: ReturnType<typeof render>) =>
  view.getByTestId('history-tape').props.contentOffset.x

/** One a week, all year. */
const YEAR: HistorySessionRow[] = Array.from({ length: 47 }, (_, i) =>
  historyRow(`w${i}`, 1, 4 + i * 7)
)

describe('the tape', () => {
  beforeEach(() => phone(390))

  it('shows a whole plan at once on a small phone, with nothing to scroll', () => {
    phone(360)
    const view = renderIt()
    // Four weeks each: 27 points a week
    expect(widthOf(view, `history-phase-${weekOn('2026-10-25')}`)).toBeLessThanOrEqual(110)
    expect(view.getByTestId('history-tape').props.scrollEnabled).toBe(false)
  })

  it('opens a long history on this week, with the past to its left', () => {
    const view = renderIt({ progress: progressOf(YEAR) })
    expect(view.getByTestId('history-tape').props.scrollEnabled).toBe(true)
    expect(offsetOf(view)).toBeGreaterThan(900)
  })

  it('opens on the week it was asked for', () => {
    const progress = progressOf(YEAR)
    const early = offsetOf(renderIt({ progress, jump: { week: weekOn('2026-01-04') } }))
    expect(early).toBe(0)
    const june = offsetOf(renderIt({ progress, jump: { week: weekOn('2026-06-08') } }))
    expect(june).toBeGreaterThan(300)
    expect(june).toBeLessThan(offsetOf(renderIt({ progress })))
  })

  it('names each month over its first Sunday, for the eye only', () => {
    const view = renderIt()
    for (const month of ['Nov', 'Dec', 'Jan']) {
      expect(view.queryByText(month)).toBeNull()
      expect(view.getByText(month, HIDDEN)).toBeTruthy()
    }
  })

  it('marks this week with a dot, even before its first workout', () => {
    const progress = progressOf(HISTORY_ROWS.slice(0, 5))
    const view = renderIt({ progress })
    const now = weekOn('2026-11-25')
    expect(view.getByTestId(`history-week-${now}-now`, HIDDEN)).toBeTruthy()
    expect(view.queryByTestId(`history-week-${now}`)).toBeNull()
  })

  it('gives every week with a workout a target of 44 points or more', () => {
    const lone = progressOf([historyRow('one', 11, 25)], { ...HISTORY_PLAN, workoutsPerWeek: 1 })
    const view = renderIt({ progress: lone })
    const svg = view
      .getByTestId(`history-week-${weekOn('2026-11-25')}`)
      .findAll((node) => (node.type as unknown) === 'RNSVGSvgView')[0]
    expect(Number(svg.props.bbHeight)).toBeGreaterThanOrEqual(44)
  })

  it('keeps the word of a phase too narrow for it, spoken only', () => {
    // One week of the older Sharpen, before this program
    const rows = [
      historyRow('old', 10, 20, { phase: 'SSP', userProgramId: 'program_0' }),
      ...HISTORY_ROWS,
    ]
    const view = renderIt({ progress: progressOf(rows) })
    expect(view.getByRole('button', { name: 'Sharpen, Oct 18 to 24' })).toBeTruthy()
    // The locked one ahead has room for its word
    expect(view.getAllByText('Sharpen')).toHaveLength(1)
  })

  it('draws the weeks without a ruler when there is no plan to draw one from', () => {
    const view = renderIt({ progress: progressOf(HISTORY_ROWS, { ...HISTORY_PLAN, phases: [] }) })
    expect(view.queryByTestId(/^history-phase-/)).toBeNull()
    expect(view.getByTestId(`history-week-${weekOn('2026-11-10')}`)).toBeTruthy()
  })

  it('goes back to this week when asked to again', () => {
    const progress = progressOf(YEAR)
    const view = renderIt({ progress, jump: { week: weekOn('2026-01-04') } })
    const scrollTo = jest.spyOn(
      view.UNSAFE_root.findAll(
        (node) => node.props.testID === 'history-tape' && node.instance?.scrollTo
      )[0].instance,
      'scrollTo'
    )
    act(() => view.rerender(screen({ progress, jump: { week: null } })))
    expect(scrollTo).toHaveBeenCalledWith({ x: expect.any(Number), animated: false })
    const [to] = scrollTo.mock.lastCall as unknown as [{ x: number }]
    expect(to.x).toBeGreaterThan(900)
  })

  it('picks a week and a phase', () => {
    const onWeek = jest.fn()
    const onPhase = jest.fn()
    const view = renderIt({ onWeek, onPhase })
    fireEvent.press(view.getByTestId(`history-week-${weekOn('2026-11-10')}`))
    expect(onWeek).toHaveBeenCalledWith(weekOn('2026-11-10'))
    fireEvent.press(view.getByTestId(`history-phase-${weekOn('2026-10-25')}`))
    expect(onPhase).toHaveBeenCalledWith(weekOn('2026-10-25'))
  })
})
