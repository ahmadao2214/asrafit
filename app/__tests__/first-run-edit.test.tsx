import React, { createContext, useContext, useEffect, useSyncExternalStore } from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react-native'
import { Text, View } from 'react-native'
import { testDraft, Wrapper as wrapper } from '../../jest/firstRunTestUtils'
import { analytics } from '../../lib/analytics'
import type { FirstRunAnswers } from '../../lib/firstRun'

jest.mock('../../lib/firstRunStorage', () => ({
  get firstRunDraft() {
    return jest.requireActual('../../jest/firstRunTestUtils').testDraft.current
  },
}))
jest.mock('convex/react', () => ({
  useQuery: () => jest.requireActual('../../jest/firstRunTestUtils').SPORTS,
}))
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
jest.mock('../../hooks/useSavePlanSheet', () => ({
  useSavePlanSheet: () => ({ open: false, show: () => {}, onOpenChange: () => {} }),
}))

// A real stack, as the native one keeps it: the pages behind stay mounted, and
// only the one in front runs its focus effects.
interface Entry {
  key: number
  pathname: string
  params: Record<string, string>
}
type Target = string | { pathname: string; params?: Record<string, string> }
const mockStack = {
  entries: [] as Entry[],
  listeners: new Set<() => void>(),
  next: 0,
  set(entries: Entry[]) {
    mockStack.entries = entries
    mockStack.listeners.forEach((listener) => listener())
  },
  entry(to: Target): Entry {
    const { pathname, params = {} } = typeof to === 'string' ? { pathname: to } : to
    return { key: mockStack.next++, pathname, params }
  },
}
const mockPage = createContext<Entry | null>(null)
const mockRouter = {
  push: (to: Target) => mockStack.set([...mockStack.entries, mockStack.entry(to)]),
  replace: (to: Target) => mockStack.set([...mockStack.entries.slice(0, -1), mockStack.entry(to)]),
  back: () => mockStack.set(mockStack.entries.slice(0, -1)),
  canGoBack: () => mockStack.entries.length > 1,
  // Pops to the page, or takes this page's place when it isn't in the stack.
  dismissTo: (to: Target) => {
    const target = mockStack.entry(to)
    const at = mockStack.entries.findLastIndex((entry) => entry.pathname === target.pathname)
    if (at === -1) mockRouter.replace(to)
    else {
      const kept = { ...mockStack.entries[at], params: target.params }
      mockStack.set([...mockStack.entries.slice(0, at), kept])
    }
  },
}
const mockFocusEffect = (effect: () => void | (() => void)) => {
  const page = useContext(mockPage)
  const front = mockStack.entries.at(-1)?.key === page?.key
  useEffect(() => (front ? effect() : undefined), [effect, front])
}
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) => mockFocusEffect(effect),
  useRouter: () => mockRouter,
  useLocalSearchParams: () =>
    jest.requireActual<typeof React>('react').useContext(mockPage)?.params ?? {},
  Redirect: ({ href }: { href: Target }) => {
    mockFocusEffect(() => mockRouter.replace(href))
    return null
  },
}))

/* eslint-disable import/first */
import FirstRunSport from '../(first-run)/sport'
import FirstRunSeason from '../(first-run)/season'
import FirstRunDays from '../(first-run)/days'
import FirstRunEquipment from '../(first-run)/equipment'
import FirstRunAbout from '../(first-run)/about'
import FirstRunReveal from '../(first-run)/reveal'
/* eslint-enable import/first */

const PAGES: Record<string, React.ComponentType> = {
  '/(first-run)/sport': FirstRunSport,
  '/(first-run)/season': FirstRunSeason,
  '/(first-run)/days': FirstRunDays,
  '/(first-run)/equipment': FirstRunEquipment,
  '/(first-run)/about': FirstRunAbout,
  '/(first-run)/reveal': FirstRunReveal,
}

function App() {
  const entries = useSyncExternalStore(
    (listener) => {
      mockStack.listeners.add(listener)
      return () => mockStack.listeners.delete(listener)
    },
    () => mockStack.entries
  )
  return entries.map((entry, i) => {
    const Page = PAGES[entry.pathname]
    return (
      <mockPage.Provider key={entry.key} value={entry}>
        <View testID={i === entries.length - 1 ? 'front' : 'behind'}>
          {Page ? <Page /> : <Text>{entry.pathname}</Text>}
        </View>
      </mockPage.Provider>
    )
  })
}

