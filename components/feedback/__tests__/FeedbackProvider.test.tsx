import React from 'react'
import { StyleSheet, Text, TextInput } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { listenForBack } from '../../../hooks/useAndroidBackSheet'
import { mockAndroidBack } from '../../../jest/androidBack'
import { rememberAthleteSport } from '../../../lib/loadingMark'
import { sportTheme } from '../../../lib/sportTokens'
import { FeedbackFlag } from '../FeedbackFlag'
import { FeedbackProvider } from '../FeedbackProvider'
import { ReportBugAction } from '../ReportBugAction'
import { SystemSheet } from '../../system/SystemSheet'
import { TrainingScreen } from '../../screens/training/TrainingParts'
import { SignInScreen } from '../../screens/onboarding/SignInScreen'
import GoogleSaveCallback from '../../../app/(auth)/google-save-callback'
import { ScheduleTopBar } from '../../screens/training/ProgramWeekScheduleScreen'
import { RecordLoadingScreen } from '../../screens/record/RecordLoadingScreen'
import { ReassessmentLoading } from '../../screens/record/ReassessmentScreen'
import { RecordShell } from '../../screens/record/RecordShell'

let mockSegments: string[] = []
let mockClerkUser: { id: string } | null = null
let mockUser: object | null = null
const mockSubmit = jest.fn()
const mockRedirect = jest.fn()
jest.mock('@clerk/clerk-expo', () => ({
  useClerk: () => ({ handleRedirectCallback: mockRedirect }),
  useUser: () => ({ isLoaded: true }),
}))
jest.mock('expo-router', () => ({
  useSegments: () => mockSegments,
  Link: jest.requireActual('react-native').Text,
  Redirect: ({ href }: { href: string }) =>
    jest
      .requireActual('react')
      .createElement(jest.requireActual('react-native').Text, { testID: 'redirect' }, href),
}))
jest.mock('../../../hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser, clerkUser: mockClerkUser }),
}))
jest.mock('convex/react', () => ({ useMutation: () => mockSubmit }))
jest.mock('../../../convex/_generated/api', () => ({
  api: {
    feedback: { submitBugReport: 'submit' },
    userPrograms: { getCurrentProgramState: 'program' },
  },
}))
jest.mock('../../../hooks/useOptionalQuery', () => ({ useOptionalQuery: () => undefined }))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../../jest/reanimatedMock'))
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
jest.mock('@tamagui/toast', () => ({ useToastController: () => ({ show: jest.fn() }) }))

const Providers = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>
    <FeedbackProvider>{children}</FeedbackProvider>
  </TamaguiProvider>
)

function OtherInput() {
  const [value, setValue] = React.useState('')
  return <TextInput testID="other-input" value={value} onChangeText={setValue} />
}

