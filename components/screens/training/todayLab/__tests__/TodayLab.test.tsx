import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { Share, StyleSheet } from 'react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../../tamagui.config'
import { SCHEMES } from '../../../../../lib/sportTokens'
import { POSTER_PRESETS, TODAY_LAB_STATES, type TodayLabState } from '../../../../../lib/todayLab'
import { LAB_FIXTURES, LAB_LONG_NAME, TODAY_DIRECTIONS, TodayDirectionView, TodayLab } from '..'
import { BoardField } from '../parts'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../../jest/reanimatedMock'))
jest.mock('../../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
jest.mock('../tuneStorage', () => ({
  loadTuneSettings: jest.fn(async () => null),
  saveTuneSettings: jest.fn(async () => {}),
}))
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
  it('opens on the Poster with the Tune panel, and keeps the other directions one step away', () => {
    const rendered = render(<TodayLab real={LAB_FIXTURES.ready} realSport="basketball" appScheme="chalkboard" />, {
      wrapper,
    })
    expect(rendered.getByTestId('today-poster')).toBeTruthy()
    expect(rendered.getByTestId('tune-panel')).toBeTruthy()
    // The view switches sit at the top of the dials.
    fireEvent.press(rendered.getByTestId('today-lab-state-rest'))
    fireEvent.press(rendered.getByTestId('today-lab-scheme-whiteboard'))
    fireEvent.press(rendered.getByTestId('today-lab-direction-scoreboard'))
    expect(rendered.getByTestId('today-scoreboard')).toBeTruthy()
    expect(rendered.getByText('Off day')).toBeTruthy()
    // Off the Poster the panel gives way to the pill, which leads back.
    expect(rendered.queryByTestId('tune-panel')).toBeNull()
    fireEvent.press(rendered.getByTestId('today-lab-more'))
    fireEvent.press(rendered.getByTestId('today-lab-direction-play'))
    expect(rendered.getByTestId('today-play')).toBeTruthy()
    // Back on the Poster, the panel comes back as it was.
    fireEvent.press(rendered.getByTestId('today-lab-poster'))
    expect(rendered.getByTestId('tune-panel')).toBeTruthy()
    fireEvent.press(rendered.getByTestId('tune-close'))
    fireEvent.press(rendered.getByTestId('today-lab-tune'))
    expect(rendered.getByTestId('tune-panel')).toBeTruthy()
    fireEvent.press(rendered.getByTestId('tune-close'))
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
        initialTune={false}
      />,
      { wrapper }
    )
    fireEvent.press(rendered.getByText('Start Workout'))
    expect(onStartWorkout).not.toHaveBeenCalled()
  })
})