const done: FirstRunAnswers = {
  sportId: 'basketball',
  seasonStart: null,
  trainingDays: [1, 3, 5],
  equipmentSetup: { mode: 'gym', gear: [] },
  equipmentPreset: 'gym',
  ageGroup: '18-35',
  ageCheck: 1,
  years: '1-2',
  strengthTrainingExperience: '3+',
}
const settle = () => act(async () => {})
const front = () => within(screen.getByTestId('front'))
const press = async (id: string) => {
  await act(async () => {
    fireEvent.press(front().getByTestId(id))
  })
  await settle()
}
const path = () =>
  mockStack.entries.map(
    ({ pathname, params }) => pathname.replace('/(first-run)/', '') + (params.edit ? '?edit' : '')
  )
const answers = () => testDraft.current.current()?.answers
const track = jest.spyOn(analytics, 'track')

async function open(route: string, seed: Parameters<typeof testDraft.seed>[0]) {
  testDraft.reset()
  await testDraft.seed(seed)
  mockStack.set([mockStack.entry(`/(first-run)/${route}`)])
  render(<App />, { wrapper })
  await settle()
  track.mockClear()
}

describe('editing from the finish', () => {
  it('changes the sport, asks its years, and lands on the one finish', async () => {
    await open('reveal', { answers: done, lastStep: 'reveal' })
    await press('first-run-reveal-sport')
    await press('sport-row-soccer')
    expect(answers()?.years).toBeUndefined()
    await press('first-run-primary-cta')

    expect(path()).toEqual(['reveal', 'sport?edit', 'about?edit'])
    expect(front().getByText('Years of soccer training')).toBeTruthy()
    expect(front().getByText('Done')).toBeTruthy()
    // Only the sport's years are open again; the checked age and strength answer stand.
    await press('years-choice-3+')
    await press('first-run-primary-cta')

    expect(path()).toEqual(['reveal?edit'])
    expect(front().getByTestId('first-run-title').props.children).toBe('Your soccer plan')
    expect(answers()).toMatchObject({
      years: '3+',
      ageGroup: '18-35',
      strengthTrainingExperience: '3+',
    })
    // No second trip through the funnel, and a relaunch still opens the finish.
    expect(track).not.toHaveBeenCalled()
    expect(testDraft.current.current()?.lastStep).toBe('reveal')
  })

  it('still asks for the years, as part of the edit, when Back leaves the new sport', async () => {
    await open('reveal', { answers: done, lastStep: 'reveal' })
    await press('first-run-reveal-sport')
    await press('sport-row-soccer')
    await press('first-run-back')
    expect(path()).toEqual(['about?edit'])
    await press('years-choice-new')
    await press('first-run-primary-cta')
    expect(path()).toEqual(['reveal?edit'])
    expect(track).not.toHaveBeenCalled()
  })

  it('goes straight back when the sport is kept', async () => {
    await open('reveal', { answers: done, lastStep: 'reveal' })
    await press('first-run-reveal-sport')
    await press('sport-row-basketball')
    await press('first-run-primary-cta')
    expect(path()).toEqual(['reveal?edit'])
    expect(answers()?.years).toBe('1-2')
  })

  it('changes the first game and comes back', async () => {
    await open('reveal', { answers: done, lastStep: 'reveal' })
    const value = () => front().getByTestId('first-run-reveal-season-value').props.children
    expect(value()).toBe('No set season')
    await press('first-run-reveal-season')
    expect(path()).toEqual(['reveal', 'season?edit'])
    expect(front().getByText('Done')).toBeTruthy()
    await press('season-choice-none')
    await press('first-run-primary-cta')
    expect(path()).toEqual(['reveal?edit'])
    expect(value()).toMatch(/^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}$/)
    expect(track).not.toHaveBeenCalled()
  })
})

describe('a draft from before the equipment step', () => {
  const { equipmentSetup, equipmentPreset, ...older } = done

  it('unfinished on About, answers Equipment before the finish', async () => {
    expect([equipmentSetup, equipmentPreset]).toEqual([{ mode: 'gym', gear: [] }, 'gym'])
    await open('about', { answers: older, lastStep: 'about' })
    expect(path()).toEqual(['equipment'])
    expect(answers()?.equipmentSetup).toBeUndefined()
    await press('first-run-equipment-bodyweight')
    await press('first-run-primary-cta')
    expect(path()).toEqual(['equipment', 'about'])
    await press('first-run-primary-cta')
    expect(path()).toEqual(['equipment', 'about', 'reveal'])
    expect(front().getByTestId('first-run-reveal-equipment-value').props.children).toBe(
      'Bodyweight'
    )
  })

  it('already finished, stays on the finish and can be saved', async () => {
    await open('reveal', { answers: older, lastStep: 'reveal' })
    expect(path()).toEqual(['reveal'])
    expect(front().getByTestId('first-run-reveal-save-plan')).toBeTruthy()
  })
})
