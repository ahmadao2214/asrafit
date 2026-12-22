import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { testDraft, Wrapper as wrapper } from '../../jest/firstRunTestUtils'
import { renderedText, resetRouter, router } from '../../jest/firstRunRouteMocks'
import { analytics } from '../../lib/analytics'
import {
  checkMonth,
  dayLabel,
  firstTrainingDate,
  formatSeasonDate,
  seasonStartForWeeks,
  type CompleteFirstRunAnswers,
} from '../../lib/firstRun'

jest.mock('../../lib/firstRunStorage', () => ({
  get firstRunDraft() {
    return jest.requireActual('../../jest/firstRunTestUtils').testDraft.current
  },
}))
// The real package keeps a port open, so Jest never exits.
jest.mock('@clerk/clerk-expo', () => ({ useUser: () => ({ isLoaded: true, user: null }) }))
jest.mock('convex/react', () => ({
  useQuery: (fn: unknown) =>
    jest.requireActual('convex/server').getFunctionName(fn) === 'sports:list'
      ? jest.requireActual('../../jest/firstRunTestUtils').SPORTS
      : undefined,
}))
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
// The sheet's own flow is covered in first-run-save.test.tsx.
jest.mock('../../hooks/useSavePlanSheet', () => {
  const ReactActual = jest.requireActual('react')
  return {
    useSavePlanSheet: ({ nextLabel }: { nextLabel?: string }) => {
      const [open, setOpen] = ReactActual.useState(false)
      mockNextLabel = nextLabel
      return { open, show: () => setOpen(true), onOpenChange: setOpen }
    },
  }
})
let mockNextLabel: string | undefined

// eslint-disable-next-line import/first
import FirstRunReveal from '../(first-run)/reveal'

const answers: CompleteFirstRunAnswers = {
  sportId: 'basketball',
  seasonStart: seasonStartForWeeks(15, new Date()),
  trainingDays: [1, 3, 5],
  ageGroup: '14-17',
  ageCheck: 1,
  ageCheckedMonth: checkMonth(),
  years: 'new',
}

async function show() {
  render(<FirstRunReveal />, { wrapper })
  await act(async () => {})
}
const press = (id: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(id))
  })

const value = (row: string) => screen.getByTestId(`first-run-reveal-${row}-value`).props.children

beforeEach(() => {
  testDraft.reset()
  resetRouter()
  mockNextLabel = undefined
})

describe('First Run reveal', () => {
  it('moves the next training date on at midnight', async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 21, 23, 59, 59) })
    try {
      await testDraft.seed({
        answers: { ...answers, ageGroup: '18-35', seasonStart: null },
      })
      await show()
      expect(mockNextLabel).toBe('Today')
      await act(async () => {
        jest.advanceTimersByTime(3000)
      })
      expect(mockNextLabel).toBe('Tomorrow')
    } finally {
      jest.useRealTimers()
    }
  })

  it('sends an incomplete draft to the first unanswered step', async () => {
    const view = jest.spyOn(analytics, 'trackFirstRunStepViewed')
    await testDraft.seed({ answers: { sportId: 'basketball', seasonStart: null } })
    await show()
    expect(screen.getByTestId('redirect').props.children).toBe('/(first-run)/days')
    expect(view).not.toHaveBeenCalled()
    view.mockRestore()
  })

  it('sends a draft from before the equipment step to that question', async () => {
    await testDraft.seed({
      answers: { sportId: 'basketball', seasonStart: null, trainingDays: [1, 3, 5] },
    })
    await show()
    expect(screen.getByTestId('redirect').props.children).toBe('/(first-run)/equipment')
  })

  it('sends an athlete who had finished back to a missing answer as an edit', async () => {
    await testDraft.seed({ answers: { ...answers, years: undefined }, lastStep: 'reveal' })
    await show()
    expect(screen.getByTestId('redirect').props.children).toBe('/(first-run)/equipment?edit=1')
  })

  it('shows the sport, first game, days and gear together, under the finished play', async () => {
    await testDraft.seed({ answers })
    await show()
    expect(screen.getByTestId('first-run-title').props.children).toBe('Your basketball plan')
    expect(screen.getByTestId('first-run-step').props.children).toBe('FINAL')
    expect(value('sport')).toBe('Basketball')
    expect(value('season')).toBe(formatSeasonDate(answers.seasonStart!))
    expect(value('days')).toBe('Mon / Wed / Fri')
    // A draft from before the equipment step trains at the gym.
    expect(value('equipment')).toBe('Full gym')
    expect(screen.getByTestId('first-run-progress-val-gear').props.children).toBe('GYM')
    expect(testDraft.current.current()?.lastStep).toBe('reveal')
  })

  it('names the gear saved under Some equipment, and paints the chosen sport', async () => {
    await testDraft.seed({
      answers: {
        ...answers,
        sportId: 'soccer',
        equipmentSetup: { mode: 'home', gear: ['dumbbell', 'band'] },
        equipmentPreset: 'home',
        homeGear: ['dumbbell', 'band'],
      },
    })
    await show()
    expect(screen.getByTestId('first-run-title').props.children).toBe('Your soccer plan')
    expect(value('equipment')).toBe('Dumbbells, Bands')
    expect(screen.getByTestId('first-run-progress-val-gear').props.children).toBe('SOME')
  })

  it('finishes a draft saved before the strength question', async () => {
    expect(answers).not.toHaveProperty('strengthTrainingExperience')
    await testDraft.seed({ answers })
    await show()
    expect(screen.queryByTestId('redirect')).toBeNull()
    expect(screen.getByTestId('first-run-reveal-save-plan')).toBeTruthy()
  })

  it('has no play to open, no rings to explain, no season length and no price', async () => {
    await testDraft.seed({ answers: { ...answers, seasonStart: null } })
    await show()
    const text = renderedText(screen.toJSON())
    expect(text).not.toMatch(/view play|see your play|replay|\brings?\b/i)
    expect(text).not.toMatch(/\b\d+\s*-?\s*weeks?\b/i)
    expect(text).not.toMatch(/\$/)
    expect(text).not.toMatch(/\b(GPP|SPP|SSP)\b/)
  })

  it.each([
    ['sport', '/(first-run)/sport'],
    ['season', '/(first-run)/season'],
    ['days', '/(first-run)/days'],
    ['equipment', '/(first-run)/equipment'],
  ])('edits the %s on its own question', async (row, pathname) => {
    await testDraft.seed({ answers })
    await show()
    await press(`first-run-reveal-${row}`)
    expect(router.push).toHaveBeenCalledWith({ pathname, params: { edit: '1' } })
  })

  it('opens Save my plan with Day 1’s label', async () => {
    await testDraft.seed({ answers })
    await show()
    expect(screen.queryByTestId('save-plan-dialog')).toBeNull()
    await press('first-run-reveal-save-plan')
    expect(screen.getByTestId('save-plan-dialog')).toBeTruthy()
    const now = new Date()
    expect(mockNextLabel).toBe(dayLabel(firstTrainingDate([1, 3, 5], now), now))
    await press('first-run-back')
    expect(router.back).toHaveBeenCalled()
  })
})