describe('Tune panel', () => {
  const lab = () =>
    render(<TodayLab real={null} realSport="basketball" appScheme="chalkboard" initialState="ready" />, { wrapper })

  it('starts As built, lists the rules it breaks, and goes Custom when a dial moves', () => {
    const rendered = lab()
    expect(rendered.getByTestId('tune-preset-name')).toHaveTextContent(/^As built/)
    expect(rendered.getByTestId('tune-rules')).toHaveTextContent(
      'Breaks 5 rules: court on Today, headline over 28pt, accent used as light (a fill), type on court lines without a backing, week ruler instead of the date row'
    )
    fireEvent.press(rendered.getByTestId('tune-court-faint'))
    expect(rendered.getByTestId('tune-preset-name')).toHaveTextContent(/^Custom/)
  })

  it('shows the by-the-book Poster on Strict rules: no court, the date row, Display-size name', () => {
    const rendered = lab()
    fireEvent.press(rendered.getByTestId('tune-preset-strict'))
    expect(rendered.getByTestId('tune-rules')).toHaveTextContent(/^Breaks no rules/)
    expect(rendered.getByTestId('today-poster-date-row')).toBeTruthy()
    expect(rendered.queryByTestId('today-poster-week-ruler')).toBeNull()
    expect(rendered.UNSAFE_queryAllByType(BoardField)).toHaveLength(0)
    const name = rendered.getByTestId('poster-name')
    expect(StyleSheet.flatten(name.props.style).fontSize).toBe(28)
  })

  it('moves the headline with the slider, one step per action, within the system range', () => {
    const rendered = lab()
    const slider = rendered.getByTestId('tune-headline-slider')
    expect(slider.props.accessibilityValue).toMatchObject({ min: 28, max: 96, now: 96 })
    fireEvent(slider, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } })
    expect(rendered.getByTestId('tune-headline-slider').props.accessibilityValue.now).toBe(94)
    fireEvent.press(rendered.getByTestId('tune-headline-more'))
    expect(rendered.getByTestId('tune-headline-slider').props.accessibilityValue.now).toBe(96)
    fireEvent.press(rendered.getByTestId('tune-headline-more'))
    expect(rendered.getByTestId('tune-headline-slider').props.accessibilityValue.now).toBe(96)
  })

  it('shows Strict rules only while Compare is held', () => {
    const rendered = lab()
    expect(rendered.getByTestId('today-poster-week-ruler')).toBeTruthy()
    fireEvent(rendered.getByTestId('tune-compare'), 'pressIn')
    expect(rendered.getByTestId('today-poster-date-row')).toBeTruthy()
    expect(rendered.getByTestId('tune-preset-name')).toHaveTextContent(/^Showing Strict rules/)
    fireEvent(rendered.getByTestId('tune-compare'), 'pressOut')
    expect(rendered.getByTestId('today-poster-week-ruler')).toBeTruthy()
  })

  it('hands back every dial through the share sheet', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined })
    const rendered = lab()
    fireEvent.press(rendered.getByTestId('tune-preset-boldest'))
    await act(async () => {
      fireEvent.press(rendered.getByTestId('tune-copy'))
    })
    expect(share).toHaveBeenCalledWith({ message: expect.stringContaining('Poster (Boldest) · court Full') })
    share.mockRestore()
  })

  it('draws the mid-workout choices on the Live state', () => {
    const rendered = render(
      <TodayLab real={null} realSport="basketball" appScheme="chalkboard" initialState="live" initialSettings={POSTER_PRESETS.asBuilt} />,
      { wrapper }
    )
    expect(rendered.queryByTestId('poster-route', { includeHiddenElements: true })).toBeNull()
    expect(rendered.queryByTestId('poster-live-clock')).toBeNull()
    fireEvent.press(rendered.getByTestId('tune-mid-routeClock'))
    expect(rendered.getByTestId('poster-live-clock')).toBeTruthy()
    expect(rendered.getByLabelText('Exercise 3 of 5')).toBeTruthy()
    // The route needs the poster's measured size, which a test renderer doesn't lay out.
    fireEvent(rendered.getByTestId('today-poster-ground'), 'layout', { nativeEvent: { layout: { width: 402, height: 520 } } })
    expect(rendered.getByTestId('poster-route', { includeHiddenElements: true })).toBeTruthy()
    expect(rendered.getByTestId('tune-rules')).toHaveTextContent(/a play on Today/)
  })

  it('changes what sits under the button', () => {
    const rendered = lab()
    expect(rendered.getByTestId('poster-up-next')).toBeTruthy()
    fireEvent.press(rendered.getByTestId('tune-below-schedule'))
    expect(rendered.getByTestId('poster-schedule')).toBeTruthy()
    fireEvent.press(rendered.getByTestId('tune-below-nothing'))
    expect(rendered.queryByTestId('poster-schedule')).toBeNull()
    expect(rendered.queryByTestId('poster-up-next')).toBeNull()
  })

  it('puts a giant numeral first when the hero asks for it', () => {
    const rendered = lab()
    fireEvent.press(rendered.getByTestId('tune-hero-numeral'))
    expect(rendered.getByTestId('poster-numeral')).toHaveTextContent('5')
    fireEvent.press(rendered.getByTestId('tune-numeral-minutes'))
    expect(rendered.getByTestId('poster-numeral')).toHaveTextContent('45')
  })
})
