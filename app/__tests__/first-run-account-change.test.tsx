import React from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react-native'
import { ConvexError } from 'convex/values'
import { testDraft, Wrapper as wrapper } from '../../jest/firstRunTestUtils'
import { stack, StackApp, stackPath } from '../../jest/firstRunStack'
import { ACCOUNT_MISMATCH } from '../../lib/accountMismatch'
import { checkMonth, type FirstRunAnswers } from '../../lib/firstRun'
import { clearFirstRunGender, getFirstRunGender, setFirstRunGender } from '../../lib/firstRunGender'
import { acceptanceText } from '../../lib/legal'

// First Run answers belong to one account. Anyone else starts from the opening
// screen, or goes to their own tabs if they have a plan. These run the real
// root, layout, entry guard, useAuth and pages.

jest.mock('../../lib/firstRunStorage', () => ({
  get firstRunDraft() {
    return jest.requireActual('../../jest/firstRunTestUtils').testDraft.current
  },
}))

// Whole journeys through the real pages.
jest.setTimeout(45000)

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
const tell = () => mockListeners.forEach((listener) => listener())
function become(who: Who | null) {
  mockClerk.loaded = true
  mockClerk.session = who && { id: `sess_${who}` }
  mockClerk.user = who && {
    id: `user_${who}`,
    fullName: who === 'ann' ? 'Ann Fox' : 'Ben Hale',
    primaryEmailAddress: { emailAddress: `${who}@example.com` },
  }
  tell()
}
const becomes = (who: Who | null) => act(async () => become(who))
const clerkLoads = () =>
  act(async () => {
    mockClerk.loaded = false
    tell()
  })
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
/** The accounts that have a plan. */
const mockPlans = new Set<string>()
jest.mock('convex/react', () => ({
  useConvex: () => ({ query: async () => null }),
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
  useQuery: (fn: unknown, args: unknown) => {
    const name = jest.requireActual('convex/server').getFunctionName(fn)
    if (args === 'skip') return undefined
    if (name === 'users:getCurrentUser') {
      const { clerkId } = args as { clerkId: string }
      return mockPlans.has(clerkId) ? { _id: clerkId, intakeCompletedAt: 1 } : null
    }
    if (name === 'userPrograms:getCurrentProgramState') return { hasLinkedIntake: true }
    return jest.requireActual('../../jest/firstRunTestUtils').SPORTS
  },
  useQueries: () => ({}),
  useMutation: (fn: unknown) => {
    const name = jest.requireActual('convex/server').getFunctionName(fn)
    if (name === 'users:createUser') return mockCreateUser
    if (name === 'users:recordTermsAcceptance') return mockRecordTerms
    if (name === 'userPrograms:completeIntake') return mockCompleteIntake
    return async () => null
  },
}))
jest.mock('expo-router', () => {
  const shared = jest.requireActual('../../jest/firstRunStack')
  const Stack = () => <shared.StackApp pages={mockPages()} />
  Stack.Screen = () => null
  return {
    ...shared.stackRouterMock(),
    Stack,
    useSegments: () => shared.stack.entries.at(-1).pathname.split('/').filter(Boolean),
  }
})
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
import IndexPage from '../index'
import FirstRunLayout from '../(first-run)/_layout'
import FirstRunOpening from '../(first-run)/index'
import FirstRunSport from '../(first-run)/sport'
import FirstRunSeason from '../(first-run)/season'
import FirstRunDays from '../(first-run)/days'
import FirstRunEquipment from '../(first-run)/equipment'
import FirstRunAbout from '../(first-run)/about'
import FirstRunReveal from '../(first-run)/reveal'
/* eslint-enable import/first */

