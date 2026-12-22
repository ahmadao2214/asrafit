import React from 'react'
import { render, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

// The stack's screens stand in as one marker, so a test can see whether they
// are drawn inside the replay-excluded surface
// The loading screens' mark runs on reanimated, whose worklets runtime doesn't load under Jest
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('expo-router', () => {
  const { createElement } = jest.requireActual('react')
  const { Text: RNText } = jest.requireActual('react-native')
  const Stack = () => createElement(RNText, { testID: 'stack' }, 'stack')
  Stack.Screen = () => null
  return {
    Stack,
    useSegments: () => ['(first-run)'],
    useRouter: () => ({ navigate: jest.fn(), replace: jest.fn(), push: jest.fn() }),
    useLocalSearchParams: () => ({ id: 'session_1' }),
    useFocusEffect: () => {},
  }
})
jest.mock('convex/react', () => ({ useQuery: () => undefined }))
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }))
// The boundary stands in as a marker named for its flow, so a test can see
// that the flow's errors are caught and tagged
jest.mock('../../components/FlowErrorBoundary', () => {
  const { createElement } = jest.requireActual('react')
  const { View } = jest.requireActual('react-native')
  return {
    FlowErrorBoundary: ({ children, flowName }: { children: React.ReactNode; flowName?: string }) =>
      createElement(View, { testID: `flow-boundary-${flowName ?? 'unnamed'}` }, children),
  }
})
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: false, isLoading: false, user: null }),
}))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => 'whiteboard' }))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../hooks/useSessionReviewScreen', () => ({
  useSessionReviewScreen: () => ({ status: 'loading' }),
}))
jest.mock('../../components/screens/training/WorkoutStatusScreen', () => ({
  WorkoutStatusScreen: ({ testID }: { testID?: string }) => {
    const { createElement } = jest.requireActual('react')
    const { Text: RNText } = jest.requireActual('react-native')
    return createElement(RNText, { testID }, 'status')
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

const mockAgeFollowsAccount = jest.fn()
jest.mock('../../hooks/useAgeFollowsAccount', () => ({
  useAgeFollowsAccount: () => mockAgeFollowsAccount(),
}))

// eslint-disable-next-line import/first
import FirstRunLayout from '../(first-run)/_layout'
// eslint-disable-next-line import/first
import ReassessmentLayout from '../(reassessment)/_layout'
// eslint-disable-next-line import/first
import SessionReviewRoute from '../(athlete)/workout/review/[id]'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

// The DOM marker has to wrap the whole flow, so it stays in place while the
// athlete moves between its screens (lib/analyticsRoutes.ts lists the same routes)
describe('Replay-excluded routes', () => {
  it.each([
    ['First Run', FirstRunLayout],
    ['the check-in', ReassessmentLayout],
  ])('draws every screen of %s inside the replay-excluded surface', (_name, Layout) => {
    const { getByTestId } = render(<Layout />, { wrapper: AllTheProviders })
    expect(within(getByTestId('replay-excluded')).getByTestId('stack')).toBeTruthy()
  })

  it.each([
    ['First Run', FirstRunLayout, 'first-run'],
    ['the check-in', ReassessmentLayout, 'reassessment'],
  ])('catches errors in %s with a boundary tagged %s', (_name, Layout, flowName) => {
    const { getByTestId } = render(<Layout />, { wrapper: AllTheProviders })
    expect(within(getByTestId(`flow-boundary-${flowName}`)).getByTestId('stack')).toBeTruthy()
  })

  it('watches for a different account on every First Run page', () => {
    render(<FirstRunLayout />, { wrapper: AllTheProviders })
    expect(mockAgeFollowsAccount).toHaveBeenCalled()
  })

  it("draws History's session review inside the replay-excluded surface", () => {
    const { getByTestId } = render(<SessionReviewRoute />, { wrapper: AllTheProviders })
    expect(
      within(getByTestId('replay-excluded')).getByTestId('session-review-loading')
    ).toBeTruthy()
  })
})
