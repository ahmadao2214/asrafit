import React from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react-native'
import { testDraft, Wrapper as wrapper } from '../../jest/firstRunTestUtils'
import { stack, StackApp, stackPath } from '../../jest/firstRunStack'
import { analytics } from '../../lib/analytics'
import { toIsoDate, type FirstRunAnswers } from '../../lib/firstRun'
import { clearFirstRunGender } from '../../lib/firstRunGender'

jest.mock('../../lib/firstRunStorage', () => ({
  get firstRunDraft() {
    return jest.requireActual('../../jest/firstRunTestUtils').testDraft.current
  },
}))
jest.mock('convex/react', () => ({
  useQuery: () => jest.requireActual('../../jest/firstRunTestUtils').SPORTS,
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
import FirstRunSeason from '../(first-run)/season'
import FirstRunDays from '../(first-run)/days'
import FirstRunEquipment from '../(first-run)/equipment'
import FirstRunAbout from '../(first-run)/about'
import FirstRunReveal from '../(first-run)/reveal'
import { FirstRunStageProvider } from '../../components/screens/onboarding/FirstRunStage'
/* eslint-enable import/first */

const PAGES: Record<string, React.ComponentType> = {
  '/(first-run)/sport': FirstRunSport,
  '/(first-run)/season': FirstRunSeason,
  '/(first-run)/days': FirstRunDays,
  '/(first-run)/equipment': FirstRunEquipment,
  '/(first-run)/about': FirstRunAbout,
  '/(first-run)/reveal': FirstRunReveal,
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
const track = jest.spyOn(analytics, 'track')

async function open(route: string, seed: Parameters<typeof testDraft.seed>[0], staged = false) {
  testDraft.reset()
  await testDraft.seed(seed)
  stack.set([stack.entry(`/(first-run)/${route}`)])
  const app = <StackApp pages={PAGES} />
  render(staged ? <FirstRunStageProvider>{app}</FirstRunStageProvider> : app, { wrapper })
  await settle()
  track.mockClear()
}

describe('editing from the finish', () => {
  it('changes the sport, asks its years, and lands on the one finish', async () => {
    await open('reveal', { answers: done, lastStep: 'reveal' })
    await editAnswer('sport')
    await press('sport-row-soccer')
    expect(answers()?.years).toBeUndefined()
    await press('first-run-primary-cta')

    expect(stackPath()).toEqual(['reveal', 'sport?edit', 'about?edit'])
    expect(front().getByText('Years of soccer training')).toBeTruthy()
    expect(front().getByText('Done')).toBeTruthy()
    // Only the sport's years are open again; the checked age and strength answer stand.
    await press('years-choice-3+')
    await press('first-run-primary-cta')

    expect(stackPath()).toEqual(['reveal?edit'])
    expect(await answerValue('sport')).toBe('Soccer')
    expect(front().getByTestId('first-run-reveal-category').props.children).toBe(
      'ENDURANCE · ADVANCED'
    )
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
    await editAnswer('sport')
    await press('sport-row-soccer')
    await press('first-run-back')
    expect(stackPath()).toEqual(['about?edit'])
    await press('years-choice-new')
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['reveal?edit'])
    expect(track).not.toHaveBeenCalled()
  })

  it('goes straight back when the sport is kept', async () => {
    await open('reveal', { answers: done, lastStep: 'reveal' })
    await editAnswer('sport')
    await press('sport-row-basketball')
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['reveal?edit'])
    expect(answers()?.years).toBe('1-2')
  })

  it('shows a tapped phase on the real figure, with its words', async () => {
    await open('reveal', { answers: done, lastStep: 'reveal' })
    const cue = () => front().getByTestId('first-run-reveal-cue').props.children
    for (const [i, words] of ['Master the base.', 'Add speed.', 'Take it to the rim.'].entries()) {
      await press(`first-run-reveal-phase-${i}`)
      expect(cue()).toBe(words)
    }
  })

  it('adds a gender from the finish, which changes the athlete and not the draft', async () => {
    clearFirstRunGender()
    await open('reveal', { answers: done, lastStep: 'reveal' })
    expect(await answerValue('about')).toBe('18–35 · 1–2 years')
    await editAnswer('about')
    expect(stackPath()).toEqual(['reveal', 'about?edit'])
    await press('about-gender-female')
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['reveal?edit'])
    expect(await answerValue('about')).toBe('18–35 · 1–2 years · Female')
    expect(JSON.stringify(testDraft.current.current())).not.toMatch(/gender|female/i)
    expect(track).not.toHaveBeenCalled()
  })
})

describe('tapping an answer in the scorebug', () => {
  /** On the page in front, or on the stage and sheets over it. */
  const tap = async (id: string) => {
    await act(async () => {
      fireEvent.press(front().queryByTestId(id) ?? screen.getByTestId(id))
    })
    await settle()
  }
  const { ageGroup: _group, ageCheck: _check, ...unchecked } = done

  it('goes back to that answer and on again, with nothing lost and the birth picks in memory only', async () => {
    await open('sport', { answers: unchecked, lastStep: 'sport' }, true)
    for (let i = 0; i < 4; i++) await tap('first-run-primary-cta')
    expect(stackPath()).toEqual(['sport', 'season', 'days', 'equipment', 'about'])
    await tap('birth-month-field')
    await tap('birth-month-3')
    await tap('birth-year-field')
    await tap('birth-year-2001')

    await tap('first-run-progress-cell-season')
    expect(stackPath()).toEqual(['sport', 'season'])
    expect(answers()).toMatchObject(unchecked)
    // The later answers still show, and still open.
    await tap('first-run-progress-cell-equipment')
    expect(stackPath()).toEqual(['sport', 'season', 'equipment'])
    await tap('first-run-primary-cta')
    expect(screen.getByLabelText('Birth month, March')).toBeTruthy()
    expect(JSON.stringify(testDraft.current.current())).not.toMatch(/2001|birth/i)

    await tap('first-run-primary-cta')
    expect(stackPath().at(-1)).toBe('reveal')
    expect(answers()?.ageGroup).toBe('18-35')
    // The check is the last thing to see them.
    await tap('first-run-back')
    expect(await screen.findByLabelText('Birth month, not answered')).toBeTruthy()
    // Every page and both pickers: more than CI's five seconds can hold.
  }, 20_000)

  it('opens a skipped question in its place, so Back never leads forward', async () => {
    await open('season', { answers: done, lastStep: 'season' }, true)
    await tap('first-run-progress-cell-equipment')
    await tap('first-run-primary-cta')
    expect(stackPath()).toEqual(['season', 'equipment', 'about'])
    await tap('first-run-progress-cell-days')
    expect(stackPath()).toEqual(['season', 'days'])
    await tap('first-run-back')
    expect(stackPath()).toEqual(['season'])
  })

  it('opens a question once for a double tap, and in order after a relaunch', async () => {
    await open('days', { answers: done, lastStep: 'days' }, true)
    const cell = screen.getByTestId('first-run-progress-cell-equipment')
    await act(async () => {
      fireEvent.press(cell)
      fireEvent.press(cell)
    })
    expect(stackPath()).toEqual(['days', 'equipment'])
    // Season was never in this stack.
    await tap('first-run-progress-cell-season')
    expect(stackPath()).toEqual(['season'])
  })

  it('stays one edit from the finish, whichever answer it ends on', async () => {
    await open('reveal', { answers: done, lastStep: 'reveal' }, true)
    await editAnswer('days')
    await tap('first-run-progress-cell-equipment')
    expect(stackPath()).toEqual(['reveal', 'equipment?edit'])
    await tap('first-run-equipment-bodyweight')
    await tap('first-run-primary-cta')
    expect(stackPath()).toEqual(['reveal?edit'])
    expect(answers()?.equipmentPreset).toBe('bodyweight')
    expect(track).not.toHaveBeenCalled()
  })
})

describe('a saved date that has passed', () => {
  const passed = { ...done, seasonStart: toIsoDate(new Date()) }
  // The circle is drawn for the eye only, so it is hidden from the queries by default.
  const circled = () =>
    front()
      .queryAllByTestId(/^season-day-.*-circle$/, { includeHiddenElements: true })
      .map((circle) => circle.props.testID)

  it('opens the date question again from the finish, with nothing picked', async () => {
    await open('reveal', { answers: passed, lastStep: 'reveal' })
    expect(stackPath()).toEqual(['season?edit'])
    expect(circled()).toEqual([])
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['season?edit'])
    await press('season-choice-none')
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['reveal?edit'])
    expect(answers()?.seasonStart).toBeNull()
  })

  it('asks only that question again when they were still on About', async () => {
    await open('about', { answers: passed, lastStep: 'about' })
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['about', 'season?edit'])
  })

  it('drops the pick when its day comes while the date question is open', async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 21, 23, 59, 59) })
    try {
      await open('season', { answers: { sportId: 'basketball' }, lastStep: 'season' })
      await press('season-day-2026-12-22')
      const next = () => front().getByTestId('first-run-primary-cta').props.accessibilityState
      expect(circled()).toEqual(['season-day-2026-12-22-circle'])
      expect(next()?.disabled).toBeFalsy()
      await act(async () => {
        jest.advanceTimersByTime(3000)
      })
      expect(circled()).toEqual([])
      expect(next()?.disabled).toBe(true)
      await press('season-day-2026-12-23')
      expect(next()?.disabled).toBeFalsy()
      await press('first-run-primary-cta')
      expect(stackPath()).toEqual(['season', 'days'])
      expect(answers()?.seasonStart).toBe('2026-12-23')
    } finally {
      jest.useRealTimers()
    }
  })
})

