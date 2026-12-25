import React from 'react'
import { StyleSheet } from 'react-native'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { TextScalePreview } from '../../components/system'
import { testDraft, Wrapper as wrapper } from '../../jest/firstRunTestUtils'
import { payoff } from '../../jest/payoffFigureMock'
import { renderedText, resetRouter, router } from '../../jest/firstRunRouteMocks'
import type { FirstRunPayoffFigureProps } from '../../components/exercise-figure/FirstRunPayoffFigure'
import { analytics } from '../../lib/analytics'
import type { PayoffPhaseInfo } from '../../lib/exerciseFigure/chalk/payoffSequence'
import {
  checkMonth,
  dayLabel,
  firstTrainingDate,
  seasonStartForWeeks,
  toIsoDate,
  type CompleteFirstRunAnswers,
} from '../../lib/firstRun'
import { clearFirstRunGender, setFirstRunGender } from '../../lib/firstRunGender'

jest.mock('../../lib/firstRunStorage', () => ({
  get firstRunDraft() {
    return jest.requireActual('../../jest/firstRunTestUtils').testDraft.current
  },
}))
// The real package keeps a port open, so Jest never exits.
jest.mock('@clerk/clerk-expo', () => ({ useUser: () => ({ isLoaded: true, user: null }) }))
jest.mock('convex/react', () => ({
  // As the real one does: a failed query throws here, and comes back as a value from useQueries.
  useQuery: (fn: unknown) => {
    if (jest.requireActual('convex/server').getFunctionName(fn) === 'sports:list')
      return jest.requireActual('../../jest/firstRunTestUtils').SPORTS
    if (mockTemplates instanceof Error) throw mockTemplates
    return mockTemplates
  },
  useQueries: (queries: Record<string, { query: unknown; args: object }>) =>
    Object.fromEntries(
      Object.entries(queries).map(([key, { query, args }]) => {
        mockAsked(jest.requireActual('convex/server').getFunctionName(query), args)
        return [key, mockTemplates]
      })
    ),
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
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced }))
jest.mock('../../components/exercise-figure/FirstRunPayoffFigure', () =>
  jest.requireActual('../../jest/payoffFigureMock')
)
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
let mockReduced: boolean | null = true
let mockTemplates: object[] | Error | undefined
const mockAsked = jest.fn()

// eslint-disable-next-line import/first
import FirstRunDays from '../(first-run)/days'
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

const reveal = (textScale = 1) => (
  <TextScalePreview scale={textScale}>
    <FirstRunReveal />
  </TextScalePreview>
)
async function show(textScale = 1) {
  render(reveal(textScale), { wrapper })
  await act(async () => {})
}
const hidden = { includeHiddenElements: true }
const at = (id: string) => screen.getByTestId(`first-run-reveal-${id}`, hidden)
const press = (id: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(id))
  })
const figure = () => {
  // Never more than one live figure.
  const figures = screen.getAllByTestId('first-run-payoff-figure', hidden)
  expect(figures).toHaveLength(1)
  return figures[0].props as FirstRunPayoffFigureProps
}
/** The figure reaches a beat, and tells the page as the real one does. */
const reach = (info: Partial<PayoffPhaseInfo>) =>
  act(async () => {
    payoff.info = { ...payoff.info, ...info }
    figure().onPhaseChange?.(payoff.info.phase, payoff.info)
    figure().onBeatChange?.(payoff.info.beat, payoff.info)
  })
const chosen = () =>
  [0, 1, 2].filter((i) => at(`phase-${i}`).props.accessibilityState.selected === true)
const fill = (i: number) => StyleSheet.flatten(at(`phase-${i}-fill`).props.style)

const value = (row: string) => at(`${row}-value`).props.children
const openAnswers = () => press('first-run-reveal-edit-answers')
const openWeek = () => press('first-run-reveal-preview-week')

