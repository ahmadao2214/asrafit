import React from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react-native'
import { ConvexError } from 'convex/values'
import { testDraft, Wrapper as wrapper } from '../../jest/firstRunTestUtils'
import { stack, StackApp, stackPath } from '../../jest/firstRunStack'
import { ACCOUNT_MISMATCH } from '../../lib/accountMismatch'
import { checkMonth, type FirstRunAnswers } from '../../lib/firstRun'
import { acceptanceText } from '../../lib/legal'

// One athlete finishes First Run, then a different account is signed in. The
// age, the agreement and the guardian's permission must be the next person's.

jest.mock('../../lib/firstRunStorage', () => ({
  get firstRunDraft() {
    return jest.requireActual('../../jest/firstRunTestUtils').testDraft.current
  },
}))

// Whole journeys through the real pages.
jest.setTimeout(20000)

type Who = 'ann' | 'ben'
const mockClerk = {
  user: null as null | {
    id: string
    fullName: string
    primaryEmailAddress: { emailAddress: string }
  },
  session: null as null | { id: string },
  loaded: true,
  signOut: jest.fn(async () => become(null)),
}
const mockListeners = new Set<() => void>()
function become(who: Who | null) {
  mockClerk.loaded = true
  mockClerk.session = who && { id: `sess_${who}` }
  mockClerk.user = who && {
    id: `user_${who}`,
    fullName: who === 'ann' ? 'Ann Fox' : 'Ben Hale',
    primaryEmailAddress: { emailAddress: `${who}@example.com` },
  }
  mockListeners.forEach((listener) => listener())
}
const becomes = (who: Who | null) => act(async () => become(who))
jest.mock('@clerk/clerk-expo', () => ({
  useSignUp: () => ({ isLoaded: true, signUp: {}, setActive: jest.fn() }),
  useSSO: () => ({ startSSOFlow: jest.fn() }),
  useUser: () => {
    const { useSyncExternalStore } = jest.requireActual<typeof React>('react')
    const seen = useSyncExternalStore(
      (listener) => {
        mockListeners.add(listener)
        return () => mockListeners.delete(listener)
      },
      () => `${mockClerk.loaded} ${mockClerk.user?.id}`
    )
    return seen.startsWith('true')
      ? { isLoaded: true, user: mockClerk.user }
      : { isLoaded: false, user: undefined }
  },
  useClerk: () => mockClerk,
}))
jest.mock('expo-auth-session', () => ({ makeRedirectUri: jest.fn(() => 'wanderfit://oauth') }))

const mockCreateUser = jest.fn(async (_args: unknown) => 'u1')
const mockRecordTerms = jest.fn(async (_args: unknown) => null)
const mockSaved = async (_args: unknown) => ({
  keptExistingProgram: false,
  intakeResponseId: 'intake_1',
})
const mockCompleteIntake = jest.fn(mockSaved)
jest.mock('convex/react', () => ({
  useConvex: () => ({ query: async () => null }),
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
  useQuery: () => jest.requireActual('../../jest/firstRunTestUtils').SPORTS,
  useMutation: (fn: unknown) => {
    const name = jest.requireActual('convex/server').getFunctionName(fn)
    if (name === 'users:createUser') return mockCreateUser
    if (name === 'users:recordTermsAcceptance') return mockRecordTerms
    if (name === 'userPrograms:completeIntake') return mockCompleteIntake
    return async () => null
  },
}))
let mockRow: { _id: string } | null = null
jest.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: mockRow }) }))
jest.mock('expo-router', () => jest.requireActual('../../jest/firstRunStack').stackRouterMock())
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}))
jest.mock('lottie-react-native', () => {
  const { View: MockView } = jest.requireActual('react-native')
  return { __esModule: true, default: () => <MockView testID="lottie" /> }
})
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
jest.mock('../../lib/ageCheckRestrictionStorage', () => ({
  ageCheckRestriction: { status: async () => ({ restricted: false }) },
}))

/* eslint-disable import/first */
import FirstRunAbout from '../(first-run)/about'
import FirstRunDays from '../(first-run)/days'
import FirstRunReveal from '../(first-run)/reveal'
import { AGE_DROPPED_MESSAGE } from '../../hooks/useFirstRunScreens'
import { ownSignIn, useAgeFollowsAccount } from '../../hooks/useAgeFollowsAccount'
/* eslint-enable import/first */

const PAGES = {
  '/(first-run)/about': FirstRunAbout,
  '/(first-run)/days': FirstRunDays,
  '/(first-run)/reveal': FirstRunReveal,
}
/** The pages under the layout's account watch. */
function App() {
  useAgeFollowsAccount()
  return <StackApp pages={PAGES} />
}

