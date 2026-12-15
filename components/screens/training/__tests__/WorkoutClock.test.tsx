import React from 'react'
import { act, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { WorkoutClock } from '../WorkoutClock'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const NOW = new Date('2026-11-30T10:00:00Z').getTime()

function renderClock(props: {
  startedAt?: number
  pausedAt?: number
  pausedSeconds?: number
  paused?: boolean
}) {
  return render(<WorkoutClock {...props} testID="clock" />, { wrapper: AllTheProviders })
}

describe('WorkoutClock', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('shows active time since the start and ticks once a second', () => {
    const { getByTestId } = renderClock({ startedAt: NOW - (12 * 60 + 4) * 1000 })
    expect(getByTestId('clock')).toHaveTextContent('12:04')
    act(() => {
      jest.advanceTimersByTime(1000)
    })
    expect(getByTestId('clock')).toHaveTextContent('12:05')
    act(() => {
      jest.advanceTimersByTime(55_000)
    })
    expect(getByTestId('clock')).toHaveTextContent('13:00')
  })

  it('leaves out the time spent in earlier pauses', () => {
    const { getByTestId } = renderClock({
      startedAt: NOW - 30 * 60 * 1000,
      pausedSeconds: 10 * 60,
    })
    expect(getByTestId('clock')).toHaveTextContent('20:00')
  })

  it('stands still while the session is paused, and says so', () => {
    const { getByTestId, getByLabelText } = renderClock({
      startedAt: NOW - 20 * 60 * 1000,
      // Paused five minutes ago, after 15 minutes of work
      pausedAt: NOW - 5 * 60 * 1000,
      paused: true,
    })
    expect(getByTestId('clock')).toHaveTextContent('Paused 15:00')
    act(() => {
      jest.advanceTimersByTime(90_000)
    })
    expect(getByTestId('clock')).toHaveTextContent('Paused 15:00')
    expect(getByLabelText('Workout paused, 15 minutes')).toBeTruthy()
    // Same style, same tabular figures: only the word is added
    const clock = getByTestId('clock')
    expect(clock.props.accessibilityRole).toBe('timer')
    const style = [clock.props.style].flat(Infinity) as { fontVariant?: string[] }[]
    expect(style.some((entry) => entry?.fontVariant?.includes('tabular-nums'))).toBe(true)
  })

  it('runs again from where it stood once the pause ends', () => {
    const startedAt = NOW - 20 * 60 * 1000
    const { getByTestId, rerender } = renderClock({
      startedAt,
      pausedAt: NOW - 5 * 60 * 1000,
      paused: true,
    })
    expect(getByTestId('clock')).toHaveTextContent('Paused 15:00')
    // Resume: the five paused minutes move into pausedSeconds
    rerender(<WorkoutClock startedAt={startedAt} pausedSeconds={5 * 60} testID="clock" />)
    expect(getByTestId('clock')).toHaveTextContent('15:00')
    act(() => {
      jest.advanceTimersByTime(3000)
    })
    expect(getByTestId('clock')).toHaveTextContent('15:03')
  })

  it('held still by a capture without being paused, it shows the time alone', () => {
    const { getByTestId, getByLabelText } = renderClock({
      startedAt: NOW - 20 * 60 * 1000,
      pausedAt: NOW - 5 * 60 * 1000,
    })
    expect(getByTestId('clock')).toHaveTextContent('15:00')
    expect(getByLabelText('Workout time 15 minutes')).toBeTruthy()
  })

  it('reads h:mm:ss past an hour', () => {
    const { getByTestId } = renderClock({ startedAt: NOW - (3600 - 2) * 1000 })
    expect(getByTestId('clock')).toHaveTextContent('59:58')
    act(() => {
      jest.advanceTimersByTime(2000)
    })
    expect(getByTestId('clock')).toHaveTextContent('1:00:00')
  })

  it('uses tabular figures and reads whole minutes aloud as a timer', () => {
    const { getByTestId, getByLabelText } = renderClock({ startedAt: NOW - (12 * 60 + 40) * 1000 })
    const clock = getByTestId('clock')
    expect(clock.props.accessibilityRole).toBe('timer')
    expect(getByLabelText('Workout time 12 minutes')).toBeTruthy()
    const style = [clock.props.style].flat(Infinity) as { fontVariant?: string[] }[]
    expect(style.some((entry) => entry?.fontVariant?.includes('tabular-nums'))).toBe(true)
  })

  it('draws nothing without a start', () => {
    const { queryByTestId } = renderClock({})
    expect(queryByTestId('clock')).toBeNull()
  })

  it('re-renders only itself on a tick, not the screen around it', () => {
    const screenRender = jest.fn()
    function Screen() {
      screenRender()
      return <WorkoutClock startedAt={NOW} testID="clock" />
    }
    const { getByTestId } = render(<Screen />, { wrapper: AllTheProviders })
    const rendersAtMount = screenRender.mock.calls.length
    act(() => {
      jest.advanceTimersByTime(3000)
    })
    expect(getByTestId('clock')).toHaveTextContent('0:03')
    expect(screenRender.mock.calls.length).toBe(rendersAtMount)
  })
})
