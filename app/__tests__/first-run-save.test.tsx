import React from 'react'
import { Alert } from 'react-native'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { ConvexError } from 'convex/values'
import { testDraft, Wrapper as wrapper } from '../../jest/firstRunTestUtils'
import { resetRouter, router } from '../../jest/firstRunRouteMocks'
import { checkMonth, dayLabel, firstTrainingDate, seasonStartForWeeks } from '../../lib/firstRun'
import { clearFirstRunGender, getFirstRunGender, setFirstRunGender } from '../../lib/firstRunGender'
import type { GenderAnswer } from '../../lib/gender'
import { TERMS_VERSION } from '../../lib/legal'
import { SIGN_OUT_FAILED, SIGN_OUT_FAILED_TITLE } from '../../lib/saveMessages'
import { analytics } from '../../lib/analytics'
import { ACCOUNT_MISMATCH } from '../../lib/accountMismatch'
import * as appleSignIn from '../../lib/appleSignIn'
import { SystemSheet } from '../../components/system'
import { OfflineLineContext } from '../../hooks/useOffline'
import {
  ENROLLMENT_BLOCKED,
  SAVE_PLAN_FAILED,
  SAVE_PLAN_OFFLINE,
} from '../../hooks/useSavePlanSheet'

jest.mock('../../lib/firstRunStorage', () => ({
  get firstRunDraft() {
    return jest.requireActual('../../jest/firstRunTestUtils').testDraft.current
  },
}))

// Whole sign-ups, some through two people.
jest.setTimeout(20000)