const plan: FirstRunAnswers = {
  sportId: 'basketball',
  seasonStart: null,
  trainingDays: [1, 3, 5],
  equipmentSetup: { mode: 'gym', gear: [] },
  equipmentPreset: 'gym',
  years: '1-2',
  strengthTrainingExperience: '3+',
}
const ADULT: FirstRunAnswers = { ageGroup: '18-35', ageCheck: 1 }
const MINOR: FirstRunAnswers = { ageGroup: '14-17', ageCheck: 1, ageCheckedMonth: checkMonth() }
const thisYear = new Date().getFullYear()
const ADULT_BIRTH = '1995'
const MINOR_BIRTH = String(thisYear - 16)

const front = () => within(screen.getByTestId('front'))
const press = async (id: string) => {
  await act(async () => {
    // The save sheet is drawn over the pages, not in one.
    const page = id.startsWith('save-plan') ? screen : front()
    fireEvent.press(page.getByTestId(id, { includeHiddenElements: true }))
  })
  await act(async () => {})
}
const giveBirth = async (year: string) => {
  await press('birth-month-1')
  await press(`birth-year-${year}`)
}
const answers = () => testDraft.current.current()?.answers
const accepted = () => screen.getByTestId('save-plan-accept').props.accessibilityState.checked
const writes = () => [mockCreateUser, mockRecordTerms, mockCompleteIntake].map((m) => m.mock.calls)

async function open(
  route: string,
  age: FirstRunAnswers,
  who: Who | null,
  /** The account the draft was last with, before a reload or relaunch. */
  account?: string
) {
  testDraft.reset()
  await testDraft.seed({ answers: { ...plan, ...age }, lastStep: 'reveal', account })
  become(who)
  stack.set([stack.entry(`/(first-run)/${route}`)])
  render(<App />, { wrapper })
  await act(async () => {})
}
/** Ann is signed in, has agreed, and is one press from saving. */
async function annAgrees(age: FirstRunAnswers) {
  await open('reveal', age, 'ann')
  await press('first-run-reveal-save-plan')
  await press('save-plan-accept')
}
const saveAsShown = async () => {
  await press('first-run-reveal-save-plan')
  expect(accepted()).toBe(false)
  await press('save-plan-accept')
  await press('save-plan-signed-in')
}
/** About, asking whoever is signed in now, with nothing sent for them. */
const expectAskedAgain = async () => {
  expect(stackPath()).toEqual(['about?edit'])
  expect(front().getByText(AGE_DROPPED_MESSAGE)).toBeTruthy()
  expect(answers()).toEqual(plan)
  await press('first-run-primary-cta')
  expect(stackPath()).toEqual(['about?edit'])
}

const errors = jest.spyOn(console, 'error')
beforeEach(() => {
  jest.clearAllMocks()
  // Also an answer one test queued and never used.
  mockCompleteIntake.mockReset().mockImplementation(mockSaved)
  errors.mockImplementation(() => {})
  mockClerk.signOut.mockImplementation(async () => become(null))
  ownSignIn.session = null
  ownSignIn.elsewhere = false
  mockRow = null
})
afterAll(() => errors.mockRestore())

