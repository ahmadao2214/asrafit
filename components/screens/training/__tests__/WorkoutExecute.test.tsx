import React from 'react'
import {
  AccessibilityInfo,
  PanResponder,
  StyleSheet,
  type GestureResponderEvent,
  type PanResponderGestureState,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
  Platform,
} from 'react-native'
import { act, fireEvent, render, screen, userEvent, within } from '@testing-library/react-native'
import * as Haptics from 'expo-haptics'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { sportTheme, type Scheme } from '../../../../lib/sportTokens'
import { TYPE_SCALE } from '../../../../lib/typeScale'
import { MUTED_OPACITY } from '../../../system'
import { ExecutePauseScreen } from '../ExecutePauseScreen'
import { ExecuteQueueScreen } from '../ExecuteQueueScreen'
import { ExecuteScreen } from '../ExecuteScreen'
import { ExerciseDetailScreen } from '../ExerciseDetailScreen'
import { FinishStripScreen } from '../FinishStripScreen'
import { SetEditScreen } from '../SetEditScreen'
import { SystemSheet } from '../../../system'
import { WorkoutDetailScreen } from '../WorkoutDetailScreen'
import { WorkoutReviewScreen } from '../WorkoutReviewScreen'
import * as workout from './fixtures/workout'
import {
  clearMockCanvasCalls,
  mockCanvasCalls,
  mockDisposedPictures,
  recordMockCanvasCalls,
  setMockSurfaces,
  setMockSystemFont,
  setMockTypeface,
} from '../../../../jest/skiaMock'
import { FONT_WAIT_MS, forgetBoardFaces } from '../../../board/boardFaces'
import { buildFinishClapDeck } from '../../../../lib/workoutScreens'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Medium: 'medium' },
  NotificationFeedbackType: { Success: 'success' },
}))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

const mockReduced = { value: false as boolean | null }
jest.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced.value,
}))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function flatStyle(node: { props: { style?: unknown } }): ViewStyle & TextStyle {
  return (StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {}) as ViewStyle &
    TextStyle
}

function expectNoForbiddenCopy(rendered: ReturnType<typeof render>) {
  const text = JSON.stringify(rendered.toJSON())
  expect(text).not.toMatch(/\b1[23]\s*weeks\b/i)
  expect(text).not.toMatch(/\$35\b/)
  expect(text).not.toMatch(/\b[GS]PP\b/)
  expect(text).not.toMatch(/\bSSP\b/)
}

function expectNeutralButton(node: { props: { style?: unknown } }, scheme: Scheme) {
  const theme = sportTheme('basketball', scheme)
  const style = flatStyle(node)
  expect(style.backgroundColor).toBe(theme.button.hex)
  expect(style.backgroundColor).not.toBe(theme.marker.hex)
  expect(style.height).toBe(48)
  expect(style.borderRadius).toBe(14)
}

const SCHEMES: readonly Scheme[] = ['chalkboard', 'whiteboard']
const LIFT_IDS = [
  'back-squat',
  'trap-bar-deadlift',
  'single-leg-rdl',
  'walking-lunge',
  'plank',
] as const

beforeEach(() => {
  mockReduced.value = false
})

describe('WorkoutDetailScreen', () => {
  it.each(SCHEMES)(
    'lists the five lifts with tabular prescriptions and one Start Workout on %s',
    (scheme) => {
      const theme = sportTheme('basketball', scheme)
      const onOpenLift = jest.fn()
      const onStartWorkout = jest.fn()
      const rendered = render(
        <WorkoutDetailScreen
          sport="basketball"
          scheme={scheme}
          data={workout.WORKOUT_DETAIL}
          reorderable
          onOpenLift={onOpenLift}
          onStartWorkout={onStartWorkout}
        />,
        { wrapper: AllTheProviders }
      )

      expect(flatStyle(rendered.getByTestId('workout-detail')).backgroundColor).toBe(
        theme.instrumentBackground.hex
      )
      const expected: Record<string, string> = {
        'back-squat': '4 × 6',
        'trap-bar-deadlift': '3 × 5',
        'single-leg-rdl': '3 × 8',
        'walking-lunge': '3 × 10',
        plank: '3 × 30s',
      }
      for (const id of LIFT_IDS) {
        const value = rendered.getByTestId(`workout-detail-lift-${id}-value`)
        expect(value).toHaveTextContent(expected[id])
        expect(flatStyle(value).fontVariant).toEqual(['tabular-nums'])
      }
      for (const load of [
        '135 lb',
        '185 lb',
        '30 lb · each side',
        '25 lb · each side',
        'Bodyweight',
      ]) {
        expect(rendered.getByText(load)).toBeTruthy()
      }

      fireEvent.press(rendered.getByTestId('workout-detail-lift-back-squat'))
      expect(onOpenLift).toHaveBeenCalledWith(expect.objectContaining({ id: 'back-squat' }))

      expect(rendered.getAllByRole('button', { name: 'Start Workout' })).toHaveLength(1)
      expectNeutralButton(rendered.getByTestId('workout-detail-primary'), scheme)
      fireEvent.press(rendered.getByTestId('workout-detail-primary'))
      expect(onStartWorkout).toHaveBeenCalledTimes(1)
      expectNoForbiddenCopy(rendered)
    }
  )
})

describe('WorkoutReviewScreen', () => {
  it('shows a check for completed lifts and keeps Done in the accessible label', () => {
    const theme = sportTheme('basketball', 'whiteboard')
    const onDoAgain = jest.fn()
    const rendered = render(
      <WorkoutReviewScreen
        sport="basketball"
        scheme="whiteboard"
        data={workout.WORKOUT_REVIEW}
        onDoAgain={onDoAgain}
      />,
      { wrapper: AllTheProviders }
    )

    for (const id of LIFT_IDS) {
      if (id === 'single-leg-rdl') {
        const status = rendered.getByTestId(`workout-review-lift-${id}-status`)
        expect(status).toHaveTextContent('Partial')
        expect(flatStyle(status).color).toBe(theme.ink.hex)
      } else {
        expect(
          rendered.getByTestId(`workout-review-lift-${id}-done`, { includeHiddenElements: true })
        ).toBeTruthy()
      }
    }
    expect(rendered.queryByText('Done')).toBeNull()
    expect(rendered.getByText('135 lb × 6, 6, 6, 6 · RPE 7')).toBeTruthy()
    expect(rendered.queryByTestId('workout-review-primary')).toBeNull()

    // One list, no Review | Preview tabs: each lift sits beside its plan
    expect(rendered.queryByTestId('workout-review-tabs')).toBeNull()
    expect(rendered.queryByText('Preview')).toBeNull()
    expect(rendered.getByTestId('workout-review-lift-back-squat-plan')).toHaveTextContent(
      'Plan 4 × 6 · 135 lb'
    )
    expect(rendered.getByTestId('workout-review-lift-single-leg-rdl-shortfall')).toHaveTextContent(
      '2 of 3 sets'
    )
    expect(rendered.queryByText('4/4 sets')).toBeNull()
    expect(
      rendered.getByLabelText('Back Squat, 135 lb × 6, 6, 6, 6 · RPE 7, Done, Plan 4 × 6 · 135 lb')
    ).toBeTruthy()

    fireEvent.press(rendered.getByTestId('workout-review-again'))
    expect(onDoAgain).toHaveBeenCalledTimes(1)
    expectNoForbiddenCopy(rendered)
  })
})

describe('ExerciseDetailScreen', () => {
  it('shows one lift with sets, reps, and load and no board', () => {
    const rendered = render(
      <ExerciseDetailScreen
        sport="basketball"
        scheme="chalkboard"
        data={workout.EXERCISE_DETAIL}
      />,
      {
        wrapper: AllTheProviders,
      }
    )
    expect(rendered.getByText('Back Squat')).toBeTruthy()
    const prescription = rendered.getByTestId('exercise-detail-prescription-value')
    expect(prescription).toHaveTextContent('4 × 6 @ 135 lb')
    expect(flatStyle(prescription).fontVariant).toEqual(['tabular-nums'])
    expect(rendered.queryByTestId('exercise-detail-board')).toBeNull()
    expectNeutralButton(rendered.getByTestId('exercise-detail-primary'), 'chalkboard')
    expectNoForbiddenCopy(rendered)
  })
})