beforeEach(() => {
  testDraft.reset()
  clearFirstRunGender()
  payoff.reset()
  resetRouter()
  mockNextLabel = undefined
  mockReduced = true
  mockTemplates = undefined
  mockAsked.mockClear()
})

describe('the plan’s first week, asked of the server', () => {
  it('is asked for by category and level', async () => {
    await testDraft.seed({ answers: { ...answers, sportId: 'soccer', years: '1-2' } })
    await show()
    expect(mockAsked).toHaveBeenLastCalledWith('programTemplates:getWeekOverview', {
      gppCategoryId: 1,
      phase: 'GPP',
      skillLevel: 'Moderate',
      week: 1,
    })
  })

  it('is the week a plan for a date opens on', async () => {
    const date = new Date()
    date.setDate(date.getDate() + 10)
    await testDraft.seed({
      answers: {
        ...answers,
        ageGroup: '18-35',
        strengthTrainingExperience: '3+',
        seasonStart: toIsoDate(date),
      },
    })
    await show()
    // Ten days: Sharpen alone, on its light week
    expect(mockAsked).toHaveBeenLastCalledWith(
      'programTemplates:getWeekOverview',
      expect.objectContaining({ phase: 'SSP', week: 4 })
    )
    expect(screen.queryByTestId('first-run-reveal-phase-1', hidden)).toBeNull()
  })

  it('leaves the finish on its own week when the query fails', async () => {
    mockTemplates = new Error('Could not find public function')
    await testDraft.seed({ answers })
    await show()
    await openWeek()
    for (const [i, name] of ['Lower Body A', 'Upper Body A', 'Power & Conditioning'].entries())
      expect(at(`workout-${i}`)).toHaveTextContent(name, { exact: false })
    expect(screen.getByTestId('first-run-reveal-save-plan')).toBeTruthy()
  })
})