describe('a different account on the finish', () => {
  it.each([
    ['an adult, then a minor', ADULT, MINOR_BIRTH, '14-17'],
    ['a minor, then an adult', MINOR, ADULT_BIRTH, '18-35'],
  ] as const)('%s: the plan and agreement use the second age', async (_, first, birth, group) => {
    await annAgrees(first)
    expect(screen.getByText(acceptanceText(first.ageGroup))).toBeTruthy()
    await becomes('ben')
    await expectAskedAgain()
    expect(writes()).toEqual([[], [], []])

    await giveBirth(birth)
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['reveal?edit'])
    expect(answers()).toMatchObject({ ...plan, ageGroup: group })
    expect(testDraft.current.current()?.ageDropped).toBeUndefined()

    await press('first-run-reveal-save-plan')
    expect(screen.getByText(acceptanceText(group))).toBeTruthy()
    expect(screen.queryByText(acceptanceText(first.ageGroup))).toBeNull()
    expect(accepted()).toBe(false)
    await press('save-plan-accept')
    await press('save-plan-signed-in')
    expect(mockCreateUser.mock.calls).toEqual([
      [
        expect.objectContaining({
          clerkId: 'user_ben',
          termsAcceptance: expect.objectContaining({ ageGroup: group }),
        }),
      ],
    ])
    expect(mockCompleteIntake.mock.calls).toEqual([
      [
        expect.objectContaining({
          expectedClerkId: 'user_ben',
          ageGroup: group,
          sportId: 'basketball',
        }),
      ],
    ])
  })

  it('asks an adult who already has a plan before recording their agreement', async () => {
    mockRow = { _id: 'u2' }
    mockCompleteIntake.mockResolvedValueOnce({
      keptExistingProgram: true,
      intakeResponseId: 'theirs',
    })
    await annAgrees(MINOR)
    await becomes('ben')
    await expectAskedAgain()
    expect(writes()).toEqual([[], [], []])
    await giveBirth(ADULT_BIRTH)
    await press('first-run-primary-cta')
    await saveAsShown()
    expect(mockCreateUser).not.toHaveBeenCalled()
    expect(mockRecordTerms.mock.calls).toEqual([
      [
        {
          expectedClerkId: 'user_ben',
          termsAcceptance: expect.objectContaining({ ageGroup: '18-35' }),
        },
      ],
    ])
  })

  it('keeps the age for a retry on the same account', async () => {
    mockCompleteIntake.mockRejectedValueOnce(new Error('offline'))
    await annAgrees(MINOR)
    await press('save-plan-signed-in')
    expect(stackPath()).toEqual(['reveal'])
    expect(answers()?.ageGroup).toBe('14-17')
    expect(accepted()).toBe(true)
    await press('save-plan-signed-in')
    expect(
      mockCompleteIntake.mock.calls.map(([args]) => (args as FirstRunAnswers).ageGroup)
    ).toEqual(['14-17', '14-17'])
    expect(stackPath()).toEqual(['/(athlete)/program'])
  })

  it('asks again after Use a different account', async () => {
    await annAgrees(MINOR)
    await press('save-plan-switch-account')
    await expectAskedAgain()
  })

  it('asks again after a relaunch that comes before the answer', async () => {
    await annAgrees(MINOR)
    await becomes('ben')
    const draft = await testDraft.reopen()
    expect(draft).toMatchObject({ lastStep: 'reveal', ageDropped: true, answers: plan })
    expect(draft.answers.ageGroup).toBeUndefined()
  })

  // Signing out on web reloads the page, so nothing is running to see it.
  it.each([
    ['nobody', null],
    ['another account', 'ben'],
  ] as const)('asks again when the page reopens with %s signed in', async (_, who) => {
    await open('reveal', MINOR, who, 'user_ann')
    await expectAskedAgain()
    expect(testDraft.current.current()?.account).toBe(who ? 'user_ben' : undefined)
  })

  it('keeps the age when the page reopens on the same account', async () => {
    await annAgrees(MINOR)
    expect((await testDraft.reopen()).account).toBe('user_ann')
    screen.unmount()
    await open('reveal', MINOR, 'ann', 'user_ann')
    expect(stackPath()).toEqual(['reveal'])
    expect(answers()?.ageGroup).toBe('14-17')
  })

  it('leaves the next person’s age alone when the first one’s save ends late', async () => {
    let refuse!: () => void
    mockCompleteIntake.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          refuse = () => reject(new ConvexError(ACCOUNT_MISMATCH))
        })
    )
    mockRow = { _id: 'u1' }
    await annAgrees(MINOR)
    await press('save-plan-signed-in')
    await becomes('ben')
    await giveBirth(ADULT_BIRTH)
    await press('first-run-primary-cta')
    await act(async () => refuse())
    expect(answers()?.ageGroup).toBe('18-35')
    expect(stackPath()).toEqual(['reveal?edit'])
  })
})

describe('a different account on another First Run page', () => {
  it('asks again after an edit that was open over the finish', async () => {
    await open('reveal', ADULT, 'ann')
    await press('first-run-reveal-days')
    await becomes('ben')
    await press('first-run-primary-cta')
    await expectAskedAgain()
  })

  it('takes the birth month off the wheels on About', async () => {
    await open('about', {}, 'ann')
    await giveBirth(ADULT_BIRTH)
    await becomes('ben')
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['about'])
    expect(answers()?.ageGroup).toBeUndefined()
  })

  it('lets the next person change both years answers on About', async () => {
    await annAgrees(ADULT)
    await becomes('ben')
    await press('years-choice-3+')
    await press('strength-years-choice-new')
    expect(answers()).toMatchObject({ years: '3+', strengthTrainingExperience: 'new' })
  })
})

describe('the same person', () => {
  it('keeps the age while Clerk is still loading their account', async () => {
    mockClerk.loaded = false
    testDraft.reset()
    await testDraft.seed({ answers: { ...plan, ...ADULT }, lastStep: 'reveal' })
    stack.set([stack.entry('/(first-run)/reveal')])
    mockClerk.user = null
    render(<App />, { wrapper })
    await act(async () => {})
    await becomes('ann')
    expect(answers()?.ageGroup).toBe('18-35')
    expect(stackPath()).toEqual(['reveal'])
  })

  it('keeps the age when they sign in from the sheet, then drops it for the next account', async () => {
    await open('reveal', ADULT, null)
    ownSignIn.elsewhere = true
    await becomes('ann')
    expect(answers()?.ageGroup).toBe('18-35')
    await becomes('ben')
    expect(answers()?.ageGroup).toBeUndefined()
  })
})
