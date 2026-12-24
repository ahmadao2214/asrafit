import React from 'react'
import { Alert } from 'react-native'
import { ConvexError } from 'convex/values'
import { WORKOUT_SET_CONFLICT } from '../../lib/sessionSetWrites'
import { render, renderHook, fireEvent, act } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { mockAndroidBack } from '../../jest/androidBack'
import { AUTOSAVE_DELAY_MS } from '../../hooks/useSetLog'
import { OfflineLineContext } from '../../hooks/useOffline'
import { SLOW_SAVE_MS } from '../../hooks/useSlow'
import { useSessionEnding } from '../../lib/endingSessions'
import {
  FINISH_FAILED,
  FINISH_FAILED_DISCARDED,
  FINISH_FAILED_LATER,
  FINISH_FAILED_LATER_TITLE,
  FINISH_FAILED_SETS_UNSAVED,
  STILL_FINISHING,
  STILL_FINISHING_OFFLINE,
} from '../../lib/saveMessages'

// Finishing a workout: the last lift leads to the finish summary, which
// completes the session as it shows (#373). Done only waits for that save and
// navigates, so leaving the summary any other way keeps the workout.

const exercise = (id: string, name: string, sets: number) => ({
  exerciseId: id,
  sets,
  reps: '10',
  restSeconds: 60,
  orderIndex: 0,
  exercise: { _id: id, name, instructions: '', equipment: ['dumbbell'] },
})

const template = {
  _id: 'template_1',
  name: 'Lower Body Foundation',
  phase: 'GPP',
  exercises: [
    exercise('goblet_squat', 'Goblet Squat', 2),
    exercise('romanian_deadlift', 'Romanian Deadlift', 1),
  ],
}

const logged = { completed: true, skipped: false, repsCompleted: 10, weight: 35 }
const open = { completed: false, skipped: false }

let mockSession: any
// The program calendar: `undefined` while loading, null with no program
let mockCalendar: any = null
const mockComplete = jest.fn().mockResolvedValue({ success: true })
const mockAdvance = jest.fn().mockResolvedValue({})
const mockUpdateProgress = jest.fn().mockResolvedValue({ success: true })
let mockSportPending = false
const mockPause = jest.fn().mockResolvedValue({ success: true })
const mockResume = jest.fn().mockResolvedValue({ success: true })
const mockReplace = jest.fn()
// The session as the server has it now, read once this screen is gone
const mockReadSession = jest.fn()
const mockConvex = { query: () => mockReadSession() }
/** What a refused save says in production: never why. */
const SERVER_ERROR = '[Request ID: 0a1b2c3d4e5f6071] Server Error'

// These tests tap faster than a thumb: no wait between the last set and Finish
jest.mock('../../lib/finishGuard', () => ({ FINISH_GUARD_MS: 0 }))

jest.mock('convex/react', () => ({
  useConvex: () => mockConvex,
  useQuery: (name: string) =>
    name === 'getById' ? mockSession : name === 'getFullProgramCalendar' ? mockCalendar : null,
  useMutation: (name: string) =>
    ({
      completeSession: mockComplete,
      advanceToNextDay: mockAdvance,
      updateProgress: mockUpdateProgress,
      pauseSession: mockPause,
      resumeSession: mockResume,
    })[name] ?? jest.fn().mockResolvedValue(undefined),
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    userMaxes: { getMaxesForExercises: 'getMaxesForExercises' },
    workoutCalendar: { getFullProgramCalendar: 'getFullProgramCalendar' },
    gppWorkoutSessions: {
      getById: 'getById',
      getLastCompletedSessionForTemplate: 'getLastCompleted',
      updateProgress: 'updateProgress',
      completeSession: 'completeSession',
      pauseSession: 'pauseSession',
      resumeSession: 'resumeSession',
    },
    userPrograms: { advanceToNextDay: 'advanceToNextDay' },
  },
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: mockReplace }),
  useLocalSearchParams: () => ({ id: 'session_1' }),
  // Focus runs once, on mount
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))
// Execute reads the athlete's sport and scheme (useAthleteTheme); here the sport is the default
// and the scheme is whatever useSportScheme gives (mocked or real).
jest.mock('../../hooks/useAthleteTheme', () => ({
  useAthleteTheme: () => ({
    sport: 'basketball',
    scheme: (
      require('../../hooks/useSportScheme') as typeof import('../../hooks/useSportScheme')
    ).useSportScheme(),
    program: undefined,
    sportPending: mockSportPending,
  }),
}))

import WorkoutExecutionScreen from '../(athlete)/workout/execute/[id]'

/** Whether the app's offline line shows. */
let offline = false
const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>
    <OfflineLineContext.Provider value={offline}>{children}</OfflineLineContext.Provider>
  </TamaguiProvider>
)