// Null is what Clerk answers on a phone with no connection.
const mockGetToken = jest.fn(async (): Promise<string | null> => 'token')
// Clerk: a sign-up that verifies, and a session whose user appears on setActive.
const mockClerk: {
  user: null | {
    id: string
    primaryEmailAddress: { emailAddress: string }
    fullName: string
    firstName: string
  }
  session: null | { id: string; getToken: () => Promise<string | null> }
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
  mockClerk.session = { id: session, getToken: mockGetToken }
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
  useQueries: () => ({}),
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

/** The answer from the About step, which the sheet never asks for again. */
const answerGender = (gender: GenderAnswer) => act(async () => setFirstRunGender(gender))

// Hold the first device read so a second press arrives before Clerk is called.
function delayAgeCheck() {
  let release!: (value: { restricted: boolean }) => void
  const pending = new Promise<{ restricted: boolean }>((resolve) => {
    release = resolve
  })
  const status = jest.spyOn(mockRestriction, 'status').mockReturnValueOnce(pending)
  return { status, finish: (restricted = false) => act(async () => release({ restricted })) }
}

/** Whoever is here now answers from the opening screen, and opens the sheet. */
async function startOver(account: string | null) {
  const theirs = { ...answers, ...GYM, ageCheckedMonth: undefined, ageGroup: '18-35' as const }
  await act(async () => {
    await testDraft.current.save({ lastStep: 'promise' }, account)
    await testDraft.current.save({ answers: theirs, lastStep: 'reveal' }, account)
  })
  await press('first-run-reveal-save-plan')
}

/** The reveal, with Save my plan pressed. */
async function show() {
  render(<FirstRunReveal />, { wrapper })
  await act(async () => {})
  await press('first-run-reveal-save-plan')
}

/** On to the email step, unless it is open already. */
async function chooseEmail() {
  if (screen.queryByTestId('save-plan-email-input')) return
  if (!screen.getByTestId('save-plan-accept').props.accessibilityState.checked)
    await press('save-plan-accept')
  await press('save-plan-email')
}

async function submitEmail(email = 'a@b.co') {
  await chooseEmail()
  await type('save-plan-email-input', email)
  await press('save-plan-submit')
}

/** An email sign-up as far as the code step. */
async function sendCode(email = 'a@b.co') {
  await submitEmail(email)
  await type('save-plan-name', 'Jordan')
  await press('save-plan-name-continue')
}

/** Dragged down or Escape, which work on every step. */
const dismissSheet = () =>
  act(async () =>
    screen
      .UNSAFE_getAllByType(SystemSheet)
      .find((sheet) => sheet.props.testID === 'save-plan')!
      .props.onOpenChange(false)
  )

async function signUpWithEmailCode(email = 'a@b.co', name = 'Jordan') {
  await submitEmail(email)
  await type('save-plan-name', name)
  await press('save-plan-name-continue')
  await type('save-plan-code', '424242')
  await act(async () => {})
}

beforeEach(async () => {
  jest.clearAllMocks()
  clearFirstRunGender()
  resetRouter()
  mockClerk.user = null
  mockClerk.session = null
  mockSignedIn = null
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
    expect(screen.getByTestId('save-plan-email')).toBeTruthy()
    expect(screen.queryByTestId('save-plan-email-input')).toBeNull()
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
    await press('save-plan-email')
    expect(screen.queryByTestId('save-plan-email-input')).toBeNull()
    await press('save-plan-google')
    expect(screen.getByText('Check this box to continue')).toBeTruthy()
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
      await press('save-plan-back')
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
    await press('save-plan-back')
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
    // The About step asked already.
    expect(screen.queryByTestId('save-plan-gender')).toBeNull()
    await signUpWithEmailCode()
    expect(router.replace).toHaveBeenCalled()
    expect(mockSetGender).not.toHaveBeenCalled()
  })

  it('saves a chosen gender after the plan, outside the draft and analytics', async () => {
    await show()
    await press('save-plan-accept')
    await answerGender('female')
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
    expect(getFirstRunGender()).toBeUndefined()
  })

  it('clears a value saved earlier when the athlete picks Prefer not to say', async () => {
    await show()
    await press('save-plan-accept')
    await answerGender('prefer_not_to_say')
    await signUpWithEmailCode()
    expect(mockSetGender.mock.calls).toEqual([[{ gender: null, expectedClerkId: 'user_1' }]])
  })

  it('finishes the plan when the server refuses or never answers the gender save', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockSetGender.mockRejectedValueOnce(new Error('Could not find public function: female'))
    await show()
    await press('save-plan-accept')
    await answerGender('female')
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
    await answerGender('male')
    await press('save-plan-switch-account')
    expect(mockClerk.signOut).toHaveBeenCalled()
    // Clerk then tells the sheet that nobody is signed in.
    mockSignedIn = null
    screen.rerender(<FirstRunReveal />)
    await act(async () => {})
    expect(getFirstRunGender()).toBeUndefined()
  })

  it('never saves the answer to an account switched in from another tab', async () => {
    mockSignedIn = { id: 'user_1', primaryEmailAddress: { emailAddress: 'a@b.co' } }
    signIn()
    await show()
    await press('save-plan-accept')
    await answerGender('male')
    mockSignedIn = { id: 'user_2', primaryEmailAddress: { emailAddress: 'c@d.co' } }
    mockClerk.user = { ...mockClerk.user!, id: 'user_2' }
    screen.rerender(<FirstRunReveal />)
    await act(async () => {})
    // The next account answers and accepts the agreement for itself.
    await startOver('user_2')
    await press('save-plan-accept')
    await press('save-plan-signed-in')
    expect(router.replace).toHaveBeenCalled()
    expect(mockSetGender).not.toHaveBeenCalled()
  })

  describe('when another tab changes the account during the save', () => {
    const switchAccount = () => {
      mockClerk.session = { id: 'sess_2', getToken: mockGetToken }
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
      await answerGender('male')
      await press('save-plan-signed-in')
    }
    /** Nobody is taken to a Program tab, and the answers wait for the next save. */
    async function expectKept() {
      expect(router.replace).not.toHaveBeenCalled()
      expect(completed()).toEqual([])
      expect(screen.getByText(SAVE_PLAN_FAILED)).toBeTruthy()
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

      it('saves nothing after Google sign-in', async () => {
        mockStartSSOFlow.mockImplementationOnce(async () => ({
          createdSessionId: 'sess_g',
          setActive: async () => switchAccount(),
          signUp: { emailAddress: 'g@b.co', firstName: 'Gia', lastName: '' },
          authSessionResult: { type: 'success', url: 'wanderfit://oauth?rotating_token_nonce=n' },
        }))
        await show()
        await press('save-plan-accept')
        await press('save-plan-google')
        await act(async () => {})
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

  // Alice fills in the sheet, then Lee is the one signed in. Nothing Alice
  // typed, picked or ticked there may stay for Lee.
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
      await answerGender('female')
    }
    const failOnce = () => mockCompleteIntake.mockRejectedValueOnce(new Error('offline'))
    /** Alice's own account is made and her first save fails, so all her answers wait. */
    const aliceWaits = async () => {
      failOnce()
      await pickFemale()
      await signUpWithEmailCode('a@b.co', 'Alice')
      expect(screen.getByTestId('save-plan-signed-in-as').props.children).toBe('a@b.co')
      jest.clearAllMocks()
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
        'Google, after starting with email',
        async () => {
          mockStartSSOFlow.mockImplementationOnce(async () => ({
            createdSessionId: 'sess_sso',
            setActive: async () => become('lee'),
            signUp: { emailAddress: 'x@b.co', firstName: 'Alice', lastName: 'Ray' },
            authSessionResult: { type: 'success', url: 'wanderfit://oauth?rotating_token_nonce=n' },
          }))
          await pickFemale()
          await submitEmail()
          await type('save-plan-name', 'Alice')
          await press('save-plan-name-continue')
          await press('save-plan-change-email')
          await press('save-plan-back')
          await press('save-plan-google')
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

    const leeTakesOver = async (takeOver: () => Promise<void>, row: typeof mockAccount) => {
      leeRow = row
      await show()
      await takeOver()
      jest.clearAllMocks()
      // Answers Alice signed in with are gone from the page, sheet and all.
      if (testDraft.current.current()?.account === 'user_1')
        expect(screen.queryByTestId('first-run-reveal-save-plan')).toBeNull()
      await startOver('user_2')
      // Nothing of Alice's is on screen, and her tick isn't Lee's.
      expect(screen.getByTestId('save-plan-signed-in-as').props.children).toBe('lee@b.co')
      expect(screen.getByTestId('save-plan-accept').props.accessibilityState.checked).toBe(false)
      expect(getFirstRunGender()).toBeUndefined()
      await press('save-plan-signed-in')
      expect(mockCreateUser).not.toHaveBeenCalled()
      expect(mockRecordTerms).not.toHaveBeenCalled()
    }

    it.each(routes)(
      'makes a new account with its own name and no gender, through %s',
      async (_route, takeOver) => {
        await leeTakesOver(takeOver, null)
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
      }
    )

    it('leaves an existing account its own name and gender', async () => {
      await leeTakesOver(routes[0][1], { _id: 'u2' })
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

    it('starts the name and password empty for whoever signs up next', async () => {
      mockSignUp.create.mockResolvedValue({ missingFields: ['password'] })
      try {
        await show()
        await submitEmail()
        await type('save-plan-name', 'Alice')
        await type('save-plan-password', 'alice-secret')
        await press('save-plan-show-password')
        await becomes('lee')
        await press('save-plan-switch-account')
        await startOver(null)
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
    expect(screen.getByTestId('save-plan-error').props.children).toMatch(/couldn't save your plan/)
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

  it('sends the date the athlete picked', async () => {
    await show()
    await signUpWithEmailCode()
    expect(mockCompleteIntake.mock.calls[0][0]).toEqual(
      expect.objectContaining({ targetDate: answers.seasonStart, weeksUntilSeason: 12 })
    )
  })

  it('leaves the date out for No date yet', async () => {
    testDraft.reset()
    await testDraft.seed({ answers: { ...answers, seasonStart: null }, lastStep: 'reveal' })
    await show()
    await signUpWithEmailCode()
    expect(mockCompleteIntake).toHaveBeenCalledTimes(1)
    const sent = mockCompleteIntake.mock.calls[0][0] as Record<string, unknown>
    expect(sent.targetDate).toBeUndefined()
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
    expect([
      retry.today,
      retry.timezoneOffsetMinutes,
      retry.targetDate,
      retry.firstLaunchAt,
    ]).toEqual([undefined, undefined, undefined, expect.any(Number)])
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
    expect(screen.getByTestId('save-plan-error').props.children).toBe(NO_STARTING_WORKOUT_MESSAGE)
    expect(router.replace).not.toHaveBeenCalled()
    expect(completed()).toEqual([])
  })

  it('falls back to name and password when Clerk reports password as a missing field', async () => {
    mockSignUp.create.mockResolvedValueOnce({ missingFields: ['password'] })
    await show()
    await submitEmail()
    expect(screen.getByText('Create your account')).toBeTruthy()
    expect(screen.getByText('For a@b.co')).toBeTruthy()
    expect(screen.getByTestId('save-plan-name').props.accessibilityLabel).toBe('First name')
    expect(screen.getByTestId('save-plan-password').props.accessibilityLabel).toMatch(/^Password/)
    for (const id of ['save-plan-name', 'save-plan-password']) {
      expect(screen.getByTestId(id).props.nativeID).toBe(id)
    }
    expect(screen.getByTestId('save-plan-password').props.secureTextEntry).toBe(true)
    await press('save-plan-show-password')
    expect(screen.getByTestId('save-plan-password').props.secureTextEntry).toBe(false)
    await press('save-plan-create')
    expect(screen.getByText('Enter your first name.')).toBeTruthy()
    expect(screen.getByText('Use at least 8 characters.')).toBeTruthy()
  })

  it('says so when there is no connection to switch accounts with, and stays signed in', async () => {
    mockSignedIn = { id: 'user_1', primaryEmailAddress: { emailAddress: 'wrong@b.co' } }
    signIn()
    mockGetToken.mockResolvedValueOnce(null)
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    try {
      await show()
      await press('save-plan-switch-account')
      expect(mockClerk.signOut).not.toHaveBeenCalled()
      expect(alert).toHaveBeenCalledWith(SIGN_OUT_FAILED_TITLE, SIGN_OUT_FAILED)
      // The button works again once the connection is back
      await press('save-plan-switch-account')
      expect(mockClerk.signOut).toHaveBeenCalledTimes(1)
    } finally {
      alert.mockRestore()
    }
  })

  it('saves to the signed-in account, or lets the athlete switch', async () => {
    mockSignedIn = { id: 'user_1', primaryEmailAddress: { emailAddress: 'wrong@b.co' } }
    signIn()
    await show()
    expect(screen.getByTestId('save-plan-signed-in-as').props.children).toBe('wrong@b.co')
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
    await press('save-plan-back')
    expect(screen.getByTestId('save-plan-email-input').props.value).toBe('a@b.cm')
    await submitEmail('a@b.co')
    expect(mockSignUp.create).toHaveBeenLastCalledWith({ emailAddress: 'a@b.co' })
    // One more Back is the first step, still agreed to.
    await press('save-plan-back')
    await press('save-plan-back')
    expect(screen.getByTestId('save-plan-accept').props.accessibilityState.checked).toBe(true)
  })

  it('starts from an unchecked box when it is closed halfway and opened again', async () => {
    await show()
    await submitEmail()
    expect(screen.getByTestId('save-plan-name')).toBeTruthy()
    // The header offers Back here, not Close.
    await dismissSheet()
    await press('first-run-reveal-save-plan')
    expect(screen.getByTestId('save-plan-accept').props.accessibilityState.checked).toBe(false)
    await press('save-plan-email')
    expect(screen.queryByTestId('save-plan-email-input')).toBeNull()
  })

  it.each(['18-35', '14-17'] as const)(
    'asks a %s athlete again before a second address, once the sheet has been closed',
    async (ageGroup) => {
      await testDraft.current.save({ answers: { ageGroup } })
      await show()
      await sendCode('first@b.co')
      // Still checked, so another address can go straight in.
      await press('save-plan-change-email')
      expect(screen.getByTestId('save-plan-email-input').props.value).toBe('first@b.co')
      await sendCode('first@b.co')
      await press('save-plan-close')
      await press('first-run-reveal-save-plan')
      // The code that went out still works.
      expect(screen.getByTestId('save-plan-code')).toBeTruthy()
      mockSignUp.create.mockClear()
      await press('save-plan-change-email')
      expect(screen.queryByTestId('save-plan-email-input')).toBeNull()
      expect(
        screen.getByRole('checkbox', {
          checked: false,
          name: ageGroup === '14-17' ? /parent or legal guardian/ : /^I agree to the/,
        })
      ).toBeTruthy()
      await press('save-plan-email')
      expect(screen.getByText('Check this box to continue')).toBeTruthy()
      expect(mockSignUp.create).not.toHaveBeenCalled()
      await submitEmail('second@b.co')
      expect(mockSignUp.create.mock.calls).toEqual([[{ emailAddress: 'second@b.co' }]])
    }
  )

  it.each(['email', 'google', 'account'])(
    'starts no %s sign-up when the sheet closes, and unchecks the box, during the device check',
    async (way) => {
      await show()
      if (way === 'account') {
        mockSignUp.create.mockResolvedValueOnce({ missingFields: ['password'] })
        await submitEmail()
        await type('save-plan-name', 'Jordan')
        await type('save-plan-password', 'example-password')
        mockSignUp.create.mockClear()
      } else {
        await press('save-plan-accept')
        if (way === 'email') {
          await press('save-plan-email')
          await type('save-plan-email-input', 'a@b.co')
        }
      }
      const check = delayAgeCheck()
      await press(
        { email: 'save-plan-submit', google: 'save-plan-google', account: 'save-plan-create' }[way]!
      )
      await dismissSheet()
      // Open again before the check ends: from the box, not the step that was waiting.
      await press('first-run-reveal-save-plan')
      expect(screen.getByRole('checkbox', { checked: false })).toBeTruthy()
      await check.finish()
      expect(check.status).toHaveBeenCalled()
      expect(mockSignUp.create).not.toHaveBeenCalled()
      expect(mockStartSSOFlow).not.toHaveBeenCalled()
      expect(screen.getByRole('checkbox', { checked: false })).toBeTruthy()
    }
  )

  it.each([
    ['Google', 'the address is sent'],
    ['Google', 'the device is checked'],
    ['Apple', 'the address is sent'],
    ['Apple', 'the device is checked'],
  ])(
    'stays on the first step for %s after the sheet was closed and opened while %s',
    async (way, wait) => {
      const apple = jest.spyOn(appleSignIn, 'isAppleSignInEnabled').mockReturnValue(true)
      try {
        await show()
        await chooseEmail()
        await type('save-plan-email-input', 'a@b.co')
        let finish: () => Promise<void>
        if (wait === 'the device is checked') finish = delayAgeCheck().finish
        else {
          let created = () => {}
          mockSignUp.create.mockImplementationOnce(
            () => new Promise((resolve) => (created = () => resolve({})))
          )
          finish = () => act(async () => created())
        }
        await press('save-plan-submit')
        await dismissSheet()
        await press('first-run-reveal-save-plan')
        await finish()
        await press('save-plan-accept')
        // Cancelled in the browser, after a look at what is behind it.
        let cancel = () => {}
        mockStartSSOFlow.mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              cancel = () =>
                resolve({ createdSessionId: null, authSessionResult: { type: 'cancel' } })
            })
        )
        const firstStep = () => {
          expect(screen.getByRole('checkbox', { checked: true })).toBeTruthy()
          expect(screen.queryByTestId('save-plan-name')).toBeNull()
          expect(screen.queryByTestId('save-plan-email-input')).toBeNull()
        }
        await press(`save-plan-${way.toLowerCase()}`)
        expect(mockStartSSOFlow).toHaveBeenCalledTimes(1)
        firstStep()
        await act(async () => cancel())
        firstStep()
      } finally {
        apple.mockRestore()
      }
    }
  )

  it('sends no code when Send code is tapped as the sheet closes', async () => {
    await show()
    await submitEmail()
    await type('save-plan-name', 'Jordan')
    const send = screen.getByTestId('save-plan-name-continue')
    const sheet = screen
      .UNSAFE_getAllByType(SystemSheet)
      .find(({ props }) => props.testID === 'save-plan')!
    // Both land before the sheet has rendered closed.
    await act(async () => {
      sheet.props.onOpenChange(false)
      fireEvent.press(send)
    })
    expect(mockSignUp.prepareEmailAddressVerification).not.toHaveBeenCalled()
  })

  it('asks again when the age changes and then changes back', async () => {
    await show()
    await submitEmail()
    for (const ageGroup of ['18-35', '14-17'] as const)
      await act(async () => {
        await testDraft.current.save({ answers: { ageGroup } })
      })
    expect(screen.queryByTestId('save-plan-name')).toBeNull()
    expect(screen.getByRole('checkbox', { checked: false })).toBeTruthy()
  })

  // An adult's agreement has no parent's permission in it, so it can't make a 14–17 account.
  it.each(['name', 'code'])('asks again when the age changes at the %s step', async (step) => {
    await testDraft.current.save({ answers: { ageGroup: '18-35' } })
    await show()
    await submitEmail()
    if (step === 'code') {
      await type('save-plan-name', 'Jordan')
      await press('save-plan-name-continue')
    }
    expect(screen.getByTestId(`save-plan-${step}`)).toBeTruthy()
    await act(async () => {
      await testDraft.current.save({ answers: { ageGroup: '14-17' } })
    })
    expect(screen.queryByTestId(`save-plan-${step}`)).toBeNull()
    expect(
      screen.getByRole('checkbox', { checked: false, name: /parent or legal guardian/ })
    ).toBeTruthy()
    await signUpWithEmailCode()
    expect(mockCreateUser).toHaveBeenCalledWith(
      expect.objectContaining({
        termsAcceptance: { termsVersion: TERMS_VERSION, ageGroup: '14-17' },
      })
    )
  })

  it('says a new code is out, until the next one is tried', async () => {
    await show()
    await submitEmail()
    await type('save-plan-name', 'Jordan')
    await press('save-plan-name-continue')
    await press('save-plan-resend')
    expect(mockSignUp.prepareEmailAddressVerification).toHaveBeenCalledTimes(2)
    expect(screen.getByText('New code sent.')).toBeTruthy()
    mockSignUp.attemptEmailAddressVerification.mockRejectedValueOnce({
      errors: [{ code: 'form_code_incorrect' }],
    })
    await type('save-plan-code', '111111')
    expect(screen.queryByText('New code sent.')).toBeNull()
    expect(screen.getByTestId('save-plan-error').props.children).toMatch(/^That code isn't right/)
  })

  it('says each time that a new code could not be sent, and never brings back an old notice', async () => {
    await show()
    await sendCode()
    await press('save-plan-resend')
    expect(screen.getByText('New code sent.')).toBeTruthy()
    for (const _again of [1, 2]) {
      let fail = () => {}
      mockSignUp.prepareEmailAddressVerification.mockImplementationOnce(
        () => new Promise((_resolve, reject) => (fail = () => reject(new Error('offline'))))
      )
      await press('save-plan-resend')
      expect(screen.queryByText('New code sent.')).toBeNull()
      await act(async () => fail())
      expect(screen.getByTestId('save-plan-error').props.children).toMatch(
        /^We couldn't resend the code/
      )
      await type('save-plan-code', '1')
      expect(screen.queryByTestId('save-plan-error')).toBeNull()
      expect(screen.queryByText('New code sent.')).toBeNull()
    }
  })

  it('names the new address on the password step, not the one the last code went to', async () => {
    await show()
    await sendCode('first@b.co')
    await press('save-plan-change-email')
    mockSignUp.create.mockResolvedValueOnce({ missingFields: ['password'] })
    await submitEmail('second@b.co')
    expect(screen.getByText('For second@b.co')).toBeTruthy()
  })

  it('stays open while the plan saves', async () => {
    let finishSave = () => {}
    mockCompleteIntake.mockImplementationOnce(
      () => new Promise((resolve) => (finishSave = () => resolve({ keptExistingProgram: false })))
    )
    await show()
    await signUpWithEmailCode()
    expect(screen.getByText('Saving your plan…')).toBeTruthy()
    await dismissSheet()
    expect(screen.getByText('Saving your plan…')).toBeTruthy()
    await act(async () => finishSave())
    expect(router.replace).toHaveBeenCalled()
  })

  it('says the plan is still on the phone when the app knows it is offline', async () => {
    mockCompleteIntake.mockRejectedValueOnce(new Error('offline'))
    jest.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <OfflineLineContext.Provider value>
        <FirstRunReveal />
      </OfflineLineContext.Provider>,
      { wrapper }
    )
    await act(async () => {})
    await press('first-run-reveal-save-plan')
    await signUpWithEmailCode()
    expect(screen.getByTestId('save-plan-error').props.children).toBe(SAVE_PLAN_OFFLINE)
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
    const social = delayAgeCheck()
    const google = screen.getByTestId('save-plan-google')
    const email = screen.getByTestId('save-plan-email')
    await act(async () => {
      fireEvent.press(google)
      fireEvent.press(google)
      fireEvent.press(email)
    })
    expect(social.status).toHaveBeenCalledTimes(1)
    await social.finish(true)
    expect(mockStartSSOFlow).not.toHaveBeenCalled()
    expect(screen.queryByTestId('save-plan-email-input')).toBeNull()
    await press('save-plan-email')
    await type('save-plan-email-input', 'a@b.co')
    const check = delayAgeCheck()
    const submit = screen.getByTestId('save-plan-submit')
    await act(async () => {
      fireEvent.press(submit)
      fireEvent.press(submit)
    })
    expect(check.status).toHaveBeenCalledTimes(2)
    await check.finish(true)
    expect(mockSignUp.create).not.toHaveBeenCalled()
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
