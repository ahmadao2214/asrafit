import React from 'react'
import { AppState } from 'react-native'
import { retryAtFor } from '../../lib/ageCheckRestriction'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { testDraft, Wrapper as wrapper } from '../../jest/firstRunTestUtils'
import { renderedText, resetRouter, router } from '../../jest/firstRunRouteMocks'
import { checkMonth, formatSeasonDate, seasonStartForWeeks } from '../../lib/firstRun'
import { analytics } from '../../lib/analytics'

jest.mock('../../lib/firstRunStorage', () => ({
  get firstRunDraft() {
    return jest.requireActual('../../jest/firstRunTestUtils').testDraft.current
  },
}))
let mockSportsLoaded = true
jest.mock('convex/react', () => ({
  useQuery: (fn: unknown) => {
    const name = jest.requireActual('convex/server').getFunctionName(fn)
    if (name === 'sports:list')
      return mockSportsLoaded
        ? jest.requireActual('../../jest/firstRunTestUtils').SPORTS
        : undefined
    return undefined
  },
}))
jest.mock('expo-router', () => jest.requireActual('../../jest/firstRunRouteMocks').expoRouterMock())
// Signed out unless a test signs in. The opener reads Clerk's user.
const mockAuth = {
  clerkUser: null as { id: string } | null,
  listeners: new Set<() => void>(),
  set(next: { clerkUser?: { id: string } | null }) {
    Object.assign(mockAuth, next)
    for (const listener of mockAuth.listeners) listener()
  },
}
const mockUseAuthState = () =>
  jest.requireActual('react').useSyncExternalStore(
    (listener: () => void) => {
      mockAuth.listeners.add(listener)
      return () => mockAuth.listeners.delete(listener)
    },
    () => mockAuth.clerkUser?.id ?? ''
  )
const mockSignOut = jest.fn(async () => {
  mockAuth.set({ clerkUser: null })
})
jest.mock('@clerk/clerk-expo', () => ({
  useUser: () => {
    mockUseAuthState()
    return { isLoaded: true, user: mockAuth.clerkUser }
  },
  useClerk: () => ({ signOut: mockSignOut }),
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}))
jest.mock('lottie-react-native', () => {
  const { View } = jest.requireActual('react-native')
  return { __esModule: true, default: () => <View testID="lottie" /> }
})
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
// The device's age check restriction, in memory; a new instance over the same
// map stands in for a restart.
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
import FirstRunOpening from '../(first-run)/index'
// eslint-disable-next-line import/first
import FirstRunSport from '../(first-run)/sport'
// eslint-disable-next-line import/first
import FirstRunSeason from '../(first-run)/season'
// eslint-disable-next-line import/first
import FirstRunDays from '../(first-run)/days'
// eslint-disable-next-line import/first
import FirstRunEquipment from '../(first-run)/equipment'
// eslint-disable-next-line import/first
import FirstRunAbout from '../(first-run)/about'

function isOn(node: { props: Record<string, unknown> }): unknown {
  const state = node.props.accessibilityState as
    | { checked?: unknown; selected?: unknown }
    | undefined
  return (
    node.props['aria-checked'] ?? node.props['aria-pressed'] ?? state?.checked ?? state?.selected
  )
}
function isDisabled(node: { props: Record<string, unknown> }): unknown {
  const state = node.props.accessibilityState as { disabled?: unknown } | undefined
  return node.props['aria-disabled'] ?? state?.disabled
}

async function show(ui: React.ReactElement) {
  render(ui, { wrapper })
  await act(async () => {})
}
const press = (id: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(id))
  })
const answers = () => testDraft.current.current()?.answers
const track = jest.spyOn(analytics, 'track')

beforeEach(() => {
  track.mockClear()
  testDraft.reset()
  resetRouter()
  mockSportsLoaded = true
})

