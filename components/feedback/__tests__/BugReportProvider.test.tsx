import React from 'react'
import { StyleSheet, Text, TextInput } from 'react-native'
import { act, fireEvent, render, within } from '@testing-library/react-native'
import { Path } from 'react-native-svg'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { rememberAthleteSport } from '../../../lib/loadingMark'
import { SPORT_MARKS } from '../../../lib/sportMarks'
import { sportTheme } from '../../../lib/sportTokens'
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
  api: { feedback: { submitBugReport: 'submit' } },
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../../jest/reanimatedMock'))
let mockReduced = true
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced }))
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

  it('uses the current sport on a workout review report outside the route theme', async () => {
    mockSegments = ['(athlete)', 'workout', 'review', '[id]']
    rememberAthleteSport('Soccer', 'never-send')
    try {
      const view = render(<BugAction screen="workout_review" control="workout" />, {
        wrapper: Providers,
      })
      fireEvent.press(view.getByTestId('report-bug'))
      const choice = await view.findByTestId('bug-severity-annoying')
      const color = () => StyleSheet.flatten(choice.props.style).borderColor
      expect(color()).toBe(sportTheme('soccer', 'whiteboard').marker.hex)
      act(() => rememberAthleteSport('Track', 'never-send'))
      expect(color()).toBe(sportTheme('track', 'whiteboard').marker.hex)
    } finally {
      act(() => rememberAthleteSport(null))
    }
  })

  // Basketball is also the theme before a sport is picked, so the button asks for
  // the athlete's own sport. The sheet sits beside the screens, not inside them.
  it("shows the athlete's own mark while the report sends", async () => {
    mockSegments = ['(athlete)', 'program']
    mockReduced = false
    mockSubmit.mockReturnValue(new Promise(() => {}))
    rememberAthleteSport('Basketball', 'never-send')
    try {
      const view = render(<BugAction />, { wrapper: Providers })
      fireEvent.press(view.getByTestId('report-bug'))
      fireEvent.press(await view.findByTestId('bug-severity-annoying'))
      fireEvent.changeText(view.getByTestId('bug-title-input'), 'Chart')
      fireEvent.changeText(view.getByTestId('bug-details-input'), 'The chart is blank')
      fireEvent.press(view.getByTestId('bug-submit-button'))
      const mark = view.getByTestId('bug-submit-button-loading-mark', {
        includeHiddenElements: true,
      })
      const drawn = within(mark).UNSAFE_getAllByType(Path)
      expect(drawn.map((path) => path.props.d)).toEqual(
        SPORT_MARKS.basketball.map((layer) => layer.d)
      )
    } finally {
      mockReduced = true
      act(() => rememberAthleteSport(null))
    }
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

  // The Google callback is retired (#304): it redirects at once, so there is
  // no failure screen and no report action, and Clerk is never asked to finish.
  it('offers no report on the retired Google callback, which only redirects', () => {
    mockSegments = ['(auth)', 'google-save-callback']
    mockUser = null
    const { getByTestId, queryByRole } = render(<GoogleSaveCallback />, { wrapper: Providers })
    expect(getByTestId('redirect')).toHaveTextContent(/^\/$/)
    expect(queryByRole('button', { name: /report/i })).toBeNull()
    expect(mockRedirect).not.toHaveBeenCalled()
    expect(mockSubmit).not.toHaveBeenCalled()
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
