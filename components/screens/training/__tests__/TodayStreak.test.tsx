import React from 'react'
import { fireEvent, render, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { sportTheme, type Scheme } from '../../../../lib/sportTokens'
import type { Fire, Streak } from '../../../../lib/streak'
import { TodayScreen } from '../TodayScreen'
import {
  TODAY,
  TODAY_CHECK_IN,
  TODAY_DONE,
  TODAY_NO_PROGRAM,
  TODAY_REST_DAY,
} from './fixtures/todayProgram'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
const mockPicture = jest.fn((_props: Record<string, unknown>) => null)
jest.mock('../../../streak/StreakPicture', () => ({
  StreakPicture: (props: Record<string, unknown>) => mockPicture(props),
}))

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)
const streak = (weeks: number, fire: Fire = 'burning', trained = 1, toKeep = 2): Streak => ({
  weeks,
  fire,
  thisWeek: { trained, toKeep },
})
const SCHEMES: readonly Scheme[] = ['chalkboard', 'whiteboard']

beforeEach(() => mockPicture.mockClear())

describe('before a workout', () => {
  it.each(SCHEMES)('is small, in place of the tag, on %s', (scheme) => {
    const rendered = render(
      <TodayScreen
        scheme={scheme}
        sport="running"
        athlete="female"
        {...TODAY}
        streak={streak(6)}
      />,
      { wrapper }
    )
    const board = within(rendered.getByTestId('today-workout-card'))
    expect(board.getByText('6 weeks')).toBeTruthy()
    expect(rendered.queryByTestId('today-status')).toBeNull()
    expect(rendered.getByTestId('today-streak').props.accessibilityLabel).toBe('Streak: 6 weeks')
    expect(mockPicture.mock.lastCall?.[0]).toMatchObject({
      small: true,
      sport: 'running',
      athlete: 'female',
      ground: sportTheme('running', scheme).boardSurface.hex,
    })
    // The board is otherwise as it was
    expect(rendered.getByTestId('today-primary')).toHaveTextContent('Start Workout')
    expect(rendered.getByTestId('today-up-next-2')).toBeTruthy()
  })

  it('says what is at stake after a short week', () => {
    const rendered = render(<TodayScreen {...TODAY} streak={streak(6, 'low', 0)} />, { wrapper })
    expect(rendered.getByText('Train or it goes out')).toBeTruthy()
    expect(rendered.getByTestId('today-streak').props.accessibilityLabel).toBe(
      'Streak: 6 weeks. Train or it goes out'
    )
  })

  it('holds its place while the streak loads, with no tag in between', () => {
    const rendered = render(<TodayScreen {...TODAY} streak={undefined} />, { wrapper })
    expect(rendered.queryByText('Pre-game')).toBeNull()
    expect(rendered.queryByTestId('today-streak')).toBeNull()
    expect(rendered.getByTestId('today-workout-name')).toHaveTextContent('Lower Body Foundation')
  })

  it('stays off a locked workout and off the setup board', () => {
    const locked = render(
      <TodayScreen {...TODAY} streak={streak(6)} locked={{ text: 'Unlocks later.' }} />,
      { wrapper }
    )
    expect(locked.getByText('Preview')).toBeTruthy()
    locked.unmount()
    render(<TodayScreen {...TODAY_NO_PROGRAM} streak={streak(6)} />, { wrapper })
    expect(mockPicture).not.toHaveBeenCalled()
  })
})

describe('after a workout', () => {
  it('is big, over the finished workout and the next one', () => {
    const onOpenWorkout = jest.fn()
    const onOpenUpNext = jest.fn()
    const onStreakGrown = jest.fn()
    const rendered = render(
      <TodayScreen
        {...TODAY_DONE}
        streak={streak(6, 'burning', 2)}
        growStreak
        onStreakGrown={onStreakGrown}
        onOpenWorkout={onOpenWorkout}
        onOpenUpNext={onOpenUpNext}
      />,
      { wrapper }
    )
    expect(within(rendered.getByTestId('today-streak')).getByText('6')).toBeTruthy()
    expect(within(rendered.getByTestId('today-streak')).getByText('weeks')).toBeTruthy()
    expect(mockPicture.mock.lastCall?.[0]).toMatchObject({
      grow: true,
      onGrow: onStreakGrown,
      ground: sportTheme('basketball', 'chalkboard').instrumentBackground.hex,
    })
    // One way into the workout, one next workout, no board and no button
    fireEvent.press(
      rendered.getByRole('button', { name: 'Lower Body Foundation, Done. Open workout.' })
    )
    expect(onOpenWorkout).toHaveBeenCalledTimes(1)
    fireEvent.press(rendered.getByTestId('today-up-next'))
    expect(onOpenUpNext).toHaveBeenCalledTimes(1)
    expect(rendered.queryByTestId('today-up-next-2')).toBeNull()
    expect(rendered.queryByTestId('today-primary')).toBeNull()
    expect(rendered.queryByText('Up next')).toBeNull()
  })

  it('has words before the first week, never a zero, and one week is a week', () => {
    const rendered = render(<TodayScreen {...TODAY_DONE} streak={streak(0, 'unlit')} />, {
      wrapper,
    })
    expect(rendered.getByText('One more lights it')).toBeTruthy()
    expect(rendered.queryByText('0')).toBeNull()
    rendered.rerender(<TodayScreen {...TODAY_DONE} streak={streak(1)} />)
    expect(rendered.getByText('week')).toBeTruthy()
  })

  it('keeps the check-in above it', () => {
    const rendered = render(
      <TodayScreen {...TODAY_CHECK_IN} workout={TODAY_DONE.workout} streak={streak(6)} />,
      { wrapper }
    )
    expect(rendered.getByTestId('today-check-in-action')).toBeTruthy()
    expect(rendered.getByTestId('today-next-phase')).toBeTruthy()
    expect(rendered.getByTestId('today-streak')).toBeTruthy()
  })
})

describe('on a rest day', () => {
  it('is big over the next workout, which opens', () => {
    const onOpenUpNext = jest.fn()
    const rendered = render(
      <TodayScreen {...TODAY_REST_DAY} streak={streak(12)} onOpenUpNext={onOpenUpNext} />,
      { wrapper }
    )
    expect(rendered.getByTestId('today-streak').props.accessibilityLabel).toBe('Streak: 12 weeks')
    expect(mockPicture.mock.lastCall?.[0]).toMatchObject({ grow: false })
    expect(rendered.getByText('Rest day · Up next')).toBeTruthy()
    fireEvent.press(rendered.getByTestId('today-up-next'))
    expect(onOpenUpNext).toHaveBeenCalledTimes(1)
    expect(rendered.queryByText('Off day')).toBeNull()
  })

  it('still says it is a rest day with nothing ahead', () => {
    const rendered = render(
      <TodayScreen {...TODAY_REST_DAY} upNext={null} upcoming={[]} streak={streak(12)} />,
      { wrapper }
    )
    expect(rendered.getByText('Rest day')).toBeTruthy()
  })
})