describe('First Run opening', () => {
  it('reports one focused view after capture becomes ready and one advance on a double tap', async () => {
    analytics.setCaptureReady(false)
    try {
      await show(<FirstRunOpening />)
      expect(track).not.toHaveBeenCalled()
      act(() => analytics.setCaptureReady(true))
      act(() => analytics.setCaptureReady(false))
      act(() => analytics.setCaptureReady(true))
      await press('first-run-start')
      await press('first-run-start')
      expect(track.mock.calls).toEqual([
        ['first_run_step_viewed', { step: 'promise', step_index: 0 }],
        ['first_run_step_advanced', { step: 'promise', step_index: 0 }],
      ])
      expect(router.push).toHaveBeenCalledTimes(1)
      expect(track.mock.invocationCallOrder[1]).toBeLessThan(
        router.push.mock.invocationCallOrder[0]
      )
    } finally {
      act(() => analytics.setCaptureReady(true))
    }
  })

  it('shows the promise on the splash, into the questions or to sign-in', async () => {
    await show(<FirstRunOpening />)
    expect(screen.getByTestId('first-run-promise')).toBeTruthy()
    expect(screen.getByText('Earn your spot. Keep getting better.')).toBeTruthy()
    expect(screen.getByText('ASRAFIT')).toBeTruthy()
    await press('first-run-start')
    expect(router.push).toHaveBeenLastCalledWith('/(first-run)/sport')
    await press('first-run-sign-in')
    expect(router.push).toHaveBeenLastCalledWith('/(auth)/sign-in')
    expect(testDraft.current.current()?.lastStep).toBe('promise')
    expect(screen.queryByTestId('first-run-switch-account')).toBeNull()
  })

  // #352: sign-in sends a signed-in account back here, so the opener offers
  // a different account, not "I have an account".
  it('offers a different account when already signed in, then signs out in place', async () => {
    mockAuth.set({ clerkUser: { id: 'user_1' } })
    try {
      await show(<FirstRunOpening />)
      expect(screen.queryByTestId('first-run-sign-in')).toBeNull()
      expect(screen.queryByText('I have an account')).toBeNull()
      expect(screen.getByText('Use a different account')).toBeTruthy()
      await press('first-run-switch-account')
      expect(mockSignOut).toHaveBeenCalledTimes(1)
      // Signing out never navigates: the root redirects here as the session
      // ends, and the signed-out opener offers sign-in.
      expect(router.push).not.toHaveBeenCalled()
      expect(screen.queryByTestId('first-run-switch-account')).toBeNull()
      await press('first-run-sign-in')
      expect(router.push).toHaveBeenLastCalledWith('/(auth)/sign-in')
    } finally {
      mockAuth.set({ clerkUser: null })
      mockSignOut.mockClear()
    }
  })

  it('still builds a plan for the signed-in account', async () => {
    mockAuth.set({ clerkUser: { id: 'user_1' } })
    try {
      await show(<FirstRunOpening />)
      await press('first-run-start')
      expect(router.push).toHaveBeenLastCalledWith('/(first-run)/sport')
      expect(mockSignOut).not.toHaveBeenCalled()
    } finally {
      mockAuth.set({ clerkUser: null })
    }
  })

  it('stays put when signing out fails', async () => {
    mockAuth.set({ clerkUser: { id: 'user_1' } })
    mockSignOut.mockRejectedValueOnce(new Error('offline'))
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await show(<FirstRunOpening />)
      await press('first-run-switch-account')
      expect(router.push).not.toHaveBeenCalled()
      expect(error).toHaveBeenCalled()
      expect(screen.getByText('Use a different account')).toBeTruthy()
    } finally {
      error.mockRestore()
      mockAuth.set({ clerkUser: null })
      mockSignOut.mockClear()
    }
  })
})

