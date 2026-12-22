import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { ConvexError } from 'convex/values'
import { testDraft, Wrapper as wrapper } from '../../jest/firstRunTestUtils'
import { resetRouter, router } from '../../jest/firstRunRouteMocks'
import { checkMonth, dayLabel, firstTrainingDate, seasonStartForWeeks } from '../../lib/firstRun'
import { GENDER_REASON } from '../../lib/gender'
import { TERMS_VERSION } from '../../lib/legal'
import { analytics } from '../../lib/analytics'
import { ACCOUNT_MISMATCH } from '../../lib/accountMismatch'
import * as appleSignIn from '../../lib/appleSignIn'
import { ownSignIn, useAgeFollowsAccount } from '../../hooks/useAgeFollowsAccount'
import { ENROLLMENT_BLOCKED } from '../../hooks/useSavePlanSheet'

jest.mock('../../lib/firstRunStorage', () => ({
  get firstRunDraft() {
    return jest.requireActual('../../jest/firstRunTestUtils').testDraft.current
  },
}))

// Whole sign-ups, some through two people.
jest.setTimeout(20000)

// Clerk: a sign-up that verifies, and a session whose user appears on setActive.
const mockClerk: {
  user: null | {
    id: string
    primaryEmailAddress: { emailAddress: string }
    fullName: string
    firstName: string
  }
  session: null | { id: string }
  signOut: jest.Mock
} = { user: null, session: null, signOut: jest.fn(async () => {}) }
// The signed-in user the sheet sees through useUser
let mockSignedIn: null | { id?: string; primaryEmailAddress: { emailAddress: string } } = null
const mockUserListeners = new Set<() => void>()
const mockClerkChanged = () => mockUserListeners.forEach((listener) => listener())
const mockSignUp = {
  create: jest.fn(async (_args: unknown) => ({})),
  prepareEmailAddressVerification: jest.fn(async (_args: unknown) => ({})),
  attemptEmailAddressVerification: jest.fn(async (_args: unknown) => ({
    status: 'complete',
    createdSessionId: 'sess_1',
    createdUserId: 'user_1',
  })),
}
const signIn = (session = 'sess_1') => {
  mockClerk.session = { id: session }
  mockClerk.user = {
    id: 'user_1',
    primaryEmailAddress: { emailAddress: 'a@b.co' },
    fullName: 'Sam',
    firstName: 'Sam',
  }
}
const mockSetActive = jest.fn(async ({ session }: { session: string }) => signIn(session))
const mockStartSSOFlow = jest.fn()
jest.mock('@clerk/clerk-expo', () => ({
  useSignUp: () => ({ isLoaded: true, signUp: mockSignUp, setActive: mockSetActive }),
  useSSO: () => ({ startSSOFlow: mockStartSSOFlow }),
  // Clerk tells its hooks when the user changes; `mockClerkChanged` does here.
  useUser: () => ({
    isLoaded: true,
    user: jest.requireActual('react').useSyncExternalStore(
      (listener: () => void) => {
        mockUserListeners.add(listener)
        return () => mockUserListeners.delete(listener)
      },
      () => mockSignedIn
    ),
  }),
  useClerk: () => mockClerk,
}))
jest.mock('expo-auth-session', () => ({ makeRedirectUri: jest.fn(() => 'wanderfit://oauth') }))

const mockCreateUser = jest.fn(async (_args: unknown) => 'u1')
const mockRecordTerms = jest.fn(async (_args: unknown) => ({ ok: true }))
const mockSetGender = jest.fn(async (_args: unknown) => null)
const mockCompleteIntake = jest.fn(
  async (_args: unknown): Promise<{ keptExistingProgram: boolean; intakeResponseId?: string }> => ({
    keptExistingProgram: false,
    intakeResponseId: 'intake_1',
  })
)
const mockSaveStrength = jest.fn(async (_args: unknown) => null)
jest.mock('convex/react', () => ({
  useConvex: () => ({ query: async () => null }),
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
  useQuery: (fn: unknown) => {
    const name = jest.requireActual('convex/server').getFunctionName(fn)
    return name === 'sports:list'
      ? jest.requireActual('../../jest/firstRunTestUtils').SPORTS
      : undefined
  },
  useMutation: (fn: unknown) => {
    const name = jest.requireActual('convex/server').getFunctionName(fn)
    if (name === 'users:createUser') return mockCreateUser
    if (name === 'users:recordTermsAcceptance') return mockRecordTerms
    if (name === 'users:setGender') return mockSetGender
    if (name === 'userPrograms:saveStrengthTrainingExperience') return mockSaveStrength
    return mockCompleteIntake
  },
}))
let mockAccount: { _id: string } | null = null
jest.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: mockAccount }) }))
jest.mock('expo-router', () => jest.requireActual('../../jest/firstRunRouteMocks').expoRouterMock())
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}))
jest.mock('lottie-react-native', () => {
  const { View } = jest.requireActual('react-native')
  return { __esModule: true, default: () => <View testID="lottie" /> }
})
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

// The age check restriction, in memory and fresh for each test.
const mockRestrictionData = new Map<string, string>()
const mockNewRestriction = () =>
  jest.requireActual('../../lib/ageCheckRestriction').createAgeCheckRestriction({
    getItem: async (k: string) => mockRestrictionData.get(k) ?? null,
    setItem: async (k: string, v: string) => void mockRestrictionData.set(k, v),
    removeItem: async (k: string) => void mockRestrictionData.delete(k),
  })
let mockRestriction = mockNewRestriction()
jest.mock('../../lib/ageCheckRestrictionStorage', () => ({
  get ageCheckRestriction() {
    return mockRestriction
  },
}))
// eslint-disable-next-line import/first
import FirstRunReveal from '../(first-run)/reveal'

const answers = {
  sportId: 'basketball',
  seasonStart: seasonStartForWeeks(12, new Date()),
  trainingDays: [1, 3, 5],
  ageGroup: '14-17' as const,
  ageCheck: 1,
  ageCheckedMonth: checkMonth(),
  years: 'new' as const,
}
/** A draft from before the Equipment step has no answer for it, and is asked. */
const GYM = { equipmentSetup: { mode: 'gym' as const, gear: [] }, equipmentPreset: 'gym' as const }
const now = new Date()
const NEXT = dayLabel(firstTrainingDate([1, 3, 5], now), now)
const track = jest.spyOn(analytics, 'track')
const completed = () => track.mock.calls.filter(([event]) => event === 'first_run_completed')

const press = (id: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(id))
  })
const type = (id: string, text: string) =>
  act(async () => {
    fireEvent.changeText(screen.getByTestId(id), text)
  })

// Hold the first device read so a second press arrives before Clerk is called.
function delayAgeCheck() {
  let release!: (value: { restricted: boolean }) => void
  const pending = new Promise<{ restricted: boolean }>((resolve) => {
    release = resolve
  })
  const status = jest.spyOn(mockRestriction, 'status').mockReturnValueOnce(pending)
  return { status, finish: (restricted = false) => act(async () => release({ restricted })) }
}

/** The finish under the layout's account watch. */
function Finish() {
  useAgeFollowsAccount()
  return <FirstRunReveal />
}

/** The age is gone, so the finish hands over to About, which asks whoever is there now. */
function expectAskedForAge() {
  expect(screen.getByTestId('redirect').props.children).toBe('/(first-run)/about?edit=1')
  const { answers: left, ageDropped } = testDraft.current.current()!
  expect(ageDropped).toBe(true)
  expect(left.ageGroup).toBeUndefined()
  expect(left).toMatchObject({ sportId: 'basketball', trainingDays: [1, 3, 5], years: 'new' })
}

