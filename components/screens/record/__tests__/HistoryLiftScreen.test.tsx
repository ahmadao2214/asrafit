import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { phaseById } from '../../../../lib/historyProgress'
import { dateToDayNumber, weekOf } from '../../../../lib/weeksOnPlan'
import { HistoryLiftScreen, weightScale } from '../HistoryLiftScreen'
import { dayX } from '../HistoryLifts'
import { HISTORY_ROWS, progressOf } from './fixtures/history'

const mockBack = jest.fn()
jest.mock('../../../../hooks/useAndroidBack', () => ({
  useAndroidBack: (onBack: () => void) => mockBack(onBack),
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

type Props = React.ComponentProps<typeof HistoryLiftScreen>
const propsFor = (exerciseId: string, rows = HISTORY_ROWS): Props => {
  const progress = progressOf(rows)
  return {
    sport: 'basketball',
    scheme: 'chalkboard',
    progress,
    lift: progress.lifts.find((lift) => lift.exerciseId === exerciseId)!,
    phase: null,
    onPhase: jest.fn(),
    startAt: 0,
    sessionOf: (id) =>
      progress.weeks.flatMap(({ done }) => done).find((session) => session.id === id),
    onOpenSession: jest.fn(),
    onBack: jest.fn(),
  }
}
const screen = (props: Props) => <HistoryLiftScreen {...props} />
const renderIt = (props: Props) => render(screen(props), { wrapper: AllTheProviders })

const build = (props: Props) => phaseById(props.progress, weekOf(dateToDayNumber('2026-10-25')))

describe('a lift, large', () => {
  it('opens on the latest weight, how it was lifted and what it is up', () => {
    const view = renderIt(propsFor('bench'))
    expect(view.getByRole('header', { name: 'Bench Press' })).toBeTruthy()
    expect(view.getByTestId('history-lift-weight')).toHaveTextContent('140 lb')
    expect(view.getByTestId('history-lift-line')).toHaveTextContent(
      '5 reps. Up 25 lb since Oct 25.'
    )
    expect(view.getByTestId('history-lift-session-name')).toHaveTextContent('Lower Body Foundation')
  })

  it('reads the workout nearest a tap, and opens that one', () => {
    const props = propsFor('bench')
    const view = renderIt(props)
    const first = props.progress.weeks[0].week
    const pitch = 44
    const x = dayX(dateToDayNumber('2026-11-10'), first, pitch)
    fireEvent.press(view.getByTestId('history-lift-touch', { includeHiddenElements: true }), {
      nativeEvent: { locationX: x + 3 },
    })
    expect(view.getByTestId('history-lift-weight')).toHaveTextContent('130 lb')
    expect(view.getByTestId('history-lift-line')).toHaveTextContent('5 reps')
    fireEvent.press(view.getByTestId('history-lift-session'))
    expect(props.onOpenSession).toHaveBeenCalledWith(expect.objectContaining({ id: 'nov10' }))
  })

  it('steps a workout at a time for a screen reader and the arrow keys, and stops at the ends', () => {
    const view = renderIt(propsFor('bench'))
    // fireEvent skips a view with a pan responder that isn't asking for the touch
    const chart = () => view.getByLabelText('Bench Press, 10 workouts')
    const step = (actionName: string) =>
      act(() => chart().props.onAccessibilityAction({ nativeEvent: { actionName } }))
    const key = (name: string) =>
      act(() => chart().props.onKeyDown({ key: name, preventDefault: () => {} }))
    const said = () => chart().props.accessibilityValue.text

    expect(said()).toBe('140 pounds, 5 reps, Wed, Nov 25')
    step('increment')
    expect(said()).toBe('140 pounds, 5 reps, Wed, Nov 25')
    step('decrement')
    expect(said()).toBe('135 pounds, 5 reps, Tue, Nov 17')
    key('ArrowLeft')
    expect(said()).toBe('135 pounds, 5 reps, Sat, Nov 14')
    key('Home')
    key('ArrowLeft')
    expect(said()).toBe('115 pounds, 5 reps, Sun, Oct 25')
    key('End')
    expect(said()).toBe('140 pounds, 5 reps, Wed, Nov 25')
  })

  it('moves the scale off the marker line', () => {
    const view = renderIt(propsFor('bench'))
    const scale = () =>
      StyleSheet.flatten(view.getByText('100', { includeHiddenElements: true }).props.style)
    expect(scale()).toMatchObject({ left: 0 })
    act(() =>
      view
        .getByLabelText('Bench Press, 10 workouts')
        .props.onKeyDown({ key: 'Home', preventDefault: () => {} })
    )
    expect(scale()).toMatchObject({ right: 0 })
    expect(scale().left).toBeUndefined()
    // And back as the weeks scroll the marker away from it
    act(() =>
      view.getByTestId('history-lift-tape').props.onScroll({
        nativeEvent: { contentOffset: { x: -60 } },
      })
    )
    expect(scale()).toMatchObject({ left: 0 })
  })

  it('keeps to a picked phase, and says when it has none', () => {
    const props = propsFor('bench')
    const view = renderIt({ ...props, phase: build(props) })
    expect(view.getByTestId('history-lift-weight')).toHaveTextContent('135 lb')
    expect(view.getByTestId('history-lift-line')).toHaveTextContent('5 reps. Up 20 lb in Build.')
    fireEvent.press(view.getByTestId('history-lift-show-all'))
    expect(props.onPhase).toHaveBeenCalledWith(null)
    view.unmount()

    const only = propsFor('bench', HISTORY_ROWS.slice(-1))
    const older = { ...build(only)!, from: 0, to: 1 }
    const none = renderIt({ ...only, phase: older })
    expect(none.getByTestId('history-lift-line')).toHaveTextContent('None in this phase')
    expect(none.queryByTestId('history-lift-session')).toBeNull()
  })

  it('says a single workout is where the line starts', () => {
    const view = renderIt(propsFor('bench', HISTORY_ROWS.slice(-1)))
    expect(view.getByTestId('history-lift-line')).toHaveTextContent(
      '5 reps. The line starts with your next one.'
    )
    // One workout makes no line to draw or slide along
    expect(view.queryByTestId('history-lift-chart')).toBeNull()
    expect(view.getByTestId('history-lift-session')).toBeTruthy()
  })

  const touch = (view: ReturnType<typeof renderIt>, locationX: number) =>
    fireEvent.press(view.getByTestId('history-lift-touch', { includeHiddenElements: true }), {
      nativeEvent: { locationX },
    })
  const weight = (view: ReturnType<typeof renderIt>) =>
    view.getByTestId('history-lift-weight').props.children

  it('goes round two workouts on one day, a tap at a time', () => {
    const extra = { ...HISTORY_ROWS[5], _id: 'early', completedAt: HISTORY_ROWS[5].startedAt }
    const lifts = extra.lifts.map((lift) => ({ ...lift, weight: 95 }))
    const props = propsFor('bench', [...HISTORY_ROWS, { ...extra, lifts }])
    const view = renderIt(props)
    const x = dayX(dateToDayNumber('2026-11-10'), props.progress.weeks[0].week, 44)
    const read = [0, 1, 2].map(() => {
      touch(view, x)
      return weight(view)
    })
    expect(read).toEqual(['130 lb', '95 lb', '130 lb'])
  })

  it('goes back by its own button and by Android Back', () => {
    const props = propsFor('bench')
    const view = renderIt(props)
    fireEvent.press(view.getByRole('button', { name: 'Back to History' }))
    mockBack.mock.lastCall[0]()
    expect(props.onBack).toHaveBeenCalledTimes(2)
  })
})

describe('weightScale', () => {
  const scale = (...weights: number[]) =>
    weightScale(weights.map((weight) => ({ sessionId: 's', day: 0, weight, reps: 5 })))

  it('is round weights around the lift, never below nothing', () => {
    expect(scale(115, 140)).toEqual([100, 130, 160])
    expect(scale(5, 5)).toEqual([0, 10, 20])
    expect(scale(205, 205)).toEqual([200, 210, 220])
  })
})