describe('First Run sport', () => {
  it('waits for the sports list, then shows the redesigned picker', async () => {
    mockSportsLoaded = false
    await show(<FirstRunSport />)
    expect(screen.getByTestId('first-run-loading')).toBeTruthy()
    expect(screen.queryByTestId('first-run-sport-screen')).toBeNull()
    expect(track).not.toHaveBeenCalled()
  })

  it('saves the tapped sport as its Convex id and records the step', async () => {
    await show(<FirstRunSport />)
    expect(screen.getByTestId('first-run-sport-screen')).toBeTruthy()
    expect(screen.getByTestId('first-run-step').props.children).toBe('1/6')
    await press('sport-row-soccer')
    expect(answers()?.sportId).toBe('soccer')
    expect(isOn(screen.getByTestId('sport-row-soccer'))).toBe(true)
    expect(isOn(screen.getByTestId('sport-row-basketball'))).toBe(false)
    expect(testDraft.current.current()?.lastStep).toBe('sport')
    await press('first-run-primary-cta')
    expect(track.mock.calls).toEqual([
      ['first_run_step_viewed', { step: 'sport', step_index: 1 }],
      ['first_run_step_advanced', { step: 'sport', step_index: 1, sport_category_id: 1 }],
    ])
  })

  it('shows no tile for a sport this deployment has not seeded', async () => {
    await show(<FirstRunSport />)
    expect(screen.getByTestId('sport-row-general-fitness')).toBeTruthy()
    expect(screen.queryByTestId('sport-row-pickleball')).toBeNull()
    expect(screen.queryByTestId('sport-row-tennis')).toBeNull()
    expect(screen.queryByTestId('sport-row-golf')).toBeNull()
  })

  it('keeps the sport shown as picked when Continue comes before any tap', async () => {
    await show(<FirstRunSport />)
    expect(isOn(screen.getByTestId('sport-row-basketball'))).toBe(true)
    await press('first-run-primary-cta')
    expect(answers()?.sportId).toBe('basketball')
    expect(router.push).toHaveBeenCalledWith('/(first-run)/season')
    expect(track).toHaveBeenLastCalledWith('first_run_step_advanced', {
      step: 'sport',
      step_index: 1,
      sport_category_id: 2,
    })
  })

  it('goes back to the promise even without history', async () => {
    router.canGoBack.mockImplementation(() => false)
    await show(<FirstRunSport />)
    await press('first-run-back')
    expect(router.replace).toHaveBeenCalledWith('/(first-run)')
  })
})

describe('First Run season', () => {
  const fallback = seasonStartForWeeks(12, new Date())

  it('paints with the chosen sport and asks for its first event', async () => {
    await testDraft.seed({ answers: { sportId: 'soccer' } })
    await show(<FirstRunSeason />)
    expect(screen.getByTestId('first-run-title').props.children).toMatch(/^When is your /)
    expect(screen.getByTestId('first-run-step').props.children).toBe('2/6')
  })

  it('starts on the default date and stores it on Continue', async () => {
    await show(<FirstRunSeason />)
    expect(screen.getByTestId('season-date-display').props.children).toBe(
      formatSeasonDate(fallback)
    )
    expect(isOn(screen.getByTestId('season-choice-none'))).toBe(false)
    await press('first-run-primary-cta')
    expect(answers()?.seasonStart).toBe(fallback)
    expect(router.push).toHaveBeenCalledWith('/(first-run)/days')
    expect(track.mock.calls).toEqual([
      ['first_run_step_viewed', { step: 'season', step_index: 2 }],
      ['first_run_step_advanced', { step: 'season', step_index: 2, weeks_until_season: 12 }],
    ])
  })

  it('stores No set season as null, and a tap brings the last date back', async () => {
    const picked = seasonStartForWeeks(6, new Date())
    await testDraft.seed({ answers: { seasonStart: picked } })
    await show(<FirstRunSeason />)
    await press('season-choice-none')
    expect(answers()?.seasonStart).toBeNull()
    expect(screen.queryByTestId('season-date-display')).toBeNull()
    await press('season-choice-none')
    expect(answers()?.seasonStart).toBe(picked)
  })

  it('never states a season length', async () => {
    await show(<FirstRunSeason />)
    const text = renderedText(screen.toJSON())
    expect(text).not.toMatch(/\b\d+\s*-?\s*weeks?\b/i)
    expect(text).not.toMatch(/\$35/)
  })
})