describe('First Run reveal', () => {
  it('marks a phase the plan has while the athlete performs one it leaves out', async () => {
    mockReduced = false
    const date = new Date()
    date.setDate(date.getDate() + 56)
    const dated = { ...answers, seasonStart: toIsoDate(date) }
    const marked = () =>
      [0, 1].map((i) => at(`phase-${i}`).props.accessibilityState.selected === true)

    // Build and Train: the sport's own move belongs to Train
    await testDraft.seed({ answers: dated })
    await show()
    await reach({ phase: 'sharpen', cue: 'sharpen', beat: 'dunk', progress: [1, 1, 0.5] })
    expect(marked()).toEqual([false, true])
    screen.unmount()

    // Train and Sharpen: the base belongs to Train, and so does the landing
    payoff.reset()
    testDraft.reset()
    await testDraft.seed({
      answers: { ...dated, ageGroup: '18-35', strengthTrainingExperience: '3+' },
    })
    await show()
    expect(marked()).toEqual([true, false])
    await reach({ phase: 'build', cue: 'ready', beat: 'land', progress: [1, 0, 0] })
    screen.rerender(reveal())
    expect(marked()).toEqual([true, false])
    expect(fill(0)).toMatchObject({ width: '100%', opacity: 1 })
  })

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

  it('moves the days step’s scorebug on at midnight too', async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 21, 23, 59, 59) })
    try {
      await testDraft.seed({ answers: { ...answers, seasonStart: '2026-12-26' } })
      render(<FirstRunDays />, { wrapper })
      await act(async () => {})
      const season = () => screen.getByTestId('first-run-progress-val-season').props.children
      expect(season()).toBe('5 DAYS')
      await act(async () => {
        jest.advanceTimersByTime(3000)
      })
      expect(season()).toBe('4 DAYS')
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

  it('sends an athlete who had finished back to a missing answer as an edit', async () => {
    await testDraft.seed({ answers: { ...answers, years: undefined }, lastStep: 'reveal' })
    await show()
    expect(screen.getByTestId('redirect').props.children).toBe('/(first-run)/equipment?edit=1')
  })

  const open = async (over: object = {}) => {
    await testDraft.seed({ answers: { ...answers, ageGroup: '18-35', ...over } })
    await show()
  }

  it('shows who the plan is for and how big it is, and nothing of the old court', async () => {
    await testDraft.seed({ answers })
    await show()
    expect(at('category').props.children).toBe('POWER · NOVICE')
    const date = new Date(`${answers.seasonStart}T12:00:00`)
    const spelled = date.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
    expect(at('headline').props.children).toBe(`15 weeks to ${spelled.replace(' ', '\u00a0')}`)
    // The dates wait in Preview Week 1.
    expect([0, 1, 2].map((i) => at(`phase-${i}`).props.accessibilityLabel)).toEqual([
      'Build, weeks 1 to 5',
      'Train, weeks 6 to 10',
      'Sharpen, weeks 11 to 15',
    ])
    for (const id of ['first-run-board', 'first-run-reveal-answers', 'first-run-reveal-week'])
      expect(screen.queryByTestId(id, hidden)).toBeNull()
    expect(testDraft.current.current()?.lastStep).toBe('reveal')
  })

  it('names a block with no season, and never a price or a coach’s phase code', async () => {
    await open({ seasonStart: null })
    expect(at('headline').props.children).toBe('12-week plan')
    await openWeek()
    const text = renderedText(screen.toJSON())
    expect(text).toMatch(/Lower Body A/)
    expect(text).not.toMatch(/\$/)
    expect(text).not.toMatch(/\b(GPP|SPP|SSP)\b/)
    expect(text).not.toMatch(/\brings?\b/i)
  })

  it('finishes a draft saved before the strength question', async () => {
    expect(answers).not.toHaveProperty('strengthTrainingExperience')
    await testDraft.seed({ answers })
    await show()
    expect(screen.queryByTestId('redirect')).toBeNull()
    expect(screen.getByTestId('first-run-reveal-save-plan')).toBeTruthy()
  })

  describe('the athlete', () => {
    it('performs the chosen sport and category', async () => {
      await open({ sportId: 'soccer' })
      expect(figure()).toMatchObject({
        sport: 'soccer',
        categoryId: 1,
        athlete: 'standard',
        paused: false,
      })
      expect(at('category').props.children).toBe('ENDURANCE · NOVICE')
    })

    it.each([
      ['female', 'female'],
      ['male', 'standard'],
      ['prefer_not_to_say', 'standard'],
    ] as const)('for %s is the %s one', async (gender, athlete) => {
      setFirstRunGender(gender)
      await open()
      expect(figure().athlete).toBe(athlete)
    })

    it('rests behind each sheet, and goes on after', async () => {
      await open()
      await openWeek()
      expect(figure().paused).toBe(true)
      await press('first-run-reveal-week-done')
      expect(figure().paused).toBe(false)
      await openAnswers()
      expect(figure().paused).toBe(true)
      await press('first-run-reveal-answers-done')
      await press('first-run-reveal-save-plan')
      expect(figure().paused).toBe(true)
    })

    it('leads the words and the phases', async () => {
      await open()
      expect(at('cue').props.children).toBe('Master the base.')
      expect(chosen()).toEqual([0])
      await reach({ phase: 'train', beat: 'jump', cue: 'train', progress: [1, 0.2, 0] })
      expect(at('cue').props.children).toBe('Add speed.')
      expect(chosen()).toEqual([1])
      await reach({ phase: 'sharpen', beat: 'dunk', cue: 'sharpen', progress: [1, 1, 0.5] })
      expect(at('cue').props.children).toBe('Take it to the rim.')
      expect(chosen()).toEqual([2])
      expect([0, 1, 2].map((i) => fill(i).width)).toEqual(['100%', '100%', '50%'])
      await reach({ phase: 'build', beat: 'rest', cue: 'ready', progress: [1, 1, 1] })
      expect(at('cue').props.children).toBe('Week 1 starts here.')
    })

    it("takes a sport to its own move's line", async () => {
      await open({ sportId: 'soccer', seasonStart: null })
      await reach({ phase: 'sharpen', beat: 'jump', cue: 'sharpen' })
      expect(at('cue').props.children).toBe('Put it in the upper 90.')
    })

    it('shows the phase that is tapped', async () => {
      await open()
      await press('first-run-reveal-phase-1')
      expect(payoff.selectPhase.mock.calls).toEqual([['train']])
      expect(chosen()).toEqual([1])
    })

    it('holds still with Reduce Motion, with nothing to replay and the lines drawn', async () => {
      await open()
      await reach({ phase: 'build', progress: [1, 0, 0] })
      screen.rerender(reveal())
      expect(screen.queryByTestId('first-run-reveal-replay')).toBeNull()
      expect(fill(0).width).toBe('100%')
      const frames = jest.spyOn(globalThis, 'requestAnimationFrame')
      await press('first-run-reveal-phase-2')
      expect(chosen()).toEqual([2])
      expect(frames).not.toHaveBeenCalled()
      frames.mockRestore()
    })
  })

  it('replays when the athlete may move', async () => {
    mockReduced = false
    const frames = jest.spyOn(globalThis, 'requestAnimationFrame').mockReturnValue(1)
    await open()
    await press('first-run-reveal-replay')
    expect(payoff.replay).toHaveBeenCalledTimes(1)
    screen.unmount()
    frames.mockRestore()
  })

  describe('the first week', () => {
    it('is in date order from the next training day, over the three phases', async () => {
      await open()
      await openWeek()
      const first = firstTrainingDate([1, 3, 5], new Date())
      const date = first.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      })
      expect(at('workout-0')).toHaveTextContent(date, { exact: false })
      for (const [i, name] of ['Lower Body A', 'Upper Body A', 'Power & Conditioning'].entries())
        expect(at(`workout-${i}`)).toHaveTextContent(name, { exact: false })
      expect(screen.queryByTestId('first-run-reveal-workout-3')).toBeNull()
      expect(at('phase-row-1')).toHaveTextContent(/^TrainWks 6–10 · [A-Z][a-z]{2} \d+–/)
    })

    it('is the plan’s own once it loads', async () => {
      mockTemplates = [
        { day: 1, name: 'Lower Body A - Foundation', estimatedDurationMinutes: 24 },
        { day: 2, name: 'Push & Pull - Foundation', estimatedDurationMinutes: 26 },
      ]
      await open()
      await openWeek()
      expect(at('workout-1')).toHaveTextContent('Push & Pull', { exact: false })
      // The template's length is not the one this athlete's plan will have.
      expect(at('workout-1')).not.toHaveTextContent('min', { exact: false })
    })
  })

  describe('the answers', () => {
    it('name the gear saved under Some equipment, and a gender', async () => {
      setFirstRunGender('female')
      await open({
        equipmentSetup: { mode: 'home', gear: ['dumbbell', 'band'] },
        equipmentPreset: 'home',
        homeGear: ['dumbbell', 'band'],
      })
      await openAnswers()
      expect(value('equipment')).toBe('Dumbbells, Bands')
      expect(value('about')).toBe('18–35 · New to training · Female')
    })

    it.each([
      ['sport', '/(first-run)/sport'],
      ['season', '/(first-run)/season'],
      ['days', '/(first-run)/days'],
      ['equipment', '/(first-run)/equipment'],
      ['about', '/(first-run)/about'],
    ])('open the %s on its own question', async (row, pathname) => {
      setFirstRunGender('female')
      await open()
      await openAnswers()
      await press(`first-run-reveal-${row}`)
      // No answer goes in the address.
      expect(router.push.mock.calls).toEqual([[{ pathname, params: { edit: '1' } }]])
      expect(screen.queryByTestId('first-run-reveal-answers', hidden)).toBeNull()
    })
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