const mockPages = () => ({
  '/(first-run)': FirstRunOpening,
  '/(first-run)/sport': FirstRunSport,
  '/(first-run)/season': FirstRunSeason,
  '/(first-run)/days': FirstRunDays,
  '/(first-run)/equipment': FirstRunEquipment,
  '/(first-run)/about': FirstRunAbout,
  '/(first-run)/reveal': FirstRunReveal,
})
/** The root stack: the root index, the First Run under its layout, or the tabs. */
function App() {
  const front = React.useSyncExternalStore(
    (listener) => {
      stack.listeners.add(listener)
      return () => stack.listeners.delete(listener)
    },
    () => stack.entries.at(-1)!.pathname
  )
  if (front === '/') return <IndexPage />
  return front.startsWith('/(first-run)') ? <FirstRunLayout /> : <StackApp pages={{}} />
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
const ADULT_BIRTH = '1995'
const MINOR_BIRTH = String(new Date().getFullYear() - 16)

const OPENING = '/(first-run)'
const TABS = '/(athlete)'
/** Rows of the finish's Edit answers sheet. */
const OVER_THE_PAGES = new Set(['first-run-reveal-days', 'first-run-reveal-about'])
const front = () => within(screen.getByTestId('front'))
const press = async (id: string) => {
  await act(async () => {
    // A sheet is drawn over the pages, not in one.
    const page = id.startsWith('save-plan') || OVER_THE_PAGES.has(id) ? screen : front()
    fireEvent.press(page.getByTestId(id, { includeHiddenElements: true }))
  })
  await act(async () => {})
}
const draft = () => testDraft.current.current()
const accepted = () => screen.getByTestId('save-plan-accept').props.accessibilityState.checked
const writes = () =>
  [mockCreateUser, mockRecordTerms, mockCompleteIntake].flatMap((m) => m.mock.calls)

/** Opens the app at a route, with a finished draft on the device. */
async function open(route: string, who: Who | null, age = ADULT, owner: string | null = null) {
  testDraft.reset()
  await testDraft.seed({ answers: { ...plan, ...age }, lastStep: 'reveal' }, owner)
  become(who)
  stack.set([stack.entry(route)])
  render(<App />, { wrapper })
  await act(async () => {})
}
/** Ann is signed in, has agreed, and is one press from saving. */
async function annAgrees(age: FirstRunAnswers) {
  await open('/(first-run)/reveal', 'ann', age)
  await press('first-run-reveal-save-plan')
  await press('save-plan-accept')
}
/** The opening screen with nothing answered, and nothing sent for whoever is here. */
const expectFreshStart = (owner: string | undefined) => {
  expect(stackPath().at(-1)).toBe(OPENING)
  expect(front().getByTestId('first-run-promise')).toBeTruthy()
  expect(draft()?.lastStep).toBe('promise')
  expect(draft()?.answers).toEqual({})
  expect(draft()?.account).toBe(owner)
  expect(writes()).toEqual([])
}
/** Every question from the opening screen, with answers Ann never gave. */
async function answerAll(birthYear: string) {
  await press('first-run-start')
  await press('sport-row-soccer')
  await press('first-run-primary-cta')
  await press('season-choice-none')
  await press('first-run-primary-cta')
  await press('first-run-primary-cta')
  await press('first-run-equipment-bodyweight')
  await press('first-run-primary-cta')
  await press('birth-month-1')
  await press(`birth-year-${birthYear}`)
  await press('years-choice-new')
  await press('strength-years-choice-new')
  await press('first-run-primary-cta')
}

const errors = jest.spyOn(console, 'error')
beforeEach(() => {
  jest.clearAllMocks()
  // Also an answer one test queued and never used.
  mockCompleteIntake.mockReset().mockImplementation(mockSaved)
  errors.mockImplementation(() => {})
  mockClerk.signOut.mockImplementation(async () => become(null))
  mockPlans.clear()
  clearFirstRunGender()
})
afterAll(() => errors.mockRestore())

describe('a different account', () => {
  it.each([
    ['an adult, then a minor', ADULT, MINOR_BIRTH, '14-17'],
    ['a minor, then an adult', MINOR, ADULT_BIRTH, '18-35'],
  ] as const)(
    '%s: starts empty and saves only the second answers',
    async (_, first, birth, age) => {
      await annAgrees(first)
      await becomes('ben')
      expectFreshStart('user_ben')

      await answerAll(birth)
      await press('first-run-reveal-save-plan')
      expect(screen.getByText(acceptanceText(age))).toBeTruthy()
      expect(accepted()).toBe(false)
      await press('save-plan-accept')
      await press('save-plan-signed-in')
      const theirs = expect.objectContaining({ ageGroup: age })
      expect(writes()).toEqual([
        [expect.objectContaining({ clerkId: 'user_ben', termsAcceptance: theirs })],
        [
          expect.objectContaining({
            expectedClerkId: 'user_ben',
            ageGroup: age,
            sportId: 'soccer',
            equipmentSetup: { mode: 'home', gear: [] },
          }),
        ],
      ])
      expect(stackPath().at(-1)).toBe('/(athlete)/program')
    }
  )

  it.each([
    ['on the finish', '/(first-run)/reveal'],
    ['on a question', '/(first-run)/about'],
    ['on the opening screen', OPENING],
  ])('with a plan goes to their own tabs, from %s', async (_, route) => {
    mockPlans.add('user_ben')
    await open(route, 'ann')
    await becomes('ben')
    expect(stackPath()).toEqual([TABS])
    expect(writes()).toEqual([])
    // Ann's answers are still Ann's.
    expect(draft()).toMatchObject({ account: 'user_ann', answers: plan })
  })

  it.each([
    ['nobody', null, undefined],
    ['another account', 'ben', 'user_ben'],
  ] as const)('starts empty when the app opens with %s signed in', async (_, who, owner) => {
    for (const route of ['/', '/(first-run)/reveal', '/(first-run)/about']) {
      await open(route, who, ADULT, 'user_ann')
      expectFreshStart(owner)
      screen.unmount()
    }
  })

  it('starts empty from an edit that was open over the finish', async () => {
    await open('/(first-run)/reveal', 'ann')
    await press('first-run-reveal-edit-answers')
    await press('first-run-reveal-days')
    await becomes('ben')
    expectFreshStart('user_ben')
  })

  it.each([
    ['another account', 'ben'],
    ['nobody', null],
  ] as const)('never finds the gender the last one picked, with %s here', async (_, who) => {
    await open('/(first-run)/about', 'ann')
    await press('about-gender-female')
    expect(getFirstRunGender()).toBe('female')
    await becomes(who)
    expect(getFirstRunGender()).toBeUndefined()
  })

  it('is left alone when the first one’s save ends late', async () => {
    let refuse!: () => void
    mockCompleteIntake.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          refuse = () => reject(new ConvexError(ACCOUNT_MISMATCH))
        })
    )
    await annAgrees(MINOR)
    await press('save-plan-signed-in')
    await becomes('ben')
    await answerAll(ADULT_BIRTH)
    await act(async () => setFirstRunGender('male'))
    await act(async () => refuse())
    expect(getFirstRunGender()).toBe('male')
    expect(draft()).toMatchObject({
      account: 'user_ben',
      answers: { sportId: 'soccer', ageGroup: '18-35' },
    })
    expect(stackPath().at(-1)).toBe('reveal')
  })
})

