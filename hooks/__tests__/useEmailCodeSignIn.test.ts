// The Clerk calls behind email-code sign-in. The hook's state and redirect are
// covered by the route test in app/__tests__/sign-in.test.tsx.

jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }))
jest.mock('expo-router', () => ({ useRouter: jest.fn() }))
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn() }))
jest.mock('expo-auth-session', () => ({ makeRedirectUri: jest.fn(() => 'wanderfit://oauth') }))
jest.mock('@clerk/clerk-expo', () => ({ useSignIn: jest.fn() }))

import {
  NO_EMAIL_CODE,
  SECOND_FACTOR_REQUIRED,
  SEND_CODE_FALLBACK,
  SIGN_IN_INCOMPLETE,
  VERIFY_CODE_FALLBACK,
  sendCodeErrorMessage,
  sendSignInCode,
  verifyCodeErrorMessage,
  verifySignInCode,
  type EmailCodeSignIn,
} from '../useEmailCodeSignIn'

const clerkError = (code: string, extra: Record<string, string> = {}) => ({
  errors: [{ code, ...extra }],
})

function fakeSignIn(overrides: Partial<Record<keyof EmailCodeSignIn, jest.Mock>> = {}) {
  const signIn = {
    create: jest.fn().mockResolvedValue({
      supportedFirstFactors: [
        { strategy: 'password' },
        { strategy: 'email_code', emailAddressId: 'idn_1', safeIdentifier: 'r***@example.com' },
      ],
    }),
    prepareFirstFactor: jest
      .fn()
      .mockResolvedValue({ firstFactorVerification: { expireAt: new Date(1_000) } }),
    attemptFirstFactor: jest
      .fn()
      .mockResolvedValue({ status: 'complete', createdSessionId: 'sess_1' }),
    ...overrides,
  }
  return signIn as typeof signIn & EmailCodeSignIn
}

describe('sendSignInCode', () => {
  it('starts a sign-in for the email and sends the code to its email address', async () => {
    const signIn = fakeSignIn()
    await expect(sendSignInCode(signIn, 'runner@example.com')).resolves.toEqual({ ok: true })
    expect(signIn.create).toHaveBeenCalledWith({ identifier: 'runner@example.com' })
    expect(signIn.prepareFirstFactor).toHaveBeenCalledWith({
      strategy: 'email_code',
      emailAddressId: 'idn_1',
    })
  })

  it('says so when the account has no email-code factor, and sends nothing', async () => {
    const signIn = fakeSignIn({
      create: jest.fn().mockResolvedValue({ supportedFirstFactors: [{ strategy: 'password' }] }),
    })
    await expect(sendSignInCode(signIn, 'runner@example.com')).resolves.toEqual({
      ok: false,
      error: NO_EMAIL_CODE,
    })
    expect(signIn.prepareFirstFactor).not.toHaveBeenCalled()
  })

  // On a phone Clerk resolves a request that never left it, with an empty attempt
  it("asks to try again, not for support, when the request didn't reach Clerk", async () => {
    const signIn = fakeSignIn({
      create: jest.fn().mockResolvedValue({ status: null, supportedFirstFactors: null }),
    })
    await expect(sendSignInCode(signIn, 'runner@example.com')).resolves.toEqual({
      ok: false,
      error: SEND_CODE_FALLBACK,
    })
  })

  // The same resource, as Clerk keeps it between tries
  const afterACodeTo = (identifier: string) => {
    const signIn = Object.assign(fakeSignIn(), {
      identifier,
      status: 'needs_first_factor',
      supportedFirstFactors: [{ strategy: 'email_code', emailAddressId: 'idn_1' }],
      firstFactorVerification: { expireAt: new Date(1_000) },
    })
    signIn.create.mockImplementation(async () => signIn)
    signIn.prepareFirstFactor.mockImplementation(async () => signIn)
    return signIn as unknown as typeof signIn & EmailCodeSignIn
  }

  it("doesn't take the sign-in of an earlier address for a new one that never went out", async () => {
    const signIn = afterACodeTo('first@example.com')
    await expect(sendSignInCode(signIn, 'second@example.com')).resolves.toEqual({
      ok: false,
      error: SEND_CODE_FALLBACK,
    })
    expect(signIn.prepareFirstFactor).not.toHaveBeenCalled()
  })

  it("doesn't take the last code for a new one when Resend never went out", async () => {
    const signIn = afterACodeTo('runner@example.com')
    await expect(sendSignInCode(signIn, 'runner@example.com')).resolves.toEqual({
      ok: false,
      error: SEND_CODE_FALLBACK,
    })
    signIn.prepareFirstFactor.mockImplementation(async () =>
      Object.assign(signIn, { firstFactorVerification: { expireAt: new Date(2_000) } })
    )
    await expect(sendSignInCode(signIn, 'Runner@example.com')).resolves.toEqual({ ok: true })
  })

  it("doesn't say sent when the sign-in started but the code request was lost", async () => {
    const signIn = fakeSignIn({ prepareFirstFactor: jest.fn().mockResolvedValue({}) })
    await expect(sendSignInCode(signIn, 'runner@example.com')).resolves.toEqual({
      ok: false,
      error: SEND_CODE_FALLBACK,
    })
  })

  it('treats missing factors as no email-code factor', async () => {
    const signIn = fakeSignIn({
      create: jest.fn().mockResolvedValue({ supportedFirstFactors: null }),
    })
    await expect(sendSignInCode(signIn, 'runner@example.com')).resolves.toEqual({
      ok: false,
      error: NO_EMAIL_CODE,
    })
  })

  it('maps an unknown email to a message', async () => {
    const signIn = fakeSignIn({
      create: jest.fn().mockRejectedValue(clerkError('form_identifier_not_found')),
    })
    await expect(sendSignInCode(signIn, 'nobody@example.com')).resolves.toEqual({
      ok: false,
      error: 'No account found with this email address.',
    })
  })

  it('reports a failure to send the code', async () => {
    const signIn = fakeSignIn({
      prepareFirstFactor: jest.fn().mockRejectedValue(new Error('offline')),
    })
    await expect(sendSignInCode(signIn, 'runner@example.com')).resolves.toEqual({
      ok: false,
      error: SEND_CODE_FALLBACK,
    })
  })
})

