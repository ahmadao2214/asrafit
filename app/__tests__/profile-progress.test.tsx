import React from 'react'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

let mockProgram: any
let mockIntakes: any[] | undefined = []
let mockCoreLifts: any[] | undefined = []
const mockSetMax = jest.fn()
const mockPush = jest.fn()
const mockSignOut = jest.fn()

jest.mock('convex/react', () => ({
  useQuery: (name: string) => {
    if (name === 'getProgressSummary') return { daysCompleted: 5, weeksOnPlan: 3 }
    if (name === 'getCurrentProgramState') return mockProgram
    if (name === 'getIntakeHistory') return mockIntakes
    if (name === 'getCoreLiftExercises') return mockCoreLifts
    return undefined
  },
  useMutation: () => mockSetMax,
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    userPrograms: {
      getCurrentProgramState: 'getCurrentProgramState',
      getProgressSummary: 'getProgressSummary',
      getIntakeHistory: 'getIntakeHistory',
    },
    userMaxes: { getCoreLiftExercises: 'getCoreLiftExercises', setMaxBySlug: 'setMaxBySlug' },
  },
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: mockPush, replace: jest.fn() }),
}))

jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

let mockScheme: 'chalkboard' | 'whiteboard' = 'whiteboard'
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => mockScheme }))

let mockUser: any = { _id: 'user_1', name: 'Test Athlete', email: 'athlete@example.com' }
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser, isLoading: false }),
}))

jest.mock('../../components/SignOutButton', () => ({
  useSignOut: () => mockSignOut,
  useSignOutFollow: () => {},
}))

jest.mock('../../components/feedback/RatingFeedbackSheet', () => ({
  RatingFeedbackSheet: ({ open }: { open: boolean }) => {
    const { Text } = require('react-native')
    return open ? <Text testID="rating-sheet-open">Rating open</Text> : null
  },
}))

jest.mock('../../components/feedback/BugReportSheet', () => ({
  BugReportSheet: ({ open }: { open: boolean }) => {
    const { Text } = require('react-native')
    return open ? <Text testID="bug-sheet-open">Bug open</Text> : null
  },
}))

jest.mock('../../components/feedback/FeatureRequestSheet', () => ({
  FeatureRequestSheet: ({ open }: { open: boolean }) => {
    const { Text } = require('react-native')
    return open ? <Text testID="feature-sheet-open">Feature open</Text> : null
  },
}))

import ProfilePage from '../(athlete)/profile'
import { SPORT_SCHEMES, paint, paintedColors, sportPaint } from '../../jest/sportPaint'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const PROGRAM = {
  phase: 'GPP',
  week: 4,
  day: 1,
  skillLevel: 'Novice',
  gppCategoryId: 2,
  sportName: 'Basketball',
  categoryName: 'Power',
}

const lift = (slug: string, currentMax: number | null, lastUpdated: number | null = null) => ({
  _id: `ex_${slug}`,
  slug,
  name: slug,
  currentMax,
  lastUpdated,
})

function renderProfile() {
  return render(<ProfilePage />, { wrapper: AllTheProviders })
}

