import React from 'react'
import { Text, TextInput } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { BugReportProvider } from '../BugReportProvider'
import { BugAction, BugWorkout, useBugSubview } from '../BugAction'
import { BugReportSheet } from '../BugReportSheet'
import { SystemSheet } from '../../system/SystemSheet'
import { TrainingScreen } from '../../screens/training/TrainingParts'
import { SignInScreen } from '../../screens/onboarding/SignInScreen'
import { FirstRunAboutScreen } from '../../screens/onboarding/FirstRunAboutScreen'
import { RecordShell } from '../../screens/record/RecordShell'

let mockSegments: string[] = []
let mockClerkUser: { id: string } | null = null
let mockUser: object | null = null
const mockSubmit = jest.fn()
jest.mock('expo-router', () => ({ useSegments: () => mockSegments }))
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
  return <BugAction screen="program_month" />
}

describe('Reporting from a screen or sheet', () => {
  beforeEach(() => {
    mockClerkUser = null
    mockUser = { _id: 'never-send', email: 'private@example.com' }
    mockSubmit.mockReset()
  })

  it('keeps a loading-screen draft private through account resolution and clears it on replacement', async () => {
    mockSegments = []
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
    fireEvent.changeText(getByTestId('bug-details-input'), 'Loading took a long time')
    mockUser = { _id: 'first-convex' }
    mockSegments = ['(athlete)', 'program']
    rerender(app())
    expect(getByTestId('bug-details-input').props.value).toBe('Loading took a long time')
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

  it('excludes email and code when a report starts on the verification step', async () => {
    mockSegments = ['(auth)', 'sign-in']
    mockUser = null
    const previous = process.env.EXPO_PUBLIC_CONVEX_URL
    process.env.EXPO_PUBLIC_CONVEX_URL = 'https://example.convex.cloud'
    const request = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ status: 200, json: async () => ({ ok: true }) } as Response)
    try {
      const { getByRole, getByTestId, getByText, queryByText } = render(
        <SignInScreen initialStep="code" initialEmail="private@example.com" initialCode="126233" />,
        { wrapper: Providers }
      )
      fireEvent.press(getByRole('button', { name: 'Report a bug' }))
      await act(async () => {})
      expect(getByText('Sign-in code · Screen button')).toBeTruthy()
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
        screenRoute: 'sign_in_code',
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

  it('offers one action on intake, including when no Back control is available', async () => {
    mockSegments = ['(first-run)', 'about']
    mockUser = null
    const { getByRole, getByText } = render(
      <FirstRunAboutScreen
        sport="basketball"
        scheme="whiteboard"
        onSelectAgeGroup={jest.fn()}
        onSelectYears={jest.fn()}
        onContinue={jest.fn()}
      />,
      { wrapper: Providers }
    )
    fireEvent.press(getByRole('button', { name: /report/i }))
    await act(async () => {})
    expect(getByText('About you · Screen button')).toBeTruthy()
  })

  it.each(['today', 'program', 'history'] as const)(
    'shows one action and previews the %s screen',
    async (tab) => {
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
      const { getByRole, getByText } = render(screen, { wrapper: Providers })
      fireEvent.press(getByRole('button', { name: /report/i }))
      await act(async () => {})
      expect(getByText(new RegExp(tab + ' · Screen button', 'i'))).toBeTruthy()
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
    const { rerender, getByText } = render(<BugAction />, { wrapper: Providers })
    mockSegments = ['(athlete)', 'profile']
    rerender(<BugAction />)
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

  it('restores the original sheet and draft after a report, without sharing its title or inputs', async () => {
    mockSegments = ['(first-run)', 'reveal']
    mockUser = null
    const { getByTestId, getByText, queryByText } = render(
      <BugWorkout.Provider value={{ workoutName: 'Hidden' }}>
        <SystemSheet
          bugScreen="save_plan"
          title="private@example.com"
          testID="save"
          open
          onOpenChange={jest.fn()}
          sport="basketball"
          scheme="whiteboard"
        >
          <OtherInput />
        </SystemSheet>
      </BugWorkout.Provider>,
      { wrapper: Providers }
    )
    await act(async () => {})
    fireEvent.changeText(getByTestId('other-input'), 'private draft')
    fireEvent.press(getByTestId('sheet-report-bug'))
    await act(async () => {})
    expect(getByText('Save your plan · Sheet button')).toBeTruthy()
    expect(queryByText('Hidden')).toBeNull()
    fireEvent.press(getByTestId('bug-report-sheet-close'))
    await act(async () => {})
    expect(getByTestId('other-input').props.value).toBe('private draft')
  })
})