describe('the same person', () => {
  it('starts empty after signing out and back in', async () => {
    await annAgrees(ADULT)
    await press('save-plan-switch-account')
    expectFreshStart(undefined)
    await becomes('ann')
    expectFreshStart('user_ann')
  })

  it('keeps everything for a retry on the same account', async () => {
    mockCompleteIntake.mockRejectedValueOnce(new Error('offline'))
    await annAgrees(MINOR)
    await press('save-plan-signed-in')
    expect(stackPath()).toEqual(['reveal'])
    expect(accepted()).toBe(true)
    await press('save-plan-signed-in')
    const [first, retry] = mockCompleteIntake.mock.calls
    expect(retry).toEqual(first)
    expect(retry[0]).toMatchObject({ ageGroup: '14-17', sportId: 'basketball' })
    expect(stackPath()).toEqual(['/(athlete)/program'])
  })

  it('keeps answers given signed out when they sign in, and then only for them', async () => {
    await open('/', null)
    await becomes('ann')
    expect(stackPath()).toEqual(['reveal'])
    expect(draft()).toMatchObject({ account: 'user_ann', answers: { ...plan, ...ADULT } })
    screen.unmount()
    await becomes('ben')
    stack.set([stack.entry('/')])
    render(<App />, { wrapper })
    await act(async () => {})
    expectFreshStart('user_ben')
  })

  it('loses nothing while Clerk loads the account', async () => {
    testDraft.reset()
    await testDraft.seed({ answers: { ...plan, ...ADULT }, lastStep: 'reveal' }, 'user_ann')
    become(null)
    mockClerk.loaded = false
    stack.set([stack.entry('/')])
    render(<App />, { wrapper })
    await act(async () => {})
    expect(stackPath()).toEqual(['/'])
    await becomes('ann')
    expect(stackPath()).toEqual(['reveal'])
    expect(draft()?.answers).toEqual({ ...plan, ...ADULT })
  })

  it('keeps the open sheet as it was when Clerk loads again for a moment', async () => {
    await annAgrees(ADULT)
    await act(async () => setFirstRunGender('female'))
    await clerkLoads()
    await becomes('ann')
    expect(stackPath()).toEqual(['reveal'])
    expect(accepted()).toBe(true)
    expect(getFirstRunGender()).toBe('female')
  })
})
