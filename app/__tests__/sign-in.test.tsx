import React from 'react'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

// The sign-in route: the redesign's SignInScreen driven by useEmailCodeSignIn.

const mockSignIn = {
  create: jest.fn(),
  prepareFirstFactor: jest.fn(),
  attemptFirstFactor: jest.fn(),
}
const mockSetActive = jest.fn()
const mockStartSSOFlow = jest.fn()
const mockClerk = { isLoaded: true as boolean }
jest.mock('@clerk/clerk-expo', () => ({
  useSignIn: () =>
    mockClerk.isLoaded
      ? { isLoaded: true, signIn: mockSignIn, setActive: mockSetActive }
      : { isLoaded: false, signIn: undefined, setActive: undefined },
  useSSO: () => ({ startSSOFlow: mockStartSSOFlow }),
}))
jest.mock('expo-auth-session', () => ({ makeRedirectUri: jest.fn(() => 'wanderfit://oauth') }))

const mockRouter = { replace: jest.fn(), push: jest.fn(), back: jest.fn() }
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }))

jest.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: jest.fn() }))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))

jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

const mockGuard = jest.fn()
jest.mock('../../components/AuthGuard', () => ({
  PublicOnlyRoute: ({ children }: { children: React.ReactNode }) => {
    mockGuard()
    return children
  },
}))

import SignInPage from '../(auth)/sign-in'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const EMAIL = 'runner+clerk_test@example.com'
const clerkError = (code: string) => ({ errors: [{ code }] })

function renderRoute() {
  return render(<SignInPage />, { wrapper: AllTheProviders })
}

async function sendCodeTo(screen: ReturnType<typeof renderRoute>, email = EMAIL) {
  fireEvent.changeText(screen.getByTestId('sign-in-email-input'), email)
  fireEvent.press(screen.getByTestId('sign-in-send-code'))
  await waitFor(() => expect(mockSignIn.prepareFirstFactor).toHaveBeenCalled())
}

async function enterCode(screen: ReturnType<typeof renderRoute>, code: string) {
  fireEvent.changeText(screen.getByTestId('sign-in-code-input-digit-0'), code)
  await act(async () => {
    fireEvent.press(screen.getByTestId('sign-in-verify-code'))
  })
}

beforeEach(() => {
  jest.clearAllMocks()
  mockClerk.isLoaded = true
  mockSignIn.create.mockResolvedValue({
    supportedFirstFactors: [{ strategy: 'email_code', emailAddressId: 'idn_1' }],
  })
  mockSignIn.prepareFirstFactor.mockResolvedValue({})
  mockSignIn.attemptFirstFactor.mockResolvedValue({
    status: 'complete',
    createdSessionId: 'sess_1',
  })
  mockSetActive.mockResolvedValue(undefined)
})

