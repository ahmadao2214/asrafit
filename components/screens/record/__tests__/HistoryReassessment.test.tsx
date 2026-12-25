import React from 'react'
import { StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { TOY_WORDS } from '../../../../lib/historyToys/words'
import { sportTheme, type Scheme } from '../../../../lib/sportTokens'
import { FeedbackOpener } from '../../../feedback/opener'
import { CheckInScreen } from '../CheckInScreen'
import { HistoryEmptyScreen } from '../HistoryEmptyScreen'
import { HistoryScreen } from '../HistoryScreen'
import { SAMPLE_MAXES, parsePounds, sanitizePoundsDraft } from '../maxes'
import { ReassessmentMaxesScreen } from '../ReassessmentMaxesScreen'
import { ReassessmentScreen, reassessmentSummary, type NextStepChoice } from '../ReassessmentScreen'
import { historyData } from './fixtures/history'

jest.mock('expo-router', () => ({ useIsFocused: () => true }))
jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function flatStyle(node: { props: { style?: unknown } }): ViewStyle & TextStyle {
  return (StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {}) as ViewStyle &
    TextStyle
}

/** Boards on screen: SportBoard is the only element read aloud as an image. */
function boardsOf(rendered: ReturnType<typeof render>) {
  return rendered.UNSAFE_root.findAll(
    (node) => typeof node.type === 'string' && node.props.accessibilityRole === 'image'
  )
}

const SCHEMES: readonly Scheme[] = ['chalkboard', 'whiteboard']
const FORBIDDEN = [/\b1[23]\s*weeks\b/i, /\$35\b/, /\b[GS]PP\b/, /\bSSP\b/]

function allText(rendered: ReturnType<typeof render>): string {
  return JSON.stringify(rendered.toJSON())
}

function expectNoForbiddenCopy(rendered: ReturnType<typeof render>) {
  const text = allText(rendered)
  for (const pattern of FORBIDDEN) {
    expect(text).not.toMatch(pattern)
  }
}

describe('the feedback flag on History', () => {
  it.each([
    [
      'with workouts',
      <HistoryScreen key="full" sport="basketball" scheme="chalkboard" {...historyData()} />,
    ],
    ['empty', <HistoryEmptyScreen key="empty" sport="basketball" scheme="chalkboard" />],
  ])('names History, %s', (_state, screen) => {
    const open = jest.fn()
    const { getByRole } = render(
      <FeedbackOpener.Provider value={{ current: 'history', isOpen: false, open }}>
        {screen}
      </FeedbackOpener.Provider>,
      { wrapper: AllTheProviders }
    )
    fireEvent.press(getByRole('button', { name: 'Send feedback' }))
    expect(open).toHaveBeenCalledWith({ screen: 'history', control: 'screen' })
  })
})

describe('HistoryEmptyScreen', () => {
  it.each(SCHEMES)(
    'paints boardSurface, with one scene and its line, and one neutral start button on %s',
    (scheme) => {
      const theme = sportTheme('basketball', scheme)
      const onStartWorkout = jest.fn()
      const onSelectTab = jest.fn()
      const rendered = render(
        <HistoryEmptyScreen
          sport="basketball"
          scheme={scheme}
          onStartWorkout={onStartWorkout}
          onSelectTab={onSelectTab}
        />,
        { wrapper: AllTheProviders }
      )

      expect(flatStyle(rendered.getByTestId('history-empty')).backgroundColor).toBe(
        theme.boardSurface.hex
      )
      expect(rendered.getAllByRole('image')).toHaveLength(1)
      expect(rendered.getByLabelText(TOY_WORDS.basketball.picture)).toBeTruthy()
      expect(rendered.getByText('No workouts yet')).toBeTruthy()
      expect(rendered.getByText(TOY_WORDS.basketball.opening)).toBeTruthy()

      const start = rendered.getByTestId('history-empty-start')
      const startStyle = flatStyle(start)
      expect(startStyle.backgroundColor).toBe(theme.button.hex)
      expect(startStyle.backgroundColor).not.toBe(theme.marker.hex)
      expect(startStyle.height).toBe(48)
      expect(startStyle.borderRadius).toBe(14)
      fireEvent.press(start)
      expect(onStartWorkout).toHaveBeenCalledTimes(1)

      expect(rendered.getByTestId('tab-history').props.accessibilityState).toMatchObject({
        selected: true,
      })
      fireEvent.press(rendered.getByTestId('tab-today'))
      expect(onSelectTab).toHaveBeenCalledWith('today')
      expectNoForbiddenCopy(rendered)
    }
  )
})

describe('HistoryScreen', () => {
  it.each(SCHEMES)('says one line, then draws the weeks on %s', (scheme) => {
    const theme = sportTheme('soccer', scheme)
    const rendered = render(<HistoryScreen sport="soccer" scheme={scheme} {...historyData()} />, {
      wrapper: AllTheProviders,
    })
    expect(flatStyle(rendered.getByTestId('history')).backgroundColor).toBe(
      theme.instrumentBackground.hex
    )
    expect(boardsOf(rendered)).toHaveLength(0)
    expect(rendered.getByTestId('history-heading')).toHaveTextContent('1 of 3 this week')
    expect(rendered.queryByText(/on plan|streak|a week over/i)).toBeNull()
    expect(rendered.getByTestId('tab-history').props.accessibilityState).toMatchObject({
      selected: true,
    })
    expectNoForbiddenCopy(rendered)
  })
})

describe('CheckInScreen', () => {
  it.each(SCHEMES)(
    'selects effort and energy with marker strokes, never a filled face, on %s',
    (scheme) => {
      const theme = sportTheme('basketball', scheme)
      const onChangeEffort = jest.fn()
      const onChangeEnergy = jest.fn()
      const onChangeNotes = jest.fn()
      const onContinue = jest.fn()
      const rendered = render(
        <CheckInScreen
          sport="basketball"
          scheme={scheme}
          effort="Just right"
          energy="Moderate"
          onChangeEffort={onChangeEffort}
          onChangeEnergy={onChangeEnergy}
          onChangeNotes={onChangeNotes}
          onContinue={onContinue}
          onBack={jest.fn()}
        />,
        { wrapper: AllTheProviders }
      )

      expect(flatStyle(rendered.getByTestId('check-in')).backgroundColor).toBe(
        theme.instrumentBackground.hex
      )
      expect(boardsOf(rendered)).toHaveLength(0)
      expect(rendered.getByText('Build · Step 1 of 3')).toBeTruthy()

      const justRight = rendered.getByTestId('check-in-effort-just-right')
      expect(justRight.props.accessibilityState).toMatchObject({ selected: true })
      expect(flatStyle(justRight).borderColor).toBe(theme.marker.hex)
      expect(flatStyle(justRight).backgroundColor).toBe('transparent')

      const moderate = rendered.getByTestId('check-in-energy-moderate')
      expect(moderate.props.accessibilityState).toMatchObject({ selected: true })
      expect(flatStyle(moderate).borderColor).toBe(theme.marker.hex)
      expect(flatStyle(moderate).borderWidth).toBe(2)
      expect(flatStyle(moderate).backgroundColor).toBe('transparent')
      expect(flatStyle(moderate).minHeight).toBeGreaterThanOrEqual(44)
      expect(flatStyle(rendered.getByTestId('check-in-energy-moderate-label')).color).toBe(
        theme.marker.hex
      )

      const low = rendered.getByTestId('check-in-energy-low')
      expect(low.props.accessibilityState).toMatchObject({ selected: false })
      expect(flatStyle(low).borderWidth).toBe(1)

      fireEvent.press(rendered.getByTestId('check-in-effort-too-hard'))
      expect(onChangeEffort).toHaveBeenCalledWith('Too hard')
      fireEvent.press(low)
      expect(onChangeEnergy).toHaveBeenCalledWith('Low')
      fireEvent.changeText(rendered.getByTestId('check-in-notes'), 'Knees felt good')
      expect(onChangeNotes).toHaveBeenCalledWith('Knees felt good')

      const cta = rendered.getByTestId('check-in-continue')
      expect(flatStyle(cta).backgroundColor).toBe(theme.button.hex)
      fireEvent.press(cta)
      expect(onContinue).toHaveBeenCalledTimes(1)
      expectNoForbiddenCopy(rendered)
    }
  )

  it('names the phase that ended and its length', () => {
    const rendered = render(
      <CheckInScreen
        sport="soccer"
        scheme="whiteboard"
        phase="Sharpen"
        weeksInBlock={3}
        effort={null}
        energy={null}
        onChangeEffort={jest.fn()}
        onChangeEnergy={jest.fn()}
      />,
      { wrapper: AllTheProviders }
    )
    expect(rendered.getByText('How did Sharpen feel?')).toBeTruthy()
    expect(rendered.getByText('Week 3 of 3 is done. Tell us how the phase went.')).toBeTruthy()
    expect(rendered.getByText('Sharpen · Step 1 of 3')).toBeTruthy()
    expect(flatStyle(rendered.getByTestId('check-in-notes')).fontSize).toBeGreaterThanOrEqual(16)
  })

  it('disables Continue until both answers are chosen', () => {
    const onContinue = jest.fn()
    const rendered = render(
      <CheckInScreen
        sport="basketball"
        scheme="chalkboard"
        effort={null}
        energy="High"
        onChangeEffort={jest.fn()}
        onChangeEnergy={jest.fn()}
        onContinue={onContinue}
      />,
      { wrapper: AllTheProviders }
    )
    const cta = rendered.getByTestId('check-in-continue')
    expect(cta.props.accessibilityState).toMatchObject({ disabled: true })
    fireEvent.press(cta)
    expect(onContinue).not.toHaveBeenCalled()
  })
})

describe('ReassessmentMaxesScreen', () => {
  it('parses typed pounds to digits only', () => {
    expect(parsePounds('135')).toBe(135)
    expect(parsePounds('82.5')).toBe(82.5)
    expect(parsePounds('1a4b0')).toBe(140)
    expect(parsePounds('')).toBeNull()
    expect(parsePounds('123456')).toBe(1234)
  })

  it.each([
    ['82,5', '82.5'],
    ['102,5 lb', '102.5'],
    ['82,', '82.'],
    ['82,5,5', '82.5'],
    ['82,5.5', '82.5'],
    ['82.5,5', '82.5'],
  ])('reads a pasted %s with the comma as the decimal point', (raw, draft) => {
    expect(sanitizePoundsDraft(raw)).toBe(draft)
    expect(parsePounds(raw)).toBe(Number(draft))
  })

  it('keeps a decimal comma typed one key at a time', () => {
    const onChangeMax = jest.fn()
    const rendered = render(
      <ReassessmentMaxesScreen
        sport="basketball"
        scheme="chalkboard"
        maxes={SAMPLE_MAXES}
        onChangeMax={onChangeMax}
      />,
      { wrapper: AllTheProviders }
    )
    const field = () => rendered.getByTestId('reassessment-maxes-back_squat-input')
    fireEvent.changeText(field(), '')
    const shown = [...'82,5,'].map((key) => {
      fireEvent.changeText(field(), field().props.value + key)
      return field().props.value
    })
    expect(shown).toEqual(['8', '82', '82.', '82.5', '82.5'])
    expect(onChangeMax).toHaveBeenLastCalledWith('back_squat', 82.5)
  })

  it.each(SCHEMES)(
    'lists maxes with tabular values, one filled button and a text second action on %s',
    (scheme) => {
      const theme = sportTheme('basketball', scheme)
      const onChangeMax = jest.fn()
      const onContinue = jest.fn()
      const onSkip = jest.fn()
      const rendered = render(
        <ReassessmentMaxesScreen
          sport="basketball"
          scheme={scheme}
          maxes={SAMPLE_MAXES}
          onChangeMax={onChangeMax}
          onContinue={onContinue}
          onSkip={onSkip}
        />,
        { wrapper: AllTheProviders }
      )

      expect(flatStyle(rendered.getByTestId('reassessment-maxes')).backgroundColor).toBe(
        theme.instrumentBackground.hex
      )
      expect(boardsOf(rendered)).toHaveLength(0)
      expect(rendered.getByText('Back squat')).toBeTruthy()
      expect(rendered.getByText('Current 135 lb · 1RM')).toBeTruthy()

      const input = rendered.getByTestId('reassessment-maxes-back_squat-input')
      expect(input.props.value).toBe('135')
      expect(flatStyle(input).fontVariant).toEqual(['tabular-nums'])
      fireEvent.changeText(input, '82.5')
      expect(onChangeMax).toHaveBeenCalledWith('back_squat', 82.5)
      expect(input.props.value).toBe('82.5')
      fireEvent.changeText(input, '')
      expect(onChangeMax).toHaveBeenLastCalledWith('back_squat', null)
      expect(input.props.value).toBe('')
      expect(
        rendered.getByTestId('reassessment-maxes-continue').props.accessibilityState
      ).toMatchObject({
        disabled: true,
      })
      fireEvent.changeText(input, '145')
      expect(onChangeMax).toHaveBeenCalledWith('back_squat', 145)

      // Focus moves the marker stroke to that field.
      fireEvent(input, 'focus')
      const field = flatStyle(rendered.getByTestId('reassessment-maxes-back_squat-field'))
      expect(field.borderColor ?? field.borderTopColor).toBe(theme.marker.hex)
      expect(field.borderWidth ?? field.borderTopWidth).toBe(2)

      const cta = rendered.getByTestId('reassessment-maxes-continue')
      expect(flatStyle(cta).backgroundColor).toBe(theme.button.hex)
      fireEvent.press(cta)
      expect(onContinue).toHaveBeenCalledTimes(1)

      const skip = rendered.getByTestId('reassessment-maxes-skip')
      expect(flatStyle(skip).backgroundColor).toBe('transparent')
      fireEvent.press(skip)
      expect(onSkip).toHaveBeenCalledTimes(1)
      expectNoForbiddenCopy(rendered)
    }
  )
})

describe('ReassessmentMaxesScreen with real data', () => {
  const noDeadlift = SAMPLE_MAXES.map((m) =>
    m.slug === 'trap_bar_deadlift' ? { ...m, value: null } : m
  )

  it('lets a lift with no max yet stay empty, and Continue stays on', () => {
    const rendered = render(
      <ReassessmentMaxesScreen
        sport="basketball"
        scheme="chalkboard"
        phase="Train"
        nextPhase="Sharpen"
        maxes={noDeadlift}
        onChangeMax={jest.fn()}
      />,
      { wrapper: AllTheProviders }
    )
    expect(rendered.getByTestId('reassessment-maxes-trap_bar_deadlift-input').props.value).toBe('')
    expect(rendered.getByText('No max yet · 1RM')).toBeTruthy()
    expect(rendered.getByText('Train · Step 2 of 3')).toBeTruthy()
    expect(
      rendered.getByText(
        'Working weights for Sharpen scale from these numbers. Change one only if you tested it.'
      )
    ).toBeTruthy()
    expect(
      rendered.getByTestId('reassessment-maxes-continue').props.accessibilityState
    ).toMatchObject({
      disabled: false,
    })
    // A lift that had a max can't be cleared.
    fireEvent.changeText(rendered.getByTestId('reassessment-maxes-back_squat-input'), '')
    expect(
      rendered.getByTestId('reassessment-maxes-continue').props.accessibilityState
    ).toMatchObject({
      disabled: true,
    })
  })

  it('shows a failed save in words and holds Skip while saving', () => {
    const onSkip = jest.fn()
    const rendered = render(
      <ReassessmentMaxesScreen
        sport="basketball"
        scheme="chalkboard"
        maxes={SAMPLE_MAXES}
        onChangeMax={jest.fn()}
        saving
        error="That didn't save. Check your connection and try again."
        onSkip={onSkip}
      />,
      { wrapper: AllTheProviders }
    )
    expect(rendered.getByTestId('reassessment-maxes-error')).toBeTruthy()
    fireEvent.press(rendered.getByTestId('reassessment-maxes-skip'))
    expect(onSkip).not.toHaveBeenCalled()
  })
})

describe('ReassessmentScreen', () => {
  it('states the result in words', () => {
    expect(reassessmentSummary(10, 10)).toBe('You trained every planned session in this phase.')
    expect(reassessmentSummary(8, 10)).toBe('You trained 8 of 10 planned sessions in this phase.')
  })

  /** The screen as a route drives it: confirming saves, then `confirmed` is set. */
  function Harness(
    props: Partial<React.ComponentProps<typeof ReassessmentScreen>> & { onSave?: () => void }
  ) {
    const [confirmed, setConfirmed] = React.useState<NextStepChoice | null>(null)
    return (
      <ReassessmentScreen
        sport="basketball"
        scheme="chalkboard"
        {...props}
        confirmed={confirmed}
        onConfirm={() => {
          props.onSave?.()
          setConfirmed('move-on')
        }}
      />
    )
  }

  it.each(SCHEMES)(
    'shows the result, the next leg on this screen, and one confirm button on %s',
    (scheme) => {
      const theme = sportTheme('basketball', scheme)
      const onSave = jest.fn()
      const onDone = jest.fn()
      const rendered = render(
        <Harness
          scheme={scheme}
          completedSessions={10}
          plannedSessions={10}
          onSave={onSave}
          onDone={onDone}
        />,
        { wrapper: AllTheProviders }
      )

      expect(flatStyle(rendered.getByTestId('reassessment')).backgroundColor).toBe(
        theme.instrumentBackground.hex
      )
      expect(rendered.getByText('Build complete')).toBeTruthy()
      expect(rendered.getByText('You finished Build')).toBeTruthy()
      expect(rendered.getByText('10 of 10')).toBeTruthy()
      expect(flatStyle(rendered.getByTestId('reassessment-count')).fontVariant).toEqual([
        'tabular-nums',
      ])
      expect(rendered.getByText('You trained every planned session in this phase.')).toBeTruthy()
      expect(rendered.getByText('Build · Step 3 of 3')).toBeTruthy()

      // The finished play stays still until the move is saved.
      const board = rendered.getByTestId('reassessment-board')
      expect(board.props.accessibilityLabel).not.toMatch(/moved to/)
      expect(boardsOf(rendered)).toHaveLength(1)

      // No Repeat choice: the check-in always moves on, and says so (owner, 2026-12-02)
      expect(rendered.queryByText(/Repeat/)).toBeNull()
      expect(rendered.getByText('Move on to Train')).toBeTruthy()
      expect(rendered.getByText('Train draws onto your board today.')).toBeTruthy()

      const cta = rendered.getByTestId('reassessment-confirm')
      expect(flatStyle(cta).backgroundColor).toBe(theme.button.hex)
      expect(rendered.getByText('Confirm & start Train')).toBeTruthy()
      fireEvent.press(cta)
      expect(onSave).toHaveBeenCalledTimes(1)
      expect(rendered.getByTestId('reassessment-board').props.accessibilityLabel).toMatch(
        /moved to Train/
      )

      // Saved: one button, to Today.
      expect(rendered.queryByTestId('reassessment-confirm')).toBeNull()
      const done = rendered.getByTestId('reassessment-done')
      expect(flatStyle(done).backgroundColor).toBe(theme.button.hex)
      fireEvent.press(done)
      expect(onDone).toHaveBeenCalledTimes(1)
      expect(rendered.getByTestId('reassessment-board').props.accessibilityLabel).toMatch(
        /moved to Train/
      )
      expectNoForbiddenCopy(rendered)
    }
  )

  it('says a block with sessions missed is over, not complete', () => {
    const rendered = render(
      <Harness
        completedSessions={0}
        plannedSessions={16}
        felt="Too hard · Low energy"
        maxesUpdated={false}
      />,
      { wrapper: AllTheProviders }
    )
    expect(rendered.getByText('Your Build phase is over')).toBeTruthy()
    expect(rendered.queryByText('You finished Build')).toBeNull()
    expect(rendered.getByText('Sessions trained in Build')).toBeTruthy()
    expect(rendered.getByText('0 of 16')).toBeTruthy()
    expect(rendered.getByText('Too hard · Low energy')).toBeTruthy()
    // Sessions missed or not, the check-in moves on to the next phase
    expect(rendered.getByText('Confirm & start Train')).toBeTruthy()
  })

  it('names the real phases, draws Sharpen as leg 3, and states a skill raise', () => {
    const rendered = render(<Harness phase="Train" nextPhase="Sharpen" skillLevelUp="Moderate" />, {
      wrapper: AllTheProviders,
    })
    expect(rendered.getByText('Train complete')).toBeTruthy()
    expect(rendered.getByText('Train · Step 3 of 3')).toBeTruthy()
    expect(rendered.getByText('Move on to Sharpen')).toBeTruthy()
    expect(
      rendered.getByText(
        'Sharpen draws onto your board today. Your skill level goes up to Moderate.'
      )
    ).toBeTruthy()
    fireEvent.press(rendered.getByTestId('reassessment-confirm'))
    expect(rendered.getByTestId('reassessment-board').props.accessibilityLabel).toMatch(
      /moved to Sharpen, leg 3 of 3/
    )
  })

  it('starts a new cycle at Build after Sharpen', () => {
    const rendered = render(<Harness phase="Sharpen" nextPhase="Build" isFullCycleComplete />, {
      wrapper: AllTheProviders,
    })
    expect(rendered.getByText('Move on to Build')).toBeTruthy()
    expect(rendered.getByText('A new cycle draws onto your board today.')).toBeTruthy()
    fireEvent.press(rendered.getByTestId('reassessment-confirm'))
    expect(rendered.getByTestId('reassessment-board').props.accessibilityLabel).toMatch(
      /moved to Build, leg 1 of 3/
    )
  })

  it('shows a failed save in words and keeps the play still', () => {
    const onConfirm = jest.fn()
    const rendered = render(
      <ReassessmentScreen
        sport="basketball"
        scheme="whiteboard"
        error="That didn't save. Check your connection and try again."
        onConfirm={onConfirm}
      />,
      { wrapper: AllTheProviders }
    )
    expect(rendered.getByTestId('reassessment-error')).toBeTruthy()
    expect(
      rendered.getByText("That didn't save. Check your connection and try again.")
    ).toBeTruthy()
    expect(rendered.getByTestId('reassessment-board').props.accessibilityLabel).not.toMatch(
      /moved to/
    )
    fireEvent.press(rendered.getByTestId('reassessment-confirm'))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('blocks Back while saving', () => {
    const rendered = render(
      <ReassessmentScreen sport="basketball" scheme="chalkboard" saving onBack={jest.fn()} />,
      { wrapper: AllTheProviders }
    )
    expect(rendered.queryByTestId('reassessment-back')).toBeNull()
  })
})
