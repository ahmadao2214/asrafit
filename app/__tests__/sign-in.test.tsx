import React from 'react'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

// The sign-in route: the redesign's SignInScreen driven by useEmailCodeSignIn.

const mockSignIn = {
  create: jest.fn(),
  prepareFirstFactor: jest.fn(),
  attemptFirstFactor: jest.fn(),
  reload: jest.fn(),
}
const mockSetActive = jest.fn()
const mockClerk = { isLoaded: true as boolean }
// No useSignUp and no useSSO: the sign-in route must never reach either, since
// Clerk's startSSOFlow turns an unknown Apple or Google ID into an account.
jest.mock('@clerk/clerk-expo', () => ({
  useSignIn: () =>
    mockClerk.isLoaded
      ? { isLoaded: true, signIn: mockSignIn, setActive: mockSetActive }
      : { isLoaded: false, signIn: undefined, setActive: undefined },
}))
jest.mock('expo-auth-session', () => ({ makeRedirectUri: jest.fn(() => 'wanderfit://oauth') }))

const mockRouter = { replace: jest.fn(), push: jest.fn(), back: jest.fn() }
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }))

const mockOpenAuthSession = jest.fn()
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: (...args: unknown[]) => mockOpenAuthSession(...args),
}))

// The age check restriction a First Run left on this device. Sign-in ignores it.
const mockRestricted = { value: false }
jest.mock('../../lib/ageCheckRestrictionStorage', () => ({
  ageCheckRestriction: { status: async () => ({ restricted: mockRestricted.value }) },
}))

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
import { isAppleSignInEnabled } from '../../lib/appleSignIn'
import { ssoNoAccountMessage } from '../../hooks/useEmailCodeSignIn'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const EMAIL = 'runner+clerk_test@example.com'
const clerkError = (code: string) => ({ errors: [{ code }] })
const CLERK_OAUTH_URL = 'https://accounts.example.com/oauth/start'
const RETURN_URL = 'wanderfit://oauth?rotating_token_nonce=nonce_1'

