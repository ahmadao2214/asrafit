import React from 'react'
import { StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import { act, fireEvent, render, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { sportTheme, type Scheme } from '../../../../lib/sportTokens'
import { MUTED_OPACITY } from '../../../system'
import { TodayPausedScreen } from '../TodayPausedScreen'
import { TodayScreen } from '../TodayScreen'
import { clockLabel, READOUT_MAX, readoutFootprint, readoutSize } from '../TodayScoreboard'
import {
  TODAY,
  TODAY_CHECK_IN,
  TODAY_DONE,
  TODAY_LIVE,
  TODAY_LONGEST_NAME,
  TODAY_NO_PROGRAM,
  TODAY_PAUSED,
  TODAY_PAUSED_AT_START,
  TODAY_REAL_NAME,
  TODAY_REST_DAY,
  TODAY_WARMUP_SHEET,
  TODAY_WITH_WARMUP,
} from './fixtures/todayProgram'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
const mockReduced = { value: false as boolean | null }
jest.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced.value,
}))

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function flatStyle(node: { props: { style?: unknown } }): ViewStyle & TextStyle {
  return (StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {}) as ViewStyle &
    TextStyle
}

function screenText(rendered: ReturnType<typeof render>): string {
  return JSON.stringify(rendered.toJSON())
}