describe('Sign in route', () => {
  it('renders the redesign screen inside the signed-out guard', () => {
    const screen = renderRoute()
    expect(mockGuard).toHaveBeenCalled()
    expect(screen.getByTestId('sign-in')).toBeTruthy()
    expect(screen.getByText('Sign in')).toBeTruthy()
    expect(screen.getByTestId('sign-in-email-input').props.accessibilityLabel).toBe('Email address')
    expect(screen.getByText('Email address')).toBeTruthy()
    expect(screen.queryByText('Password')).toBeNull()
  })

  it('keeps the email field at 16pt or larger', () => {
    const screen = renderRoute()
    const input = screen.getByTestId('sign-in-email-input')
    const style = Array.isArray(input.props.style)
      ? Object.assign({}, ...input.props.style)
      : input.props.style
    expect(style.fontSize).toBeGreaterThanOrEqual(16)
  })

  it('sends a code, then signs in with it and goes to Today after the native delay', async () => {
    jest.useFakeTimers()
    try {
      const screen = renderRoute()
      await sendCodeTo(screen)
      expect(mockSignIn.create).toHaveBeenCalledWith({ identifier: EMAIL })
      expect(mockSignIn.prepareFirstFactor).toHaveBeenCalledWith({
        strategy: 'email_code',
        emailAddressId: 'idn_1',
      })
      await waitFor(() => expect(screen.getByText('Check your email')).toBeTruthy())

      await enterCode(screen, '424242')
      expect(mockSignIn.attemptFirstFactor).toHaveBeenCalledWith({
        strategy: 'email_code',
        code: '424242',
      })
      expect(mockSetActive).toHaveBeenCalledWith({ session: 'sess_1' })
      expect(mockRouter.replace).not.toHaveBeenCalled()

      act(() => {
        jest.advanceTimersByTime(500)
      })
      expect(mockRouter.replace).toHaveBeenCalledWith('/')
    } finally {
      jest.useRealTimers()
    }
  })

  it('stays on the email step with the reason when no account has that email', async () => {
    mockSignIn.create.mockRejectedValue(clerkError('form_identifier_not_found'))
    const screen = renderRoute()
    fireEvent.changeText(screen.getByTestId('sign-in-email-input'), 'nobody@example.com')
    await act(async () => {
      fireEvent.press(screen.getByTestId('sign-in-send-code'))
    })
    expect(screen.getByTestId('sign-in-error').props.children).toBe(
      'No account found with this email address.'
    )
    expect(screen.getByTestId('sign-in-email-step')).toBeTruthy()
    expect(screen.queryByText('Check your email')).toBeNull()
  })

  it('shows a wrong code each time it is entered, and does not sign in', async () => {
    mockSignIn.attemptFirstFactor.mockRejectedValue(clerkError('form_code_incorrect'))
    const screen = renderRoute()
    await sendCodeTo(screen)
    await waitFor(() => expect(screen.getByTestId('sign-in-code-step')).toBeTruthy())

    await enterCode(screen, '000000')
    expect(screen.getByTestId('sign-in-error').props.children).toBe(
      "That code isn't right. Check your email and try again."
    )

    // Editing clears the message; the same wrong code shows it again.
    fireEvent.changeText(screen.getByTestId('sign-in-code-input-digit-0'), '1')
    expect(screen.queryByTestId('sign-in-error')).toBeNull()
    await enterCode(screen, '000000')
    expect(screen.getByTestId('sign-in-error').props.children).toBe(
      "That code isn't right. Check your email and try again."
    )
    expect(mockSetActive).not.toHaveBeenCalled()
    expect(mockRouter.replace).not.toHaveBeenCalled()
  })

  it('does nothing until Clerk has loaded', async () => {
    mockClerk.isLoaded = false
    const screen = renderRoute()
    fireEvent.changeText(screen.getByTestId('sign-in-email-input'), EMAIL)
    await act(async () => {
      fireEvent.press(screen.getByTestId('sign-in-send-code'))
    })
    expect(mockSignIn.create).not.toHaveBeenCalled()
    expect(screen.getByTestId('sign-in-email-step')).toBeTruthy()
  })

  it('sends a new athlete to the First Run from "Build your play"', () => {
    const screen = renderRoute()
    fireEvent.press(screen.getByTestId('sign-in-build-plan'))
    expect(mockRouter.push).toHaveBeenCalledWith('/(first-run)')
  })

  it('keeps Continue with Google, and hides Apple when EXPO_PUBLIC_APPLE_SIGN_IN is not 1', () => {
    const screen = renderRoute()
    expect(screen.getByTestId('sign-in-google')).toBeTruthy()
    expect(screen.queryByTestId('sign-in-apple')).toBeNull()
  })
})

describe('Sign in route with Sign in with Apple enabled', () => {
  const previous = process.env.EXPO_PUBLIC_APPLE_SIGN_IN
  beforeEach(() => {
    process.env.EXPO_PUBLIC_APPLE_SIGN_IN = '1'
  })
  afterEach(() => {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_APPLE_SIGN_IN
    else process.env.EXPO_PUBLIC_APPLE_SIGN_IN = previous
  })

  it('offers Apple and Google above the email field', () => {
    const screen = renderRoute()
    expect(screen.getByTestId('sign-in-google')).toBeTruthy()
    expect(screen.getByTestId('sign-in-apple').props.accessibilityLabel).toBe('Continue with Apple')
    expect(screen.getByTestId('sign-in-email-input')).toBeTruthy()
  })

  it('signs a returning athlete in with Apple through Clerk SSO and goes to Today', async () => {
    jest.useFakeTimers()
    try {
      const ssoSetActive = jest.fn().mockResolvedValue(undefined)
      mockStartSSOFlow.mockResolvedValue({
        createdSessionId: 'sess_apple',
        setActive: ssoSetActive,
      })
      const screen = renderRoute()
      await act(async () => {
        fireEvent.press(screen.getByTestId('sign-in-apple'))
      })
      expect(jest.requireMock('expo-auth-session').makeRedirectUri).toHaveBeenCalledWith({
        scheme: 'wanderfit',
        path: 'oauth',
      })
      expect(mockStartSSOFlow).toHaveBeenCalledWith({
        strategy: 'oauth_apple',
        redirectUrl: 'wanderfit://oauth',
      })
      expect(ssoSetActive).toHaveBeenCalledWith({ session: 'sess_apple' })
      act(() => {
        jest.advanceTimersByTime(500)
      })
      expect(mockRouter.replace).toHaveBeenCalledWith('/')
    } finally {
      jest.useRealTimers()
    }
  })

  it('shows why when Apple sign-in does not finish, and stays on the screen', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockStartSSOFlow.mockRejectedValue(new Error('cancelled'))
    const screen = renderRoute()
    await act(async () => {
      fireEvent.press(screen.getByTestId('sign-in-apple'))
    })
    expect(screen.getByTestId('sign-in-error').props.children).toBe(
      "Apple sign-in didn't finish. Try again, or sign in with email."
    )
    expect(mockRouter.replace).not.toHaveBeenCalled()
    error.mockRestore()
  })
})