describe('First Run days', () => {
  it('starts on Mon/Wed/Fri, saves a toggle, and stores the days on Continue', async () => {
    await show(<FirstRunDays />)
    expect(screen.getByTestId('training-days-summary').props.children).toBe('3 sessions a week')
    expect(isOn(screen.getByTestId('day-toggle-1'))).toBe(true)
    await press('day-toggle-2')
    expect(answers()?.trainingDays).toEqual([1, 2, 3, 5])
    expect(screen.getByTestId('training-days-list').props.children).toBe('Mon / Tue / Wed / Fri')
    await press('first-run-primary-cta')
    expect(router.push).toHaveBeenCalledWith('/(first-run)/equipment')
    expect(track.mock.calls).toEqual([
      ['first_run_step_viewed', { step: 'days', step_index: 3 }],
      ['first_run_step_advanced', { step: 'days', step_index: 3, training_days_per_week: 4 }],
    ])
  })

  it('keeps the last day on', async () => {
    await testDraft.seed({ answers: { trainingDays: [4] } })
    await show(<FirstRunDays />)
    await press('day-toggle-4')
    expect(answers()?.trainingDays).toEqual([4])
  })

  it('stores the preselected days when they are kept', async () => {
    await show(<FirstRunDays />)
    await press('first-run-primary-cta')
    expect(answers()?.trainingDays).toEqual([1, 3, 5])
  })

  it('asks only for the days: equipment has its own step', async () => {
    await show(<FirstRunDays />)
    expect(screen.queryByTestId('first-run-equipment')).toBeNull()
    expect(screen.getByTestId('first-run-step').props.children).toBe('3/6')
  })
})

