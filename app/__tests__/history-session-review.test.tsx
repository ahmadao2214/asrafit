import React from 'react'
import { TextScalePreview } from '../../components/system'
import { fireEvent, render, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { pictureLayers } from '../../jest/pictureLayers'
import { mockAndroidBack } from '../../jest/androidBack'

const prescribed = (id: string, name: string, section: 'main' | 'warmup' = 'main') => ({
  exerciseId: id,
  sets: 3,
  reps: '10',
  restSeconds: 60,
  orderIndex: 0,
  section,
  exercise: { _id: id, name, instructions: '', equipment: [] },
})

const loggedSet = { completed: true, skipped: false, repsCompleted: 10, weight: 95, setNumber: 1 }
const logged = (id: string, name: string, sets = [loggedSet, loggedSet, loggedSet]) => ({
  exerciseId: id,
  exerciseName: name,
  exerciseSlug: id,
  prescribedSets: 3,
  prescribedReps: '10',
  completed: true,
  skipped: false,
  sets,
})

// The server leaves the warm-up out of the log (see historyReview.test.ts)
const REVIEW = {
  _id: 'session_old',
  templateId: 'template_1',
  hasTemplate: true,
  name: 'Lower Body Foundation',
  // Wed Nov 18 2026
  completedAt: new Date(2026, 10, 18, 10).getTime(),
  totalDurationSeconds: 41 * 60,
  exerciseOrder: undefined as number[] | undefined,
  exercises: [
    logged('goblet_squat', 'Goblet Squat'),
    logged('romanian_deadlift', 'Romanian Deadlift'),
  ],
}

const TEMPLATE = {
  _id: 'template_1',
  name: 'Lower Body Foundation',
  phase: 'GPP',
  exercises: [
    prescribed('hip_circle', 'Hip Circles', 'warmup'),
    prescribed('goblet_squat', 'Goblet Squat'),
    prescribed('romanian_deadlift', 'Romanian Deadlift'),
  ],
}

// What a start today would get: a different dose than the session's
const mockPreviewToday = {
  ...TEMPLATE,
  exercises: TEMPLATE.exercises.map((row) => ({ ...row, scaledSets: 5, scaledReps: '30s' })),
}

let mockReview: unknown = REVIEW
let mockTemplate: unknown = TEMPLATE
const mockQueryArgs: Record<string, unknown> = {}

jest.mock('convex/react', () => ({
  useQuery: (name: string, args: unknown) => {
    mockQueryArgs[name] = args
    if (name === 'getCompletedSessionReview') return mockReview
    // The session's own dose (getById), never today's preview
    if (name === 'getById')
      return mockTemplate === undefined ? undefined : { template: mockTemplate }
    if (name === 'getWorkoutWithScaling') return mockPreviewToday
    // The athlete's program, for the sport (useAthleteTheme): loaded, with no sport, so the default
    if (name === 'getCurrentProgramState') return null
    return undefined
  },
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    gppWorkoutSessions: {
      getCompletedSessionReview: 'getCompletedSessionReview',
      getById: 'getById',
    },
    programTemplates: { getWorkoutWithScaling: 'getWorkoutWithScaling' },
    userPrograms: { getCurrentProgramState: 'getCurrentProgramState' },
  },
}))

const mockNavigate = jest.fn()
const mockReplace = jest.fn()
let mockParams: { id: string; from?: string } = { id: 'session_old', from: 'history' }
let mockFocused = true
jest.mock('expo-router', () => ({
  useRouter: () => ({
    navigate: mockNavigate,
    push: jest.fn(),
    back: jest.fn(),
    replace: mockReplace,
  }),
  useLocalSearchParams: () => mockParams,
  useIsFocused: () => mockFocused,
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
let mockUser: unknown = { _id: 'user_1', name: 'Test Athlete' }
jest.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: mockUser, isLoading: false }) }))
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => 'whiteboard' }))

// eslint-disable-next-line import/first
import SessionReviewRoute from '../(athlete)/workout/review/[id]'
import { FeedbackOpener } from '../../components/feedback/opener'
import { sessionDateLabel } from '../../lib/historyScreen'
import { consumeProgramReturn, openWorkoutFromProgram } from '../../lib/programReturn'

const mockOpenReport = jest.fn()
const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>
    <FeedbackOpener.Provider
      value={{ current: 'workout_review', isOpen: false, open: mockOpenReport }}
    >
      {children}
    </FeedbackOpener.Provider>
  </TamaguiProvider>
)