/** A session on its last lift, with one set left to log. */
function renderLastLift(overrides: Record<string, unknown> = {}) {
  mockSession = {
    _id: 'session_1',
    userProgramId: 'program_1',
    startedAt: Date.now() - 30 * 60_000,
    status: 'in_progress',
    template,
    exercises: [
      { exerciseId: 'goblet_squat', completed: true, skipped: false, sets: [logged, logged] },
      { exerciseId: 'romanian_deadlift', completed: false, skipped: false, sets: [open] },
    ],
    exerciseOrder: [0, 1],
    ...overrides,
  }
  return render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
}

describe('Finishing a workout', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockCalendar = null
    mockComplete.mockResolvedValue({ success: true })
    mockAdvance.mockResolvedValue({})
  })

  it('opens on the last lift and offers to finish once its set is logged', () => {
    const { getByTestId, getAllByRole } = renderLastLift()
    expect(getByTestId('execute-title')).toHaveTextContent('Romanian Deadlift')
    expect(getByTestId('execute-next')).toHaveTextContent(/Finish workout/)
    fireEvent.press(getByTestId('execute-primary'))
    expect(getByTestId('execute-set-1-done')).toBeTruthy()
    expect(getAllByRole('button', { name: 'Finish Workout' })).toHaveLength(1)
    // The last set of a lift starts no rest
    expect(mockComplete).not.toHaveBeenCalled()
  })

  it('shows the summary with the strip, and Done goes to Today', async () => {
    const { getByTestId, getByText, queryAllByRole, findByTestId } = renderLastLift()
    fireEvent.press(getByTestId('execute-primary'))
    fireEvent.press(getByTestId('execute-set-1-edit'))
    fireEvent.press(getByTestId('execute-set-edit-reps-decrement'))
    fireEvent.press(getByTestId('execute-set-edit-primary'))
    await act(async () => {
      fireEvent.press(getByTestId('execute-primary'))
    })

    expect(await findByTestId('finish-title')).toHaveTextContent('Session complete')
    expect(getByText('Every planned set logged.')).toBeTruthy()
    expect(getByText('35 lb')).toBeTruthy()
    // The strip is a Pure Board, named for the deck's opening card: the day's volume
    expect(queryAllByRole('image')).toHaveLength(0)
    expect(getByTestId('finish-strip').props.accessibilityRole).toBe('button')
    expect(getByTestId('finish-strip').props.accessibilityLabel).toMatch(
      /^Total volume, [\d,]+ lb moved\.$/
    )
    expect(mockComplete).toHaveBeenCalledTimes(1)
    const saved = mockComplete.mock.calls[0][0]
    expect(saved.sessionId).toBe('session_1')
    expect(saved.exercises[1].sets[0]).toMatchObject({ completed: true, repsCompleted: 9 })

    await act(async () => {
      fireEvent.press(getByTestId('finish-primary'))
    })
    // Done completes nothing more
    expect(mockComplete).toHaveBeenCalledTimes(1)
    expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
  })

  it('freezes the latest correction and submits it even when an earlier autosave is pending', async () => {
    jest.useFakeTimers()
    try {
      let acknowledge!: (value: { success: boolean }) => void
      mockUpdateProgress.mockImplementationOnce(
        () =>
          new Promise<{ success: boolean }>((resolve) => {
            acknowledge = resolve
          })
      )
      const { getByTestId, queryByTestId } = renderLastLift()
      fireEvent.press(getByTestId('execute-primary'))
      act(() => jest.advanceTimersByTime(AUTOSAVE_DELAY_MS))
      expect(mockUpdateProgress.mock.calls[0][0].exercises[1].sets[0].repsCompleted).toBe(10)

      fireEvent.press(getByTestId('execute-set-1-edit'))
      fireEvent.press(getByTestId('execute-set-edit-reps-decrement'))
      fireEvent.press(getByTestId('execute-set-edit-primary'))
      fireEvent.press(getByTestId('execute-primary'))
      // No second progress round-trip with the set editor still available.
      expect(queryByTestId('execute-set-1-edit')).toBeNull()
      expect(mockUpdateProgress).toHaveBeenCalledTimes(1)
      expect(getByTestId('finish-logged')).toHaveTextContent(/Romanian Deadlift\s*9/)
      expect(mockComplete).not.toHaveBeenCalled()
      await act(async () => acknowledge({ success: true }))
      expect(mockComplete.mock.calls[0][0].exercises[1].sets[0].repsCompleted).toBe(9)
      expect(mockComplete.mock.calls[0][0].baseExercises[1].sets[0].repsCompleted).toBe(10)
      expect(getByTestId('finish-logged')).toHaveTextContent(/Romanian Deadlift\s*9/)
      expect(mockComplete).toHaveBeenCalledTimes(1)
    } finally {
      jest.useRealTimers()
    }
  })

  it('can finish with sets left, and the summary says so', async () => {
    const { getByTestId, getByText, findByTestId } = renderLastLift()
    await act(async () => {
      fireEvent.press(getByTestId('execute-next'))
    })
    expect(await findByTestId('finish-title')).toBeTruthy()
    expect(getByText('2 of 3 planned sets logged.')).toBeTruthy()
    expect(getByText('Not logged')).toBeTruthy()
  })

  it('offers the check-in when the phase is over, and says the check-in moves the athlete on', async () => {
    mockComplete.mockResolvedValue({
      success: true,
      triggerReassessment: true,
      completedPhase: 'GPP',
    })
    const { getByTestId, findByTestId, getByText, queryByText } = renderLastLift()
    await act(async () => {
      fireEvent.press(getByTestId('execute-next'))
    })
    await act(async () => {
      fireEvent.press(await findByTestId('finish-primary'))
    })

    expect(getByText('Your Build phase is over')).toBeTruthy()
    // The check-in has no repeat choice: it unlocks the next phase
    expect(getByText('A 3-step check-in unlocks Train.')).toBeTruthy()
    expect(queryByText(/repeat/i)).toBeNull()
    expect(mockReplace).not.toHaveBeenCalled()
    fireEvent.press(getByTestId('finish-prompt-primary'))
    expect(mockReplace).toHaveBeenCalledWith('/(reassessment)/celebration')
  })

  it('after the last phase, the prompt says the check-in starts a new Build cycle', async () => {
    mockComplete.mockResolvedValue({
      success: true,
      triggerReassessment: true,
      completedPhase: 'SSP',
    })
    const { getByTestId, findByTestId, getByText, queryByText } = renderLastLift()
    await act(async () => {
      fireEvent.press(getByTestId('execute-next'))
    })
    await act(async () => {
      fireEvent.press(await findByTestId('finish-primary'))
    })
    expect(getByText('Your Sharpen phase is over')).toBeTruthy()
    // The backend starts Build again by itself after Sharpen: no choice to make
    expect(getByText('Check in to start a new Build cycle.')).toBeTruthy()
    expect(queryByText("Check in to choose what's next.")).toBeNull()
  })

  // #373: closing the app, a reload or Back on the summary used to leave the
  // session in progress, with its clock running and nothing in History
  it('completes the session and moves the program on as the summary shows, without Done', async () => {
    const { getByTestId, findByTestId, unmount } = renderLastLift()
    await act(async () => {
      fireEvent.press(getByTestId('execute-next'))
    })
    expect(await findByTestId('finish-title')).toHaveTextContent('Session complete')

    expect(mockComplete).toHaveBeenCalledTimes(1)
    expect(mockComplete.mock.calls[0][0]).toMatchObject({ sessionId: 'session_1' })
    // The athlete leaves without Done (the app closes)
    unmount()
    expect(mockComplete).toHaveBeenCalledTimes(1)
  })

  it('Done while the save is still on its way waits for it and completes only once', async () => {
    let finishSave: (value: unknown) => void = () => {}
    mockComplete.mockImplementationOnce(() => new Promise((resolve) => (finishSave = resolve)))
    const { getByTestId, findByTestId } = renderLastLift()
    await act(async () => {
      fireEvent.press(getByTestId('execute-next'))
    })
    // The summary started the save; it hasn't landed yet
    expect(mockComplete).toHaveBeenCalledTimes(1)
    expect(getByTestId('finish-title')).toHaveTextContent('Saving session…')
    const done = await findByTestId('finish-primary')
    await act(async () => {
      fireEvent.press(done)
      fireEvent.press(done)
    })
    expect(mockReplace).not.toHaveBeenCalled()
    expect(mockAdvance).not.toHaveBeenCalled()
    await act(async () => {
      finishSave({ success: true })
    })
    expect(mockComplete).toHaveBeenCalledTimes(1)
    expect(mockReplace).toHaveBeenCalledTimes(1)
    expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
  })

  it('Android Back on the summary goes to Today and keeps the one completion', async () => {
    const back = mockAndroidBack()
    try {
      const { getByTestId, findByTestId } = renderLastLift()
      await act(async () => {
        fireEvent.press(getByTestId('execute-next'))
      })
      await findByTestId('finish-title')
      expect(mockReplace).not.toHaveBeenCalled()
      await act(async () => {
        expect(back.press()).toBe(true)
      })
      expect(mockComplete).toHaveBeenCalledTimes(1)
      expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
    } finally {
      back.restore()
    }
  })

  it('Android Back while the session loads stops its clock and goes to Today', async () => {
    const { unmount } = renderLastLift()
    const loaded = mockSession
    unmount()
    mockSession = undefined
    const back = mockAndroidBack()
    try {
      const view = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
      await act(async () => {
        expect(back.press()).toBe(true)
      })
      // No set log: the screen hasn't read one, and an empty one would overwrite the saved sets
      expect(mockPause.mock.calls).toEqual([[{ sessionId: 'session_1' }]])
      expect(mockReplace).toHaveBeenCalledWith('/(athlete)')

      // The screen stays mounted under Today: the session landing now must not start the clock
      mockSession = { ...loaded, pausedAt: Date.now(), pauseReason: 'exit' }
      await act(async () => {
        view.rerender(<WorkoutExecutionScreen />)
      })
      expect(mockResume).not.toHaveBeenCalled()
    } finally {
      back.restore()
    }
  })

  it('Android Back leaves the loading screen when only the sport is still loading', async () => {
    mockSportPending = true
    const back = mockAndroidBack()
    try {
      const { getByTestId } = renderLastLift()
      expect(getByTestId('execute-loading')).toBeTruthy()
      await act(async () => {
        expect(back.press()).toBe(true)
      })
      expect(mockPause.mock.calls).toEqual([[{ sessionId: 'session_1' }]])
      expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
    } finally {
      back.restore()
      mockSportPending = false
    }
  })

  it('Android Back while the session loads still goes to Today when the pause fails', async () => {
    mockSession = undefined
    mockPause.mockRejectedValueOnce(new Error('offline'))
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const back = mockAndroidBack()
    try {
      render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
      await act(async () => {
        expect(back.press()).toBe(true)
      })
      expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
    } finally {
      back.restore()
      warn.mockRestore()
    }
  })

  it('keeps the summary up when the session reads completed under it', async () => {
    const { getByTestId, findByTestId, rerender } = renderLastLift()
    await act(async () => {
      fireEvent.press(getByTestId('execute-next'))
    })
    await findByTestId('finish-title')
    // The live query lands the completion this summary saved
    mockSession = { ...mockSession, status: 'completed', completedAt: Date.now() }
    await act(async () => {
      rerender(<WorkoutExecutionScreen />)
    })
    expect(getByTestId('finish-title')).toHaveTextContent('Session complete')
    expect(mockReplace).not.toHaveBeenCalled()
    expect(mockComplete).toHaveBeenCalledTimes(1)
  })

  it.each(['Done', 'Android Back'])(
    '%s leaves without retrying when the subscription confirms a failed local save',
    async (action) => {
      const back = mockAndroidBack()
      const error = jest.spyOn(console, 'error').mockImplementation(() => {})
      try {
        mockComplete.mockRejectedValueOnce(new Error('Session is not in progress'))
        const { getByTestId, queryByTestId, getByText, rerender } = renderLastLift()
        fireEvent.press(getByTestId('execute-primary'))
        await act(async () => {
          fireEvent.press(getByTestId('execute-primary'))
        })
        expect(getByTestId('finish-primary')).toHaveTextContent('Try again')
        mockSession = { ...mockSession, status: 'completed' }
        rerender(<WorkoutExecutionScreen />)

        expect(getByTestId('finish-title')).toHaveTextContent('Workout already complete')
        expect(getByText(/Check History/)).toBeOnTheScreen()
        expect(queryByTestId('finish-logged')).not.toBeOnTheScreen()
        expect(queryByTestId('finish-strip')).not.toBeOnTheScreen()
        expect(getByTestId('finish-primary')).toHaveTextContent('Done')
        await act(async () => {
          if (action === 'Done') fireEvent.press(getByTestId('finish-primary'))
          else {
            expect(back.press()).toBe(true)
          }
        })
        expect(mockReplace).toHaveBeenCalledTimes(1)
        expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
        expect(mockComplete).toHaveBeenCalledTimes(1)
        expect(mockAdvance).not.toHaveBeenCalled()
      } finally {
        error.mockRestore()
        back.restore()
      }
    }
  )

  it('waits for a pending save and keeps its check-in when live confirmation arrives first', async () => {
    let settle!: (value: unknown) => void
    mockComplete.mockImplementationOnce(() => new Promise((resolve) => (settle = resolve)))
    const { getByTestId, getByText, rerender } = renderLastLift()
    fireEvent.press(getByTestId('execute-next'))
    mockSession = { ...mockSession, status: 'completed' }
    rerender(<WorkoutExecutionScreen />)
    expect(getByTestId('finish-title')).toHaveTextContent('Saving session…')
    await act(async () => {
      fireEvent.press(getByTestId('finish-primary'))
    })
    expect(mockReplace).not.toHaveBeenCalled()
    expect(mockAdvance).not.toHaveBeenCalled()
    await act(async () =>
      settle({ success: true, triggerReassessment: true, completedPhase: 'GPP' })
    )
    expect(getByText('Your Build phase is over')).toBeOnTheScreen()
    expect(mockComplete).toHaveBeenCalledTimes(1)
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('stops retrying if completion arrives during a retry that then fails', async () => {
    let settle!: (value: unknown) => void
    mockComplete
      .mockResolvedValueOnce({ success: false })
      .mockImplementationOnce(() => new Promise((resolve) => (settle = resolve)))
    const { getByTestId, rerender } = renderLastLift()
    await act(async () => {
      fireEvent.press(getByTestId('execute-next'))
    })
    expect(getByTestId('finish-primary')).toHaveTextContent('Try again')
    fireEvent.press(getByTestId('finish-primary'))
    mockSession = { ...mockSession, status: 'completed' }
    rerender(<WorkoutExecutionScreen />)
    expect(getByTestId('finish-title')).toHaveTextContent('Saving session…')
    await act(async () => settle({ success: false }))
    expect(getByTestId('finish-primary')).toHaveTextContent('Done')
    await act(async () => {
      fireEvent.press(getByTestId('finish-primary'))
    })
    expect(mockComplete).toHaveBeenCalledTimes(2)
    expect(mockAdvance).not.toHaveBeenCalled()
    expect(mockReplace).toHaveBeenCalledTimes(1)
  })

  it('offers to reopen the saved workout after a conflicting Finish', async () => {
    const alert = jest.spyOn(Alert, 'alert')
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      mockComplete.mockRejectedValueOnce(new ConvexError({ code: WORKOUT_SET_CONFLICT }))
      const { getByTestId } = renderLastLift()
      await act(async () => {
        fireEvent.press(getByTestId('execute-next'))
      })
      expect(getByTestId('finish-title')).toHaveTextContent('Session not saved')
      expect(alert).toHaveBeenCalledWith(
        'Workout changed on another device',
        expect.stringContaining('resume to load the saved sets'),
        expect.arrayContaining([expect.objectContaining({ text: 'Go to Today' })])
      )
      expect(mockReplace).not.toHaveBeenCalled()
      alert.mock.calls[0][2]?.find(({ text }) => text === 'Go to Today')?.onPress?.()
      expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
      expect(mockComplete).toHaveBeenCalledTimes(1)
    } finally {
      alert.mockRestore()
      error.mockRestore()
    }
  })

  it('shows the sets already saved from another device in the finish summary', async () => {
    const { getByTestId, getByText } = renderLastLift()
    mockComplete.mockResolvedValueOnce({
      success: true,
      exercises: [
        mockSession.exercises[0],
        { ...mockSession.exercises[1], completed: true, sets: [logged] },
      ],
    })
    await act(async () => fireEvent.press(getByTestId('execute-next')))
    expect(getByText('Every planned set logged.')).toBeOnTheScreen()
  })

  it('a session completed before this visit (a reload on the summary) goes to Today', () => {
    renderLastLift({ status: 'completed', completedAt: Date.now() })
    expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
    expect(mockComplete).not.toHaveBeenCalled()
  })

  it('tries the save again on Done when it failed as the summary showed', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      mockComplete.mockRejectedValueOnce(new Error('offline'))
      const { getByTestId, findByTestId } = renderLastLift()
      await act(async () => {
        fireEvent.press(getByTestId('execute-next'))
      })
      expect(mockComplete).toHaveBeenCalledTimes(1)
      expect(mockAdvance).not.toHaveBeenCalled()
      await act(async () => {
        fireEvent.press(await findByTestId('finish-primary'))
      })
      expect(mockComplete).toHaveBeenCalledTimes(2)
      expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
    } finally {
      error.mockRestore()
    }
  })

  it('tries again on Done when the save threw before it was sent', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      mockComplete.mockImplementationOnce(() => {
        throw new Error('bad arguments')
      })
      const { getByTestId, findByTestId } = renderLastLift()
      await act(async () => {
        fireEvent.press(getByTestId('execute-next'))
      })
      expect(mockComplete).toHaveBeenCalledTimes(1)
      await act(async () => {
        fireEvent.press(await findByTestId('finish-primary'))
      })
      expect(mockComplete).toHaveBeenCalledTimes(2)
    } finally {
      error.mockRestore()
    }
  })

  it('keeps the summary open and retryable after two failures', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      mockComplete
        .mockRejectedValueOnce(new Error('offline'))
        .mockRejectedValueOnce(new Error('offline'))
      const { getByTestId, findByTestId } = renderLastLift()
      await act(async () => {
        fireEvent.press(getByTestId('execute-next'))
      })
      await act(async () => {
        fireEvent.press(await findByTestId('finish-primary'))
      })
      expect(mockReplace).not.toHaveBeenCalled()
      expect(mockAdvance).not.toHaveBeenCalled()
      expect(getByTestId('finish-title')).toHaveTextContent('Session not saved')
      expect(getByTestId('finish-primary')).toHaveTextContent('Try again')
      await act(async () => {
        fireEvent.press(getByTestId('finish-primary'))
      })
      expect(mockComplete).toHaveBeenCalledTimes(3)
      expect(mockReplace).toHaveBeenCalledTimes(1)
    } finally {
      error.mockRestore()
    }
  })

  it('says so when the workout has no exercises', () => {
    const { getByText } = renderLastLift({
      template: { ...template, exercises: [] },
      exercises: [],
    })
    expect(getByText('No exercises found in this workout')).toBeTruthy()
  })

  it('waits on the instrument ground while the session loads', () => {
    mockSession = undefined
    const { getByText } = render(<WorkoutExecutionScreen />, { wrapper: AllTheProviders })
    expect(getByText('Loading workout…', { includeHiddenElements: true })).toBeTruthy() // hidden from screen readers until the 450 ms delay
  })

  it('uses the just-completed slot when a late calendar also has a later repeat', async () => {
    mockCalendar = undefined
    const { getByTestId, rerender } = renderLastLift({
      templateId: 'template_1',
      scalingSnapshot: { slotKey: 'GPP-3-3' },
    })
    fireEvent.press(getByTestId('execute-primary'))
    await act(async () => {
      fireEvent.press(getByTestId('execute-primary'))
    })
    expect(getByTestId('finish-strip').props.accessibilityLabel).toMatch(/^Total volume/)
    mockSession = { ...mockSession, status: 'completed', completedAt: Date.now() }
    const slot = { templateId: 'template_1', phase: 'GPP', week: 3, day: 3, isCompleted: true }
    mockCalendar = {
      calendarData: {
        '2026-11-23': {
          workouts: [
            { ...slot, day: 1, templateId: 'a' },
            { ...slot, day: 2, templateId: 'b' },
          ],
        },
        '2026-11-27': { workouts: [slot] },
        '2026-11-30': { workouts: [{ ...slot, week: 4, day: 1, isCompleted: false }] },
      },
      trainingDays: [1, 3, 5],
      currentPhase: 'GPP',
      currentWeek: 4,
      currentDay: 1,
    }
    rerender(<WorkoutExecutionScreen />)
    expect(getByTestId('finish-strip').props.accessibilityLabel).toBe(
      'Week 3 complete, 3 of 3 sessions.'
    )
    expect(mockComplete).toHaveBeenCalledTimes(1)
    mockCalendar = null
  })

  it.each(['late', 'known', 'during finish'])(
    'does not credit week 4 for a legacy session (calendar %s)',
    async (timing) => {
      const slot = { templateId: 'template_1', phase: 'GPP', week: 3, day: 3, isCompleted: true }
      const calendar = (advanced: boolean) => ({
        calendarData: {
          '2026-11-23': {
            workouts: [
              { ...slot, day: 1, templateId: 'a' },
              { ...slot, day: 2, templateId: 'b' },
              { ...slot, isCompleted: advanced },
            ],
          },
          '2026-11-30': {
            workouts: [
              { ...slot, week: 4, day: 1, isCompleted: false },
              { ...slot, week: 4, day: 2, templateId: 'c' },
              { ...slot, week: 4, day: 3, templateId: 'd' },
            ],
          },
        },
        trainingDays: [1, 3, 5],
        currentPhase: 'GPP',
        currentWeek: advanced ? 4 : 3,
        currentDay: advanced ? 1 : 3,
      })
      mockCalendar = timing === 'known' ? calendar(false) : undefined
      let finish!: (value: unknown) => void
      if (timing === 'during finish') {
        mockComplete.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
      }
      const { getByTestId, rerender } = renderLastLift({ templateId: 'template_1' })
      await act(async () => {
        fireEvent.press(getByTestId('execute-next'))
      })
      if (timing !== 'during finish') mockSession = { ...mockSession, status: 'completed' }
      mockCalendar = calendar(true)
      rerender(<WorkoutExecutionScreen />)
      if (timing === 'during finish') {
        expect(getByTestId('finish-title')).toHaveTextContent('Saving session…')
        await act(async () => finish({ success: true }))
      }
      expect(getByTestId('finish-strip').props.accessibilityLabel).toMatch(
        timing === 'known' ? /^Week 3 complete/ : /^Total volume/
      )
    }
  )

  it('fills in the week when the calendar lands just after the summary froze', async () => {
    mockCalendar = undefined
    const slot = (templateId: string, day: number, isCompleted: boolean) => ({
      templateId,
      phase: 'GPP',
      week: 3,
      day,
      isCompleted,
    })
    const { getByTestId, findByTestId, rerender } = renderLastLift({ templateId: 'template_1' })
    fireEvent.press(getByTestId('execute-primary'))
    await act(async () => {
      fireEvent.press(getByTestId('execute-primary'))
    })
    await findByTestId('finish-title')
    // Still loading: no week card is made up, the deck opens on the day's volume
    expect(getByTestId('finish-strip').props.accessibilityLabel).toMatch(/^Total volume/)

    mockCalendar = {
      calendarData: {
        '2026-11-23': { workouts: [slot('template_a', 1, true), slot('template_b', 2, true)] },
        '2026-11-27': { workouts: [slot('template_1', 3, false)] },
      },
      trainingDays: [1, 3, 5],
      currentPhase: 'GPP',
      currentWeek: 3,
      currentDay: 3,
    }
    await act(async () => {
      rerender(<WorkoutExecutionScreen />)
    })
    // The week this session closes opens the deck now
    expect(getByTestId('finish-strip').props.accessibilityLabel).toBe(
      'Week 3 complete, 3 of 3 sessions.'
    )
    // The logged sets stayed as they were frozen
    expect(getByTestId('finish-title')).toHaveTextContent('Session complete')
    mockCalendar = null
  })

  it('moves to the next lift without waiting for a save that hangs or fails', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      for (const save of [() => new Promise(() => {}), () => Promise.reject(new Error('server'))]) {
        mockUpdateProgress.mockImplementationOnce(save)
        const { getByTestId, unmount } = renderLastLift({
          exercises: [
            { exerciseId: 'goblet_squat', completed: false, skipped: false, sets: [logged, open] },
            { exerciseId: 'romanian_deadlift', completed: false, skipped: false, sets: [open] },
          ],
        })
        expect(getByTestId('execute-title')).toHaveTextContent('Goblet Squat')
        await act(async () => {
          fireEvent.press(getByTestId('execute-primary'))
        })
        await act(async () => {
          fireEvent.press(getByTestId('execute-primary'))
        })
        expect(getByTestId('execute-title')).toHaveTextContent('Romanian Deadlift')
        unmount()
      }
    } finally {
      error.mockRestore()
    }
  })

  describe('when the save is slow or fails', () => {
    beforeEach(() => jest.useFakeTimers())
    afterEach(() => jest.useRealTimers())

    /** The summary with its save on the way, and what settles it. */
    async function slowFinish() {
      let settle!: (value: unknown) => void
      let fail!: (error: Error) => void
      mockComplete.mockImplementationOnce(
        () =>
          new Promise((resolve, reject) => {
            settle = resolve
            fail = reject
          })
      )
      const view = renderLastLift()
      await act(async () => {
        fireEvent.press(view.getByTestId('execute-next'))
      })
      return { ...view, settle, fail }
    }
    const slow = () =>
      act(async () => {
        jest.advanceTimersByTime(SLOW_SAVE_MS)
      })

    it('lets Done go once it is slow, with the one save left to land', async () => {
      const { getByTestId, queryByTestId, settle } = await slowFinish()
      await act(async () => {
        fireEvent.press(getByTestId('finish-primary'))
      })
      expect(queryByTestId('finish-note')).toBeNull()
      expect(mockReplace).not.toHaveBeenCalled()
      await slow()
      expect(getByTestId('finish-note')).toHaveTextContent(STILL_FINISHING)
      await act(async () => {
        fireEvent.press(getByTestId('finish-primary'))
      })
      expect(mockReplace.mock.calls).toEqual([['/(athlete)']])
      await act(async () => settle({ success: true }))
      expect(mockComplete).toHaveBeenCalledTimes(1)
      expect(mockReplace).toHaveBeenCalledTimes(1)
    })

    it('reads complete when a slow save lands with the athlete still there', async () => {
      const { getByTestId, queryByTestId, settle } = await slowFinish()
      await slow()
      await act(async () => settle({ success: true }))
      expect(getByTestId('finish-title')).toHaveTextContent('Session complete')
      expect(queryByTestId('finish-note')).toBeNull()
      expect(mockReplace).not.toHaveBeenCalled()
    })

    it('tells an athlete who left that the save failed after all', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
      const error = jest.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const { getByTestId, fail } = await slowFinish()
        await slow()
        await act(async () => {
          fireEvent.press(getByTestId('finish-primary'))
        })
        expect(alert).not.toHaveBeenCalled()
        mockPause.mockClear()
        await act(async () => fail(new Error('server')))
        // The sets logged just before Finish go out with a pause, so the
        // workout nobody has open stops counting time
        expect(mockPause).toHaveBeenCalledTimes(1)
        expect(mockPause.mock.calls[0][0].exercises[0].sets).toHaveLength(2)
        expect(alert.mock.calls).toEqual([[FINISH_FAILED_LATER_TITLE, FINISH_FAILED_LATER]])
      } finally {
        alert.mockRestore()
        error.mockRestore()
      }
    })

    it.each([
      ['finished', 'completed', []],
      ['discarded', 'abandoned', [[FINISH_FAILED_LATER_TITLE, FINISH_FAILED_DISCARDED]]],
    ])(
      'a slow Finish the athlete left, for a workout %s on another device',
      async (_how, status, told) => {
        const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
        const error = jest.spyOn(console, 'error').mockImplementation(() => {})
        try {
          const { getByTestId, fail, unmount } = await slowFinish()
          await slow()
          await act(async () => {
            fireEvent.press(getByTestId('finish-primary'))
          })
          unmount()
          mockPause.mockClear()
          mockUpdateProgress.mockClear()
          mockUpdateProgress.mockRejectedValue(new Error(SERVER_ERROR))
          mockReadSession.mockResolvedValue({ status })
          await act(async () => fail(new Error(SERVER_ERROR)))
          await act(async () => {
            await jest.advanceTimersByTimeAsync(22_000)
          })
          expect(alert.mock.calls).toEqual(told)
          expect(mockUpdateProgress).not.toHaveBeenCalled()
          expect(mockPause).not.toHaveBeenCalled()
        } finally {
          mockReadSession.mockReset()
          mockUpdateProgress.mockReset().mockResolvedValue({ success: true })
          alert.mockRestore()
          error.mockRestore()
        }
      }
    )

    it('stops retrying the sets, and says so, when the workout is discarded on another device', async () => {
      const error = jest.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const view = renderLastLift()
        mockUpdateProgress.mockClear()
        mockUpdateProgress.mockRejectedValue(new Error(SERVER_ERROR))
        fireEvent.press(view.getByTestId('execute-primary'))
        await act(async () => {
          await jest.advanceTimersByTimeAsync(8000)
        })
        expect(view.getByTestId('execute-not-saved')).toBeTruthy()
        mockSession = { ...mockSession, status: 'abandoned' }
        view.rerender(<WorkoutExecutionScreen />)
        const sent = mockUpdateProgress.mock.calls.length
        await act(async () => {
          await jest.advanceTimersByTimeAsync(120_000)
        })
        expect(mockUpdateProgress).toHaveBeenCalledTimes(sent)
        expect(view.queryByTestId('execute-not-saved')).toBeNull()
        expect(view.getByText('This workout was discarded.')).toBeTruthy()
      } finally {
        mockUpdateProgress.mockReset().mockResolvedValue({ success: true })
        error.mockRestore()
      }
    })

    it('leaves unsaved sets to the offline line while that shows', async () => {
      offline = true
      const error = jest.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const { getByTestId, queryByTestId } = renderLastLift()
        mockUpdateProgress.mockRejectedValue(new Error(SERVER_ERROR))
        fireEvent.press(getByTestId('execute-primary'))
        await act(async () => {
          await jest.advanceTimersByTimeAsync(8000)
        })
        expect(queryByTestId('execute-not-saved')).toBeNull()
      } finally {
        offline = false
        mockUpdateProgress.mockReset().mockResolvedValue({ success: true })
        error.mockRestore()
      }
    })

    it('offers no Try again on the summary of a workout discarded on another device', async () => {
      const error = jest.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const view = await slowFinish()
        await act(async () => view.fail(new Error(SERVER_ERROR)))
        expect(view.getByTestId('finish-later')).toBeTruthy()
        mockSession = { ...mockSession, status: 'abandoned' }
        view.rerender(<WorkoutExecutionScreen />)
        expect(view.queryByTestId('finish-primary')).toBeNull()
        expect(view.queryByTestId('finish-later')).toBeNull()
        fireEvent.press(view.getByText('Go to Today'))
        expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
      } finally {
        error.mockRestore()
      }
    })

    it('leaves "keep the app open" to the offline line while that shows', async () => {
      offline = true
      try {
        const { getByTestId } = await slowFinish()
        await slow()
        expect(getByTestId('finish-note')).toHaveTextContent(STILL_FINISHING_OFFLINE)
        expect(STILL_FINISHING_OFFLINE).not.toMatch(/app open/)
      } finally {
        offline = false
      }
    })

    it('keeps trying to save the sets of a finish that failed, then says they may be missing', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
      const error = jest.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const { getByTestId, fail } = await slowFinish()
        await slow()
        await act(async () => {
          fireEvent.press(getByTestId('finish-primary'))
        })
        mockPause.mockClear()
        mockPause.mockRejectedValue(new Error('server'))
        await act(async () => fail(new Error('server')))
        const ending = renderHook(() => useSessionEnding('session_1'))
        expect(ending.result.current).toBe('finishing')
        expect(alert).not.toHaveBeenCalled()
        await act(async () => {
          await jest.advanceTimersByTimeAsync(22_000)
        })
        expect(mockPause).toHaveBeenCalledTimes(4)
        expect(alert.mock.calls).toEqual([[FINISH_FAILED_LATER_TITLE, FINISH_FAILED_SETS_UNSAVED]])
        expect(ending.result.current).toBeUndefined()
      } finally {
        mockPause.mockReset().mockResolvedValue({ success: true })
        alert.mockRestore()
        error.mockRestore()
      }
    })

    it('says the sets are safe after a failure, and Finish later pauses with them', async () => {
      const error = jest.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const { getByTestId, fail } = await slowFinish()
        await act(async () => fail(new Error('server')))
        expect(getByTestId('finish-note')).toHaveTextContent(FINISH_FAILED)
        await act(async () => {
          fireEvent.press(getByTestId('finish-later'))
        })
        expect(mockPause).toHaveBeenCalledTimes(1)
        expect(mockPause.mock.calls[0][0].exercises[0].sets).toHaveLength(2)
        expect(mockReplace).toHaveBeenCalledWith('/(athlete)')
        expect(mockComplete).toHaveBeenCalledTimes(1)
      } finally {
        error.mockRestore()
      }
    })
  })
})
