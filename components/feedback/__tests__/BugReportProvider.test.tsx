import React from 'react'
import { Text, TextInput } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { BugReportProvider } from '../BugReportProvider'
import { BugAction, useBugSubview } from '../BugAction'
import { BugReportSheet } from '../BugReportSheet'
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
}))
jest.mock('../../../hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser, clerkUser: mockClerkUser }),
}))
jest.mock('convex/react', () => ({ useMutation: () => mockSubmit }))
jest.mock('../../../convex/_generated/api', () => ({
  api: { feedback: { submitBugReport: 'submit' } },
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../../jest/reanimatedMock'))
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
jest.mock('@tamagui/toast', () => ({ useToastController: () => ({ show: jest.fn() }) }))

const Providers = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>
    <BugReportProvider>{children}</BugReportProvider>
  </TamaguiProvider>
)

function OtherInput() {
  const [value, setValue] = React.useState('')
  return <TextInput testID="other-input" value={value} onChangeText={setValue} />
}

function ProgramMonth() {
  useBugSubview('program', 'program_month')
  return null
}

describe('Bug reporting entry points and privacy', () => {
  beforeEach(() => {
    mockClerkUser = null
    mockUser = { _id: 'never-send', email: 'private@example.com' }
    mockSubmit.mockReset()
  })

  it('keeps an anonymous error draft private through account resolution and clears it on replacement', async () => {
    mockSegments = ['+not-found']
    mockClerkUser = { id: 'first-clerk' }
    mockUser = null
    const app = () => (
      <Providers>
        <BugAction />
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
    expect(queryByText('Linked to your account')).toBeNull()
    mockClerkUser = { id: 'second-clerk' }
    rerender(app())
    expect(queryByTestId('bug-details-input')).toBeNull()
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('clears the draft on account replacement', async () => {
    mockSegments = ['(athlete)', 'program']
    const app = () => (
      <Providers>
        <BugAction />
      </Providers>
    )
    const { getByTestId, queryByTestId, rerender } = render(app())
    fireEvent.press(getByTestId('report-bug'))
    await act(async () => {})
    fireEvent.changeText(getByTestId('bug-details-input'), 'private draft')
    mockUser = { _id: 'second' }
    rerender(app())
    expect(queryByTestId('bug-details-input')).toBeNull()
    fireEvent.press(getByTestId('report-bug'))
    await act(async () => {})
    expect(getByTestId('bug-details-input').props.value).toBe('')
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it.each(['email', 'code'] as const)('keeps the sign-in %s step free of reports', (step) => {
    mockSegments = ['(auth)', 'sign-in']
    mockUser = null
    const { getByTestId, queryByRole } = render(
      <SignInScreen initialStep={step} initialEmail="private@example.com" initialCode="126233" />,
      { wrapper: Providers }
    )
    expect(getByTestId(`sign-in-screen-${step}-step`)).toBeTruthy()
    expect(queryByRole('button', { name: /report/i })).toBeNull()
  })

  it('allows a private Google callback report only after failure and excludes credentials', async () => {
    mockSegments = ['(auth)', 'google-save-callback']
    mockRedirect.mockRejectedValueOnce(new Error('private@example.com 126233'))
    mockUser = null
    const previous = process.env.EXPO_PUBLIC_CONVEX_URL
    process.env.EXPO_PUBLIC_CONVEX_URL = 'https://example.convex.cloud'
    const request = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ status: 200, json: async () => ({ ok: true }) } as Response)
    try {
      const { findByRole, queryByRole, getByTestId, getByText, queryByText } = render(
        <GoogleSaveCallback />,
        { wrapper: Providers }
      )
      expect(getByText('Finishing Google sign-in…')).toBeTruthy()
      expect(queryByRole('button', { name: /report/i })).toBeNull()
      fireEvent.press(await findByRole('button', { name: 'Report a bug' }))
      await act(async () => {})
      expect(getByText('Finish Google sign-in · Screen button')).toBeTruthy()
      expect(queryByText('Linked to your account')).toBeNull()
      fireEvent.changeText(getByTestId('bug-title-input'), 'Cannot sign in')
      fireEvent.changeText(getByTestId('bug-details-input'), 'The button does nothing')
      await act(async () => {
        fireEvent.press(getByTestId('bug-submit-button'))
      })
      expect(mockSubmit).not.toHaveBeenCalled()
      expect(request).toHaveBeenCalledTimes(1)
      expect(request.mock.calls[0][1]).toMatchObject({
        method: 'POST',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({
        title: 'Cannot sign in',
        details: 'The button does nothing',
        severity: 'annoying',
        screenRoute: 'google_callback',
        control: 'screen',
        appVersion: expect.any(String),
        platform: expect.any(String),
      })
    } finally {
      request.mockRestore()
      if (previous === undefined) delete process.env.EXPO_PUBLIC_CONVEX_URL
      else process.env.EXPO_PUBLIC_CONVEX_URL = previous
    }
  })

  it('keeps record loading and check-in steps free of report actions', () => {
    mockSegments = ['(reassessment)', 'maxes']
    const theme = { sport: 'basketball', scheme: 'whiteboard' } as const
    const { queryByRole, rerender } = render(<RecordLoadingScreen {...theme} />, {
      wrapper: Providers,
    })
    expect(queryByRole('button', { name: /report/i })).toBeNull()
    rerender(<ReassessmentLoading {...theme} />)
    expect(queryByRole('button', { name: /report/i })).toBeNull()
    rerender(
      <RecordShell {...theme} testID="check-in" onBack={jest.fn()} contextLabel="Step 2 of 3">
        <Text>Update maxes</Text>
      </RecordShell>
    )
    expect(queryByRole('button', { name: /report/i })).toBeNull()
  })

  it.each(['week', 'month'] as const)('keeps the %s schedule free of report actions', (view) => {
    mockSegments = ['(athlete)', 'program']
    const { queryByRole } = render(<ScheduleTopBar view={view} testID="schedule" />, {
      wrapper: Providers,
    })
    expect(queryByRole('button', { name: /report/i })).toBeNull()
  })

  it.each(['today', 'program', 'history'] as const)(
    'keeps the %s tab free of report actions',
    (tab) => {
      mockSegments = tab === 'today' ? ['(athlete)'] : ['(athlete)', tab]
      const screen =
        tab === 'history' ? (
          <RecordShell
            sport="basketball"
            scheme="whiteboard"
            activeTab={tab}
            testID={tab}
            hostTabBar
          >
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
      expect(queryByRole('button', { name: /report/i })).toBeNull()
    }
  )

  it('remembers a subview and ignores a blurred Program tab', async () => {
    mockSegments = ['(athlete)', 'program']
    const { rerender, getByText } = render(<ProgramMonth />, { wrapper: Providers })
    mockSegments = ['(athlete)', 'profile']
    rerender(
      <>
        <ProgramMonth />
        <BugReportSheet open source="profile" screenRoute="profile" onOpenChange={jest.fn()} />
      </>
    )
    await act(async () => {})
    expect(getByText('About Month schedule · Change')).toBeTruthy()
  })

  it('remembers the previous distinct screen when opening Profile', async () => {
    mockSegments = ['(athlete)', 'history']
    const { rerender, getByText } = render(<Text>History</Text>, {
      wrapper: Providers,
    })
    mockSegments = ['(athlete)', 'profile']
    rerender(<Text>Profile</Text>)
    rerender(
      <BugReportSheet open source="profile" screenRoute="profile" onOpenChange={jest.fn()} />
    )
    await act(async () => {})
    expect(getByText('About History · Change')).toBeTruthy()
  })

  it('keeps a signed-in draft and its original screen when navigation changes during a failed send', async () => {
    mockSegments = ['(athlete)', 'program']
    mockSubmit.mockRejectedValueOnce(new Error('sensitive service exception'))
    const { getByTestId, getByText, queryByText, rerender } = render(<BugAction />, {
      wrapper: Providers,
    })
    fireEvent.press(getByTestId('report-bug'))
    await act(async () => {})
    fireEvent.changeText(getByTestId('bug-title-input'), 'No schedule')
    fireEvent.changeText(getByTestId('bug-details-input'), 'Nothing appeared')
    mockSegments = ['(athlete)', 'history']
    rerender(<BugAction />)
    await act(async () => {
      fireEvent.press(getByTestId('bug-submit-button'))
    })
    expect(queryByText('sensitive service exception')).toBeNull()
    expect(getByTestId('bug-error')).toBeTruthy()
    expect(getByTestId('bug-title-input').props.value).toBe('No schedule')
    expect(getByText('Program · Screen button')).toBeTruthy()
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

  it('leaves sheets to the screen behind them: no report control of their own', async () => {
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
    expect(queryByTestId('sheet-report-bug')).toBeNull()
    expect(queryByLabelText('Report a bug')).toBeNull()
  })
})