describe('ExecuteScreen', () => {
  it.each(SCHEMES)(
    'shows Back Squat set 2 of 4, 6 reps, 135 lb, no court, and Log Set on %s',
    (scheme) => {
      const theme = sportTheme('basketball', scheme)
      const onLogSet = jest.fn()
      const rendered = render(
        <ExecuteScreen
          sport="basketball"
          scheme={scheme}
          data={workout.EXECUTE}
          onPrimary={onLogSet}
        />,
        { wrapper: AllTheProviders }
      )

      expect(flatStyle(rendered.getByTestId('execute')).backgroundColor).toBe(
        theme.instrumentBackground.hex
      )
      expect(rendered.getByText('Back Squat')).toBeTruthy()
      // No "Set 2 of 4" under the lift: the current set row says it, and reads it aloud
      expect(rendered.queryByTestId('execute-set')).toBeNull()
      expect(rendered.queryByText('Set 2 of 4')).toBeNull()
      expect(rendered.getByTestId('execute-set-2').props.accessibilityLabel).toBe(
        'Set 2, 6 reps, 135 lb, Current'
      )
      // No reps or load cards: the set rows are the one place for them
      expect(rendered.queryByTestId('execute-reps')).toBeNull()
      expect(rendered.queryByTestId('execute-load')).toBeNull()
      // The set in hand reads large and tabular; the other sets stay compact
      expect(rendered.getByTestId('execute-set-2-reps')).toHaveTextContent('6 reps')
      expect(rendered.getByTestId('execute-set-2-load')).toHaveTextContent('135 lb')
      // Already Title size: capped so a long load never breaks mid-word at large text sizes
      expect(rendered.getByTestId('execute-set-2-load').props.maxFontSizeMultiplier).toBe(1.6)
      expect(rendered.getByTestId('execute-set-2-reps').props.maxFontSizeMultiplier).toBe(1.6)
      const hero = flatStyle(rendered.getByTestId('execute-set-2-reps'))
      expect(hero.fontSize).toBe(TYPE_SCALE.title.size)
      expect(hero.fontVariant).toEqual(['tabular-nums'])
      const compact = flatStyle(rendered.getByTestId('execute-set-3-reps'))
      expect(compact.fontSize).toBe(TYPE_SCALE.body.size)
      expect(compact.fontVariant).toEqual(['tabular-nums'])
      expect(rendered.getByTestId('execute-set-3-load')).toHaveTextContent('135 lb')
      expect(rendered.getByTestId('execute-set-1-done')).toBeTruthy()
      // The check is the mark; the word is only in what VoiceOver reads
      expect(rendered.getByTestId('execute-set-1-row')).not.toHaveTextContent(/Done/)
      expect(rendered.getByLabelText(/^Set 1, .*, Done/)).toBeTruthy()
      expect(rendered.queryByRole('image')).toBeNull()

      // The current set is the chosen item: a marker stroke, no fill.
      const current = flatStyle(rendered.getByTestId('execute-set-2'))
      expect(current.borderColor ?? current.borderTopColor).toBe(theme.marker.hex)
      expect(current.backgroundColor).toBeUndefined()

      expectNeutralButton(rendered.getByTestId('execute-primary'), scheme)
      fireEvent.press(rendered.getByTestId('execute-primary'))
      expect(onLogSet).toHaveBeenCalledTimes(1)
      expectNoForbiddenCopy(rendered)
    }
  )
})