describe('Feedback entry points and privacy', () => {
  beforeEach(() => {
    mockClerkUser = null
    mockUser = { _id: 'never-send', email: 'private@example.com' }
    mockSubmit.mockReset()
  })

  it('uses the current sport on a workout review report outside the route theme', async () => {
    mockSegments = ['(athlete)', 'workout', 'review', '[id]']
    rememberAthleteSport('Soccer', 'never-send')
    try {
      const view = render(<FeedbackFlag screen="workout_review" control="workout" />, {
        wrapper: Providers,
      })
      fireEvent.press(view.getByTestId('send-feedback'))
      const choice = await view.findByTestId('bug-severity-annoying')
      const color = () => StyleSheet.flatten(choice.props.style).borderColor
      expect(color()).toBe(sportTheme('soccer', 'whiteboard').marker.hex)
      act(() => rememberAthleteSport('Track', 'never-send'))
      expect(color()).toBe(sportTheme('track', 'whiteboard').marker.hex)
    } finally {
      act(() => rememberAthleteSport(null))
    }
  })

  it('keeps an anonymous error draft private through account resolution and clears it on replacement', async () => {
    mockSegments = ['+not-found']
    mockClerkUser = { id: 'first-clerk' }
    mockUser = null
    const app = () => (
      <Providers>
        <ReportBugAction />
      </Providers>
    )
    const { getByTestId, queryByTestId, queryByText, rerender } = render(app())
    fireEvent.press(getByTestId('report-bug'))
    await act(async () => {})
    fireEvent.changeText(getByTestId('bug-details-input'), 'The link did not open')
    mockUser = { _id: 'first-convex' }
    mockSegments = ['(athlete)', 'program']
    rerender(app())
    expect(getByTestId('bug-details-input').props.value).toBe('The link did not open')
    expect(queryByText(/Sent with your account/)).toBeNull()
    mockClerkUser = { id: 'second-clerk' }
    rerender(app())
    expect(queryByTestId('bug-details-input')).toBeNull()
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('clears the draft on account replacement', async () => {
    mockSegments = ['(athlete)', 'program']
    const app = () => (
      <Providers>
        <FeedbackFlag />
      </Providers>
    )
    const { getByTestId, queryByTestId, rerender } = render(app())
    fireEvent.press(getByTestId('send-feedback'))
    await act(async () => {})
    fireEvent.changeText(getByTestId('bug-details-input'), 'private draft')
    mockUser = { _id: 'second' }
    rerender(app())
    expect(queryByTestId('bug-details-input')).toBeNull()
    fireEvent.press(getByTestId('send-feedback'))
    await act(async () => {})
    expect(getByTestId('bug-details-input').props.value).toBe('')
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('is a 44pt button that hears as Send feedback and names the screen it is on', async () => {
    mockSegments = ['(athlete)', 'history']
    mockSubmit.mockResolvedValue({})
    const { getByRole, getByTestId, queryByTestId } = render(<FeedbackFlag />, {
      wrapper: Providers,
    })
    const flag = getByRole('button', { name: 'Send feedback' })
    expect(StyleSheet.flatten(flag.props.style)).toMatchObject({ width: 44, height: 44 })
    fireEvent.press(flag)
    await act(async () => {})
    fireEvent.changeText(getByTestId('bug-title-input'), 'Wrong day')
    fireEvent.changeText(getByTestId('bug-details-input'), 'Monday is crossed off')
    await act(async () => {
      fireEvent.press(getByTestId('bug-submit-button'))
    })
    expect(mockSubmit.mock.calls[0][0].context.screenRoute).toBe('history')
    expect(queryByTestId('bug-title-input')).toBeNull()
  })

  it('closes on Android’s Back, and leaves the workout under it alone', () => {
    const back = mockAndroidBack()
    const pause = jest.fn()
    const stop = listenForBack(pause)
    try {
      mockSegments = ['(athlete)', 'workout', 'execute', '[id]']
      const { getByTestId, queryByTestId } = render(<FeedbackFlag />, { wrapper: Providers })
      fireEvent.press(getByTestId('send-feedback'))
      expect(getByTestId('bug-title-input')).toBeTruthy()
      back.press()
      expect(queryByTestId('bug-title-input')).toBeNull()
      expect(pause).not.toHaveBeenCalled()
      back.press()
      expect(pause).toHaveBeenCalledTimes(1)
    } finally {
      stop()
      back.restore()
    }
  })

  it.each(['email', 'code'] as const)('keeps the sign-in %s step free of feedback', (step) => {
    mockSegments = ['(auth)', 'sign-in']
    mockUser = null
    const { getByTestId, queryByRole } = render(
      <SignInScreen initialStep={step} initialEmail="private@example.com" initialCode="126233" />,
      { wrapper: Providers }
    )
    expect(getByTestId(`sign-in-screen-${step}-step`)).toBeTruthy()
    expect(queryByRole('button', { name: /report|feedback/i })).toBeNull()
  })

  // The Google callback is retired (#304): it redirects at once, so there is
  // no failure screen and no report action, and Clerk is never asked to finish.
  it('offers no report on the retired Google callback, which only redirects', () => {
    mockSegments = ['(auth)', 'google-save-callback']
    mockUser = null
    const { getByTestId, queryByRole } = render(<GoogleSaveCallback />, { wrapper: Providers })
    expect(getByTestId('redirect')).toHaveTextContent(/^\/$/)
    expect(queryByRole('button', { name: /report|feedback/i })).toBeNull()
    expect(mockRedirect).not.toHaveBeenCalled()
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('keeps record loading and check-in steps free of feedback', () => {
    mockSegments = ['(reassessment)', 'maxes']
    const theme = { sport: 'basketball', scheme: 'whiteboard' } as const
    const { queryByRole, rerender } = render(<RecordLoadingScreen {...theme} />, {
      wrapper: Providers,
    })
    expect(queryByRole('button', { name: /report|feedback/i })).toBeNull()
    rerender(<ReassessmentLoading {...theme} />)
    expect(queryByRole('button', { name: /report|feedback/i })).toBeNull()
    rerender(
      <RecordShell {...theme} testID="check-in" onBack={jest.fn()} contextLabel="Step 2 of 3">
        <Text>Update maxes</Text>
      </RecordShell>
    )
    expect(queryByRole('button', { name: /report|feedback/i })).toBeNull()
  })

  it.each(['week', 'month'] as const)('keeps the %s schedule free of feedback', (view) => {
    mockSegments = ['(athlete)', 'program']
    const { queryByRole } = render(<ScheduleTopBar view={view} testID="schedule" />, {
      wrapper: Providers,
    })
    expect(queryByRole('button', { name: /report|feedback/i })).toBeNull()
  })

  it.each(['today', 'program', 'history'] as const)('keeps the %s tab free of feedback', (tab) => {
    mockSegments = tab === 'today' ? ['(athlete)'] : ['(athlete)', tab]
    const screen =
      tab === 'history' ? (
        <RecordShell sport="basketball" scheme="whiteboard" activeTab={tab} testID={tab} hostTabBar>
          <Text>Past workouts</Text>
        </RecordShell>
      ) : (
        <TrainingScreen
          sport="basketball"
          scheme="whiteboard"
          activeTab={tab}
          testID={tab}
          ground={tab === 'program' ? 'board' : 'instrument'}
        >
          <Text>Heading</Text>
          <Text>Body</Text>
        </TrainingScreen>
      )
    const { queryByRole } = render(screen, { wrapper: Providers })
    expect(queryByRole('button', { name: /report|feedback/i })).toBeNull()
  })

  it('keeps a signed-in draft and its original screen when navigation changes during a failed send', async () => {
    mockSegments = ['(athlete)', 'program']
    mockSubmit.mockRejectedValueOnce(new Error('sensitive service exception'))
    const { getByTestId, getByText, queryByText, rerender } = render(<FeedbackFlag />, {
      wrapper: Providers,
    })
    fireEvent.press(getByTestId('send-feedback'))
    await act(async () => {})
    fireEvent.changeText(getByTestId('bug-title-input'), 'No schedule')
    fireEvent.changeText(getByTestId('bug-details-input'), 'Nothing appeared')
    mockSegments = ['(athlete)', 'history']
    rerender(<FeedbackFlag />)
    await act(async () => {
      fireEvent.press(getByTestId('bug-submit-button'))
    })
    expect(queryByText('sensitive service exception')).toBeNull()
    expect(getByTestId('bug-error')).toBeTruthy()
    expect(getByTestId('bug-title-input').props.value).toBe('No schedule')
    expect(getByText(/app version and the screen you’re on/)).toBeTruthy()
    await act(async () => {
      fireEvent.press(getByTestId('bug-submit-button'))
    })
    expect(mockSubmit).toHaveBeenLastCalledWith({
      title: 'No schedule',
      details: 'Nothing appeared',
      severity: 'annoying',
      control: 'screen',
      source: 'screen',
      context: {
        screenRoute: 'program',
        appVersion: expect.any(String),
        platform: expect.any(String),
      },
    })
  })

  it('leaves sheets to the screen behind them: no feedback control of their own', async () => {
    mockSegments = ['(first-run)', 'reveal']
    mockUser = null
    const { getByTestId, queryByTestId, queryByLabelText } = render(
      <SystemSheet
        title="Save your plan"
        testID="save"
        open
        onOpenChange={jest.fn()}
        sport="basketball"
        scheme="whiteboard"
      >
        <OtherInput />
      </SystemSheet>,
      { wrapper: Providers }
    )
    await act(async () => {})
    expect(getByTestId('other-input')).toBeTruthy()
    expect(queryByTestId('send-feedback')).toBeNull()
    expect(queryByLabelText(/report|feedback/i)).toBeNull()
  })
})