describe('coming back to the days step', () => {
  it('compares the week with the days that were kept, not the ones it first opened on', async () => {
    await open('days', { answers: done, lastStep: 'days' })
    const moved = () =>
      ['1', '2', '3', '5'].filter((day) =>
        / (was \w{3}|added to your week)$/.test(
          front().getByTestId(`day-toggle-${day}`).props.accessibilityValue.text
        )
      )
    expect(moved()).toEqual([])
    await press('day-toggle-2')
    expect(moved()).not.toEqual([])
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['days', 'equipment'])
    await press('first-run-back')
    expect(stackPath()).toEqual(['days'])
    expect(answers()?.trainingDays).toEqual([1, 2, 3, 5])
    expect(moved()).toEqual([])
  })
})

describe('a draft from before the equipment step', () => {
  const { equipmentSetup, equipmentPreset, ...older } = done

  it('unfinished on About, answers Equipment before the finish', async () => {
    expect([equipmentSetup, equipmentPreset]).toEqual([{ mode: 'gym', gear: [] }, 'gym'])
    await open('about', { answers: older, lastStep: 'about' })
    expect(stackPath()).toEqual(['equipment'])
    expect(answers()?.equipmentSetup).toBeUndefined()
    await press('first-run-equipment-bodyweight')
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['equipment', 'about'])
    await press('first-run-primary-cta')
    expect(stackPath()).toEqual(['equipment', 'about', 'reveal'])
    expect(await answerValue('equipment')).toBe('Bodyweight')
  })

  it('already finished, stays on the finish and can be saved', async () => {
    await open('reveal', { answers: older, lastStep: 'reveal' })
    expect(stackPath()).toEqual(['reveal'])
    expect(front().getByTestId('first-run-reveal-save-plan')).toBeTruthy()
  })
})