describe('ExecuteQueueScreen', () => {
  it('opens the queue drawer over a scrim with Execute hidden beneath', () => {
    const onClose = jest.fn()
    const onJump = jest.fn()
    const rendered = render(
      <ExecuteQueueScreen
        sport="basketball"
        scheme="chalkboard"
        execute={workout.EXECUTE}
        data={workout.EXECUTE_QUEUE}
        reorderable
        onClose={onClose}
        onJump={onJump}
      />,
      { wrapper: AllTheProviders }
    )

    expect(rendered.getByTestId('execute-queue-drawer').props.accessibilityViewIsModal).toBe(true)
    expect(rendered.getByTestId('execute-queue-drawer-title')).toHaveTextContent('Exercises')
    expect(rendered.getByText('1 of 5 done')).toBeTruthy()
    expect(rendered.getByText('Current · Set 2 of 4 · 4 × 6')).toBeTruthy()
    expect(
      rendered.getByTestId('execute-queue-scrim', { includeHiddenElements: true })
    ).toBeTruthy()
    // Execute beneath is hidden from assistive tech while the drawer is open.
    expect(rendered.queryByText('Log Set')).toBeNull()
    expect(rendered.getByText('Log Set', { includeHiddenElements: true })).toBeTruthy()
    expect(rendered.queryByRole('image')).toBeNull()

    fireEvent.press(rendered.getByTestId('execute-queue-item-plank'))
    expect(onJump).toHaveBeenCalledWith('plank')
    fireEvent.press(rendered.getByTestId('execute-queue-close'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('ExecutePauseScreen', () => {
  it('offers Pause and exit as the filled button and Keep going as text', () => {
    const onKeepGoing = jest.fn()
    const onPauseAndExit = jest.fn()
    const rendered = render(
      <ExecutePauseScreen
        sport="basketball"
        scheme="whiteboard"
        execute={workout.EXECUTE}
        onKeepGoing={onKeepGoing}
        onPauseAndExit={onPauseAndExit}
      />,
      { wrapper: AllTheProviders }
    )

    expect(rendered.getByText('Pause this workout?')).toBeTruthy()
    expectNeutralButton(rendered.getByTestId('execute-pause-primary'), 'whiteboard')
    expect(flatStyle(rendered.getByTestId('execute-pause-keep-going')).backgroundColor).toBe(
      'transparent'
    )

    fireEvent.press(rendered.getByTestId('execute-pause-primary'))
    expect(onPauseAndExit).toHaveBeenCalledTimes(1)
    fireEvent.press(rendered.getByTestId('execute-pause-keep-going'))
    expect(onKeepGoing).toHaveBeenCalledTimes(1)
  })
})

describe('SetEditScreen', () => {
  it('steps reps and load, saves, and has no Skip Set', () => {
    const onSave = jest.fn()
    const rendered = render(
      <SetEditScreen
        sport="basketball"
        scheme="chalkboard"
        execute={workout.EXECUTE}
        data={workout.SET_EDIT}
        onSave={onSave}
      />,
      { wrapper: AllTheProviders }
    )

    expect(rendered.getByText('Set 2 · Back Squat')).toBeTruthy()
    expect(rendered.queryByText(/skip set/i)).toBeNull()

    const reps = rendered.getByTestId('set-edit-reps-value')
    expect(reps).toHaveTextContent('6')
    expect(flatStyle(reps).fontVariant).toEqual(['tabular-nums'])
    fireEvent.press(rendered.getByTestId('set-edit-reps-increment'))
    fireEvent.press(rendered.getByTestId('set-edit-reps-increment'))
    expect(reps).toHaveTextContent('8')
    fireEvent.press(rendered.getByTestId('set-edit-reps-decrement'))
    expect(reps).toHaveTextContent('7')

    fireEvent.press(rendered.getByTestId('set-edit-load-increment'))
    expect(rendered.getByTestId('set-edit-load-value').props.value).toBe('140')

    const stepper = flatStyle(rendered.getByTestId('set-edit-reps-increment'))
    expect(stepper.minHeight).toBeGreaterThanOrEqual(44)
    expect(stepper.backgroundColor).toBe('transparent')

    expectNeutralButton(rendered.getByTestId('set-edit-primary'), 'chalkboard')
    fireEvent.press(rendered.getByTestId('set-edit-primary'))
    expect(onSave).toHaveBeenCalledWith({ reps: 7, load: 140, rpe: 7 })
  })

  it('offers Save without logging on the set in hand, keeping what was entered as its plan', () => {
    const onSave = jest.fn()
    const onSaveWithoutLogging = jest.fn()
    const rendered = render(
      <SetEditScreen
        sport="basketball"
        scheme="chalkboard"
        execute={workout.EXECUTE}
        data={workout.SET_EDIT}
        onSave={onSave}
        onSaveWithoutLogging={onSaveWithoutLogging}
      />,
      { wrapper: AllTheProviders }
    )
    expect(rendered.getByTestId('set-edit-primary')).toHaveTextContent('Log Set')
    expect(rendered.getByRole('button', { name: 'Log Set, 6 reps' })).toBeTruthy()
    fireEvent.press(rendered.getByTestId('set-edit-load-increment'))
    fireEvent.press(rendered.getByRole('button', { name: 'Save without logging' }))
    expect(onSaveWithoutLogging).toHaveBeenCalledWith({ reps: 6, load: 140, rpe: 7 })
    expect(onSave).not.toHaveBeenCalled()
  })

  it('accepts direct decimal weights, clears non-multiples of 5 to 0, and supports Un-log and Skip set', () => {
    const onSave = jest.fn()
    const onUnlog = jest.fn()
    const onSkip = jest.fn()
    const rendered = render(
      <SetEditScreen
        sport="basketball"
        scheme="chalkboard"
        execute={workout.EXECUTE}
        data={{ ...workout.SET_EDIT, load: 3, isLogged: true, isSkipped: false }}
        onSave={onSave}
        onUnlog={onUnlog}
        onSkip={onSkip}
      />,
      { wrapper: AllTheProviders }
    )

    // Decrementing from 3 lb clamps cleanly to 0 lb instead of getting stuck at 3.
    fireEvent.press(rendered.getByTestId('set-edit-load-decrement'))
    expect(rendered.getByTestId('set-edit-load-value').props.value).toBe('0')

    // Direct decimal load entry (e.g. 62.5 lb).
    fireEvent.changeText(rendered.getByTestId('set-edit-load-value'), '62.5')
    fireEvent.press(rendered.getByTestId('set-edit-primary'))
    expect(onSave).toHaveBeenCalledWith({ reps: 6, load: 62.5, rpe: 7 })

    fireEvent.press(rendered.getByTestId('set-edit-unlog'))
    expect(onUnlog).toHaveBeenCalledTimes(1)
    fireEvent.press(rendered.getByTestId('set-edit-skip'))
    expect(onSkip).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['ios', undefined, 92],
    ['android', 'done', 82],
  ] as const)(
    'keeps the number pad bar off Log Set on iPhone, and the Done key on Android (#390): %s',
    (os, returnKeyType, sheetHeight) => {
      const platform = jest.replaceProperty(Platform, 'OS', os)
      try {
        const rendered = render(
          <SetEditScreen
            sport="basketball"
            scheme="chalkboard"
            execute={workout.EXECUTE}
            data={{ ...workout.SET_EDIT, load: 0 }}
          />,
          { wrapper: AllTheProviders }
        )
        const load = rendered.getByTestId('set-edit-load-value').props
        expect(load.keyboardType).toBe('decimal-pad')
        expect(load.returnKeyType).toBe(returnKeyType)
        expect(load.inputAccessoryViewButtonLabel).toBeUndefined()
        expect(rendered.UNSAFE_getByType(SystemSheet).props.keyboardSnapPoints).toEqual([
          sheetHeight,
        ])
      } finally {
        platform.restore()
      }
    }
  )

  it('says the load is each hand, and how to choose it, on screen and read aloud', () => {
    const hint = 'Estimated from your 180 lb bench press. Adjust to what feels right.'
    const view = render(
      <SetEditScreen
        execute={workout.EXECUTE}
        data={{ ...workout.SET_EDIT, load: 55, loadEachHand: true, loadHint: hint }}
      />,
      { wrapper: AllTheProviders }
    )
    expect(view.getByTestId('set-edit-load-label')).toHaveTextContent('load · each hand')
    expect(view.getByTestId('set-edit-load-hint')).toHaveTextContent(hint)
    expect(view.getByLabelText('load in lb, each hand')).toBeTruthy()
    view.unmount()

    const plain = render(<SetEditScreen execute={workout.EXECUTE} data={workout.SET_EDIT} />, {
      wrapper: AllTheProviders,
    })
    expect(plain.getByTestId('set-edit-load-label')).toHaveTextContent('load')
    expect(plain.queryByTestId('set-edit-load-hint')).toBeNull()
  })

  it('stops reps at 1', () => {
    const rendered = render(
      <SetEditScreen
        sport="basketball"
        scheme="chalkboard"
        execute={workout.EXECUTE}
        data={{ ...workout.SET_EDIT, reps: 1 }}
      />,
      { wrapper: AllTheProviders }
    )
    const decrement = rendered.getByTestId('set-edit-reps-decrement')
    expect(decrement.props.accessibilityState).toMatchObject({ disabled: true })
    fireEvent.press(decrement)
    expect(rendered.getByTestId('set-edit-reps-value')).toHaveTextContent('1')
  })
})

describe('FinishStripScreen', () => {
  it.each(SCHEMES)(
    'puts a Pure Board coach seal on the instrument summary with Done on %s',
    (scheme) => {
      const theme = sportTheme('basketball', scheme)
      const onDone = jest.fn()
      const rendered = render(
        <FinishStripScreen
          sport="basketball"
          scheme={scheme}
          data={workout.FINISH}
          onDone={onDone}
        />,
        { wrapper: AllTheProviders }
      )

      expect(flatStyle(rendered.getByTestId('finish-strip')).backgroundColor).toBe(
        theme.instrumentBackground.hex
      )
      // The board is a button named for the card it shows: an everyday session opens on volume
      const strip = rendered.getByTestId('finish-strip-strip')
      expect(strip.props.accessibilityRole).toBe('button')
      expect(strip.props.accessibilityLabel).toBe('Total volume, 7,485 lb moved.')
      expect(flatStyle(strip).height).toBe(232)
      expect(flatStyle(strip).backgroundColor).toBe(theme.boardSurface.hex)
      // A Pure Board: no court or play drawing, and no instructions, dots or arrows
      expect(rendered.queryAllByRole('image')).toHaveLength(0)
      const copy = JSON.stringify(rendered.toJSON())
      expect(copy).not.toMatch(/drag|wipe|hold to|clap|let go|swipe|flip|tap to/i)

      expect(rendered.getByText('Session complete')).toBeTruthy()
      expect(
        rendered.getByText('Every planned set logged. Next up: Power & Conditioning on Fri.')
      ).toBeTruthy()
      expectNeutralButton(rendered.getByTestId('finish-strip-primary'), scheme)
      fireEvent.press(rendered.getByTestId('finish-strip-primary'))
      expect(onDone).toHaveBeenCalledTimes(1)
      expectNoForbiddenCopy(rendered)
    }
  )

  it('moves to the next card when a screen reader activates the board, and wraps around', () => {
    const rendered = render(<FinishStripScreen data={workout.FINISH} />, {
      wrapper: AllTheProviders,
    })
    const activate = () =>
      fireEvent(rendered.getByTestId('finish-strip-strip'), 'accessibilityAction', {
        nativeEvent: { actionName: 'activate' },
      })
    const label = () => rendered.getByTestId('finish-strip-strip').props.accessibilityLabel
    activate()
    expect(label()).toBe('Lower Body Foundation, 16 sets logged.')
    activate()
    expect(label()).toBe('Top set, Trap Bar Deadlift, 185 lb.')
    activate()
    expect(label()).toBe('Week 4, 2 of 3 sessions done.')
    activate()
    expect(label()).toBe('Total volume, 7,485 lb moved.')
  })

  it('opens on the new best on a PR day and on the week when it completes', () => {
    const pr = render(<FinishStripScreen data={workout.FINISH_PR} />, { wrapper: AllTheProviders })
    expect(pr.getByTestId('finish-strip-strip').props.accessibilityLabel).toBe(
      'New estimated 1RM, Back Squat, 240 lb.'
    )
    pr.unmount()
    const week = render(<FinishStripScreen data={workout.FINISH_WEEK_COMPLETE} />, {
      wrapper: AllTheProviders,
    })
    expect(week.getByTestId('finish-strip-strip').props.accessibilityLabel).toBe(
      'Week 4 complete, 3 of 3 sessions.'
    )
  })

  it('falls back to a sets card for data built without a deck', () => {
    const { clapDeck: _deck, ...legacy } = workout.FINISH
    const rendered = render(<FinishStripScreen data={legacy} />, { wrapper: AllTheProviders })
    expect(rendered.getByTestId('finish-strip-strip').props.accessibilityLabel).toBe(
      'Lower Body Foundation, 16 sets logged.'
    )
  })

  it('moves on when VoiceOver double-taps the board (iOS routes it to onAccessibilityTap)', () => {
    const rendered = render(<FinishStripScreen data={workout.FINISH} />, {
      wrapper: AllTheProviders,
    })
    const strip = () => rendered.getByTestId('finish-strip-strip')
    fireEvent(strip(), 'accessibilityTap')
    expect(strip().props.accessibilityLabel).toBe('Lower Body Foundation, 16 sets logged.')
  })

  it('holds the summary still while a finger is on the board', () => {
    const rendered = render(<FinishStripScreen data={workout.FINISH} />, {
      wrapper: AllTheProviders,
    })
    const touch = { identifier: 1, locationX: 40, locationY: 60 }
    const scrollEnabled = () => rendered.getByTestId('finish-strip-scroll').props.scrollEnabled
    expect(scrollEnabled()).not.toBe(false)
    fireEvent(rendered.getByTestId('finish-strip-strip'), 'responderGrant', {
      nativeEvent: { touches: [touch], changedTouches: [touch] },
    })
    expect(scrollEnabled()).toBe(false)
    fireEvent(rendered.getByTestId('finish-strip-strip'), 'responderRelease', {
      nativeEvent: { touches: [], changedTouches: [touch] },
    })
    expect(scrollEnabled()).not.toBe(false)
  })

  describe('with Skia ready', () => {
    beforeEach(() => {
      jest.useFakeTimers()
      setMockTypeface({})
    })
    afterEach(() => {
      setMockTypeface(null)
      setMockSystemFont(null)
      forgetBoardFaces()
      jest.useRealTimers()
    })

    const layout = (rendered: ReturnType<typeof render>) =>
      act(() => {
        fireEvent(rendered.getByTestId('finish-strip-strip'), 'layout', {
          nativeEvent: { layout: { x: 0, y: 0, width: 339, height: 232 } },
        })
      })
    const tick = (ms: number) =>
      act(() => {
        jest.advanceTimersByTime(ms)
      })
    const touch = (identifier: number, locationX = 40, locationY = 60) => ({
      identifier,
      locationX,
      locationY,
    })
    const haptics = () =>
      (Haptics.impactAsync as jest.Mock).mock.calls.length +
      (Haptics.notificationAsync as jest.Mock).mock.calls.length
    const label = (rendered: ReturnType<typeof render>) =>
      rendered.getByTestId('finish-strip-strip').props.accessibilityLabel
    const scrollEnabled = (rendered: ReturnType<typeof render>) =>
      rendered.getByTestId('finish-strip-scroll').props.scrollEnabled !== false
    beforeEach(() => {
      ;(Haptics.impactAsync as jest.Mock).mockClear()
      ;(Haptics.notificationAsync as jest.Mock).mockClear()
    })

    it('never disposes a picture it published, through a StrictMode remount and unmount', () => {
      const before = mockDisposedPictures()
      const rendered = render(
        <React.StrictMode>
          <FinishStripScreen data={workout.FINISH} />
        </React.StrictMode>,
        { wrapper: AllTheProviders }
      )
      layout(rendered)
      tick(4000)
      rendered.unmount()
      expect(mockDisposedPictures() - before).toBe(0)
    })

    it('keeps the card and the drag when the week and a best land mid-drag, then flips through the new deck', () => {
      const early = {
        ...workout.FINISH,
        clapDeck: buildFinishClapDeck({
          workoutName: 'Lower Body Foundation',
          setsLogged: 16,
          totalWeightMoved: 7485,
          topSet: { load: 185, liftName: 'Trap Bar Deadlift' },
        }),
      }
      const late = {
        ...workout.FINISH,
        clapDeck: buildFinishClapDeck({
          workoutName: 'Lower Body Foundation',
          setsLogged: 16,
          totalWeightMoved: 7485,
          topSet: { load: 185, liftName: 'Trap Bar Deadlift' },
          weekProgress: { completed: 3, total: 3, week: 4, phase: 'GPP' },
          newPR: { load: 240, liftName: 'Back Squat', single: false },
        }),
      }
      const rendered = render(<FinishStripScreen data={early} />, { wrapper: AllTheProviders })
      layout(rendered)
      tick(2000)
      expect(haptics()).toBe(1)
      fireEvent(rendered.getByTestId('finish-strip-strip'), 'accessibilityTap')
      expect(label(rendered)).toBe('Lower Body Foundation, 16 sets logged.')
      // A drag in progress on Sets
      const strip = () => rendered.getByTestId('finish-strip-strip')
      fireEvent(strip(), 'responderGrant', {
        nativeEvent: { touches: [touch(5)], changedTouches: [touch(5)] },
      })
      fireEvent(strip(), 'responderMove', {
        nativeEvent: { touches: [touch(5, 120)], changedTouches: [touch(5, 120)] },
      })
      tick(100)
      // The week and a new best land
      rendered.rerender(<FinishStripScreen data={late} />)
      tick(3000)
      expect(label(rendered)).toBe('Lower Body Foundation, 16 sets logged.')
      expect(haptics()).toBe(1)
      fireEvent(strip(), 'responderMove', {
        nativeEvent: { touches: [touch(5, 200)], changedTouches: [touch(5, 200)] },
      })
      fireEvent(strip(), 'responderRelease', {
        nativeEvent: { touches: [], changedTouches: [touch(5, 200)] },
      })
      // The long drag commits: the seal flips to the card after Sets in the new
      // deck, and its landing buzzes once
      tick(3000)
      expect(label(rendered)).toBe('Top set, Trap Bar Deadlift, 185 lb.')
      expect(haptics()).toBe(2)
      // The new deck wraps around to the new best
      fireEvent(strip(), 'accessibilityTap')
      expect(label(rendered)).toBe('New estimated 1RM, Back Squat, 240 lb.')
      expect(haptics()).toBe(2)
      rendered.unmount()
    })

    it('opens on the new deck when it lands before the board is used', () => {
      const early = {
        ...workout.FINISH,
        clapDeck: buildFinishClapDeck({
          workoutName: 'Lower Body Foundation',
          setsLogged: 16,
          totalWeightMoved: 7485,
          topSet: null,
        }),
      }
      const rendered = render(<FinishStripScreen data={early} />, { wrapper: AllTheProviders })
      layout(rendered)
      tick(50)
      rendered.rerender(<FinishStripScreen data={workout.FINISH_PR} />)
      tick(2000)
      expect(label(rendered)).toBe('New estimated 1RM, Back Squat, 240 lb.')
      // One opening lock, on the best: one success buzz and nothing else
      expect((Haptics.notificationAsync as jest.Mock).mock.calls.length).toBe(1)
      expect(haptics()).toBe(1)
      rendered.unmount()
    })

    it('cancels without a flip when an end comes just before a terminate, and unlocks the scroll', () => {
      const rendered = render(<FinishStripScreen data={workout.FINISH} />, {
        wrapper: AllTheProviders,
      })
      layout(rendered)
      tick(2000)
      expect(haptics()).toBe(1)
      const strip = () => rendered.getByTestId('finish-strip-strip')
      fireEvent(strip(), 'responderGrant', {
        nativeEvent: { touches: [touch(1)], changedTouches: [touch(1)] },
      })
      expect(scrollEnabled(rendered)).toBe(false)
      // Held, as a slow drag would be
      tick(400)
      // Fabric's partial cancel: the finger's end, then the terminate, in one tick
      fireEvent(strip(), 'responderEnd', {
        nativeEvent: { touches: [], changedTouches: [touch(1)] },
      })
      fireEvent(strip(), 'responderTerminate', {
        nativeEvent: { touches: [], changedTouches: [touch(1)] },
      })
      expect(scrollEnabled(rendered)).toBe(true)
      tick(4000)
      expect(haptics()).toBe(1)
      expect(label(rendered)).toBe('Total volume, 7,485 lb moved.')
      rendered.unmount()
    })

    it('unlocks the scroll when its last finger lifts while a finger stays on another view', () => {
      const rendered = render(<FinishStripScreen data={workout.FINISH} />, {
        wrapper: AllTheProviders,
      })
      layout(rendered)
      tick(2000)
      const strip = () => rendered.getByTestId('finish-strip-strip')
      fireEvent(strip(), 'responderGrant', {
        nativeEvent: { touches: [touch(2)], changedTouches: [touch(2)] },
      })
      expect(scrollEnabled(rendered)).toBe(false)
      fireEvent(strip(), 'responderRelease', {
        nativeEvent: { touches: [touch(9, 300, 600)], changedTouches: [touch(2)] },
      })
      expect(scrollEnabled(rendered)).toBe(true)
      // The lift was a tap: the seal flips once to the next card, and buzzes as it lands
      tick(2000)
      expect(haptics()).toBe(2)
      expect(label(rendered)).toBe('Lower Body Foundation, 16 sets logged.')
      rendered.unmount()
    })

    it('flips back on a long drag to the left, and springs home from a short one', () => {
      const rendered = render(<FinishStripScreen data={workout.FINISH} />, {
        wrapper: AllTheProviders,
      })
      layout(rendered)
      tick(2000)
      const strip = () => rendered.getByTestId('finish-strip-strip')
      const drag = (from: number, to: number) => {
        fireEvent(strip(), 'responderGrant', {
          nativeEvent: { touches: [touch(3, from)], changedTouches: [touch(3, from)] },
        })
        tick(300)
        fireEvent(strip(), 'responderMove', {
          nativeEvent: { touches: [touch(3, to)], changedTouches: [touch(3, to)] },
        })
        tick(300)
        fireEvent(strip(), 'responderRelease', {
          nativeEvent: { touches: [], changedTouches: [touch(3, to)] },
        })
        tick(1000)
      }
      // A short, slow drag springs home: no new card, no buzz
      drag(160, 190)
      expect(label(rendered)).toBe('Total volume, 7,485 lb moved.')
      expect(haptics()).toBe(1)
      // A long drag to the left flips back, wrapping to the last card
      drag(300, 120)
      expect(label(rendered)).toBe('Week 4, 2 of 3 sessions done.')
      expect(haptics()).toBe(2)
      expect(scrollEnabled(rendered)).toBe(true)
      rendered.unmount()
    })

    it('keeps a VoiceOver choice made before the first layout: no opening clap over it', () => {
      const rendered = render(<FinishStripScreen data={workout.FINISH} />, {
        wrapper: AllTheProviders,
      })
      fireEvent(rendered.getByTestId('finish-strip-strip'), 'accessibilityTap')
      expect(label(rendered)).toBe('Lower Body Foundation, 16 sets logged.')
      layout(rendered)
      tick(3000)
      expect(label(rendered)).toBe('Lower Body Foundation, 16 sets logged.')
      expect(haptics()).toBe(0)
      // The board is on Sets: the next card is the top set
      fireEvent(rendered.getByTestId('finish-strip-strip'), 'accessibilityTap')
      expect(label(rendered)).toBe('Top set, Trap Bar Deadlift, 185 lb.')
      rendered.unmount()
    })

    it('draws on a board mounted after its font can no longer load (a retried workout)', () => {
      const first = render(<FinishStripScreen data={workout.FINISH} />, {
        wrapper: AllTheProviders,
      })
      layout(first)
      tick(2000)
      first.unmount()
      ;(Haptics.impactAsync as jest.Mock).mockClear()
      // The face's asset is gone (in a dev build, Metro stopped): the second board keeps the first's face
      setMockTypeface(null)
      const second = render(<FinishStripScreen data={workout.FINISH} />, {
        wrapper: AllTheProviders,
      })
      layout(second)
      tick(2000)
      expect(Haptics.impactAsync).toHaveBeenCalledTimes(1)
      second.unmount()
    })

    // #256: a second finish in the same launch replayed the opening. The board
    // mounted on the kept face, then its own load of the font landed as a new
    // object and rebuilt the seal mid-opening, so the lock came late
    it('plays the opening once on a later finish, when its own load of the font lands mid-opening', () => {
      const first = render(<FinishStripScreen data={workout.FINISH} />, {
        wrapper: AllTheProviders,
      })
      layout(first)
      tick(2000)
      first.unmount()
      ;(Haptics.impactAsync as jest.Mock).mockClear()
      // The next board starts on the kept face; its own load is still on the way
      setMockTypeface(null)
      const second = render(<FinishStripScreen data={workout.FINISH} />, {
        wrapper: AllTheProviders,
      })
      layout(second)
      tick(300)
      setMockTypeface({})
      second.rerender(<FinishStripScreen data={workout.FINISH} />)
      // The seal still locks at 660 ms from its first frame, with one buzz
      tick(450)
      expect(Haptics.impactAsync).toHaveBeenCalledTimes(1)
      tick(2000)
      expect(haptics()).toBe(1)
      second.unmount()
    })

    it('keeps its opening while Done saves (the strip re-renders under it)', () => {
      const rendered = render(<FinishStripScreen data={workout.FINISH} />, {
        wrapper: AllTheProviders,
      })
      layout(rendered)
      tick(300)
      rendered.rerender(<FinishStripScreen data={workout.FINISH} finishing />)
      tick(100)
      rendered.rerender(<FinishStripScreen data={{ ...workout.FINISH }} finishing />)
      tick(350)
      expect(haptics()).toBe(1)
      tick(2000)
      expect(haptics()).toBe(1)
      rendered.unmount()
    })

    // #256: the seal's sweep was clipped to an antialiased wedge, which made
    // Skia build a clip mask on the UI thread every frame. The sweep stalled
    // for about 600 ms on the iPhone 17 and the seal appeared already locked
    it('sweeps the seal by filling a wedge with its stroke, never by clipping to a path', () => {
      setMockSurfaces(true)
      recordMockCanvasCalls(true)
      try {
        const rendered = render(<FinishStripScreen data={workout.FINISH} />, {
          wrapper: AllTheProviders,
        })
        layout(rendered)
        // The textures are built; from here the face is recorded frame by frame
        tick(100)
        clearMockCanvasCalls()
        // Halfway round: the seal's stroke is on the board
        tick(450)
        const calls = mockCanvasCalls()
        expect(calls.filter((name) => name === 'clipPath')).toEqual([])
        expect(calls).toContain('drawPath(image)')
        rendered.unmount()
      } finally {
        recordMockCanvasCalls(false)
        setMockSurfaces(false)
      }
    })

    it("draws in the system's bold when its own font never loads", () => {
      setMockTypeface(null)
      setMockSystemFont({})
      const rendered = render(<FinishStripScreen data={workout.FINISH} />, {
        wrapper: AllTheProviders,
      })
      layout(rendered)
      tick(FONT_WAIT_MS - 100)
      expect(Haptics.impactAsync).not.toHaveBeenCalled()
      // The system face arrives; the board mounts its simulation once React has rendered it
      tick(200)
      tick(2000)
      expect(Haptics.impactAsync).toHaveBeenCalledTimes(1)
      rendered.unmount()
    })

    it('mounts, runs the opening from frame timestamps, and locks the seal once', () => {
      const rendered = render(<FinishStripScreen data={workout.FINISH} />, {
        wrapper: AllTheProviders,
      })
      // The skia mock throws on a recorder finished without beginning, as the real binary crashes
      act(() => {
        fireEvent(rendered.getByTestId('finish-strip-strip'), 'layout', {
          nativeEvent: { layout: { x: 0, y: 0, width: 339, height: 232 } },
        })
      })
      act(() => {
        jest.advanceTimersByTime(2000)
      })
      expect(Haptics.impactAsync).toHaveBeenCalledTimes(1)
      expect(rendered.getByTestId('finish-strip-strip').props.accessibilityLabel).toBe(
        'Total volume, 7,485 lb moved.'
      )
      // A screen reader still moves through the deck on the live board
      fireEvent(rendered.getByTestId('finish-strip-strip'), 'accessibilityTap')
      expect(rendered.getByTestId('finish-strip-strip').props.accessibilityLabel).toBe(
        'Lower Body Foundation, 16 sets logged.'
      )
      rendered.unmount()
    })

    it('announces cards from the updated deck after late data arrives', () => {
      const announce = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => {})
      try {
        const early = {
          ...workout.FINISH,
          clapDeck: buildFinishClapDeck({
            workoutName: 'Lower Body Foundation',
            setsLogged: 16,
            totalWeightMoved: 7485,
            topSet: { load: 185, liftName: 'Trap Bar Deadlift' },
          }),
        }
        const rendered = render(<FinishStripScreen data={early} />, { wrapper: AllTheProviders })
        layout(rendered)
        tick(1000)
        announce.mockClear()
        // Late PR + Week 4 data arrive while on the opening card
        rendered.rerender(<FinishStripScreen data={workout.FINISH_PR} />)
        tick(50)
        const strip = () => rendered.getByTestId('finish-strip-strip')
        const expected = [
          'Lower Body Foundation, 16 sets logged.',
          'Top set, Back Squat, 200 lb.',
          'New estimated 1RM, Back Squat, 240 lb.',
          'Week 4 complete, 3 of 3 sessions.',
          'Total volume, 9,045 lb moved.',
        ]
        for (const nextLabel of expected) {
          fireEvent(strip(), 'accessibilityTap')
          expect(label(rendered)).toBe(nextLabel)
          expect(announce).toHaveBeenLastCalledWith(nextLabel)
        }
        expect(announce).toHaveBeenCalledTimes(expected.length)
        rendered.unmount()
      } finally {
        announce.mockRestore()
      }
    })

    it('does not replay the opening haptic when resized after locking at index zero', () => {
      const rendered = render(<FinishStripScreen data={workout.FINISH} />, {
        wrapper: AllTheProviders,
      })
      layout(rendered)
      tick(1200)
      expect(haptics()).toBe(1)
      act(() => {
        fireEvent(rendered.getByTestId('finish-strip-strip'), 'layout', {
          nativeEvent: { layout: { x: 0, y: 0, width: 350, height: 232 } },
        })
      })
      tick(1200)
      expect(haptics()).toBe(1)
      rendered.unmount()
    })
  })
})

// The contract with the worst cases in fixtures/workout.ts, and the callbacks only the app wires.
describe('Workout screens with real-shaped data', () => {
  const renderIn = (ui: React.ReactElement) => render(ui, { wrapper: AllTheProviders })

  it('shows a locked workout with its notice and no filled button', () => {
    const onNoticeAction = jest.fn()
    const rendered = renderIn(
      <WorkoutDetailScreen data={workout.WORKOUT_DETAIL_LOCKED} onNoticeAction={onNoticeAction} />
    )
    expect(rendered.getByText('Complete your check-in to unlock Sharpen workouts.')).toBeTruthy()
    expect(rendered.queryByTestId('workout-detail-primary')).toBeNull()
    expect(rendered.getByText(workout.LONGEST_NAME)).toBeTruthy()
    // No grips and no reorder hint unless the lifts can be dragged
    expect(rendered.getByTestId('workout-detail-meta')).toHaveTextContent('35 min · 3 exercises')
    fireEvent.press(rendered.getByTestId('workout-detail-notice-action'))
    expect(onNoticeAction).toHaveBeenCalledTimes(1)
    expectNoForbiddenCopy(rendered)
  })

  it('offers Resume for a paused workout', () => {
    const rendered = renderIn(<WorkoutDetailScreen data={workout.WORKOUT_DETAIL_PAUSED} />)
    expect(rendered.getAllByRole('button', { name: 'Resume Workout' })).toHaveLength(1)
    // No warm-up row for a workout without one
    expect(rendered.queryByTestId('workout-detail-warmup')).toBeNull()
  })

  it('reviews a workout with a partial and a skipped lift, each beside its plan', () => {
    const rendered = renderIn(<WorkoutReviewScreen data={workout.WORKOUT_REVIEW_PARTIAL} />)
    expect(rendered.getByText('45 lb × 10, 50 lb × 8, 50 lb × 8 · RPE 9')).toBeTruthy()
    expect(rendered.getByText('Skipped')).toBeTruthy()
    expect(rendered.getByText('Partial')).toBeTruthy()
    // The shortfall is spelled out on the Partial lift only
    expect(rendered.getByText('1 of 2 sets')).toBeTruthy()
    expect(rendered.getAllByText(/ of \d+ sets$/)).toHaveLength(1)
    expect(rendered.getByText('Plan 3 × 8-10')).toBeTruthy()
    expect(rendered.getByText('Plan 1 × 5 · 225 lb')).toBeTruthy()
    expect(rendered.getByText('Plan 2 × 30s')).toBeTruthy()
    // Nothing to do again without the callback
    expect(rendered.queryByTestId('workout-review-again')).toBeNull()
  })

  it('shows the prescription and cues on Exercise detail', () => {
    const rendered = renderIn(<ExerciseDetailScreen data={workout.EXERCISE_DETAIL_WORST} />)
    expect(rendered.getByTestId('exercise-detail-prescription-value')).toHaveTextContent('3 × 8-10')
    expect(rendered.getByText('Rest 1:30')).toBeTruthy()
    expect(rendered.queryByText(/Tempo/)).toBeNull()
    expect(rendered.queryByText(/of 1RM/)).toBeNull()
    expect(rendered.getByText('Lower under control.')).toBeTruthy()
  })

  it.each(SCHEMES)(
    'offers one trailing "Add load" disclosure on the set in hand with no load (not repeated on upcoming rows), on %s',
    (scheme) => {
      const theme = sportTheme('basketball', scheme)
      const onEditSet = jest.fn()
      const rendered = renderIn(
        <ExecuteScreen
          sport="basketball"
          scheme={scheme}
          data={workout.EXECUTE_NO_WEIGHT}
          onEditSet={onEditSet}
        />
      )
      // The set in hand carries the single trailing "Add load" cue; later rows stay clean
      expect(rendered.getByTestId('execute-set-1-reps')).toHaveTextContent('8-10 reps')
      expect(rendered.getByTestId('execute-set-1-add-load')).toHaveTextContent('Add load')
      expect(rendered.queryByTestId('execute-set-1-load')).toBeNull()
      for (const number of [2, 3]) {
        expect(rendered.queryByTestId(`execute-set-${number}-add-load`)).toBeNull()
        expect(rendered.queryByTestId(`execute-set-${number}-load`)).toBeNull()
      }
      expect(flatStyle(rendered.getByTestId('execute-set-1-add-load')).color).toBe(
        scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
      )
      // One target per set: the row opens the set edit sheet
      const inHand = rendered.getByRole('button', {
        name: 'Set 1, 8-10 reps, no load, Current. Edit set.',
      })
      expect(inHand.props.accessibilityHint).toBe('Double tap to add a load or change the reps')
      fireEvent.press(inHand)
      expect(onEditSet).toHaveBeenLastCalledWith(1)
      fireEvent.press(rendered.getByTestId('execute-set-3-edit'))
      expect(onEditSet).toHaveBeenLastCalledWith(3)
      expect(rendered.getByTestId('execute-title')).toHaveTextContent(workout.LONGEST_NAME)
      expect(rendered.queryByTestId('execute-rest')).toBeNull()
    }
  )

  it('reads a bodyweight hold as "30s · Bodyweight", with no "+ load"', () => {
    const rendered = renderIn(
      <ExecuteScreen data={workout.EXECUTE_BODYWEIGHT} onEditSet={jest.fn()} />
    )
    expect(rendered.getByTestId('execute-set-1-reps')).toHaveTextContent('30s')
    expect(rendered.getByTestId('execute-set-1-load')).toHaveTextContent('Bodyweight')
    expect(rendered.getByTestId('execute-set-2-reps')).toHaveTextContent('30s')
    expect(rendered.getByTestId('execute-set-2-load')).toHaveTextContent('Bodyweight')
    expect(rendered.queryByTestId('execute-set-1-add-load')).toBeNull()
    expect(rendered.queryByText(/Add load/)).toBeNull()
  })

  it('reads a bodyweight lift by reps and a timed lift with a load', () => {
    const reps = renderIn(<ExecuteScreen data={workout.EXECUTE_BODYWEIGHT_REPS} />)
    expect(reps.getByTestId('execute-set-2-reps')).toHaveTextContent('8 reps')
    expect(reps.getByTestId('execute-set-2-load')).toHaveTextContent('Bodyweight')
    expect(reps.getByTestId('execute-set-1')).toHaveProp(
      'accessibilityLabel',
      'Set 1, 8 reps, Bodyweight, Done'
    )
    reps.unmount()

    const timed = renderIn(<ExecuteScreen data={workout.EXECUTE_TIMED} />)
    expect(timed.getByTestId('execute-set-2-reps')).toHaveTextContent('40s')
    expect(timed.getByTestId('execute-set-2-load')).toHaveTextContent('70 lb')
    expect(timed.getByTestId('execute-set-3')).toHaveProp(
      'accessibilityLabel',
      'Set 3, 40s, 70 lb, Up next'
    )
    // The rest sits under the sets, so it appearing moves nothing above it
    expect(timed.getByTestId('execute-rest-elapsed')).toHaveTextContent('0:22')
  })

  it('mutes the sets to come, and keeps the logged ones at full strength', () => {
    const rendered = renderIn(<ExecuteScreen data={workout.EXECUTE} onEditSet={jest.fn()} />)
    const rowOpacity = (number: number) =>
      flatStyle(rendered.getByTestId(`execute-set-${number}-row`)).opacity
    expect(rowOpacity(3)).toBe(MUTED_OPACITY)
    expect(rowOpacity(4)).toBe(MUTED_OPACITY)
    expect(rowOpacity(1) ?? 1).toBe(1)
    // The pencil cue is on the set in hand only
    const hidden = { includeHiddenElements: true }
    expect(rendered.getByTestId('execute-set-2-edit-cue', hidden)).toBeTruthy()
    expect(rendered.queryByTestId('execute-set-3-edit-cue', hidden)).toBeNull()
  })

  it('opens the coaching cues from the arrow, and has no arrow on a lift without cues', () => {
    const onOpenLiftInfo = jest.fn()
    const withCues = renderIn(
      <ExecuteScreen data={workout.EXECUTE} onOpenLiftInfo={onOpenLiftInfo} />
    )
    fireEvent.press(withCues.getByRole('button', { name: 'Back Squat. Coaching cues.' }))
    expect(onOpenLiftInfo).toHaveBeenCalledTimes(1)
    withCues.unmount()

    const without = renderIn(<ExecuteScreen data={workout.EXECUTE} />)
    expect(without.queryByTestId('execute-title-button')).toBeNull()
    expect(without.getByTestId('execute-title')).toHaveTextContent('Back Squat')
  })

  it('leads the lift sheet from Execute with the cues, with no prescription', () => {
    const rendered = renderIn(
      <ExerciseDetailScreen
        data={{ ...workout.EXERCISE_DETAIL, primaryLabel: null }}
        showPrescription={false}
        testID="execute-exercise-info"
      />
    )
    expect(rendered.queryByTestId('execute-exercise-info-prescription')).toBeNull()
    expect(rendered.queryByText('Prescription')).toBeNull()
    expect(rendered.getByTestId('execute-exercise-info-cues')).toBeTruthy()
    expect(rendered.queryByTestId('execute-exercise-info-primary')).toBeNull()
  })

  it('keeps the header to Exit and the workout clock: no Exercises action, no position line', () => {
    const onOpenQueue = jest.fn()
    const startedAt = Date.now() - (12 * 60 + 4) * 1000
    const rendered = renderIn(
      <ExecuteScreen data={workout.EXECUTE} clock={{ startedAt }} onOpenQueue={onOpenQueue} />
    )
    expect(rendered.getByTestId('execute-exit')).toBeTruthy()
    expect(rendered.getByTestId('execute-clock')).toHaveTextContent('12:04')
    expect(rendered.queryByTestId('execute-queue')).toBeNull()
    expect(rendered.queryByTestId('execute-position')).toBeNull()
    expect(
      rendered.queryByRole('button', { name: 'Open the exercises in this workout' })
    ).toBeNull()
    expect(rendered.queryByText(/1 of 5/)).toBeNull()
  })

  it('draws no clock when the session clock is left out', () => {
    const rendered = renderIn(<ExecuteScreen data={workout.EXECUTE} />)
    expect(rendered.queryByTestId('execute-clock')).toBeNull()
  })

  it('draws the exercise tab on the right edge with the position, and a tap opens the drawer', () => {
    const onOpenQueue = jest.fn()
    const data = { ...workout.EXECUTE_NO_WEIGHT }
    const rendered = renderIn(<ExecuteScreen data={data} onOpenQueue={onOpenQueue} />)
    const tab = rendered.getByRole('button', { name: 'Exercises, 1 of 3. Open list to reorder.' })
    expect(rendered.getByTestId('execute-queue-tab-value')).toHaveTextContent('1/3')
    // Pinned to the right edge, vertically centred, with a 44pt-wide hit area
    const style = flatStyle(tab)
    expect(style).toMatchObject({ position: 'absolute', right: 0, top: '50%', width: 44 })
    expect(style.height).toBeGreaterThanOrEqual(44)
    fireEvent.press(tab)
    expect(onOpenQueue).toHaveBeenCalledTimes(1)
  })

  it('leaves the exercise tab out while a drawer or the Set edit sheet is open, or with no drawer', () => {
    const queue = renderIn(
      <ExecuteScreen
        data={workout.EXECUTE}
        onOpenQueue={jest.fn()}
        queue={{ data: workout.EXECUTE_QUEUE, onClose: jest.fn(), onJump: jest.fn() }}
      />
    )
    expect(queue.queryByTestId('execute-queue-tab', { includeHiddenElements: true })).toBeNull()
    queue.unmount()

    const pause = renderIn(
      <ExecuteScreen
        data={workout.EXECUTE}
        onOpenQueue={jest.fn()}
        pause={{ onKeepGoing: jest.fn(), onPauseAndExit: jest.fn() }}
      />
    )
    expect(pause.queryByTestId('execute-queue-tab', { includeHiddenElements: true })).toBeNull()
    pause.unmount()

    const none = renderIn(<ExecuteScreen data={workout.EXECUTE} />)
    expect(none.queryByTestId('execute-queue-tab')).toBeNull()
  })

  it('says each hand once, on the set in hand, and reads it aloud on every set', () => {
    const set = { reps: '8 reps', eachHand: true }
    const view = render(
      <ExecuteScreen
        data={{
          ...workout.EXECUTE,
          sets: [
            { ...set, number: 1, load: 'About 55 lb', state: 'current' },
            { ...set, number: 2, load: '55 lb', state: 'upcoming' },
          ],
        }}
        onEditSet={() => {}}
      />,
      { wrapper: AllTheProviders }
    )
    expect(view.getAllByText('each hand')).toHaveLength(1)
    // With the load, so it can't read as "8 reps each hand"
    expect(
      within(view.getByTestId('execute-set-1-load-column')).getByText('each hand')
    ).toBeTruthy()
    expect(view.getByTestId('execute-set-1-load')).toHaveTextContent('About 55 lb')
    expect(
      view.getByLabelText('Set 1, 8 reps, About 55 lb each hand, Current. Edit set.')
    ).toBeTruthy()
    expect(view.getByLabelText('Set 2, 8 reps, 55 lb each hand, Up next. Edit set.')).toBeTruthy()
  })

  it('marks the current set as editable and tells assistive tech what a set opens', () => {
    const onEditSet = jest.fn()
    const rendered = renderIn(<ExecuteScreen data={workout.EXECUTE} onEditSet={onEditSet} />)
    // Set 2 is in hand: it carries the edit cue, the others don't
    expect(
      rendered.getByTestId('execute-set-2-edit-cue', { includeHiddenElements: true })
    ).toBeTruthy()
    expect(
      rendered.queryByTestId('execute-set-1-edit-cue', { includeHiddenElements: true })
    ).toBeNull()
    expect(
      rendered.queryByTestId('execute-set-3-edit-cue', { includeHiddenElements: true })
    ).toBeNull()
    const row = rendered.getByTestId('execute-set-2-edit')
    expect(row.props.accessibilityHint).toBe('Double tap to edit reps and load')
    fireEvent.press(row)
    expect(onEditSet).toHaveBeenCalledWith(2)

    // Plain text rows (no editing) carry no cue
    const plain = renderIn(<ExecuteScreen data={workout.EXECUTE} />)
    expect(
      plain.queryByTestId('execute-set-2-edit-cue', { includeHiddenElements: true })
    ).toBeNull()
  })

  it('goes to the previous lift on a swipe right, the next on a swipe left, and claims the drag from the left edge', () => {
    // Capture the lift swipe's responder config: the test renderer has no touch history to drive it
    const create = jest.spyOn(PanResponder, 'create')
    const onPreviousLift = jest.fn()
    const onNextLift = jest.fn()
    try {
      renderIn(
        <ExecuteScreen
          data={workout.EXECUTE}
          onPreviousLift={onPreviousLift}
          onNextLift={onNextLift}
        />
      )
      const config = create.mock.calls.at(-1)![0]
      const gesture = (dx: number, vx: number) =>
        ({ dx, dy: 4, vx, vy: 0 }) as PanResponderGestureState
      const event = {} as GestureResponderEvent

      // A drag that starts at the very left edge (where iOS's back swipe used
      // to win) is claimed once it is clearly sideways
      expect(config.onMoveShouldSetPanResponderCapture?.(event, gesture(30, 0.3))).toBe(true)

      config.onPanResponderRelease?.(event, gesture(120, 0.3))
      expect(onPreviousLift).toHaveBeenCalledTimes(1)
      expect(onNextLift).not.toHaveBeenCalled()

      config.onPanResponderRelease?.(event, gesture(-120, -0.3))
      expect(onNextLift).toHaveBeenCalledTimes(1)
    } finally {
      create.mockRestore()
    }
  })

  it('shows a one-set exercise as one set row, in hand', () => {
    const rendered = renderIn(<ExecuteScreen data={workout.EXECUTE_ONE_SET} />)
    expect(rendered.getByTestId('execute-set-1').props.accessibilityLabel).toMatch(/, Current$/)
    expect(rendered.queryByTestId('execute-set-2')).toBeNull()
  })

  it('reopens a paused session on the set that is left', () => {
    const rendered = renderIn(<ExecuteScreen data={workout.EXECUTE_PAUSED_SESSION} />)
    expect(rendered.getByTestId('execute-set-3').props.accessibilityLabel).toMatch(/, Current$/)
    expect(rendered.getByTestId('execute-set-1-done')).toBeTruthy()
    expect(rendered.getByTestId('execute-set-2-done')).toBeTruthy()
    // The check alone on screen; the label says Done
    expect(rendered.getByTestId('execute-set-2')).toHaveProp(
      'accessibilityLabel',
      'Set 2, 8 reps, 50 lb, Done'
    )
    expect(rendered.getByTestId('execute-set-2')).not.toHaveTextContent(/Done/)
  })

  it('turns the filled button into Finish Workout on the last lift, and Next moves on', () => {
    const onPrimary = jest.fn()
    const onNext = jest.fn()
    const rendered = renderIn(
      <ExecuteScreen data={workout.EXECUTE_LAST_LIFT_DONE} onPrimary={onPrimary} onNext={onNext} />
    )
    expect(rendered.getAllByRole('button', { name: 'Finish Workout' })).toHaveLength(1)
    expect(rendered.getByTestId('execute-set-2-done')).toBeTruthy()
    fireEvent.press(rendered.getByTestId('execute-primary'))
    expect(onPrimary).toHaveBeenCalledTimes(1)
    fireEvent.press(rendered.getByLabelText('Next: Finish workout'))
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('opens Set edit from any set row: logged, in hand, or later', () => {
    const onEditSet = jest.fn()
    const rendered = renderIn(<ExecuteScreen data={workout.EXECUTE} onEditSet={onEditSet} />)
    fireEvent.press(rendered.getByLabelText('Set 2, 6 reps, 135 lb, Current. Edit set.'))
    expect(onEditSet).toHaveBeenLastCalledWith(2)
    fireEvent.press(rendered.getByTestId('execute-set-1-edit'))
    expect(onEditSet).toHaveBeenLastCalledWith(1)
    fireEvent.press(rendered.getByTestId('execute-set-4-edit'))
    expect(onEditSet).toHaveBeenLastCalledWith(4)
  })

  it('opens the queue, the pause dialog and Set edit over the one Execute screen', () => {
    const onJump = jest.fn()
    const onPauseAndExit = jest.fn()
    const queue = renderIn(
      <ExecuteScreen data={workout.EXECUTE} queue={{ data: workout.EXECUTE_QUEUE_WORST, onJump }} />
    )
    expect(queue.getByText('0 of 3 done')).toBeTruthy()
    // Not reorderable: no drag hint
    expect(queue.getByText('Tap to jump')).toBeTruthy()
    fireEvent.press(queue.getByTestId('execute-queue-item-trap-bar-deadlift'))
    expect(onJump).toHaveBeenCalledWith('trap-bar-deadlift')
    expect(queue.queryByText('Log Set')).toBeNull()
    queue.unmount()

    const pause = renderIn(<ExecuteScreen data={workout.EXECUTE} pause={{ onPauseAndExit }} />)
    fireEvent.press(pause.getByTestId('execute-pause-primary'))
    expect(onPauseAndExit).toHaveBeenCalledTimes(1)
    pause.unmount()

    const edit = renderIn(
      <ExecuteScreen
        data={workout.EXECUTE}
        setEdit={{ open: true, data: workout.SET_EDIT_NO_WEIGHT }}
      />
    )
    expect(edit.getByTestId('execute-set-edit-load-value').props.value).toBe('0')
    expect(
      edit.getByTestId('execute-set-edit-load-decrement').props.accessibilityState
    ).toMatchObject({
      disabled: true,
    })
  })

  it('selects RPE inline and saves the chosen value', () => {
    const onSave = jest.fn()
    const rendered = renderIn(
      <SetEditScreen
        execute={workout.EXECUTE}
        data={{ ...workout.SET_EDIT, rpe: 9 }}
        onSave={onSave}
      />
    )
    expect(rendered.getByText('1 rep left')).toBeTruthy()
    expect(rendered.getByRole('radio', { name: 'RPE 9, 1 rep left' })).toBeSelected()
    fireEvent.press(rendered.getByTestId('set-edit-rpe-10'))
    expect(rendered.getByTestId('set-edit-rpe-value')).toHaveTextContent('10')
    expect(rendered.getByText('0 reps left')).toBeTruthy()
    fireEvent.press(rendered.getByTestId('set-edit-rpe-6'))
    expect(rendered.getByTestId('set-edit-rpe-value')).toHaveTextContent('6')
    fireEvent.press(rendered.getByTestId('set-edit-primary'))
    expect(onSave).toHaveBeenCalledWith({ reps: 6, load: 135, rpe: 6 })
  })

  it('uses speech cues for conditioning RPE on screen and in radio labels', async () => {
    const user = userEvent.setup()
    render(
      <SetEditScreen
        execute={workout.EXECUTE_TIMED}
        data={{ ...workout.SET_EDIT_NO_WEIGHT, usesConditioningRpe: true }}
      />,
      { wrapper: AllTheProviders }
    )

    expect(screen.getByText('Can say a short phrase')).toBeVisible()
    expect(screen.getByRole('radio', { name: 'RPE 7, Can say a short phrase' })).toBeSelected()
    const eight = screen.getByRole('radio', { name: 'RPE 8, Can say only a few words' })
    await user.press(eight)
    expect(eight).toBeSelected()
    expect(screen.getByText('Can say only a few words')).toBeVisible()
    expect(screen.queryByText(/reps? left/)).not.toBeOnTheScreen()
  })

  it('says what was left unlogged on the finish summary, and can ask for the check-in', () => {
    const onPrimary = jest.fn()
    const onSecondary = jest.fn()
    const rendered = renderIn(
      <FinishStripScreen
        data={workout.FINISH_PARTIAL}
        prompt={{ ...workout.FINISH_CHECK_IN_PROMPT, onPrimary, onSecondary }}
      />
    )
    expect(
      rendered.getByText('4 of 6 planned sets logged.', { includeHiddenElements: true })
    ).toBeTruthy()
    expect(rendered.getByText('Not logged', { includeHiddenElements: true })).toBeTruthy()
    expect(rendered.getByText('Your Build phase is over')).toBeTruthy()
    // The summary beneath is hidden while the dialog is up
    expect(rendered.queryByText('Session complete')).toBeNull()
    fireEvent.press(rendered.getByTestId('finish-strip-prompt-primary'))
    fireEvent.press(rendered.getByTestId('finish-strip-prompt-keep-going'))
    expect([onPrimary.mock.calls.length, onSecondary.mock.calls.length]).toEqual([1, 1])
    expectNoForbiddenCopy(rendered)
  })
})
