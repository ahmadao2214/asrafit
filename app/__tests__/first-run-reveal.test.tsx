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
  longDayLabel,
  seasonStartForWeeks,
  type CompleteFirstRunAnswers,
} from '../../lib/firstRun'

jest.mock('../../lib/firstRunStorage', () => ({
  get firstRunDraft() {
    return jest.requireActual('../../jest/firstRunTestUtils').testDraft.current
  },
}))
// Week 1 of the program, as `programTemplates.getWeekOverview` returns it.
let mockWeek: { day: number; name: string }[] | undefined
const mockWeekArgs = jest.fn()
jest.mock('convex/react', () => ({
  useQuery: (fn: unknown, args: unknown) => {
    const name = jest.requireActual('convex/server').getFunctionName(fn)
    if (name === 'sports:list') return jest.requireActual('../../jest/firstRunTestUtils').SPORTS
    if (name === 'programTemplates:getWeekOverview') {
      mockWeekArgs(args)
      return args === 'skip' ? undefined : mockWeek
    }
    return undefined
  },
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

beforeEach(() => {
  testDraft.reset()
  resetRouter()
  mockNextLabel = undefined
  mockWeek = [
    { day: 1, name: 'Lower Body Foundation' },
    { day: 2, name: 'Upper Push/Pull' },
    { day: 3, name: 'Power & Conditioning' },
  ]
  mockWeekArgs.mockClear()
})

describe('First Run reveal', () => {
  it('moves the first workout to the next training date at midnight', async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 21, 23, 59, 59) })
    try {
      await testDraft.seed({
        answers: {
          ...answers,
          ageGroup: '18-35',
          ageCheckedMonth: checkMonth(),
          seasonStart: null,
        },
      })
      await show()
      await press('first-run-reveal-day-1')
      const detail = () => screen.getByTestId('first-run-reveal-detail-day').props.children
      expect(detail()).toBe('First workout · Monday, Dec 21')
      await act(async () => {
        jest.advanceTimersByTime(3000)
      })
      expect(detail()).toBe('First workout · Wednesday, Dec 23')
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

  it('leads with the first week: real days, and the first workout from the program', async () => {
    await testDraft.seed({ answers })
    await show()
    expect(screen.getByTestId('first-run-reveal')).toBeTruthy()
    expect(screen.getByTestId('first-run-reveal-title').props.children).toBe('Your first week')
    expect(screen.getByTestId('first-run-reveal-sport').props.children).toBe('Basketball · Build')
    expect(screen.getByTestId('first-run-reveal-step').props.children).toBe('FINAL')
    expect(screen.getByTestId('first-run-reveal-summary').props.children).toBe(
      'Three workouts with recovery days in between.'
    )
    const now = new Date()
    const first = firstTrainingDate([1, 3, 5], now)
    expect(screen.getByTestId('first-run-reveal-detail-day').props.children).toBe(
      `First workout · ${longDayLabel(first)}`
    )
    expect(screen.getByTestId('first-run-reveal-workout').props.children).toBe(
      'Lower Body Foundation'
    )
    // The same week the save assigns: the sport's category, week 1, the level for the experience.
    expect(mockWeekArgs).toHaveBeenLastCalledWith({
      gppCategoryId: 2,
      phase: 'GPP',
      skillLevel: 'Novice',
      week: 1,
    })
    expect(testDraft.current.current()?.lastStep).toBe('reveal')
  })

  it('keeps the season date to one quiet row', async () => {
    await testDraft.seed({ answers })
    await show()
    expect(screen.queryByTestId('first-run-reveal-payoff')).toBeNull()
    expect(screen.getByText(formatSeasonDate(answers.seasonStart!))).toBeTruthy()
    expect(screen.getByText('First game')).toBeTruthy()
  })

  it('reads No set date with no set season, and paints the chosen sport', async () => {
    await testDraft.seed({ answers: { ...answers, sportId: 'soccer', seasonStart: null } })
    await show()
    expect(screen.getByTestId('first-run-reveal-sport').props.children).toBe('Soccer · Build')
    expect(screen.getByText('No set date')).toBeTruthy()
    expect(mockWeekArgs).toHaveBeenLastCalledWith(expect.objectContaining({ gppCategoryId: 1 }))
  })

  it('names no workout while the program loads, or for a day it has none for', async () => {
    mockWeek = undefined
    await testDraft.seed({ answers })
    await show()
    expect(screen.queryByTestId('first-run-reveal-workout')).toBeNull()
    expect(screen.getByTestId('first-run-reveal-detail-day')).toBeTruthy()
  })

  it('shows a draft from before the equipment step at the gym, as it trains', async () => {
    await testDraft.seed({ answers })
    await show()
    expect(screen.getByTestId('first-run-reveal-setup').props.children).toBe('Full gym')
    expect(screen.getByTestId('first-run-reveal-progress-val-gear').props.children).toBe('GYM')
  })

  it('names the gear ticked under Some equipment', async () => {
    await testDraft.seed({
      answers: {
        ...answers,
        equipmentSetup: { mode: 'home', gear: ['dumbbell', 'band'] },
        equipmentPreset: 'home',
        homeGear: ['dumbbell', 'band'],
      },
    })
    await show()
    expect(screen.getByTestId('first-run-reveal-setup').props.children).toBe('Dumbbells · Bands')
    expect(screen.getByTestId('first-run-reveal-progress-val-gear').props.children).toBe('SOME')
  })

  it('never states a season length or a price', async () => {
    await testDraft.seed({ answers: { ...answers, seasonStart: null } })
    await show()
    const text = renderedText(screen.toJSON())
    expect(text).not.toMatch(/\b1[23]\s*-?\s*weeks?\b/i)
    expect(text).not.toMatch(/\$\s*35/)
    expect(text).not.toMatch(/\b(GPP|SPP|SSP)\b/)
    // No lifts, sets or reps: the reveal names the workout and nothing inside it
    expect(text).not.toMatch(/\b\d+\s*(sets?|reps?|lb|kg|min)\b/i)
  })

  it('opens Save my plan with Day 1’s label, and adjusting goes back to the first question', async () => {
    await testDraft.seed({ answers })
    await show()
    expect(screen.queryByTestId('save-plan-dialog')).toBeNull()
    await press('first-run-reveal-save-plan')
    expect(screen.getByTestId('save-plan-dialog')).toBeTruthy()
    const now = new Date()
    expect(mockNextLabel).toBe(dayLabel(firstTrainingDate([1, 3, 5], now), now))
    await press('first-run-reveal-adjust-answers')
    expect(router.dismissTo).toHaveBeenCalledWith('/(first-run)/sport')
    await press('first-run-reveal-edit-setup')
    expect(router.dismissTo).toHaveBeenLastCalledWith('/(first-run)/equipment')
    await press('first-run-reveal-back')
    expect(router.back).toHaveBeenCalled()
  })
})
