import React from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react-native'
import { testDraft, Wrapper as wrapper } from '../../jest/firstRunTestUtils'
import { stack, StackApp, stackPath } from '../../jest/firstRunStack'
import type { FirstRunAnswers } from '../../lib/firstRun'
import { clearFirstRunGender } from '../../lib/firstRunGender'

jest.mock('../../lib/firstRunStorage', () => ({
  get firstRunDraft() {
    return jest.requireActual('../../jest/firstRunTestUtils').testDraft.current
  },
}))
jest.mock('convex/react', () => ({
  // Every sport here has a field but General Fitness
  useQuery: () =>
    jest.requireActual('../../jest/firstRunTestUtils').SPORTS.map((sport: { _id: string }) => ({
      ...sport,
      asksPosition: sport._id !== 'fitness',
    })),
  useQueries: () => ({}),
}))
jest.mock('@clerk/clerk-expo', () => ({ useUser: () => ({ isLoaded: true, user: null }) }))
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

jest.mock('expo-router', () => jest.requireActual('../../jest/firstRunStack').stackRouterMock())

/* eslint-disable import/first */
import FirstRunSport from '../(first-run)/sport'
import FirstRunPosition from '../(first-run)/position'
import FirstRunSeason from '../(first-run)/season'
import FirstRunDays from '../(first-run)/days'
import FirstRunEquipment from '../(first-run)/equipment'
import FirstRunAbout from '../(first-run)/about'
import FirstRunReveal from '../(first-run)/reveal'
/* eslint-enable import/first */

const PAGES: Record<string, React.ComponentType> = {
  '/(first-run)/sport': FirstRunSport,
  '/(first-run)/position': FirstRunPosition,
  '/(first-run)/season': FirstRunSeason,
  '/(first-run)/days': FirstRunDays,
  '/(first-run)/equipment': FirstRunEquipment,
  '/(first-run)/about': FirstRunAbout,
  '/(first-run)/reveal': FirstRunReveal,
}

const done: FirstRunAnswers = {
  sportId: 'basketball',
  position: 'guard',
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
/** The answers wait in a sheet on the finish, drawn over the pages and not in one. */
const editAnswer = async (id: string) => {
  await press('first-run-reveal-edit-answers')
  await act(async () => {
    fireEvent.press(screen.getByTestId(`first-run-reveal-${id}`))
  })
  await settle()
}
/** What the finish says an answer is. */
const answerValue = async (id: string) => {
  await press('first-run-reveal-edit-answers')
  const value = screen.getByTestId(`first-run-reveal-${id}-value`).props.children
  await act(async () => {
    fireEvent.press(screen.getByTestId('first-run-reveal-answers-done'))
  })
  await settle()
  return value
}
const answers = () => testDraft.current.current()?.answers
const cta = () => front().getByTestId('first-run-primary-cta')
const category = () => front().getByTestId('first-run-reveal-category').props.children

async function open(route: string, seed: Parameters<typeof testDraft.seed>[0]) {
  testDraft.reset()
  await testDraft.seed(seed)
  stack.set([stack.entry(`/(first-run)/${route}`)])
  render(<StackApp pages={PAGES} />, { wrapper })
  await settle()
}

describe('the position step (#499)', () => {
  it('comes after the sport, waits for an answer, and goes on to the season', async () => {
    await open('sport', { answers: {}, lastStep: 'sport' })
    await press('sport-row-soccer')
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['sport', 'position'])
    expect(front().getByText('What do you play most?')).toBeTruthy()
    expect(cta().props.accessibilityState.disabled).toBe(true)
    await press('position-picker-goalkeeper')
    expect(answers()?.position).toBe('goalkeeper')
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['sport', 'position', 'season'])
  })

  it('takes "Not sure yet" for an answer', async () => {
    await open('position', { answers: { sportId: 'soccer' }, lastStep: 'position' })
    await press('position-picker-unsure')
    expect(answers()?.position).toBeNull()
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['position', 'season'])
  })

  it('is skipped by a sport with nothing to ask', async () => {
    await open('sport', { answers: {}, lastStep: 'sport' })
    await press('sport-row-general-fitness')
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['sport', 'season'])
  })

  it('sets the plan the finish shows, and the finish opens it again', async () => {
    await open('reveal', { answers: done, lastStep: 'reveal' })
    expect(category()).toBe('GUARD')
    await editAnswer('position')
    expect(stackPath()).toEqual(['reveal', 'position?edit'])
    await press('position-picker-center')
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['reveal?edit'])
    expect(category()).toBe('CENTER')
    expect(answers()?.years).toBe('1-2')
  })

  it('is forgotten with the sport: a new sport asks its own', async () => {
    await open('reveal', { answers: done, lastStep: 'reveal' })
    await editAnswer('sport')
    await press('sport-row-soccer')
    expect(answers()?.position).toBeUndefined()
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['reveal', 'sport?edit', 'position?edit'])
    await press('position-picker-unsure')
    await press('first-run-primary-cta')
    expect(stackPath().at(-1)).toBe('about?edit')
    await press('years-choice-3+')
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['reveal?edit'])
    expect(category()).toBe('ENDURANCE · ADVANCED')
  })

  it('is asked of a finished draft from before the question', async () => {
    const { position, ...older } = done
    expect(position).toBe('guard')
    await open('reveal', { answers: older, lastStep: 'reveal' })
    expect(stackPath()).toEqual(['position?edit'])
    await press('position-picker-forward')
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['reveal?edit'])
    expect(category()).toBe('FORWARD')
  })

  it('does not repeat the later questions when it turns on after they were answered', async () => {
    const { position: _, ageGroup: __, ageCheck: ___, ...expired } = done
    for (const older of [{ ...done, position: undefined }, expired]) {
      await open('reveal', { answers: older, lastStep: 'about' })
      expect(stackPath()).toEqual(['position?edit'])
      screen.unmount()
    }
  })
})
