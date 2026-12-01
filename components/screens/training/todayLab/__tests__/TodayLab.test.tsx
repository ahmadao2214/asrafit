import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../../tamagui.config'
import { SCHEMES } from '../../../../../lib/sportTokens'
import { TODAY_LAB_STATES, type TodayLabState } from '../../../../../lib/todayLab'
import { LAB_FIXTURES, LAB_LONG_NAME, TODAY_DIRECTIONS, TodayDirectionView, TodayLab } from '..'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../../jest/reanimatedMock'))
jest.mock('../../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

/** The one action each state offers, the same in every direction. */
const PRIMARY: Record<TodayLabState, string | null> = {
  ready: 'Start Workout',
  live: 'Resume Workout',
  done: 'View Workout',
  rest: null,
  locked: 'View Workout',
  setup: 'Get Started',
}

describe('Today lab directions', () => {
  for (const { id } of TODAY_DIRECTIONS) {
    for (const scheme of SCHEMES) {
      it.each(TODAY_LAB_STATES)(`${id} on ${scheme} answers %s with its one action`, (state) => {
        const rendered = render(
          <TodayDirectionView direction={id} model={LAB_FIXTURES[state]} sport="basketball" scheme={scheme} />,
          { wrapper }
        )
        const primary = PRIMARY[state]
        if (primary) expect(rendered.getAllByText(primary)).toHaveLength(1)
        else expect(rendered.queryByText('Start Workout')).toBeNull()
        const text = JSON.stringify(rendered.toJSON())
        // Season length and price are undecided.
        expect(/1[23] weeks|\$35/.test(text)).toBe(false)
        // Every state shows the date and the tab bar.
        expect(rendered.getAllByLabelText(/Wednesday, Nov 25/).length).toBeGreaterThan(0)
        expect(rendered.getByText('Program')).toBeTruthy()
      })
    }
  }

  it('wires the actions to the state', () => {
    const onStartWorkout = jest.fn()
    const onResumeWorkout = jest.fn()
    const onOpenUpNext = jest.fn()
    const ready = render(
      <TodayDirectionView direction="poster" model={LAB_FIXTURES.ready} sport="soccer" scheme="chalkboard" actions={{ onStartWorkout }} />,
      { wrapper }
    )
    fireEvent.press(ready.getByText('Start Workout'))
    expect(onStartWorkout).toHaveBeenCalledTimes(1)
    ready.unmount()

    const live = render(
      <TodayDirectionView direction="scoreboard" model={LAB_FIXTURES.live} sport="soccer" scheme="whiteboard" actions={{ onResumeWorkout }} />,
      { wrapper }
    )
    fireEvent.press(live.getByText('Resume Workout'))
    expect(onResumeWorkout).toHaveBeenCalledTimes(1)
    live.unmount()

    const rest = render(
      <TodayDirectionView direction="play" model={LAB_FIXTURES.rest} sport="track-sprints-jumps" scheme="chalkboard" actions={{ onOpenUpNext }} />,
      { wrapper }
    )
    fireEvent.press(rest.getByText("Preview Friday's workout"))
    expect(onOpenUpNext).toHaveBeenCalledTimes(1)
  })

  it('reads the scoreboard live: the paused clock and the exercise you are on', () => {
    const rendered = render(
      <TodayDirectionView direction="scoreboard" model={LAB_FIXTURES.live} sport="basketball" scheme="chalkboard" />,
      { wrapper }
    )
    expect(rendered.getByText('Live · paused')).toBeTruthy()
    expect(rendered.getByLabelText('Workout time 18 minutes')).toBeTruthy()
    expect(rendered.getByLabelText('Exercise 3 of 5')).toBeTruthy()
    expect(rendered.getByText('Single-Leg Romanian Deadlift')).toBeTruthy()
  })

  it('draws the play to where the athlete is, and says so in one sentence', () => {
    const live = render(
      <TodayDirectionView direction="play" model={LAB_FIXTURES.live} sport="basketball" scheme="chalkboard" />,
      { wrapper }
    )
    expect(live.getByLabelText('The play is drawn to exercise 3 of 5; 2 done.')).toBeTruthy()
    live.unmount()
    const done = render(
      <TodayDirectionView direction="play" model={LAB_FIXTURES.done} sport="basketball" scheme="chalkboard" />,
      { wrapper }
    )
    expect(done.getByLabelText('The play is complete: all 5 exercises done.')).toBeTruthy()
  })

  it('stands a custom athlete in the play', () => {
    const { Text } = jest.requireActual('react-native')
    const rendered = render(
      <TodayDirectionView
        direction="play"
        model={LAB_FIXTURES.live}
        sport="basketball"
        scheme="chalkboard"
        athlete={<Text testID="figure">figure</Text>}
      />,
      { wrapper }
    )
    // Decorative, like the dot it replaces: the board reads as one sentence.
    expect(rendered.getByTestId('figure', { includeHiddenElements: true })).toBeTruthy()
  })

  it('keeps the longest name whole on the poster', () => {
    const rendered = render(
      <TodayDirectionView direction="poster" model={LAB_LONG_NAME} sport="basketball" scheme="chalkboard" />,
      { wrapper }
    )
    expect(rendered.getByText('Total Body Power, Conditioning & Single-Leg Stability')).toBeTruthy()
  })
})

describe('Today lab picker', () => {
  it('switches direction and forces a state', () => {
    const rendered = render(<TodayLab real={LAB_FIXTURES.ready} realSport="basketball" appScheme="chalkboard" />, {
      wrapper,
    })
    expect(rendered.getByTestId('today-poster')).toBeTruthy()
    fireEvent.press(rendered.getByTestId('today-lab-direction-scoreboard'))
    expect(rendered.getByTestId('today-scoreboard')).toBeTruthy()
    fireEvent.press(rendered.getByTestId('today-lab-more'))
    fireEvent.press(rendered.getByTestId('today-lab-state-rest'))
    expect(rendered.getByText('Off day')).toBeTruthy()
    fireEvent.press(rendered.getByTestId('today-lab-scheme-whiteboard'))
    fireEvent.press(rendered.getByTestId('today-lab-direction-play'))
    expect(rendered.getByTestId('today-play')).toBeTruthy()
    fireEvent.press(rendered.getByTestId('today-lab-hide'))
    expect(rendered.getByTestId('today-lab-show')).toBeTruthy()
  })

  it('leaves the forced fixtures inert, so a lab tap never starts a real workout', () => {
    const onStartWorkout = jest.fn()
    const rendered = render(
      <TodayLab
        real={LAB_FIXTURES.ready}
        realSport="basketball"
        appScheme="chalkboard"
        actions={{ onStartWorkout }}
        initialState="ready"
      />,
      { wrapper }
    )
    fireEvent.press(rendered.getByText('Start Workout'))
    expect(onStartWorkout).not.toHaveBeenCalled()
  })
})