/** Season length, price and the phase codes never reach Today. */
function expectNoForbiddenCopy(rendered: ReturnType<typeof render>) {
  const text = screenText(rendered)
  expect(text).not.toMatch(/\b1[23]\s*weeks\b/i)
  expect(text).not.toMatch(/\$35\b/)
  expect(text).not.toMatch(/\b[GS]PP\b|\bSSP\b/)
  expect(text).not.toMatch(/Week \d+ of \d+/)
  expect(text).not.toMatch(/#2563EB/i)
}

function expectNeutralButton(node: { props: { style?: unknown } }, scheme: Scheme) {
  const theme = sportTheme('basketball', scheme)
  const style = flatStyle(node)
  expect(style.backgroundColor).toBe(theme.button.hex)
  expect(style.height).toBe(48)
  expect(style.borderRadius).toBe(14)
}

const SCHEMES: readonly Scheme[] = ['chalkboard', 'whiteboard']

beforeEach(() => {
  mockReduced.value = false
})

describe('Today scoreboard: PRE-GAME', () => {
  it.each(SCHEMES)('reads the day on the board and offers one Start Workout on %s', (scheme) => {
    const theme = sportTheme('basketball', scheme)
    const onStartWorkout = jest.fn()
    const onOpenWorkout = jest.fn()
    const onSelectTab = jest.fn()
    const rendered = render(
      <TodayScreen
        sport="basketball"
        scheme={scheme}
        {...TODAY}
        onStartWorkout={onStartWorkout}
        onOpenWorkout={onOpenWorkout}
        onSelectTab={onSelectTab}
      />,
      { wrapper }
    )
    // The instrument ground, the date row with the week, and the board on its own face.
    expect(flatStyle(rendered.getByTestId('today')).backgroundColor).toBe(
      theme.instrumentBackground.hex
    )
    const heading = rendered.getByTestId('today-heading')
    expect(heading.props.accessibilityRole).toBe('header')
    expect(heading.props.accessibilityLabel).toBe('Wednesday, Nov 25, week 4')
    expect(rendered.getByTestId('today-week')).toHaveTextContent('Week 4')
    const board = rendered.getByTestId('today-workout-card')
    expect(flatStyle(board).backgroundColor).toBe(theme.boardSurface.hex)
    // One heading: the board's title is not a second one.
    expect(rendered.getAllByRole('header')).toHaveLength(1)

    const inBoard = within(board)
    expect(inBoard.getByText('Pre-game')).toBeTruthy()
    expect(rendered.getByTestId('today-workout-name')).toHaveTextContent('Lower Body Foundation')
    expect(rendered.getByTestId('today-exercises')).toHaveTextContent('5')
    expect(rendered.getByTestId('today-minutes')).toHaveTextContent('45')
    expect(rendered.getByLabelText('5 exercises')).toBeTruthy()
    expect(rendered.getByLabelText('About 45 minutes')).toBeTruthy()
    // The sport's start word lives in the ticker; the button says Start Workout.
    expect(inBoard.getByText('Tip-off')).toBeTruthy()
    expect(rendered.getByTestId('today-ticker')).toHaveTextContent('Back Squat first')
    // No phase word at the top, no progress bars, no week count.
    expect(rendered.queryByText(/^Build$|PHASE|Build 1\/3/)).toBeNull()

    const start = rendered.getByTestId('today-primary')
    expect(start).toHaveTextContent('Start Workout')
    expectNeutralButton(start, scheme)
    expect(rendered.getAllByRole('button', { name: 'Start Workout' })).toHaveLength(1)
    fireEvent.press(start)
    expect(onStartWorkout).toHaveBeenCalledTimes(1)

    fireEvent.press(rendered.getByRole('button', { name: 'Lower Body Foundation. Open workout.' }))
    expect(onOpenWorkout).toHaveBeenCalledTimes(1)
    fireEvent.press(rendered.getByTestId('tab-program'))
    expect(onSelectTab).toHaveBeenCalledWith('program')
    expectNoForbiddenCopy(rendered)
  })

  it('reads every number in tabular figures, each digit in a fixed cell', () => {
    const rendered = render(<TodayScreen {...TODAY} />, { wrapper })
    const digits = rendered.getByTestId('today-minutes')
    for (const glyph of within(digits).getAllByText(/\d/)) {
      expect(flatStyle(glyph).fontVariant).toEqual(['tabular-nums'])
      expect(glyph.props.maxFontSizeMultiplier).toBe(1)
      expect(typeof flatStyle(glyph).width).toBe('number')
    }
  })

  it('lists the next two sessions under the board, each opening its own workout', () => {
    const onOpenUpNext = jest.fn()
    const rendered = render(<TodayScreen {...TODAY} onOpenUpNext={onOpenUpNext} />, { wrapper })
    fireEvent.press(rendered.getByRole('button', { name: /^Up next: Friday 27, Upper Push\/Pull/ }))
    fireEvent.press(
      rendered.getByRole('button', {
        name: /^Then: Saturday 28, Power & Conditioning - Foundation/,
      })
    )
    expect(onOpenUpNext).toHaveBeenCalledTimes(2)
    const withIds = render(
      <TodayScreen
        {...TODAY}
        upcoming={TODAY.upcoming!.map((u, i) => ({
          ...u,
          templateId: `t${i}`,
          slot: { phase: 'GPP', week: 3, day: i + 1 },
        }))}
        onOpenUpNext={onOpenUpNext}
      />,
      { wrapper }
    )
    fireEvent.press(withIds.getByTestId('today-up-next-2'))
    expect(onOpenUpNext).toHaveBeenLastCalledWith('t1', { phase: 'GPP', week: 3, day: 2 })
  })

  it('keeps the shipping Up next row when only it is known', () => {
    const rendered = render(<TodayScreen {...TODAY} upcoming={undefined} />, { wrapper })
    expect(rendered.getByTestId('today-up-next')).toBeTruthy()
    expect(rendered.queryByTestId('today-up-next-2')).toBeNull()
  })

  it('shows Start Workout busy and takes no second press, nor the title row, while it starts', () => {
    const onStartWorkout = jest.fn()
    const onOpenWorkout = jest.fn()
    const rendered = render(
      <TodayScreen
        {...TODAY}
        starting
        onStartWorkout={onStartWorkout}
        onOpenWorkout={onOpenWorkout}
      />,
      { wrapper }
    )
    const start = rendered.getByTestId('today-primary')
    expect(start.props.accessibilityState).toMatchObject({ busy: true, disabled: true })
    fireEvent.press(start)
    expect(onStartWorkout).not.toHaveBeenCalled()
    // The title row stays a button (no re-layout, the flows still find it) but does nothing while it starts
    const title = rendered.getByTestId('today-open-workout')
    expect(title.props.accessibilityState).toMatchObject({ disabled: true })
    fireEvent.press(title)
    expect(onOpenWorkout).not.toHaveBeenCalled()
  })

  it('opens the warm-up sheet over Today from the board, reading only', () => {
    const onOpenWarmup = jest.fn()
    const rendered = render(<TodayScreen {...TODAY_WITH_WARMUP} onOpenWarmup={onOpenWarmup} />, {
      wrapper,
    })
    const row = rendered.getByTestId('today-warmup')
    expect(row.props.accessibilityLabel).toBe('Warm-up, ~8 min, 6 exercises. Open warm-up.')
    expect(row).toHaveTextContent(/Warm-up.*~8 min · 6 exercises/)
    fireEvent.press(row)
    expect(onOpenWarmup).toHaveBeenCalledTimes(1)

    const open = render(
      <TodayScreen
        {...TODAY_WITH_WARMUP}
        onOpenWarmup={onOpenWarmup}
        warmupSheet={{ open: true, data: TODAY_WARMUP_SHEET, onClose: () => {} }}
      />,
      { wrapper }
    )
    expect(open.getByText('Foam Roll Quads')).toBeTruthy()
    // Today is hidden from the screen reader under the sheet.
    expect(open.getByTestId('today', { includeHiddenElements: true })).toBeTruthy()
    expect(open.queryByTestId('today-primary')).toBeNull()
  })

  it.each([
    ['soccer', 'Kickoff', 'Back Squat first'],
    ['track-sprints-jumps', 'On your marks', 'Back Squat first'],
    ['weightlifting', 'First up', 'Back Squat'],
  ])('puts %s’s word for the start in the ticker only', (sport, key, text) => {
    const rendered = render(<TodayScreen sport={sport} {...TODAY} />, { wrapper })
    expect(rendered.getByText(key)).toBeTruthy()
    expect(rendered.getByTestId('today-ticker')).toHaveTextContent(text)
    expect(rendered.getByTestId('today-primary')).toHaveTextContent('Start Workout')
  })

  it('fits the real template names and the longest one without breaking a word', () => {
    for (const data of [TODAY_REAL_NAME, TODAY_LONGEST_NAME]) {
      const rendered = render(<TodayScreen {...data} />, { wrapper })
      const name = rendered.getByTestId('today-workout-name')
      // Display, wrapping by word: no line cap, no shrink-to-fit, no hyphenation.
      expect(name.props.numberOfLines).toBeUndefined()
      expect(name).toHaveTextContent(data.workout!.name)
      expect(flatStyle(name).fontSize).toBe(28)
      rendered.unmount()
    }
  })
})

describe('Today scoreboard: done, OFF DAY, PREVIEW, no plan', () => {
  it('says what a logged session took, and opens its review with View Workout', () => {
    const onOpenWorkout = jest.fn()
    const rendered = render(<TodayScreen {...TODAY_DONE} onOpenWorkout={onOpenWorkout} />, {
      wrapper,
    })
    // No FINAL tag and no Done word: the readouts say it, and the title's label says Done (owner, 2026-12-02)
    expect(rendered.queryByText('Final')).toBeNull()
    expect(rendered.queryByTestId('today-status')).toBeNull()
    expect(rendered.queryByTestId('today-workout-done')).toBeNull()
    expect(rendered.getByTestId('today-final-time')).toHaveTextContent('47:10')
    expect(rendered.getByLabelText('Time, 47 minutes')).toBeTruthy()
    expect(rendered.getByTestId('today-exercises')).toHaveTextContent('5/5')
    expect(rendered.getByLabelText('5 of 5 exercises done')).toBeTruthy()
    expect(rendered.queryByText('Start Workout')).toBeNull()
    fireEvent.press(rendered.getByTestId('today-primary'))
    expect(onOpenWorkout).toHaveBeenCalledTimes(1)
    expect(
      rendered.getByRole('button', { name: 'Lower Body Foundation, Done. Open workout.' })
    ).toBeTruthy()
    expect(rendered.queryByTestId('today-warmup')).toBeNull()
    expect(rendered.getByTestId('today-up-next')).toBeTruthy()
  })

  it('counts a workout the calendar calls done even without a logged session', () => {
    const rendered = render(
      <TodayScreen {...TODAY} workout={{ ...TODAY.workout!, done: true, final: null }} />,
      { wrapper }
    )
    expect(rendered.queryByText('Final')).toBeNull()
    expect(rendered.getByTestId('today-exercises')).toHaveTextContent('5')
    expect(rendered.queryByTestId('today-final-time')).toBeNull()
  })

  it('designs the rest day: OFF DAY, the next session on the board, no filled button', () => {
    const rendered = render(<TodayScreen {...TODAY_REST_DAY} />, { wrapper })
    const board = within(rendered.getByTestId('today-rest'))
    expect(board.getByText('Off day')).toBeTruthy()
    expect(rendered.getByTestId('today-workout-name')).toHaveTextContent('Rest day')
    expect(rendered.getByTestId('today-next-date')).toHaveTextContent('27')
    expect(rendered.getByLabelText('Next session Friday 27')).toBeTruthy()
    expect(rendered.getByTestId('today-next-exercises')).toHaveTextContent('5')
    expect(
      board.getByText('No session today. Recover and come back for the next one.')
    ).toBeTruthy()
    expect(rendered.queryByTestId('today-primary')).toBeNull()
    expect(rendered.getByTestId('today-up-next')).toBeTruthy()
  })

  it('shows the next session once on a rest day: on the board, where a tap opens it, and not again in the list', () => {
    const onOpenUpNext = jest.fn()
    const rendered = render(<TodayScreen {...TODAY_REST_DAY} onOpenUpNext={onOpenUpNext} />, {
      wrapper,
    })
    const next = TODAY_REST_DAY.upcoming?.[0] ?? TODAY_REST_DAY.upNext!
    // On the board: the ticker names it and is the button
    const ticker = rendered.getByTestId('today-up-next')
    expect(within(rendered.getByTestId('today-rest')).getByText(next.name)).toBeTruthy()
    expect(ticker.props.accessibilityRole).toBe('button')
    fireEvent.press(ticker)
    expect(onOpenUpNext).toHaveBeenCalledWith(next.templateId, next.slot)
    // Named once on the whole screen
    expect(rendered.getAllByText(next.name)).toHaveLength(1)
    // The list under the board starts at the session after it
    if ((TODAY_REST_DAY.upcoming?.length ?? 0) > 1) {
      expect(rendered.getByText('After that')).toBeTruthy()
      expect(rendered.getByTestId('today-up-next-2')).toBeTruthy()
    } else {
      expect(rendered.queryByTestId('today-schedule')).toBeNull()
    }
  })

  it('says which month a workout a week or more away is in, on the board and in the list', () => {
    const [friday, saturday] = TODAY_REST_DAY.upcoming!
    const later = [
      { ...friday, date: 15, month: 'Jan', dateISO: '2027-01-15' },
      { ...saturday, date: 16, month: 'Jan', dateISO: '2027-01-16' },
    ]
    const rendered = render(<TodayScreen {...TODAY_REST_DAY} upcoming={later} />, { wrapper })
    const board = within(rendered.getByTestId('today-rest'))
    expect(board.getByText('Next · Jan')).toBeTruthy()
    expect(rendered.getByLabelText('Next session Friday, Jan 15')).toBeTruthy()
    const row = rendered.getByTestId('today-up-next-2')
    expect(within(row).getByText('Jan')).toBeTruthy()
    expect(row.props.accessibilityLabel).toMatch(/^Then: Saturday, Jan 16, /)
  })

  it('keeps a rest day with nothing ahead calm', () => {
    const rendered = render(<TodayScreen {...TODAY_REST_DAY} upNext={null} upcoming={[]} />, {
      wrapper,
    })
    expect(rendered.getByText('Off day')).toBeTruthy()
    expect(rendered.queryByTestId('today-next-date')).toBeNull()
    expect(rendered.queryByTestId('today-schedule')).toBeNull()
  })

  it('previews a locked workout: the reason in the ticker, View Workout, and the check-in as text', () => {
    const onOpenWorkout = jest.fn()
    const onOpenCheckIn = jest.fn()
    const rendered = render(
      <TodayScreen
        {...TODAY}
        locked={{
          text: 'Complete your reassessment to unlock Train workouts',
          actionLabel: 'Take Assessment',
        }}
        onOpenWorkout={onOpenWorkout}
        onOpenCheckIn={onOpenCheckIn}
      />,
      { wrapper }
    )
    expect(rendered.getByText('Preview')).toBeTruthy()
    expect(rendered.getByTestId('today-locked-text')).toHaveTextContent(
      'Complete your reassessment to unlock Train workouts'
    )
    expect(rendered.queryByText('Start Workout')).toBeNull()
    expect(rendered.getByTestId('today-locked')).toBeTruthy()
    fireEvent.press(rendered.getByTestId('today-primary'))
    expect(onOpenWorkout).toHaveBeenCalledTimes(1)
    fireEvent.press(rendered.getByTestId('today-locked-action'))
    expect(onOpenCheckIn).toHaveBeenCalledTimes(1)
  })

  it('offers the check-in as one pressable card above the board, keeping Start Workout the one filled button', () => {
    const onOpenCheckIn = jest.fn()
    const rendered = render(<TodayScreen {...TODAY_CHECK_IN} onOpenCheckIn={onOpenCheckIn} />, {
      wrapper,
    })
    expect(rendered.getByText('Your Build phase is over')).toBeTruthy()
    expect(rendered.getByText('A 3-step check-in unlocks Train')).toBeTruthy()
    const card = rendered.getByTestId('today-check-in-action')
    // The whole card is the button: the action is its name, the reason its hint
    expect(card.props.accessibilityLabel).toBe('Start check-in')
    expect(card.props.accessibilityHint).toBe(
      'Your Build phase is over. A 3-step check-in unlocks Train.'
    )
    // Train's first week waits under the board, locked
    expect(within(rendered.getByTestId('today-next-phase')).getByText('Next · Train')).toBeTruthy()
    expect(rendered.getByText('Lower Body Power')).toBeTruthy()
    // Dimmed in the text, never the row: a faded row stacks on Supporting's muted
    // opacity and drops the meta under 4.5:1 (axe, both schemes)
    expect(flatStyle(rendered.getByTestId('today-next-phase-0')).opacity ?? 1).toBe(1)
    expect(flatStyle(rendered.getByText('Lower Body Power')).opacity).toBe(MUTED_OPACITY)
    fireEvent.press(card)
    expect(onOpenCheckIn).toHaveBeenCalledTimes(1)
    expect(rendered.getAllByRole('button', { name: 'Start Workout' })).toHaveLength(1)
  })

  it('after the last phase, the check-in card says it starts a new Build cycle', () => {
    const rendered = render(
      <TodayScreen
        {...TODAY_CHECK_IN}
        checkIn={{ phase: 'Sharpen', next: null, preview: [] }}
        onOpenCheckIn={jest.fn()}
      />,
      { wrapper }
    )
    expect(rendered.getByText('Your Sharpen phase is over')).toBeTruthy()
    expect(rendered.getByText('Check in to start a new Build cycle')).toBeTruthy()
    expect(rendered.queryByText(/choose what's next/)).toBeNull()
    // The hint carries the same line, so VoiceOver hears what the card shows
    expect(rendered.getByTestId('today-check-in-action').props.accessibilityHint).toBe(
      'Your Sharpen phase is over. Check in to start a new Build cycle.'
    )
    expect(rendered.queryByTestId('today-next-phase')).toBeNull()
  })

  it('has no week and one Get Started before there is a program', () => {
    const onGetStarted = jest.fn()
    const rendered = render(<TodayScreen {...TODAY_NO_PROGRAM} onGetStarted={onGetStarted} />, {
      wrapper,
    })
    expect(rendered.queryByTestId('today-week')).toBeNull()
    expect(rendered.getByTestId('today-heading').props.accessibilityLabel).toBe('Wednesday, Nov 25')
    expect(rendered.getByText('No plan yet')).toBeTruthy()
    expect(rendered.getByText('Complete your setup')).toBeTruthy()
    expect(rendered.queryByTestId('today-schedule')).toBeNull()
    fireEvent.press(rendered.getByTestId('today-primary'))
    expect(onGetStarted).toHaveBeenCalledTimes(1)
  })
})

describe('Today scoreboard: a session under way', () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  it.each(SCHEMES)(
    'reads PAUSED with the clock still when the athlete paused it, on %s',
    (scheme) => {
      const theme = sportTheme('basketball', scheme)
      const onResumeWorkout = jest.fn()
      const onDiscardWorkout = jest.fn()
      const rendered = render(
        <TodayPausedScreen
          sport="basketball"
          scheme={scheme}
          {...TODAY_PAUSED}
          onResumeWorkout={onResumeWorkout}
          onDiscardWorkout={onDiscardWorkout}
        />,
        { wrapper }
      )
      const tag = rendered.getByTestId('today-paused-status')
      expect(tag).toHaveTextContent('Paused')
      // Only LIVE is filled; a paused session's tag is an outline.
      expect(flatStyle(tag).backgroundColor).not.toBe(theme.marker.hex)
      expect(rendered.getByTestId('today-paused-clock')).toHaveTextContent('18:42')
      expect(rendered.getByLabelText('Clock, 18 minutes 42 seconds')).toBeTruthy()
      expect(rendered.getByTestId('today-paused-exercise')).toHaveTextContent('3/5')
      expect(rendered.getByLabelText('Exercise 3 of 5')).toBeTruthy()
      expect(rendered.getByTestId('today-paused-next')).toHaveTextContent(
        'Single-Leg Romanian Deadlift'
      )
      // Sets × reps, then the load when there is one, on their own line under the name
      expect(rendered.getByTestId('today-paused-next-load')).toHaveTextContent(
        '3 × 8 · 30 lb each side'
      )
      expect(rendered.getByText('Next')).toBeTruthy()
      expect(rendered.queryByText('Start Workout')).toBeNull()

      const resume = rendered.getByTestId('today-paused-primary')
      expectNeutralButton(resume, scheme)
      fireEvent.press(resume)
      expect(onResumeWorkout).toHaveBeenCalledTimes(1)
      const discard = rendered.getByTestId('today-paused-discard')
      expect(flatStyle(discard).backgroundColor).toBe('transparent')
      expect(flatStyle(discard).minHeight).toBeGreaterThanOrEqual(44)
      fireEvent.press(discard)
      expect(onDiscardWorkout).toHaveBeenCalledTimes(1)
      expectNoForbiddenCopy(rendered)
    }
  )

  it('stays still while paused: the clock does not move', () => {
    jest.useFakeTimers({ now: new Date(2026, 10, 25, 9, 0, 0) })
    const rendered = render(<TodayPausedScreen {...TODAY_PAUSED} />, { wrapper })
    act(() => {
      jest.advanceTimersByTime(5000)
    })
    expect(rendered.getByTestId('today-paused-clock')).toHaveTextContent('18:42')
  })

  // #254: a second layer of faint "8"s under each number read as ghost digits.
  it.each(SCHEMES)('draws each readout as one layer of digits on %s', (scheme) => {
    const startedAt = new Date(2026, 11, 15, 9, 0).getTime()
    const rendered = render(
      <TodayPausedScreen
        scheme={scheme}
        {...TODAY_PAUSED}
        workoutName="Power & Conditioning - Foundation"
        doneCount={0}
        total={7}
        clock={{ startedAt, pausedAt: startedAt + 113_000, pausedSeconds: 0 }}
      />,
      { wrapper }
    )
    // Every glyph inside the accessible readout, hidden ones included, spells
    // the value once: a layer under it would add its own glyphs here.
    const drawn = (label: string) =>
      within(rendered.getByLabelText(label))
        .getAllByText(/./, { includeHiddenElements: true })
        .map((glyph) => glyph.props.children)
        .join('')
    expect(drawn('Clock, 1 minute 53 seconds')).toBe('1:53')
    expect(drawn('Exercise 1 of 7')).toBe('1/7')
  })

  it('reads LIVE with a ticking clock when the session was never paused', () => {
    const startedAt = new Date(2026, 10, 25, 9, 0, 0).getTime()
    jest.useFakeTimers({ now: startedAt + 1122_000 })
    const theme = sportTheme('basketball', 'chalkboard')
    const rendered = render(
      <TodayPausedScreen
        sport="basketball"
        scheme="chalkboard"
        {...TODAY_LIVE}
        clock={{ startedAt }}
      />,
      { wrapper }
    )
    const tag = rendered.getByTestId('today-paused-status')
    expect(tag).toHaveTextContent('Live')
    // The one marker fill on Today: only while a session runs.
    expect(flatStyle(tag).backgroundColor).toBe(theme.marker.hex)
    expect(rendered.getByTestId('today-paused-clock')).toHaveTextContent('18:42')
    expect(rendered.getByText('Now')).toBeTruthy()
    // Minutes only while it runs, so the screen reader hears it change once a minute.
    expect(rendered.getByLabelText('Clock, 18 minutes')).toBeTruthy()
    act(() => {
      jest.advanceTimersByTime(3000)
    })
    expect(rendered.getByTestId('today-paused-clock')).toHaveTextContent('18:45')
    expect(rendered.getByLabelText('Clock, 18 minutes')).toBeTruthy()
  })

  it('falls back to the elapsed minutes when the session has no clock', () => {
    const rendered = render(<TodayPausedScreen {...TODAY_PAUSED} clock={null} />, { wrapper })
    expect(rendered.getByTestId('today-paused-clock')).toHaveTextContent('18:00')
    expect(rendered.getByTestId('today-paused-status')).toHaveTextContent('Paused')
  })

  it('pauses before the first lift with the first lift next and nothing done', () => {
    const rendered = render(<TodayPausedScreen {...TODAY_PAUSED_AT_START} />, { wrapper })
    expect(rendered.getByTestId('today-paused-clock')).toHaveTextContent('0:00')
    expect(rendered.getByTestId('today-paused-exercise')).toHaveTextContent('1/5')
    expect(rendered.getByTestId('today-paused-next')).toHaveTextContent('Back Squat')
  })

  it('asks before discarding, and the dialog hides Today from the screen reader', () => {
    const onConfirmDiscard = jest.fn()
    const onKeepWorkout = jest.fn()
    const rendered = render(
      <TodayPausedScreen
        {...TODAY_PAUSED}
        confirmingDiscard
        onConfirmDiscard={onConfirmDiscard}
        onKeepWorkout={onKeepWorkout}
      />,
      { wrapper }
    )
    expect(rendered.getByText('Discard this workout?')).toBeTruthy()
    fireEvent.press(rendered.getByTestId('today-paused-discard-confirm'))
    expect(onConfirmDiscard).toHaveBeenCalledTimes(1)
    fireEvent.press(rendered.getByTestId('today-paused-keep'))
    expect(onKeepWorkout).toHaveBeenCalledTimes(1)
    expect(rendered.queryByTestId('today-paused-primary')).toBeNull()
  })

  it('shows the final state without moving under Reduce Motion', () => {
    mockReduced.value = true
    const rendered = render(<TodayScreen {...TODAY} />, { wrapper })
    expect(rendered.getByTestId('today-primary')).toBeTruthy()
    mockReduced.value = null
    const unknown = render(<TodayScreen {...TODAY} />, { wrapper })
    expect(unknown.getByTestId('today-workout-card')).toBeTruthy()
  })
})

describe('Today scoreboard sizes', () => {
  it('sizes a readout to its cell, between the Display size and the board maximum', () => {
    // A 375pt phone: (343 − 1) / 2 − 32 = 139pt inside each cell.
    expect(readoutSize('45', 139)).toBe(READOUT_MAX)
    const clock = readoutSize('88:88', 139)
    expect(clock).toBeLessThan(READOUT_MAX)
    expect(4 * 0.5 * clock + 0.22 * clock).toBeLessThanOrEqual(139)
    expect(readoutSize('8:88:88', 60)).toBe(28)
  })

  it('sizes a running clock for its widest form, so it never outgrows its cell', () => {
    expect(readoutFootprint('18:42', true)).toBe('88:88')
    expect(readoutFootprint('1:02:09', true)).toBe('8:88:88')
    // A session left running overnight: one digit wider, and sized to fit
    expect(readoutFootprint('10:00:00', true)).toBe('88:88:88')
    expect(readoutFootprint('0:05', true)).toBe('88:88')
    expect(readoutFootprint('5/5', false)).toBe('5/5')
  })

  it('speaks the clock in words, with seconds only when it stands still', () => {
    expect(clockLabel(1122, false)).toBe('Clock, 18 minutes 42 seconds')
    expect(clockLabel(1122, true)).toBe('Clock, 18 minutes')
    expect(clockLabel(3720, true)).toBe('Clock, 1 hour 2 minutes')
    expect(clockLabel(61, false)).toBe('Clock, 1 minute 1 second')
  })
})