describe('verifySignInCode', () => {
  it('returns the new session when the code is right', async () => {
    const signIn = fakeSignIn()
    await expect(verifySignInCode(signIn, '424242')).resolves.toEqual({
      ok: true,
      sessionId: 'sess_1',
    })
    expect(signIn.attemptFirstFactor).toHaveBeenCalledWith({
      strategy: 'email_code',
      code: '424242',
    })
  })

  it('stops at a second factor the app does not support', async () => {
    const signIn = fakeSignIn({
      attemptFirstFactor: jest
        .fn()
        .mockResolvedValue({ status: 'needs_second_factor', createdSessionId: null }),
    })
    await expect(verifySignInCode(signIn, '424242')).resolves.toEqual({
      ok: false,
      error: SECOND_FACTOR_REQUIRED,
    })
  })

  it('does not report success without a session', async () => {
    const signIn = fakeSignIn({
      attemptFirstFactor: jest
        .fn()
        .mockResolvedValue({ status: 'complete', createdSessionId: null }),
    })
    await expect(verifySignInCode(signIn, '424242')).resolves.toEqual({
      ok: false,
      error: SIGN_IN_INCOMPLETE,
    })
  })

  it('maps a wrong code to a message', async () => {
    const signIn = fakeSignIn({
      attemptFirstFactor: jest.fn().mockRejectedValue(clerkError('form_code_incorrect')),
    })
    await expect(verifySignInCode(signIn, '000000')).resolves.toEqual({
      ok: false,
      error: "That code isn't right. Check your email and try again.",
    })
  })
})

describe('sendCodeErrorMessage', () => {
  const cases: Array<[unknown, string]> = [
    [clerkError('form_param_format_invalid'), 'Enter a valid email address.'],
    [clerkError('too_many_requests'), 'Too many attempts. Wait a moment, then try again.'],
    [clerkError('something_new', { longMessage: 'Clerk says why.' }), 'Clerk says why.'],
    [clerkError('something_new', { message: 'Short reason.' }), 'Short reason.'],
    [clerkError('something_new'), SEND_CODE_FALLBACK],
    [null, SEND_CODE_FALLBACK],
  ]
  it.each(cases)('maps %j', (err, message) => {
    expect(sendCodeErrorMessage(err)).toBe(message)
  })
})

describe('verifyCodeErrorMessage', () => {
  const cases: Array<[unknown, string]> = [
    [
      clerkError('verification_expired'),
      'This code has expired. Tap Use a different email to send a new one.',
    ],
    [clerkError('verification_failed'), 'Too many attempts. Wait a moment, then send a new code.'],
    [clerkError('too_many_requests'), 'Too many attempts. Wait a moment, then send a new code.'],
    [clerkError('something_new', { longMessage: 'Clerk says why.' }), 'Clerk says why.'],
    [new Error('offline'), VERIFY_CODE_FALLBACK],
    [undefined, VERIFY_CODE_FALLBACK],
  ]
  it.each(cases)('maps %j', (err, message) => {
    expect(verifyCodeErrorMessage(err)).toBe(message)
  })
})