// Design audit F06: Profile holds settings and baseline facts, not a
// dashboard. Progress lives on History.
describe('Profile', () => {
  beforeEach(() => {
    mockProgram = PROGRAM
    mockIntakes = []
    mockCoreLifts = [
      lift('back_squat', 135),
      lift('bench_press', null),
      lift('trap_bar_deadlift', 235),
    ]
    mockUser = { _id: 'user_1', name: 'Test Athlete', email: 'athlete@example.com' }
    mockSetMax.mockReset()
    mockSetMax.mockResolvedValue(null)
    mockPush.mockReset()
    mockSignOut.mockReset()
  })

  it('shows the loading state until the program, intake and maxes arrive', () => {
    mockCoreLifts = undefined
    const { getByTestId, queryByTestId } = renderProfile()
    expect(getByTestId('profile-loading')).toBeTruthy()
    expect(queryByTestId('profile')).toBeNull()
  })

  it('stays loading while signed out', () => {
    mockUser = null
    const { getByTestId } = renderProfile()
    expect(getByTestId('profile-loading')).toBeTruthy()
  })

  it('leads with the name, then skill and sport, then the phase word and week', () => {
    const { getByTestId, queryByText } = renderProfile()
    expect(getByTestId('profile-title')).toHaveTextContent('Test Athlete')
    expect(getByTestId('profile-supporting')).toHaveTextContent('Novice · Basketball')
    expect(getByTestId('profile-phase')).toHaveTextContent('Build')
    expect(getByTestId('profile-week')).toHaveTextContent('Week 4')
    expect(getByTestId('profile-category-value')).toHaveTextContent('Power')
    expect(getByTestId('profile-email-value')).toHaveTextContent('athlete@example.com')
    expect(queryByText(/GPP|Preparedness/)).toBeNull()
  })

  it('shows no progress scoreboard, even with workouts done', () => {
    const { queryByTestId, queryByText } = renderProfile()
    expect(queryByTestId('profile-progress')).toBeNull()
    expect(queryByText(/workouts done|on plan/)).toBeNull()
  })

  it('states the assessment baseline in words, not a 0 tile', () => {
    mockIntakes = [
      {
        preferredTrainingDaysPerWeek: 3,
        yearsOfExperience: 0,
        completedAt: new Date(2026, 10, 15).getTime(),
      },
    ]
    const { getByTestId, queryByText } = renderProfile()
    expect(getByTestId('profile-training-days-value')).toHaveTextContent('3 a week')
    expect(getByTestId('profile-experience-value')).toHaveTextContent('New to training')
    expect(getByTestId('profile-assessment-value')).toHaveTextContent('Nov 15')
    expect(queryByText('0')).toBeNull()
  })

  it('leaves program rows off for an athlete with no program yet', () => {
    mockProgram = null
    const { getByTestId, queryByTestId } = renderProfile()
    expect(getByTestId('profile-title')).toHaveTextContent('Test Athlete')
    expect(queryByTestId('profile-phase-line')).toBeNull()
    expect(queryByTestId('profile-category')).toBeNull()
    expect(queryByTestId('profile-supporting')).toBeNull()
  })

  it('shows the three core maxes in order, with Add max for a missing one', () => {
    const { getByTestId } = renderProfile()
    expect(getByTestId('profile-max-back_squat-label')).toHaveTextContent('Back squat')
    expect(getByTestId('profile-max-back_squat-value')).toHaveTextContent('135')
    expect(getByTestId('profile-max-bench_press-value')).toHaveTextContent('Add max')
    expect(getByTestId('profile-max-bench_press').props.accessibilityLabel).toBe(
      'Add Bench press max'
    )
    expect(getByTestId('profile-max-back_squat').props.accessibilityLabel).toBe(
      'Edit Back squat max, 135 pounds'
    )
    expect(getByTestId('profile-max-trap_bar_deadlift-value')).toHaveTextContent('235')
  })

  it('opens App settings and each Feedback sheet from Profile', () => {
    const { getByTestId, queryByTestId } = renderProfile()
    fireEvent.press(getByTestId('profile-app-settings'))
    expect(mockPush).toHaveBeenCalledWith('/(athlete)/settings')

    expect(queryByTestId('rating-sheet-open')).toBeNull()
    fireEvent.press(getByTestId('profile-feedback-rate'))
    expect(getByTestId('rating-sheet-open')).toBeTruthy()

    fireEvent.press(getByTestId('profile-feedback-bug'))
    expect(getByTestId('bug-sheet-open')).toBeTruthy()

    fireEvent.press(getByTestId('profile-feedback-feature'))
    expect(getByTestId('feature-sheet-open')).toBeTruthy()
  })

  it('opens Training Science', () => {
    const { getByTestId } = renderProfile()
    fireEvent.press(getByTestId('profile-training-science'))
    expect(mockPush).toHaveBeenCalledWith('/(athlete)/training-science')
  })

  it('signs out from the Sign out text action', () => {
    const { getByTestId } = renderProfile()
    fireEvent.press(getByTestId('profile-sign-out'))
    expect(mockSignOut).toHaveBeenCalled()
  })

  it('edits a max in the Max sheet and saves it with setMaxBySlug', async () => {
    mockCoreLifts = [lift('back_squat', 135, new Date(2026, 8, 28).getTime())]
    const { getByTestId, queryByTestId } = renderProfile()
    fireEvent.press(getByTestId('profile-max-back_squat'))
    await waitFor(() => expect(getByTestId('max-sheet-value')).toHaveTextContent('135'))
    expect(getByTestId('max-sheet-tested')).toHaveTextContent('One-rep max · last tested Sep 28')
    fireEvent.press(getByTestId('max-sheet-increase'))
    expect(getByTestId('max-sheet-value')).toHaveTextContent('140')
    await act(async () => {
      fireEvent.press(getByTestId('max-sheet-save'))
    })
    expect(mockSetMax).toHaveBeenCalledWith({
      exerciseSlug: 'back_squat',
      oneRepMax: 140,
      source: 'user_input',
    })
    expect(queryByTestId('max-sheet-error')).toBeNull()
  })

  it('opens a max that is not set on the empty bar, with no tested date', async () => {
    const { getByTestId } = renderProfile()
    fireEvent.press(getByTestId('profile-max-bench_press'))
    await waitFor(() => expect(getByTestId('max-sheet-value')).toHaveTextContent('45'))
    expect(getByTestId('max-sheet-tested')).toHaveTextContent('One-rep max · not set yet')
  })

  it('keeps the sheet open and says so when the save fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    mockSetMax.mockRejectedValue(new Error('offline'))
    const { getByTestId } = renderProfile()
    fireEvent.press(getByTestId('profile-max-back_squat'))
    await waitFor(() => expect(getByTestId('max-sheet-value')).toHaveTextContent('135'))
    await act(async () => {
      fireEvent.press(getByTestId('max-sheet-save'))
    })
    expect(getByTestId('max-sheet-error')).toHaveTextContent(
      'Could not save. Check your connection and try again.'
    )
    expect(getByTestId('max-sheet-value')).toBeTruthy()
    ;(console.error as jest.Mock).mockRestore()
  })

  it.each(SPORT_SCHEMES)('sits on the %s instrument ground, with no phase fill', (scheme) => {
    mockScheme = scheme
    try {
      const { getByTestId } = renderProfile()
      const root = getByTestId('profile') as unknown as Parameters<typeof paintedColors>[0]
      expect(paint(root).backgroundColor).toBe(sportPaint(scheme).ground)
      const fills = ['#3B82F6', '#1D4ED8', '#1E3A8A', '#BFDBFE', '#60A5FA']
      expect(
        paintedColors(root).filter((c) => [...fills, '#2563EB', '#EFF6FF', '#DBEAFE'].includes(c))
      ).toEqual([])
    } finally {
      mockScheme = 'whiteboard'
    }
  })
})
