import React from 'react'
import { fireEvent, render, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

let mockProgram: any

jest.mock('convex/react', () => ({
  useQuery: (name: string) => {
    if (name === 'getCurrentProgramState') return mockProgram
    if (name === 'getTrainingDays') return null
    if (name === 'getIntakeHistory') return []
    if (name === 'getCoreLiftExercises') return []
    return undefined
  },
  useMutation: () => jest.fn(),
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    trainingDaysChange: { getTrainingDays: 'getTrainingDays' },
    users: { setGender: 'setGender' },
    userPrograms: {
      getCurrentProgramState: 'getCurrentProgramState',
      getIntakeHistory: 'getIntakeHistory',
    },
    userMaxes: { getCoreLiftExercises: 'getCoreLiftExercises', setMaxBySlug: 'setMaxBySlug' },
  },
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => 'whiteboard' }))
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { _id: 'user_1', name: 'Test Athlete', email: 'athlete@example.com' },
    isLoading: false,
  }),
}))
jest.mock('../../components/SignOutButton', () => ({
  useSignOut: () => jest.fn(),
  useSignOutFollow: () => {},
}))

const mockSheets = { rating: jest.fn(), bug: jest.fn(), feature: jest.fn() }
jest.mock('../../components/feedback', () => ({
  RatingFeedbackSheet: (props: unknown) => {
    mockSheets.rating(props)
    return null
  },
  BugReportSheet: (props: unknown) => {
    mockSheets.bug(props)
    return null
  },
  FeatureRequestSheet: (props: unknown) => {
    mockSheets.feature(props)
    return null
  },
}))
jest.mock('../../components/ReplayExcludedSurface', () => {
  const { createElement } = jest.requireActual('react')
  const { View } = jest.requireActual('react-native')
  return {
    ReplayExcludedSurface: ({ children }: { children: React.ReactNode }) =>
      createElement(View, { testID: 'replay-excluded' }, children),
  }
})

// eslint-disable-next-line import/first
import ProfilePage from '../(athlete)/profile'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const PROGRAM = {
  phase: 'SPP',
  week: 2,
  day: 3,
  skillLevel: 'Moderate',
  gppCategoryId: 2,
  sportName: 'Basketball',
}

describe('Profile: manual feedback and replay privacy', () => {
  beforeEach(() => {
    mockProgram = PROGRAM
    Object.values(mockSheets).forEach((sheet) => sheet.mockClear())
  })

  it('draws Profile inside the replay-excluded surface', () => {
    const { getByTestId } = render(<ProfilePage />, { wrapper: AllTheProviders })
    expect(within(getByTestId('replay-excluded')).getByTestId('profile')).toBeTruthy()
  })

  it('draws the loading state inside the replay-excluded surface too', () => {
    mockProgram = undefined
    const { getByTestId } = render(<ProfilePage />, { wrapper: AllTheProviders })
    expect(within(getByTestId('replay-excluded')).getByTestId('profile-loading')).toBeTruthy()
  })

  it('keeps program data out of bug reports and sends it for ratings and requests', () => {
    const { getByTestId } = render(<ProfilePage />, { wrapper: AllTheProviders })
    const programContext = { phase: 'SPP', week: 2, day: 3, skillLevel: 'Moderate' }

    fireEvent.press(getByTestId('profile-feedback-rate'))
    expect(mockSheets.rating).toHaveBeenLastCalledWith(
      expect.objectContaining({ trigger: 'profile_manual', programContext })
    )
    fireEvent.press(getByTestId('profile-feedback-bug'))
    expect(mockSheets.bug).toHaveBeenLastCalledWith(
      expect.objectContaining({ source: 'profile', screenRoute: 'profile' })
    )
    expect(mockSheets.bug.mock.calls[0][0]).not.toHaveProperty('programContext')
    fireEvent.press(getByTestId('profile-feedback-feature'))
    expect(mockSheets.feature).toHaveBeenLastCalledWith(
      expect.objectContaining({ screenRoute: '/(athlete)/profile', programContext })
    )
  })
})