describe('First Run equipment', () => {
  it('starts on Full gym as step 4 and stores it when kept', async () => {
    await show(<FirstRunEquipment />)
    expect(screen.getByTestId('first-run-title').props.children).toBe('What can you train with?')
    expect(screen.getByTestId('first-run-step').props.children).toBe('4/6')
    expect(isOn(screen.getByTestId('first-run-equipment-gym'))).toBe(true)
    expect(screen.queryByTestId('first-run-equipment-gear-band')).toBeNull()
    expect(answers()?.equipmentSetup).toBeUndefined()
    await press('first-run-primary-cta')
    expect((await testDraft.reopen()).answers).toMatchObject({
      equipmentSetup: { mode: 'gym', gear: [] },
      equipmentPreset: 'gym',
    })
    expect(router.push).toHaveBeenCalledWith('/(first-run)/about')
    expect(track.mock.calls).toEqual([
      ['first_run_step_viewed', { step: 'equipment', step_index: 4 }],
      ['first_run_step_advanced', { step: 'equipment', step_index: 4, equipment_preset: 'gym' }],
    ])
  })

  async function changeDuringContinue(action: string) {
    let finish!: () => void
    const waiting = new Promise<void>((resolve) => {
      finish = resolve
    })
    const save = jest.spyOn(testDraft.current, 'save')
    save.mockImplementationOnce(async () => {
      await waiting
      return testDraft.current.current()!
    })
    try {
      await press('first-run-primary-cta')
      expect(save).toHaveBeenCalled()
      await press(action)
      await act(async () => finish())
      expect(router.push).not.toHaveBeenCalled()
      expect(track.mock.calls.some(([event]) => event === 'first_run_step_advanced')).toBe(false)
    } finally {
      save.mockRestore()
    }
  }

  it('stays on Days when Back wins a delayed Continue', async () => {
    await show(<FirstRunEquipment />)
    await changeDuringContinue('first-run-back')
    expect(router.back).toHaveBeenCalledTimes(1)
  })

  it('cancels a pending advance when changing from Full gym to Some equipment', async () => {
    await show(<FirstRunEquipment />)
    await changeDuringContinue('first-run-equipment-home')
    expect(isDisabled(screen.getByTestId('first-run-primary-cta'))).toBe(true)
    await press('first-run-equipment-gear-band')
    await press('first-run-primary-cta')
    expect(router.push).toHaveBeenCalledTimes(1)
    expect(track.mock.calls.at(-1)).toEqual([
      'first_run_step_advanced',
      { step: 'equipment', step_index: 4, equipment_preset: 'home' },
    ])
  })

  it('cancels a pending advance when the last piece of gear is unchecked', async () => {
    await show(<FirstRunEquipment />)
    await press('first-run-equipment-home')
    await press('first-run-equipment-gear-band')
    await changeDuringContinue('first-run-equipment-gear-band')
    expect(isDisabled(screen.getByTestId('first-run-primary-cta'))).toBe(true)
  })

  it('keeps rapid gear taps through an immediate Continue', async () => {
    await show(<FirstRunEquipment />)
    await press('first-run-equipment-home')
    await press('first-run-equipment-gear-band')
    await act(async () => {
      fireEvent.press(screen.getByTestId('first-run-equipment-gear-bench'))
      fireEvent.press(screen.getByTestId('first-run-equipment-gear-dumbbell'))
      fireEvent.press(screen.getByTestId('first-run-primary-cta'))
    })
    const saved = (await testDraft.reopen()).answers
    expect(saved.equipmentSetup?.gear.slice().sort()).toEqual(['band', 'bench', 'dumbbell'])
    expect(router.push).toHaveBeenCalledWith('/(first-run)/about')
  })

  it('waits for gear under Some equipment, then stores what is ticked', async () => {
    await show(<FirstRunEquipment />)
    await press('first-run-equipment-home')
    expect(answers()?.equipmentSetup).toEqual({ mode: 'home', gear: [] })
    expect(isOn(screen.getByTestId('first-run-equipment-home'))).toBe(true)
    expect(screen.getAllByRole('checkbox')).toHaveLength(8)
    expect(screen.getByLabelText('Medicine ball')).toBeTruthy()
    expect(screen.getByTestId('first-run-equipment-feedback').props.children).toBe(
      'Choose your gear or select Bodyweight.'
    )
    expect(isDisabled(screen.getByTestId('first-run-primary-cta'))).toBe(true)
    await press('first-run-primary-cta')
    expect(router.push).not.toHaveBeenCalled()

    await press('first-run-equipment-gear-dumbbell')
    await press('first-run-equipment-gear-band')
    expect(screen.queryByTestId('first-run-equipment-feedback')).toBeNull()
    await press('first-run-equipment-gear-dumbbell')
    await press('first-run-primary-cta')
    expect((await testDraft.reopen()).answers).toMatchObject({
      equipmentSetup: { mode: 'home', gear: ['band'] },
      equipmentPreset: 'home',
      homeGear: ['band'],
    })
    expect(router.push).toHaveBeenCalledWith('/(first-run)/about')
    expect(track.mock.calls.at(-1)).toEqual([
      'first_run_step_advanced',
      { step: 'equipment', step_index: 4, equipment_preset: 'home' },
    ])
    expect(JSON.stringify(track.mock.calls)).not.toMatch(/band|dumbbell/)
  })

  it('keeps ticked gear through another choice, Back and a relaunch', async () => {
    await show(<FirstRunEquipment />)
    await press('first-run-equipment-home')
    await press('first-run-equipment-gear-bench')
    await press('first-run-equipment-gear-box')
    await press('first-run-equipment-gym')
    expect(answers()?.equipmentSetup).toEqual({ mode: 'gym', gear: [] })
    expect(screen.queryByTestId('first-run-equipment-gear-bench')).toBeNull()
    await press('first-run-equipment-bodyweight')
    expect(answers()?.equipmentSetup).toEqual({ mode: 'home', gear: [] })
    expect(isOn(screen.getByTestId('first-run-equipment-bodyweight'))).toBe(true)
    expect(isDisabled(screen.getByTestId('first-run-primary-cta'))).toBe(false)

    // Back and forward again: the screen remounts from the draft
    screen.unmount()
    await show(<FirstRunEquipment />)
    expect(isOn(screen.getByTestId('first-run-equipment-bodyweight'))).toBe(true)
    await press('first-run-equipment-home')
    expect(isOn(screen.getByTestId('first-run-equipment-gear-bench'))).toBe(true)
    expect(isOn(screen.getByTestId('first-run-equipment-gear-box'))).toBe(true)
    expect(isOn(screen.getByTestId('first-run-equipment-gear-band'))).toBe(false)
    expect(answers()?.equipmentSetup).toEqual({ mode: 'home', gear: ['bench', 'box'] })
    expect((await testDraft.reopen()).answers.homeGear).toEqual(['bench', 'box'])
  })

  it('reads a draft from before the step: valid gear only, under Some equipment', async () => {
    await testDraft.seed({
      answers: { equipmentSetup: { mode: 'home', gear: ['bench', 'bad', 'bench'] } },
    })
    await show(<FirstRunEquipment />)
    expect(isOn(screen.getByTestId('first-run-equipment-home'))).toBe(true)
    expect(isOn(screen.getByTestId('first-run-equipment-gear-bench'))).toBe(true)
    expect(answers()?.equipmentSetup).toEqual({ mode: 'home', gear: ['bench'] })
    expect(screen.getByTestId('first-run-progress-val-gear').props.children).toBe('SOME')
  })

  it('goes back to the days', async () => {
    router.canGoBack.mockImplementation(() => false)
    await show(<FirstRunEquipment />)
    await press('first-run-back')
    expect(router.replace).toHaveBeenCalledWith('/(first-run)/days')
  })
})

