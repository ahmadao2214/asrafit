import React from 'react'
import { render, within } from '@testing-library/react-native'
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
    streak: { setHold: 'setHold', answerAway: 'answerAway' },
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

describe('Profile: replay privacy', () => {
  beforeEach(() => {
    mockProgram = PROGRAM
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
})