/** Clerk's sign-in as SSO leaves it after the browser returns: an existing account, or a new ID. */
function ssoReturns(result: 'existing' | 'new') {
  mockOpenAuthSession.mockResolvedValue({ type: 'success', url: RETURN_URL })
  mockSignIn.reload.mockResolvedValue(
    result === 'existing'
      ? {
          status: 'complete',
          createdSessionId: 'sess_sso',
          firstFactorVerification: { status: 'verified' },
        }
      : {
          status: 'needs_identifier',
          createdSessionId: null,
          firstFactorVerification: { status: 'transferable' },
        }
  )
}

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
  mockRestricted.value = false
  mockSignIn.create.mockImplementation(async (params: { strategy?: string }) =>
    params.strategy
      ? { firstFactorVerification: { externalVerificationRedirectURL: new URL(CLERK_OAUTH_URL) } }
      : { supportedFirstFactors: [{ strategy: 'email_code', emailAddressId: 'idn_1' }] }
  )
  mockSignIn.prepareFirstFactor.mockResolvedValue({
    firstFactorVerification: { expireAt: new Date() },
  })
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
    mockSignIn.create.mockRejectedValueOnce(clerkError('form_identifier_not_found'))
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

  it('offers Apple on iPhone only; Android and the web keep Google and email codes', () => {
    expect(isAppleSignInEnabled('ios')).toBe(true)
    expect(isAppleSignInEnabled('android')).toBe(false)
    expect(isAppleSignInEnabled('web')).toBe(false)
  })

  async function pressSso(screen: ReturnType<typeof renderRoute>, provider: string) {
    await act(async () => {
      fireEvent.press(screen.getByTestId(`sign-in-${provider}`))
    })
  }

  const PROVIDERS = [
    ['google', 'Google'],
    ['apple', 'Apple'],
  ] as const

  it.each(PROVIDERS)('signs a returning athlete in with %s and goes to Today', async (provider) => {
    jest.useFakeTimers()
    try {
      ssoReturns('existing')
      const screen = renderRoute()
      await pressSso(screen, provider)
      expect(jest.requireMock('expo-auth-session').makeRedirectUri).toHaveBeenCalledWith({
        scheme: 'wanderfit',
        path: 'oauth',
      })
      expect(mockSignIn.create).toHaveBeenCalledWith({
        strategy: `oauth_${provider}`,
        redirectUrl: 'wanderfit://oauth',
      })
      expect(mockOpenAuthSession).toHaveBeenCalledWith(CLERK_OAUTH_URL, 'wanderfit://oauth')
      expect(mockSignIn.reload).toHaveBeenCalledWith({ rotatingTokenNonce: 'nonce_1' })
      expect(mockSetActive).toHaveBeenCalledWith({ session: 'sess_sso' })
      act(() => {
        jest.advanceTimersByTime(500)
      })
      expect(mockRouter.replace).toHaveBeenCalledWith('/')
    } finally {
      jest.useRealTimers()
    }
  })

  it.each(PROVIDERS)(
    'makes no account for a new %s ID and points to the First Run instead',
    async (provider, label) => {
      ssoReturns('new')
      const screen = renderRoute()
      await pressSso(screen, provider)
      // Only the sign-in was started; nothing was transferred to a sign-up.
      expect(mockSignIn.create).toHaveBeenCalledTimes(1)
      expect(mockSignIn.create).not.toHaveBeenCalledWith(
        expect.objectContaining({ transfer: true })
      )
      expect(mockSetActive).not.toHaveBeenCalled()
      expect(mockRouter.replace).not.toHaveBeenCalled()
      expect(screen.getByTestId('sign-in-error').props.children).toBe(ssoNoAccountMessage(label))
      fireEvent.press(screen.getByTestId('sign-in-build-plan'))
      expect(mockRouter.push).toHaveBeenCalledWith('/(first-run)')
    }
  )

  // The two results expo-web-browser gives when the sheet closes without a redirect.
  it.each([
    ['google', 'cancel'],
    ['google', 'dismiss'],
    ['apple', 'cancel'],
    ['apple', 'dismiss'],
  ])('does nothing when the %s sheet ends in %s', async (provider, type) => {
    mockOpenAuthSession.mockResolvedValue({ type })
    const screen = renderRoute()
    await pressSso(screen, provider)
    expect(mockOpenAuthSession).toHaveBeenCalled()
    expect(mockSignIn.reload).not.toHaveBeenCalled()
    expect(mockSetActive).not.toHaveBeenCalled()
    expect(mockRouter.replace).not.toHaveBeenCalled()
    expect(screen.queryByTestId('sign-in-error')).toBeNull()
    expect(screen.getByTestId('sign-in-email-input')).toBeTruthy()
  })

  it('signs an existing athlete in on a device the age check restricted', async () => {
    mockRestricted.value = true
    jest.useFakeTimers()
    try {
      ssoReturns('existing')
      const screen = renderRoute()
      await pressSso(screen, 'apple')
      expect(mockSetActive).toHaveBeenCalledWith({ session: 'sess_sso' })

      await sendCodeTo(screen)
      await waitFor(() => expect(screen.getByTestId('sign-in-code-step')).toBeTruthy())
      await enterCode(screen, '424242')
      expect(mockSetActive).toHaveBeenLastCalledWith({ session: 'sess_1' })
      act(() => {
        jest.advanceTimersByTime(500)
      })
      expect(mockRouter.replace).toHaveBeenCalledWith('/')
    } finally {
      jest.useRealTimers()
    }
  })

  it('says sign-in did not finish when Clerk asks for more than the Apple sign-in', async () => {
    mockOpenAuthSession.mockResolvedValue({ type: 'success', url: RETURN_URL })
    mockSignIn.reload.mockResolvedValue({
      status: 'needs_second_factor',
      createdSessionId: null,
      firstFactorVerification: { status: 'verified' },
    })
    const screen = renderRoute()
    await pressSso(screen, 'apple')
    expect(screen.getByTestId('sign-in-error').props.children).toBe(
      "Sign-in didn't finish. Try again."
    )
    expect(mockSetActive).not.toHaveBeenCalled()
  })

  it('shows why when Apple sign-in does not finish, and stays on the screen', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockOpenAuthSession.mockRejectedValue(new Error('browser failed'))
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