describe('First Run about', () => {
  beforeEach(() => {
    mockRestrictionData.clear()
    mockRestriction = mockNewRestriction()
  })

  async function answerBirth(month: number, year: string) {
    await act(async () => {
      fireEvent.press(screen.getByTestId(`birth-month-${month}`))
    })
    await act(async () => {
      fireEvent.changeText(screen.getByTestId('birth-year-input'), year)
    })
  }

  it('turns the birth month into an age group and saves only the group', async () => {
    await show(<FirstRunAbout />)
    expect(isDisabled(screen.getByTestId('first-run-primary-cta'))).toBe(true)
    await answerBirth(1, '1995')
    await press('first-run-primary-cta')
    expect(router.push).not.toHaveBeenCalled()
    await press('years-choice-new')
    expect(answers()?.years).toBe('new')
    expect(isDisabled(screen.getByTestId('first-run-primary-cta'))).toBe(false)
    await press('first-run-primary-cta')
    expect(router.push).toHaveBeenCalledWith('/(first-run)/reveal')
    expect(answers()).toEqual({ years: 'new', ageGroup: '18-35', ageCheck: 1 })
    expect(JSON.stringify(testDraft.current.current())).not.toMatch(/1995|birth/i)
    expect(track.mock.calls).toEqual([
      ['first_run_step_viewed', { step: 'about', step_index: 5 }],
      ['first_run_step_advanced', { step: 'about', step_index: 5, age_group: '18-35' }],
    ])
    expect(JSON.stringify(track.mock.calls)).not.toMatch(/1995/)
  })

  it('gives a youth answer the youth group', async () => {
    await testDraft.seed({ answers: { years: '1-2' } })
    await show(<FirstRunAbout />)
    const now = new Date()
    // Born this month 15 years ago: 14 for at least a month, under 18.
    await answerBirth(now.getMonth() + 1, String(now.getFullYear() - 15))
    await press('first-run-primary-cta')
    expect(answers()?.ageGroup).toBe('14-17')
    expect(answers()?.ageCheckedMonth).toBe(checkMonth(now))
  })

  it('shows an impossible answer inline without restricting', async () => {
    await testDraft.seed({ answers: { years: 'new' } })
    await show(<FirstRunAbout />)
    await answerBirth(3, String(new Date().getFullYear() + 1))
    await press('first-run-primary-cta')
    expect(screen.getByTestId('birth-error')).toBeTruthy()
    expect(router.push).not.toHaveBeenCalled()
    expect(mockRestrictionData.size).toBe(0)
    expect(answers()?.ageGroup).toBeUndefined()
  })

  it('restricts the device after an underage answer, across a restart, with support', async () => {
    await testDraft.seed({ answers: { years: 'new', ageGroup: '18-35', ageCheck: 1 } })
    await show(<FirstRunAbout />)
    const now = new Date()
    const year = String(now.getFullYear() - 14)
    // The 14th birthday month itself is still underage.
    await answerBirth(now.getMonth() + 1, year)
    await press('first-run-primary-cta')
    expect(router.push).not.toHaveBeenCalled()
    expect(answers()?.ageGroup).toBeUndefined()
    expect(answers()?.ageCheck).toBeUndefined()
    expect(screen.getByTestId('first-run-about-screen-restricted')).toBeTruthy()
    expect(screen.queryByTestId('birth-year-input')).toBeNull()
    // Only the moment of the restriction is kept, never the birth month or year.
    // (A millisecond timestamp can contain the year's digits, so match its shape.)
    expect([...mockRestrictionData.values()]).toEqual([expect.stringMatching(/^\d{13}$/)])

    // Restart: a fresh restriction over the same storage stays closed.
    screen.unmount()
    mockRestriction = mockNewRestriction()
    await show(<FirstRunAbout />)
    expect(screen.getByTestId('first-run-about-screen-restricted')).toBeTruthy()
    expect(screen.getByTestId('about-contact-support')).toBeTruthy()
  })

  it.each(['foreground', 'timer'])('reopens the mounted step at expiry on %s', async (mode) => {
    jest.useFakeTimers()
    const listener = jest.mocked(AppState.addEventListener)
    listener.mockClear()
    try {
      const start = Date.now()
      await mockRestriction.restrict(start)
      await show(<FirstRunAbout />)
      expect(screen.getByTestId('first-run-about-screen-restricted')).toBeTruthy()
      await act(async () => {
        if (mode === 'foreground') {
          jest.setSystemTime(retryAtFor(start))
          for (const [event, callback] of listener.mock.calls) {
            if (event === 'change') callback('active')
          }
        } else {
          await jest.advanceTimersByTimeAsync(retryAtFor(start) - start)
        }
      })
      expect(screen.getByTestId('birth-year-input')).toBeTruthy()
    } finally {
      screen.unmount()
      listener.mockClear()
      jest.useRealTimers()
    }
  })

  it('persists the pause before attempting to clear an old checked draft', async () => {
    await testDraft.seed({ answers: { years: 'new', ageGroup: '18-35', ageCheck: 1 } })
    await show(<FirstRunAbout />)
    await answerBirth(1, String(new Date().getFullYear() - 10))
    const save = jest.spyOn(testDraft.current, 'save').mockImplementationOnce(async () => {
      expect(mockRestrictionData.size).toBe(1)
      return testDraft.current.current()!
    })
    await press('first-run-primary-cta')
    expect(save).toHaveBeenCalled()
    expect(screen.getByTestId('first-run-about-screen-restricted')).toBeTruthy()
    save.mockRestore()
  })

  it('continues with a checked group and empty birth fields', async () => {
    await testDraft.seed({ answers: { ageGroup: '36+', ageCheck: 1, years: '3+' } })
    await show(<FirstRunAbout />)
    expect(isOn(screen.getByTestId('years-choice-3+'))).toBe(true)
    await press('first-run-primary-cta')
    expect(router.push).toHaveBeenCalledWith('/(first-run)/reveal')
  })

  it('asks again when the draft group has no check behind it', async () => {
    await testDraft.seed({ answers: { ageGroup: '36+', years: '3+' } })
    await show(<FirstRunAbout />)
    expect(isDisabled(screen.getByTestId('first-run-primary-cta'))).toBe(true)
  })
})