describe('A History session review', () => {
  beforeEach(() => {
    mockReview = REVIEW
    mockTemplate = TEMPLATE
    mockParams = { id: 'session_old', from: 'history' }
    mockUser = { _id: 'user_1', name: 'Test Athlete' }
    mockNavigate.mockReset()
    mockOpenReport.mockReset()
    mockFocused = true
    jest.restoreAllMocks()
  })

  it('sends feedback naming this review without the session id, logs or date', () => {
    const { getByRole } = render(<SessionReviewRoute />, { wrapper: AllTheProviders })
    fireEvent.press(getByRole('button', { name: 'Send feedback' }))
    expect(mockOpenReport).toHaveBeenCalledWith({
      screen: 'workout_review',
      control: 'workout',
      workout: { workoutName: 'Lower Body Foundation' },
    })
  })

  it('asks for the tapped session by its id, not the workout’s latest', () => {
    render(<SessionReviewRoute />, { wrapper: AllTheProviders })
    expect(mockQueryArgs.getCompletedSessionReview).toEqual({ sessionId: 'session_old' })
    // Each plan line is the dose that session started with
    expect(mockQueryArgs.getById).toEqual({ sessionId: 'session_old' })
    expect(mockQueryArgs.getWorkoutWithScaling).toBeUndefined()
  })

  it("shows that session's date, minutes and logged lifts, each beside its plan, without the warm-up", () => {
    const { getByTestId, getByText, queryByText } = render(<SessionReviewRoute />, {
      wrapper: AllTheProviders,
    })
    expect(getByTestId('workout-review-title')).toHaveTextContent('Lower Body Foundation')
    expect(getByText(/Nov 18 · Done/)).toBeTruthy()
    expect(getByText('41 min · 6 sets logged')).toBeTruthy()
    expect(getByText('Goblet Squat')).toBeTruthy()
    expect(getByText('Romanian Deadlift')).toBeTruthy()
    // One list: no Review | Preview tabs, the plan sits on each row
    expect(queryByText('Preview')).toBeNull()
    expect(getByTestId('workout-review-lift-goblet_squat-0-plan')).toHaveTextContent('Plan 3 × 10')
    expect(getByTestId('workout-review-lift-romanian_deadlift-1-plan')).toHaveTextContent(
      'Plan 3 × 10'
    )
    expect(queryByText('Hip Circles')).toBeNull()
  })

  it('draws each lift’s picture on the figure the athlete has everywhere else', () => {
    mockUser = { _id: 'user_1', name: 'Test Athlete', gender: 'female' }
    const { getByTestId } = render(<SessionReviewRoute />, { wrapper: AllTheProviders })
    const tile = getByTestId('workout-review-lift-goblet_squat-0-picture', {
      includeHiddenElements: true,
    })
    expect(pictureLayers(tile)[1].slice(0, 2)).toEqual(['goblet-squat.webp', 'female'])
  })

  it("dates a session left open for days by its finish, the day History's calendar crosses off", () => {
    const startedAt = new Date(2026, 10, 14, 18).getTime()
    const completedAt = new Date(2026, 10, 29, 9).getTime()
    mockReview = { ...REVIEW, startedAt, completedAt }
    const { getByText, queryByText } = render(<SessionReviewRoute />, { wrapper: AllTheProviders })
    expect(getByText(`${sessionDateLabel(completedAt)} · Done`)).toBeTruthy()
    expect(getByText('Sun, Nov 29 · Done')).toBeTruthy()
    expect(queryByText(/Nov 14/)).toBeNull()
  })

  it('offers no Do again: it only reads a past session', () => {
    const { queryByText } = render(<SessionReviewRoute />, { wrapper: AllTheProviders })
    expect(queryByText('Do workout again')).toBeNull()
  })

  it('reads a lift with every prescribed (scaled) set logged as Done, not Partial', () => {
    // The session prescribed 2 sets on a 3-set template
    mockReview = {
      ...REVIEW,
      exercises: [
        { ...logged('goblet_squat', 'Goblet Squat', [loggedSet, loggedSet]), prescribedSets: 2 },
      ],
    }
    const { getByTestId, getByText, queryByText } = render(<SessionReviewRoute />, {
      wrapper: AllTheProviders,
    })
    expect(
      getByTestId('workout-review-lift-goblet_squat-0-done', { includeHiddenElements: true })
    ).toBeTruthy()
    expect(queryByText(/ of \d+ sets/)).toBeNull()
    expect(queryByText('Partial')).toBeNull()
  })

  it('lists a skipped lift the workout now uses as a warm-up: the server classified it from the session', () => {
    // Skipped sets keep what the set held (nothing logged)
    const skipped = { ...loggedSet, completed: false, skipped: true }
    mockReview = {
      ...REVIEW,
      exercises: [
        logged('goblet_squat', 'Goblet Squat'),
        logged('hip_90_90', '90/90 Hip Stretch', [skipped, skipped, skipped]),
      ],
    }
    // Regenerated since: 90/90 Hip Stretch is a warm-up now
    mockTemplate = {
      ...TEMPLATE,
      exercises: [
        prescribed('hip_90_90', '90/90 Hip Stretch', 'warmup'),
        prescribed('goblet_squat', 'Goblet Squat'),
      ],
    }
    const { getByText, getByTestId } = render(<SessionReviewRoute />, { wrapper: AllTheProviders })
    expect(getByText('90/90 Hip Stretch')).toBeTruthy()
    expect(getByTestId('workout-review-lift-hip_90_90-1-status')).toHaveTextContent('Skipped')
    expect(
      getByTestId('workout-review-lift-goblet_squat-0-done', { includeHiddenElements: true })
    ).toBeTruthy()
    // "Skipped" may go under the name in large text; the check keeps its place on the right
    const wraps = (row: string) => within(getByTestId(`workout-review-lift-${row}-words`))
    expect(wraps('hip_90_90-1').getByText('Skipped')).toBeTruthy()
    expect(
      wraps('goblet_squat-0').queryByTestId('workout-review-lift-goblet_squat-0-done', {
        includeHiddenElements: true,
      })
    ).toBeNull()
  })

  it('keeps the check level with the name, also in large text', () => {
    for (const [scale, height] of [
      [1, 24],
      [1.5, 36],
      // The name stops growing at 1.5
      [3, 36],
    ]) {
      const { getByTestId, unmount } = render(
        <TextScalePreview scale={scale}>
          <SessionReviewRoute />
        </TextScalePreview>,
        { wrapper: AllTheProviders }
      )
      expect(
        getByTestId('workout-review-lift-goblet_squat-0-done', { includeHiddenElements: true })
      ).toHaveStyle({ height, justifyContent: 'center' })
      unmount()
    }
  })

  it('opens the log with no plan lines when the workout was removed', () => {
    mockReview = { ...REVIEW, hasTemplate: false }
    mockTemplate = undefined
    const { getByText, queryByTestId, queryByText } = render(<SessionReviewRoute />, {
      wrapper: AllTheProviders,
    })
    // Nothing to wait for: the template isn't asked for
    expect(mockQueryArgs.getById).toBe('skip')
    expect(queryByTestId('session-review-loading')).toBeNull()
    expect(getByText('Goblet Squat')).toBeTruthy()
    expect(getByText('Romanian Deadlift')).toBeTruthy()
    expect(queryByTestId('workout-review-tabs')).toBeNull()
    expect(queryByText('Preview')).toBeNull()
    // No workout, no plan line
    expect(queryByTestId('workout-review-lift-goblet_squat-0-plan')).toBeNull()
    expect(queryByText(/^Plan /)).toBeNull()
  })

  it('goes back to History, on screen and with Android Back', () => {
    const back = mockAndroidBack()
    try {
      const { getByLabelText } = render(<SessionReviewRoute />, { wrapper: AllTheProviders })
      fireEvent.press(getByLabelText(/^back/i))
      expect(mockNavigate).toHaveBeenLastCalledWith('/(athlete)/history')

      mockNavigate.mockReset()
      expect(back.press()).toBe(true)
      expect(mockNavigate).toHaveBeenLastCalledWith('/(athlete)/history')
    } finally {
      back.restore()
    }
  })

  it('opened from Program, goes back there and keeps its week', () => {
    mockParams = { id: 'session_old', from: 'program' }
    openWorkoutFromProgram()
    const { getByLabelText } = render(<SessionReviewRoute />, { wrapper: AllTheProviders })
    fireEvent.press(getByLabelText(/^back/i))
    expect(mockNavigate).toHaveBeenLastCalledWith('/(athlete)/program')
    expect(consumeProgramReturn()).toBe(true)
  })

  it('stops handling Android Back once the review loses focus', () => {
    const back = mockAndroidBack()
    try {
      const { rerender } = render(<SessionReviewRoute />, { wrapper: AllTheProviders })
      mockFocused = false
      rerender(<SessionReviewRoute />)
      expect(back.press()).toBe(false)
      expect(mockNavigate).not.toHaveBeenCalled()
    } finally {
      back.restore()
    }
  })

  it('goes back to History when no tab is named', () => {
    mockParams = { id: 'session_old' }
    const { getByLabelText } = render(<SessionReviewRoute />, { wrapper: AllTheProviders })
    fireEvent.press(getByLabelText(/^back/i))
    expect(mockNavigate).toHaveBeenLastCalledWith('/(athlete)/history')
  })

  it('shows the loading state until the session and its workout arrive', () => {
    mockTemplate = undefined
    const { getByTestId, queryByTestId } = render(<SessionReviewRoute />, {
      wrapper: AllTheProviders,
    })
    expect(getByTestId('session-review-loading')).toBeTruthy()
    expect(queryByTestId('report-bug')).toBeNull()
    expect(queryByTestId('workout-review')).toBeNull()
  })

  it("says Workout not found for a session that isn't the athlete's or isn't finished", () => {
    mockReview = null
    const { getByTestId, getByText } = render(<SessionReviewRoute />, { wrapper: AllTheProviders })
    expect(getByText('Workout not found')).toBeTruthy()
    expect(getByTestId('session-review-missing')).toBeTruthy()
    fireEvent.press(getByTestId('report-bug'))
    expect(mockOpenReport).toHaveBeenCalledWith({ screen: 'workout_review', control: 'screen' })
  })

  it('asks for nothing while signed out', () => {
    mockUser = null
    const { getByText, queryByTestId } = render(<SessionReviewRoute />, {
      wrapper: AllTheProviders,
    })
    expect(queryByTestId('report-bug')).toBeNull()
    expect(mockQueryArgs.getCompletedSessionReview).toBe('skip')
    expect(getByText('Sign in to see this workout.')).toBeTruthy()
    fireEvent.press(getByText('Sign in'))
    expect(mockReplace).toHaveBeenCalledWith('/(auth)/sign-in')
  })
})