/** The reveal, with Save my plan pressed. */
async function show() {
  render(<Finish />, { wrapper })
  await act(async () => {})
  await press('first-run-reveal-save-plan')
}

async function submitEmail(email = 'a@b.co') {
  if (!screen.getByTestId('save-plan-accept').props.accessibilityState.checked)
    await press('save-plan-accept')
  await type('save-plan-email-input', email)
  await press('save-plan-submit')
}

async function signUpWithEmailCode(email = 'a@b.co', name = 'Jordan') {
  await submitEmail(email)
  await type('save-plan-name', name)
  await press('save-plan-name-continue')
  await type('save-plan-code', '424242')
  await act(async () => {})
}

beforeEach(async () => {
  jest.clearAllMocks()
  resetRouter()
  mockClerk.user = null
  mockClerk.session = null
  mockSignedIn = null
  ownSignIn.session = null
  ownSignIn.elsewhere = false
  mockAccount = null
  mockRestrictionData.clear()
  mockRestriction = mockNewRestriction()
  testDraft.reset()
  await testDraft.seed({ answers, lastStep: 'reveal' })
  await testDraft.current.load()
})

describe('Save your plan', () => {
  it('sends the optional Home setup when creating the program', async () => {
    await testDraft.current.save({
      answers: { equipmentSetup: { mode: 'home', gear: ['band', 'bench'] } },
    })
    await show()
    await signUpWithEmailCode()
    expect(mockCompleteIntake).toHaveBeenCalledWith(
      expect.objectContaining({ equipmentSetup: { mode: 'home', gear: ['band', 'bench'] } })
    )
  })

  it('records the strength answer after the plan, beside its intake', async () => {
    await testDraft.current.save({ answers: { strengthTrainingExperience: '1-2' } })
    await show()
    await signUpWithEmailCode()
    // An older server refuses arguments it doesn't know, so the plan never carries it.
    expect(mockCompleteIntake.mock.calls[0][0]).not.toHaveProperty('strengthTrainingExperience')
    expect(mockSaveStrength).toHaveBeenCalledWith({
      intakeResponseId: 'intake_1',
      strengthTrainingExperience: '1-2',
    })
    expect(mockSaveStrength.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockCompleteIntake.mock.invocationCallOrder[0]
    )
    expect(JSON.stringify(track.mock.calls)).not.toMatch(/strength/i)
  })

  it('finishes the plan when an older server has no place for the strength answer', async () => {
    await testDraft.current.save({ answers: { strengthTrainingExperience: '3+' } })
    mockSaveStrength.mockRejectedValueOnce(new Error('Could not find public function'))
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await show()
      await signUpWithEmailCode()
      expect(router.replace).toHaveBeenCalledWith(
        expect.objectContaining({ pathname: '/(athlete)/program' })
      )
      expect(testDraft.current.current()).toBeNull()
    } finally {
      error.mockRestore()
    }
  })

  it('sends no strength answer for a draft without one', async () => {
    await show()
    await signUpWithEmailCode()
    expect(mockCompleteIntake).toHaveBeenCalled()
    expect(mockSaveStrength).not.toHaveBeenCalled()
  })

  it('leaves a kept plan’s intake alone', async () => {
    await testDraft.current.save({ answers: { strengthTrainingExperience: '3+' } })
    mockCompleteIntake.mockResolvedValueOnce({
      keptExistingProgram: true,
      intakeResponseId: 'intake_old',
    })
    await show()
    await signUpWithEmailCode()
    expect(mockCompleteIntake).toHaveBeenCalled()
    expect(mockSaveStrength).not.toHaveBeenCalled()
  })

  it('opens on the designed choices, with no skip and no role question', async () => {
    await show()
    expect(screen.getByText('Save your plan')).toBeTruthy()
    expect(screen.getByTestId('save-plan-google')).toBeTruthy()
    expect(screen.getByTestId('save-plan-email-input')).toBeTruthy()
    expect(screen.getByTestId('save-plan-submit')).toBeTruthy()
    expect(screen.queryByText(/skip/i)).toBeNull()
    expect(screen.queryByText(/not now/i)).toBeNull()
    expect(screen.queryByText(/coach|trainer|role/i)).toBeNull()
    // Apple appears only once it's enabled in Clerk.
    expect(screen.queryByTestId('save-plan-apple')).toBeNull()
  })

  it('requires explicit guardian acknowledgement before email or social signup', async () => {
    await show()
    expect(
      screen.getByRole('checkbox', { checked: false, name: /parent or legal guardian/ })
    ).toBeTruthy()
    await type('save-plan-email-input', 'a@b.co')
    await press('save-plan-submit')
    fireEvent(screen.getByTestId('save-plan-email-input'), 'submitEditing')
    await press('save-plan-google')
    expect(mockSignUp.create).not.toHaveBeenCalled()
    expect(mockStartSSOFlow).not.toHaveBeenCalled()
    expect(mockCompleteIntake).not.toHaveBeenCalled()
    await press('save-plan-link-disclaimer')
    expect(screen.getByText('Youth Athletes (Ages 14–17)')).toBeTruthy()
    await press('save-plan-disclaimer-back')
    expect(screen.getByRole('checkbox', { checked: false })).toBeTruthy()
    await press('save-plan-accept')
    await press('save-plan-close')
    await press('first-run-reveal-save-plan')
    expect(screen.getByRole('checkbox', { checked: false })).toBeTruthy()
    expect(track.mock.calls).toEqual([
      ['first_run_step_viewed', { step: 'reveal', step_index: 6 }],
      ['first_run_save_sheet_opened', { has_draft: true }],
      ['first_run_save_sheet_opened', { has_draft: true }],
    ])
  })

  it('blocks every enrollment route on a device restricted by the age check', async () => {
    // Set before the sheet opens; the restriction holds only a time.
    mockRestrictionData.set('wanderfit.ageCheckRestriction.v2', String(Date.now()))
    const enabled = jest.spyOn(appleSignIn, 'isAppleSignInEnabled').mockReturnValue(true)
    try {
      await show()
      await submitEmail()
      await press('save-plan-google')
      await press('save-plan-apple')
    } finally {
      enabled.mockRestore()
    }
    expect(mockSignUp.create).not.toHaveBeenCalled()
    expect(mockStartSSOFlow).not.toHaveBeenCalled()
    expect(mockCreateUser).not.toHaveBeenCalled()
    expect(mockCompleteIntake).not.toHaveBeenCalled()
    expect(screen.getByText(ENROLLMENT_BLOCKED)).toBeTruthy()
  })

  it('blocks a suspended tab with an old checked draft even after the pause expired', async () => {
    const match = jest.spyOn(testDraft.current, 'ageCheckMatches').mockReturnValue(true)
    await show()
    match.mockReturnValue(false)
    await submitEmail()
    await press('save-plan-google')
    expect(mockSignUp.create).not.toHaveBeenCalled()
    expect(mockStartSSOFlow).not.toHaveBeenCalled()
    expect(mockCreateUser).not.toHaveBeenCalled()
    expect(mockCompleteIntake).not.toHaveBeenCalled()
    expect(screen.getByText(ENROLLMENT_BLOCKED)).toBeTruthy()
    match.mockRestore()
  })

  it('checks the email before asking for anything else', async () => {
    await show()
    await submitEmail('not-an-email')
    expect(screen.getByTestId('save-plan-email-error').props.children).toBe(
      'Enter a valid email address.'
    )
    expect(screen.queryByTestId('save-plan-code')).toBeNull()
  })

  it('email-code sign-up creates the athlete with terms acceptance, saves the program with firstLaunchAt, then clears the draft', async () => {
    await show()
    await signUpWithEmailCode()

    expect(mockSignUp.create).toHaveBeenCalledWith({ emailAddress: 'a@b.co' })
    expect(mockSignUp.prepareEmailAddressVerification).toHaveBeenCalledWith({
      strategy: 'email_code',
    })
    expect(mockSignUp.attemptEmailAddressVerification).toHaveBeenCalledWith({ code: '424242' })
    expect(mockCreateUser).toHaveBeenCalledWith({
      clerkId: 'user_1',
      email: 'a@b.co',
      name: 'Jordan',
      role: 'client',
      termsAcceptance: { termsVersion: TERMS_VERSION, ageGroup: '14-17' },
    })
    expect(mockCompleteIntake).toHaveBeenCalledWith(
      expect.objectContaining({
        sportId: 'basketball',
        yearsOfExperience: 0,
        preferredTrainingDaysPerWeek: 3,
        selectedTrainingDays: [1, 3, 5],
        weeksUntilSeason: 12,
        ageGroup: '14-17',
        firstLaunchAt: 1000,
      })
    )
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/(athlete)/program',
      params: { welcome: '1', next: NEXT },
    })
    expect(testDraft.current.current()).toBeNull()
    expect((await testDraft.reopen()).answers).toEqual({})
    expect(track.mock.calls).toEqual([
      ['first_run_step_viewed', { step: 'reveal', step_index: 6 }],
      ['first_run_save_sheet_opened', { has_draft: true }],
      [
        'first_run_completed',
        { auth_method: 'email', kept_existing_program: false, age_group: '14-17' },
      ],
    ])
    expect(track.mock.invocationCallOrder[2]).toBeLessThan(
      router.replace.mock.invocationCallOrder[0]
    )
  })

  it('saves no gender when the athlete skips it', async () => {
    await show()
    // Waits for the agreement, so a 14-17 athlete confirms permission first.
    expect(screen.getByTestId('save-plan-gender')).toBeDisabled()
    await signUpWithEmailCode()
    expect(router.replace).toHaveBeenCalled()
    expect(mockSetGender).not.toHaveBeenCalled()
  })

  it('saves a chosen gender after the plan, outside the draft and analytics', async () => {
    await show()
    await press('save-plan-accept')
    await press('save-plan-gender')
    expect(screen.getByText(GENDER_REASON)).toBeTruthy()
    await press('save-plan-gender-female')
    expect(JSON.stringify(testDraft.current.current())).not.toMatch(/gender|female/)
    await signUpWithEmailCode()
    expect(mockSetGender.mock.calls).toEqual([[{ gender: 'female', expectedClerkId: 'user_1' }]])
    expect(mockSetGender.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockCompleteIntake.mock.invocationCallOrder[0]
    )
    expect(JSON.stringify([mockCreateUser.mock.calls, mockCompleteIntake.mock.calls])).not.toMatch(
      /gender|female/
    )
    expect(JSON.stringify(track.mock.calls)).not.toMatch(/gender|female/)
  })

  it('clears a value saved earlier when the athlete picks Prefer not to say', async () => {
    await show()
    await press('save-plan-accept')
    await press('save-plan-gender')
    await press('save-plan-gender-prefer_not_to_say')
    await signUpWithEmailCode()
    expect(mockSetGender.mock.calls).toEqual([[{ gender: null, expectedClerkId: 'user_1' }]])
  })

  it('finishes the plan when the server refuses or never answers the gender save', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockSetGender.mockRejectedValueOnce(new Error('Could not find public function: female'))
    await show()
    await press('save-plan-accept')
    await press('save-plan-gender')
    await press('save-plan-gender-female')
    await signUpWithEmailCode()
    expect(router.replace).toHaveBeenCalled()
    expect(completed()).toHaveLength(1)
    expect(JSON.stringify(errors.mock.calls)).not.toMatch(/female/)
    errors.mockRestore()
  })

  it('drops the answer when the athlete switches to a different account', async () => {
    mockSignedIn = { id: 'user_1', primaryEmailAddress: { emailAddress: 'a@b.co' } }
    await show()
    await press('save-plan-accept')
    await press('save-plan-gender')
    await press('save-plan-gender-male')
    await press('save-plan-gender')
    expect(screen.getByTestId('save-plan-gender-value')).toHaveTextContent('Male')
    await press('save-plan-switch-account')
    expect(mockClerk.signOut).toHaveBeenCalled()
    // Clerk then tells the sheet that nobody is signed in.
    mockSignedIn = null
    screen.rerender(<FirstRunReveal />)
    await act(async () => {})
    expect(screen.queryByTestId('save-plan-gender-value')).toBeNull()
  })

  it('never saves the answer to an account switched in from another tab', async () => {
    mockSignedIn = { id: 'user_1', primaryEmailAddress: { emailAddress: 'a@b.co' } }
    signIn()
    await show()
    await press('save-plan-accept')
    await press('save-plan-gender')
    await press('save-plan-gender-male')
    mockSignedIn = { id: 'user_2', primaryEmailAddress: { emailAddress: 'c@d.co' } }
    mockClerk.user = { ...mockClerk.user!, id: 'user_2' }
    screen.rerender(<Finish />)
    await act(async () => {})
    // The next account gives its own age and accepts the agreement for itself.
    await act(async () => {
      await testDraft.current.save({ answers: { ageGroup: '18-35', ageCheck: 1 } })
    })
    await press('first-run-reveal-save-plan')
    await press('save-plan-accept')
    await press('save-plan-signed-in')
    expect(router.replace).toHaveBeenCalled()
    expect(mockSetGender).not.toHaveBeenCalled()
  })

  describe('when another tab changes the account during the save', () => {
    const switchAccount = () => {
      mockClerk.session = { id: 'sess_2' }
      mockClerk.user = {
        id: 'user_2',
        primaryEmailAddress: { emailAddress: 'c@d.co' },
        fullName: 'Lee',
        firstName: 'Lee',
      }
    }
    const errors = jest.spyOn(console, 'error')
    beforeEach(async () => {
      errors.mockImplementation(() => {})
      await testDraft.current.save({ answers: { ...GYM, strengthTrainingExperience: '1-2' } })
      mockSignedIn = { id: 'user_1', primaryEmailAddress: { emailAddress: 'a@b.co' } }
      signIn()
    })
    afterAll(() => errors.mockRestore())

    async function save() {
      await show()
      await press('save-plan-accept')
      await press('save-plan-gender')
      await press('save-plan-gender-male')
      await press('save-plan-signed-in')
    }
    /** Nobody is taken to a Program tab, and the answers wait for the next save. */
    async function expectKept() {
      expect(router.replace).not.toHaveBeenCalled()
      expect(completed()).toEqual([])
      expectAskedForAge()
      expect((await testDraft.reopen()).answers.sportId).toBe('basketball')
    }

    it('writes nothing when it happens during the device check', async () => {
      const check = delayAgeCheck()
      await save()
      switchAccount()
      await check.finish()
      for (const write of [mockCreateUser, mockRecordTerms, mockCompleteIntake])
        expect(write).not.toHaveBeenCalled()
      await expectKept()
    })

    it('saves no plan when it happens while the account is made', async () => {
      mockCreateUser.mockImplementationOnce(async () => {
        switchAccount()
        return 'u1'
      })
      await save()
      expect(mockCreateUser).toHaveBeenCalledWith(expect.objectContaining({ clerkId: 'user_1' }))
      expect(mockCompleteIntake).not.toHaveBeenCalled()
      await expectKept()
    })

    it('records no terms for the other account when this one already existed', async () => {
      mockCreateUser.mockImplementationOnce(async () => {
        switchAccount()
        throw new Error('User already exists')
      })
      await save()
      expect(mockRecordTerms).not.toHaveBeenCalled()
      await expectKept()
    })

    it('saves no plan when it happens while terms are accepted', async () => {
      mockAccount = { _id: 'u1' }
      mockRecordTerms.mockImplementationOnce(async () => {
        switchAccount()
        return { ok: true }
      })
      await save()
      expect(mockRecordTerms).toHaveBeenCalledTimes(1)
      expect(mockCompleteIntake).not.toHaveBeenCalled()
      await expectKept()
    })

    it('does not retry an older server as the other account', async () => {
      mockCompleteIntake.mockImplementationOnce(async () => {
        switchAccount()
        throw new Error('ArgumentValidationError: Object contains extra field `today`')
      })
      await save()
      expect(mockCompleteIntake).toHaveBeenCalledTimes(1)
      await expectKept()
    })

    // Convex holds a write while the phone is offline, and sends it as whoever
    // is signed in when it is back. The server's own rule answers it here.
    describe('while a write waits offline', () => {
      const { requireExpectedAccount } = jest.requireActual('../../convex/authHelpers')
      const saved: { by: string; what: string }[] = []
      let reconnect: () => void
      const queued =
        <T,>(what: string, result: T) =>
        async (args: unknown) => {
          await new Promise<void>((resolve) => {
            reconnect = resolve
          })
          const { expectedClerkId, clerkId } = args as Record<string, string | undefined>
          const by = mockClerk.user!.id
          requireExpectedAccount({ subject: by }, expectedClerkId ?? clerkId)
          saved.push({ by, what })
          return result
        }
      beforeEach(() => {
        saved.length = 0
      })

      it('saves no plan to the account that signs in, and keeps the draft', async () => {
        mockAccount = { _id: 'u1' }
        mockCompleteIntake.mockImplementationOnce(
          queued('plan', { keptExistingProgram: false, intakeResponseId: 'intake_1' })
        )
        await save()
        expect(mockCompleteIntake).toHaveBeenCalledTimes(1)
        switchAccount()
        await act(async () => reconnect())
        expect(saved).toEqual([])
        expect(mockCompleteIntake).toHaveBeenCalledTimes(1)
        expect(mockSetGender).not.toHaveBeenCalled()
        expect(mockSaveStrength).not.toHaveBeenCalled()
        await expectKept()
      })

      it('records no terms for the account that signs in', async () => {
        mockAccount = { _id: 'u1' }
        mockRecordTerms.mockImplementationOnce(queued('terms', { ok: true }))
        await save()
        switchAccount()
        await act(async () => reconnect())
        expect(saved).toEqual([])
        expect(mockCompleteIntake).not.toHaveBeenCalled()
        await expectKept()
      })

      it('makes no account for the one that signs in', async () => {
        mockCreateUser.mockImplementationOnce(queued('account', 'u1'))
        await save()
        switchAccount()
        await act(async () => reconnect())
        expect(saved).toEqual([])
        expect(mockRecordTerms).not.toHaveBeenCalled()
        expect(mockCompleteIntake).not.toHaveBeenCalled()
        await expectKept()
      })

      it('gives the account that signs in no gender', async () => {
        mockSetGender.mockImplementationOnce(queued('gender', null))
        await save()
        expect(mockSetGender).toHaveBeenCalledTimes(1)
        switchAccount()
        await act(async () => reconnect())
        expect(saved).toEqual([])
      })

      it('still saves for the same account', async () => {
        mockCompleteIntake.mockImplementationOnce(
          queued('plan', { keptExistingProgram: false, intakeResponseId: 'intake_1' })
        )
        await save()
        await act(async () => reconnect())
        expect(saved).toEqual([{ by: 'user_1', what: 'plan' }])
        expect(completed()).toHaveLength(1)
      })
    })

    // The session just made isn't the one in use when setActive is done.
    describe('while the new session becomes active', () => {
      beforeEach(() => {
        mockSignedIn = null
        mockClerk.user = null
        mockClerk.session = null
      })
      const expectNothing = async () => {
        for (const write of [mockCreateUser, mockRecordTerms, mockCompleteIntake])
          expect(write).not.toHaveBeenCalled()
        await expectKept()
      }

      it.each([
        ['another account', () => switchAccount()],
        [
          'nobody',
          () => {
            mockClerk.user = null
            mockClerk.session = null
          },
        ],
      ])('saves nothing after an email code when it is %s', async (_who, become) => {
        mockSetActive.mockImplementationOnce(async () => become())
        await show()
        await signUpWithEmailCode()
        expect(mockSetActive).toHaveBeenCalledTimes(1)
        await expectNothing()
      })

      it.each(['google', 'apple'])('saves nothing after %s sign-in', async (provider) => {
        mockStartSSOFlow.mockImplementationOnce(async () => ({
          createdSessionId: 'sess_g',
          setActive: async () => switchAccount(),
          signUp: { emailAddress: 'g@b.co', firstName: 'Gia', lastName: '' },
          authSessionResult: { type: 'success', url: 'wanderfit://oauth?rotating_token_nonce=n' },
        }))
        const enabled = jest.spyOn(appleSignIn, 'isAppleSignInEnabled').mockReturnValue(true)
        try {
          await show()
          await press('save-plan-accept')
          await press(`save-plan-${provider}`)
          await act(async () => {})
        } finally {
          enabled.mockRestore()
        }
        expect(mockStartSSOFlow).toHaveBeenCalledTimes(1)
        await expectNothing()
      })
    })

    it('gives the other account no answers, and keeps them, once the plan is saved', async () => {
      mockCompleteIntake.mockImplementationOnce(async () => {
        switchAccount()
        return { keptExistingProgram: false, intakeResponseId: 'intake_1' }
      })
      await save()
      expect(mockCompleteIntake).toHaveBeenCalledTimes(1)
      expect(mockSetGender).not.toHaveBeenCalled()
      expect(mockSaveStrength).not.toHaveBeenCalled()
      await expectKept()
    })
  })

  // Alice fills in the sheet, then Lee is the one signed in. The plan answers
  // stay for Lee to save; nothing about Alice may, her age included.
  describe('when someone else is signed in after the sheet was filled in', () => {
    // Lee's own users row, when Lee already has one.
    let leeRow: typeof mockAccount = null
    const errors = jest.spyOn(console, 'error')
    beforeEach(async () => {
      errors.mockImplementation(() => {})
      await testDraft.current.save({ answers: GYM })
      leeRow = null
      mockSetActive.mockImplementation(async ({ session }) => become('alice', session))
      mockClerk.signOut.mockImplementation(async () => become('nobody'))
    })
    afterEach(() => {
      mockSetActive.mockImplementation(async ({ session }) => signIn(session))
      mockClerk.signOut.mockImplementation(async () => {})
    })
    afterAll(() => errors.mockRestore())

    /** Clerk's live object and the user it renders with, together. */
    function become(who: 'alice' | 'lee' | 'nobody', session = `sess_${who}`) {
      if (who === 'nobody') {
        mockClerk.session = null
        mockClerk.user = null
        mockSignedIn = null
        return mockClerkChanged()
      }
      signIn(session)
      mockAccount = who === 'lee' ? leeRow : null
      if (who === 'lee')
        mockClerk.user = {
          id: 'user_2',
          primaryEmailAddress: { emailAddress: 'lee@b.co' },
          fullName: 'Lee Park',
          firstName: 'Lee',
        }
      // The Clerk instance collects no name for an email sign-up.
      else mockClerk.user = { ...mockClerk.user!, fullName: '', firstName: '' }
      mockSignedIn = mockClerk.user
      mockClerkChanged()
    }
    const becomes = (who: 'lee' | 'nobody') => act(async () => become(who))
    const pickFemale = async () => {
      await press('save-plan-accept')
      await press('save-plan-gender')
      await press('save-plan-gender-female')
    }
    const failOnce = () => mockCompleteIntake.mockRejectedValueOnce(new Error('offline'))
    /** Alice's own account is made and her first save fails, so all her answers wait. */
    const aliceWaits = async () => {
      failOnce()
      await pickFemale()
      await signUpWithEmailCode('a@b.co', 'Alice')
      expect(screen.getByText('Signed in as a@b.co')).toBeTruthy()
      jest.clearAllMocks()
    }
    const sso = (
      provider: string,
      who: 'alice' | 'lee',
      names = { firstName: '', lastName: '' }
    ) => {
      mockStartSSOFlow.mockImplementationOnce(async () => ({
        createdSessionId: 'sess_sso',
        setActive: async ({ session }: { session: string }) =>
          become(who, who === 'lee' && provider !== 'own' ? 'sess_lee' : session),
        signUp: { emailAddress: 'x@b.co', ...names },
        authSessionResult: { type: 'success', url: 'wanderfit://oauth?rotating_token_nonce=n' },
      }))
    }

    const routes: [string, () => Promise<void>][] = [
      [
        'the email code',
        async () => {
          mockSetActive.mockImplementationOnce(async () => become('lee'))
          await pickFemale()
          await signUpWithEmailCode('a@b.co', 'Alice')
        },
      ],
      [
        'the email code, with Lee on screen before it is done',
        async () => {
          mockSetActive.mockImplementationOnce(async () => {
            become('lee')
            await new Promise((resolve) => setTimeout(resolve, 0))
          })
          await pickFemale()
          await signUpWithEmailCode('a@b.co', 'Alice')
          await act(async () => new Promise((resolve) => setTimeout(resolve, 5)))
        },
      ],
      ...['google', 'apple'].map((provider): [string, () => Promise<void>] => [
        `${provider}, after starting with email`,
        async () => {
          sso(provider, 'lee', { firstName: 'Alice', lastName: 'Ray' })
          await pickFemale()
          await submitEmail()
          await type('save-plan-name', 'Alice')
          await press('save-plan-name-continue')
          await press('save-plan-change-email')
          await press(`save-plan-${provider}`)
        },
      ]),
      [
        'the check between two writes',
        async () => {
          await aliceWaits()
          mockCreateUser.mockImplementationOnce(async () => {
            become('lee')
            return 'u1'
          })
          await press('save-plan-signed-in')
        },
      ],
      [
        'the server refusing the write',
        async () => {
          await aliceWaits()
          mockCreateUser.mockImplementationOnce(async () => {
            become('lee')
            throw new ConvexError(ACCOUNT_MISMATCH)
          })
          await press('save-plan-signed-in')
        },
      ],
      [
        'a save that finished for Alice',
        async () => {
          await aliceWaits()
          mockCompleteIntake.mockImplementationOnce(async () => {
            become('lee')
            return { keptExistingProgram: false, intakeResponseId: 'intake_1' }
          })
          await press('save-plan-signed-in')
        },
      ],
      [
        'Use a different account',
        async () => {
          await aliceWaits()
          await press('save-plan-switch-account')
          expectAskedForAge()
          await becomes('lee')
        },
      ],
      [
        'another tab, straight from Alice',
        async () => {
          await aliceWaits()
          await becomes('lee')
        },
      ],
      [
        'another tab, before Alice has an account',
        async () => {
          await pickFemale()
          await submitEmail()
          await type('save-plan-name', 'Alice')
          await press('save-plan-name-continue')
          await becomes('lee')
        },
      ],
    ]

    /** Lee answers About as an adult; Alice is 14–17. */
    const leeGivesAge = async () => {
      expectAskedForAge()
      await act(async () => {
        await testDraft.current.save({ answers: { ageGroup: '18-35', ageCheck: 1 } })
      })
      await press('first-run-reveal-save-plan')
    }

    describe.each(routes)('through %s', (_route, takeOver) => {
      const leeTakesOver = async (row: typeof mockAccount) => {
        leeRow = row
        const enabled = jest.spyOn(appleSignIn, 'isAppleSignInEnabled').mockReturnValue(true)
        await show()
        await takeOver()
        enabled.mockRestore()
        jest.clearAllMocks()
        await leeGivesAge()
        // Nothing of Alice's is on screen, and her tick isn't Lee's.
        expect(screen.getByText('Signed in as lee@b.co')).toBeTruthy()
        expect(screen.getByTestId('save-plan-accept').props.accessibilityState.checked).toBe(false)
        expect(screen.queryByTestId('save-plan-gender-value')).toBeNull()
        expect(screen.queryByTestId('save-plan-gender-female')).toBeNull()
        await press('save-plan-signed-in')
        expect(mockCreateUser).not.toHaveBeenCalled()
        expect(mockRecordTerms).not.toHaveBeenCalled()
      }

      it('makes a new account with its own name and no gender', async () => {
        await leeTakesOver(null)
        await press('save-plan-accept')
        await press('save-plan-signed-in')
        expect(mockCreateUser.mock.calls).toEqual([
          [
            expect.objectContaining({
              clerkId: 'user_2',
              email: 'lee@b.co',
              name: 'Lee Park',
              termsAcceptance: { termsVersion: TERMS_VERSION, ageGroup: '18-35' },
            }),
          ],
        ])
        expect(mockCompleteIntake.mock.calls).toEqual([
          [
            expect.objectContaining({
              sportId: 'basketball',
              expectedClerkId: 'user_2',
              ageGroup: '18-35',
            }),
          ],
        ])
        expect(mockSetGender).not.toHaveBeenCalled()
        expect(router.replace).toHaveBeenCalled()
      })

      it('leaves an existing account its own name and gender', async () => {
        await leeTakesOver({ _id: 'u2' })
        await press('save-plan-accept')
        await press('save-plan-signed-in')
        expect(mockCreateUser).not.toHaveBeenCalled()
        expect(mockRecordTerms.mock.calls).toEqual([
          [
            {
              expectedClerkId: 'user_2',
              termsAcceptance: { termsVersion: TERMS_VERSION, ageGroup: '18-35' },
            },
          ],
        ])
        expect(mockSetGender).not.toHaveBeenCalled()
        expect(router.replace).toHaveBeenCalled()
      })
    })

    it('keeps the name, gender and agreement for a retry on the same account', async () => {
      await show()
      await aliceWaits()
      expect(screen.getByTestId('save-plan-accept').props.accessibilityState.checked).toBe(true)
      await press('save-plan-signed-in')
      expect(mockCreateUser).toHaveBeenCalledWith(
        expect.objectContaining({ clerkId: 'user_1', name: 'Alice' })
      )
      expect(mockSetGender.mock.calls).toEqual([[{ gender: 'female', expectedClerkId: 'user_1' }]])
      expect(router.replace).toHaveBeenCalled()
    })

    it('retries a Google account under its own name, not one typed for email before', async () => {
      await show()
      await press('save-plan-accept')
      await submitEmail()
      await type('save-plan-name', 'Alice')
      await press('save-plan-name-continue')
      await press('save-plan-change-email')
      sso('own', 'lee')
      failOnce()
      await press('save-plan-google')
      await press('save-plan-signed-in')
      expect(mockCreateUser.mock.calls.map(([args]) => (args as { name: string }).name)).toEqual([
        'Lee Park',
        'Lee Park',
      ])
    })

    it('starts the name and password empty for whoever signs up next', async () => {
      mockSignUp.create.mockResolvedValue({ missingFields: ['password'] })
      try {
        await show()
        await submitEmail()
        await type('save-plan-name', 'Alice')
        await type('save-plan-password', 'alice-secret')
        await press('save-plan-show-password')
        await becomes('lee')
        await leeGivesAge()
        await press('save-plan-switch-account')
        await leeGivesAge()
        await submitEmail('new@b.co')
        expect(screen.getByTestId('save-plan-name').props.defaultValue).toBe('')
        expect(screen.getByTestId('save-plan-password').props.defaultValue).toBe('')
        expect(screen.getByTestId('save-plan-password').props.secureTextEntry).toBe(true)
        await press('save-plan-create')
        expect(mockSignUp.create).toHaveBeenCalledTimes(2)
        expect(mockSignUp.create).not.toHaveBeenCalledWith(
          expect.objectContaining({ password: 'alice-secret' })
        )
      } finally {
        mockSignUp.create.mockResolvedValue({})
      }
    })
  })

  it('tells the Program tab when an existing program was kept', async () => {
    mockCompleteIntake.mockResolvedValueOnce({ keptExistingProgram: true })
    await show()
    await signUpWithEmailCode()
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/(athlete)/program',
      params: { welcome: '1', kept: '1' },
    })
    expect(completed()).toEqual([
      [
        'first_run_completed',
        { auth_method: 'email', kept_existing_program: true, age_group: '14-17' },
      ],
    ])
  })

  it('keeps the draft and says so when saving fails', async () => {
    mockCompleteIntake.mockRejectedValueOnce(new Error('offline'))
    jest.spyOn(console, 'error').mockImplementation(() => {})
    await show()
    await signUpWithEmailCode()
    expect(screen.getByTestId('save-plan-email-error').props.children).toMatch(
      /couldn't save your plan/
    )
    expect(router.replace).not.toHaveBeenCalled()
    expect(completed()).toEqual([])
    expect((await testDraft.reopen()).answers.sportId).toBe('basketball')
  })

  it('checks again when terms acceptance finishes after a pause in another tab', async () => {
    mockSignedIn = { id: 'user_1', primaryEmailAddress: { emailAddress: 'a@b.co' } }
    mockAccount = { _id: 'u1' }
    signIn()
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {})
    const match = jest.spyOn(testDraft.current, 'ageCheckMatches').mockReturnValue(true)
    let finish!: () => void
    mockRecordTerms.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ ok: true })
        })
    )
    try {
      await show()
      await press('save-plan-accept')
      await press('save-plan-signed-in')
      expect(mockRecordTerms).toHaveBeenCalledTimes(1)
      match.mockReturnValue(false)
      await act(async () => finish())
      expect(mockCompleteIntake).not.toHaveBeenCalled()
      expect(completed()).toEqual([])
      expect(router.replace).not.toHaveBeenCalled()
    } finally {
      match.mockRestore()
      errors.mockRestore()
    }
  })

  it('blocks an older server retry after a pause in another tab', async () => {
    const match = jest.spyOn(testDraft.current, 'ageCheckMatches').mockReturnValue(true)
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockCompleteIntake.mockImplementationOnce(async () => {
      match.mockReturnValue(false)
      throw new Error(
        'ArgumentValidationError: Object contains extra field `today` that is not in the validator.'
      )
    })
    try {
      await show()
      await signUpWithEmailCode()
      expect(mockCompleteIntake).toHaveBeenCalledTimes(1)
      expect(completed()).toEqual([])
    } finally {
      match.mockRestore()
      errors.mockRestore()
    }
  })

  it('counts only the successful signed-in retry and waits for Convex before completing', async () => {
    mockSignedIn = { id: 'user_1', primaryEmailAddress: { emailAddress: 'a@b.co' } }
    signIn()
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {})
    let finishSave = () => {}
    mockCompleteIntake.mockRejectedValueOnce(new Error('offline')).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishSave = () => resolve({ keptExistingProgram: false })
        })
    )
    try {
      await show()
      await press('save-plan-accept')
      await press('save-plan-signed-in')
      expect(completed()).toEqual([])
      const retry = screen.getByTestId('save-plan-signed-in')
      await act(async () => {
        fireEvent.press(retry)
        fireEvent.press(retry)
      })
      expect(mockCompleteIntake).toHaveBeenCalledTimes(2)
      expect(completed()).toEqual([])
      await act(async () => finishSave())
      expect(completed()).toEqual([
        [
          'first_run_completed',
          { auth_method: 'existing_session', kept_existing_program: false, age_group: '14-17' },
        ],
      ])
    } finally {
      errors.mockRestore()
    }
  })

  it.each([true, false])(
    'does not use later consent for a pending save (initially opted out: %s)',
    async (initialOptOut) => {
      mockSignedIn = { id: 'user_1', primaryEmailAddress: { emailAddress: 'a@b.co' } }
      signIn()
      let finishSave!: () => void
      mockCompleteIntake.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishSave = () => resolve({ keptExistingProgram: false })
          })
      )
      analytics.setOptOut(initialOptOut)
      try {
        await show()
        await press('save-plan-accept')
        await press('save-plan-signed-in')
        expect(mockCompleteIntake).toHaveBeenCalledTimes(1)
        analytics.setOptOut(true)
        analytics.setOptOut(false)
        await act(async () => finishSave())
        expect(router.replace).toHaveBeenCalledWith(
          expect.objectContaining({ pathname: '/(athlete)/program' })
        )
        expect(completed()).toEqual([])
      } finally {
        analytics.setOptOut(false)
      }
    }
  )

  // #287: no first_run_completed reached PostHog. A new session pauses capture
  // while the account loads, and the save used to read that pause as opted out.
  it('counts a new sign-up whose save finishes while capture waits for the account', async () => {
    mockSetActive.mockImplementationOnce(async () => {
      signIn()
      analytics.setCaptureReady(false)
    })
    try {
      await show()
      await signUpWithEmailCode()
      expect(router.replace).toHaveBeenCalledWith(
        expect.objectContaining({ pathname: '/(athlete)/program' })
      )
      expect(completed()).toEqual([])
      await act(async () => analytics.setCaptureReady(true))
      expect(completed()).toEqual([
        [
          'first_run_completed',
          { auth_method: 'email', kept_existing_program: false, age_group: '14-17' },
        ],
      ])
    } finally {
      analytics.setCaptureReady(true)
    }
  })

  it('does not count a new sign-up whose account loads opted out', async () => {
    mockSetActive.mockImplementationOnce(async () => {
      signIn()
      analytics.setCaptureReady(false)
    })
    try {
      await show()
      await signUpWithEmailCode()
      await act(async () => {
        analytics.setOptOut(true)
        analytics.setCaptureReady(true)
      })
      analytics.setOptOut(false)
      expect(completed()).toEqual([])
    } finally {
      analytics.setOptOut(false)
      analytics.setCaptureReady(true)
    }
  })

  it('counts a saved plan once even when navigation fails and the athlete retries', async () => {
    mockSignedIn = { id: 'user_1', primaryEmailAddress: { emailAddress: 'a@b.co' } }
    signIn()
    router.replace.mockImplementationOnce(() => {
      throw new Error('navigation failed')
    })
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await show()
      await press('save-plan-accept')
      await press('save-plan-signed-in')
      expect(completed()).toHaveLength(1)
      mockCompleteIntake.mockResolvedValueOnce({ keptExistingProgram: true })
      await press('save-plan-signed-in')
      expect(router.replace).toHaveBeenCalledTimes(2)
      expect(completed()).toEqual([
        [
          'first_run_completed',
          { auth_method: 'existing_session', kept_existing_program: false, age_group: '14-17' },
        ],
      ])
    } finally {
      errors.mockRestore()
    }
  })

  it('does not retry when the save fails offline', async () => {
    mockCompleteIntake.mockRejectedValueOnce(new Error('offline'))
    jest.spyOn(console, 'error').mockImplementation(() => {})
    await show()
    await signUpWithEmailCode()
    expect(mockCompleteIntake).toHaveBeenCalledTimes(1)
  })

  it('saves again without the day fields when an older server rejects them', async () => {
    mockCompleteIntake.mockRejectedValueOnce(
      new Error(
        'Server Error\nArgumentValidationError: Object contains extra field `today` that is not in the validator.'
      )
    )
    await show()
    await signUpWithEmailCode()
    expect(mockCompleteIntake).toHaveBeenCalledTimes(2)
    expect(completed()).toHaveLength(1)
    expect(mockCompleteIntake.mock.calls[0][0]).toEqual(
      expect.objectContaining({ today: expect.any(String) })
    )
    const retry = mockCompleteIntake.mock.calls[1][0] as Record<string, unknown>
    expect([retry.today, retry.timezoneOffsetMinutes, retry.firstLaunchAt]).toEqual([
      undefined,
      undefined,
      expect.any(Number),
    ])
    // Only the day fields go: both tries name the account.
    for (const [args] of mockCompleteIntake.mock.calls)
      expect(args).toEqual(expect.objectContaining({ expectedClerkId: 'user_1' }))
    expect(router.replace).toHaveBeenCalled()
  })

  it.each([
    ['the terms', mockRecordTerms, 1, 0],
    ['the plan', mockCompleteIntake, 1, 1],
  ])(
    'never saves without the account when an older server refuses it with %s',
    async (_what, write, terms, plans) => {
      mockAccount = { _id: 'u1' }
      write.mockRejectedValueOnce(
        new Error(
          'ArgumentValidationError: Object contains extra field `expectedClerkId` that is not in the validator. Object: {today: "2026-12-21"}'
        )
      )
      const errors = jest.spyOn(console, 'error').mockImplementation(() => {})
      try {
        await show()
        await signUpWithEmailCode()
        expect(mockRecordTerms).toHaveBeenCalledTimes(terms)
        expect(mockCompleteIntake).toHaveBeenCalledTimes(plans)
        expect(completed()).toEqual([])
        expect(router.replace).not.toHaveBeenCalled()
        expect((await testDraft.reopen()).answers.sportId).toBe('basketball')
      } finally {
        errors.mockRestore()
      }
    }
  )

  it('keeps the draft when an older server kept a plan without completing intake', async () => {
    mockCompleteIntake
      .mockRejectedValueOnce(
        new Error('ArgumentValidationError: Object contains extra field `today`')
      )
      .mockResolvedValueOnce({ keptExistingProgram: true })
    jest.spyOn(console, 'error').mockImplementation(() => {})
    await show()
    await signUpWithEmailCode()
    expect(router.replace).not.toHaveBeenCalled()
    expect(completed()).toEqual([])
    expect((await testDraft.reopen()).answers.sportId).toBe('basketball')
  })

  it('names the missing starting workout instead of blaming the connection', async () => {
    const { ConvexError } = jest.requireActual('convex/values')
    const { NO_STARTING_WORKOUT_MESSAGE } = jest.requireActual('../../convex/programShape')
    mockCompleteIntake.mockRejectedValueOnce(new ConvexError(NO_STARTING_WORKOUT_MESSAGE))
    jest.spyOn(console, 'error').mockImplementation(() => {})
    await show()
    await signUpWithEmailCode()
    expect(screen.getByTestId('save-plan-email-error').props.children).toBe(
      NO_STARTING_WORKOUT_MESSAGE
    )
    expect(router.replace).not.toHaveBeenCalled()
    expect(completed()).toEqual([])
  })

  it('falls back to name and password when Clerk reports password as a missing field', async () => {
    mockSignUp.create.mockResolvedValueOnce({ missingFields: ['password'] })
    await show()
    await submitEmail()
    expect(screen.getByText('Create your account for a@b.co.')).toBeTruthy()
    expect(screen.getByTestId('save-plan-name').props.accessibilityLabel).toBe('First name')
    expect(screen.getByTestId('save-plan-password').props.accessibilityLabel).toBe('Password')
    for (const id of ['save-plan-name', 'save-plan-password']) {
      expect(screen.getByTestId(id).props.nativeID).toBe(id)
    }
    expect(screen.getByTestId('save-plan-password').props.secureTextEntry).toBe(true)
    await press('save-plan-show-password')
    expect(screen.getByTestId('save-plan-password').props.secureTextEntry).toBe(false)
    await press('save-plan-create')
    expect(screen.getByText('Enter your first name.')).toBeTruthy()
    expect(screen.getByText('Choose a password of at least 8 characters.')).toBeTruthy()
  })

  it('saves to the signed-in account, or lets the athlete switch', async () => {
    mockSignedIn = { id: 'user_1', primaryEmailAddress: { emailAddress: 'wrong@b.co' } }
    signIn()
    await show()
    expect(screen.getByText('Signed in as wrong@b.co')).toBeTruthy()
    expect(screen.queryByTestId('save-plan-google')).toBeNull()
    await press('save-plan-switch-account')
    expect(mockClerk.signOut).toHaveBeenCalled()
    expect(mockCompleteIntake).not.toHaveBeenCalled()
    await press('save-plan-signed-in')
    expect(mockCompleteIntake).not.toHaveBeenCalled()
    await press('save-plan-accept')
    await press('save-plan-signed-in')
    expect(mockCompleteIntake).toHaveBeenCalled()
  })

  it('asks for a first name before the passwordless code, and will not send the code without one', async () => {
    await show()
    await submitEmail()
    expect(screen.getByText('What should we call you?')).toBeTruthy()
    expect(mockSignUp.prepareEmailAddressVerification).not.toHaveBeenCalled()
    await press('save-plan-name-continue')
    expect(screen.getByText('Enter your first name.')).toBeTruthy()
    expect(mockSignUp.prepareEmailAddressVerification).not.toHaveBeenCalled()
  })

  it('goes back to fix a mistyped email before the code is sent', async () => {
    await show()
    await submitEmail('a@b.cm')
    expect(screen.getByTestId('save-plan-name')).toBeTruthy()
    expect(screen.queryByText('Check your email')).toBeNull()
    await press('save-plan-change-email')
    await submitEmail('a@b.co')
    expect(mockSignUp.create).toHaveBeenLastCalledWith({ emailAddress: 'a@b.co' })
  })

  it('submits a six-digit code once even if Verify is pressed during the age check', async () => {
    await show()
    await submitEmail()
    await type('save-plan-name', 'Jordan')
    await press('save-plan-name-continue')
    const check = delayAgeCheck()
    await type('save-plan-code', '424242')
    await press('save-plan-verify')
    expect(check.status).toHaveBeenCalledTimes(1)
    await press('save-plan-resend')
    expect(mockSignUp.attemptEmailAddressVerification).not.toHaveBeenCalled()
    expect(mockSignUp.prepareEmailAddressVerification).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('save-plan-change-email')).toBeNull()
    await check.finish()
    expect(mockSignUp.attemptEmailAddressVerification).toHaveBeenCalledTimes(1)
    expect(mockCompleteIntake).toHaveBeenCalledTimes(1)
  })

  it('locks email and social submissions together before re-render, then unlocks after a block', async () => {
    await show()
    await press('save-plan-accept')
    await type('save-plan-email-input', 'a@b.co')
    const check = delayAgeCheck()
    const submit = screen.getByTestId('save-plan-submit')
    const google = screen.getByTestId('save-plan-google')
    await act(async () => {
      fireEvent.press(submit)
      fireEvent.press(submit)
      fireEvent.press(google)
    })
    expect(check.status).toHaveBeenCalledTimes(1)
    await check.finish(true)
    expect(mockSignUp.create).not.toHaveBeenCalled()
    expect(mockStartSSOFlow).not.toHaveBeenCalled()
    await press('save-plan-submit')
    expect(mockSignUp.create).toHaveBeenCalledTimes(1)
  })

  it('allows retry after an unavailable device check without starting signup', async () => {
    await show()
    jest.spyOn(mockRestriction, 'status').mockRejectedValueOnce(new Error('check unavailable'))
    await submitEmail()
    expect(mockSignUp.create).not.toHaveBeenCalled()
    expect(screen.getByText(ENROLLMENT_BLOCKED)).toBeTruthy()
    await press('save-plan-submit')
    expect(mockSignUp.create).toHaveBeenCalledTimes(1)
  })

  it('starts only one password signup while awaiting the device check', async () => {
    mockSignUp.create.mockResolvedValueOnce({ missingFields: ['password'] })
    await show()
    await submitEmail()
    await type('save-plan-name', 'Jordan')
    await type('save-plan-password', 'example-password')
    const check = delayAgeCheck()
    const create = screen.getByTestId('save-plan-create')
    await act(async () => {
      fireEvent.press(create)
      fireEvent.press(create)
    })
    expect(check.status).toHaveBeenCalledTimes(1)
    await check.finish()
    expect(mockSignUp.create).toHaveBeenCalledTimes(2)
    expect(mockSignUp.prepareEmailAddressVerification).toHaveBeenCalledTimes(1)
  })

  it('hides Change email while the code is being checked', async () => {
    let finishVerify = () => {}
    mockSignUp.attemptEmailAddressVerification.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishVerify = () =>
            resolve({ status: 'complete', createdSessionId: 'sess_1', createdUserId: 'user_1' })
        })
    )
    await show()
    await submitEmail()
    await type('save-plan-name', 'Jordan')
    await press('save-plan-name-continue')
    await type('save-plan-code', '424242')
    expect(screen.queryByTestId('save-plan-change-email')).toBeNull()
    await act(async () => finishVerify())
  })

  it('offers sign-in when the email already has an account', async () => {
    mockSignUp.create.mockRejectedValueOnce({ errors: [{ code: 'form_identifier_exists' }] })
    await show()
    await submitEmail()
    await press('save-plan-sign-in')
    expect(router.push).toHaveBeenCalledWith('/(auth)/sign-in')
  })

  it.each(['google', 'apple'])('saves straight after %s sign-in', async (provider) => {
    mockStartSSOFlow.mockImplementationOnce(async () => ({
      createdSessionId: 'sess_g',
      setActive: async ({ session }: { session: string }) => signIn(session),
      signUp: { emailAddress: 'g@b.co', firstName: 'Gia', lastName: '' },
      authSessionResult: { type: 'success', url: 'wanderfit://oauth?rotating_token_nonce=n' },
    }))
    const enabled = jest.spyOn(appleSignIn, 'isAppleSignInEnabled').mockReturnValue(true)
    try {
      await show()
      await press('save-plan-accept')
      await press(`save-plan-${provider}`)
      await act(async () => {})
    } finally {
      enabled.mockRestore()
    }
    expect(jest.requireMock('expo-auth-session').makeRedirectUri).toHaveBeenCalledWith({
      scheme: 'wanderfit',
      path: 'oauth',
    })
    expect(mockStartSSOFlow).toHaveBeenCalledWith(
      expect.objectContaining({ strategy: `oauth_${provider}` })
    )
    expect(completed()).toEqual([
      [
        'first_run_completed',
        { auth_method: provider, kept_existing_program: false, age_group: '14-17' },
      ],
    ])
    expect(mockCompleteIntake).toHaveBeenCalled()
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/(athlete)/program',
      params: { welcome: '1', next: NEXT },
    })
  })

  // Clerk's startSSOFlow returns its signUp resource even when the browser
  // sheet closed without a redirect, with createdSessionId null.
  it.each([
    ['google', 'cancel'],
    ['google', 'dismiss'],
    ['apple', 'cancel'],
    ['apple', 'dismiss'],
  ])('goes no further when the %s sheet ends in %s', async (provider, type) => {
    const ssoSetActive = jest.fn()
    mockStartSSOFlow.mockImplementationOnce(async () => ({
      createdSessionId: null,
      setActive: ssoSetActive,
      signIn: {},
      signUp: mockSignUp,
      authSessionResult: { type },
    }))
    const enabled = jest.spyOn(appleSignIn, 'isAppleSignInEnabled').mockReturnValue(true)
    try {
      await show()
      await press('save-plan-accept')
      await press(`save-plan-${provider}`)
      await act(async () => {})
    } finally {
      enabled.mockRestore()
    }
    expect(mockStartSSOFlow).toHaveBeenCalledTimes(1)
    expect(mockSignUp.create).not.toHaveBeenCalled()
    expect(ssoSetActive).not.toHaveBeenCalled()
    expect(mockCreateUser).not.toHaveBeenCalled()
    expect(mockCompleteIntake).not.toHaveBeenCalled()
    expect(completed()).toEqual([])
    expect(screen.queryByText(/sign-in didn't finish/)).toBeNull()
  })

  it('shows why, and makes no second sign-up, when Google returns without a session', async () => {
    const ssoSetActive = jest.fn()
    mockStartSSOFlow.mockImplementationOnce(async () => ({
      createdSessionId: null,
      setActive: ssoSetActive,
      signIn: {},
      signUp: mockSignUp,
      authSessionResult: { type: 'success', url: 'wanderfit://oauth?rotating_token_nonce=n' },
    }))
    await show()
    await press('save-plan-accept')
    await press('save-plan-google')
    await act(async () => {})
    expect(mockSignUp.create).not.toHaveBeenCalled()
    expect(ssoSetActive).not.toHaveBeenCalled()
    expect(mockCompleteIntake).not.toHaveBeenCalled()
    expect(
      screen.getByText("Google sign-in didn't finish. Try again, or continue with email.")
    ).toBeTruthy()
  })
})
