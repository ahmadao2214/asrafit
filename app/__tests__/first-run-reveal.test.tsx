import React from 'react'
import { Dimensions, StyleSheet } from 'react-native'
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
  formatSeasonDate,
  seasonStartForWeeks,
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

  it('leaves the finish on its own week when the query fails', async () => {
    mockTemplates = new Error('Could not find public function')
    await testDraft.seed({ answers })
    await show()
    await openWeek()
    for (const [i, name] of ['Lower Body A', 'Upper Body A', 'Power & Conditioning'].entries())
      expect(at(`workout-${i}`)).toHaveTextContent(name, { exact: false })
    expect(at('workout-0')).toHaveTextContent('~42 min', { exact: false })
    expect(screen.getByTestId('first-run-reveal-save-plan')).toBeTruthy()
  })

  it('leaves the days step on its own week when the query fails', async () => {
    mockTemplates = new Error('Could not find public function')
    await testDraft.seed({ answers })
    render(<FirstRunDays />, { wrapper })
    await act(async () => {})
    for (const name of ['Lower Body A', 'Upper Body A', 'Power & Conditioning'])
      expect(screen.getByText(name, hidden)).toBeTruthy()
    expect(screen.getByTestId('first-run-primary-cta')).toBeTruthy()
  })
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

  const open = async (over: object = {}) => {
    await testDraft.seed({ answers: { ...answers, ageGroup: '18-35', ...over } })
    await show()
  }

  it('shows who the plan is for and how big it is, and nothing of the old court', async () => {
    await testDraft.seed({ answers })
    await show()
    expect(at('category').props.children).toBe('POWER · NOVICE')
    // 15 weeks out is five a phase; three days a week makes 45.
    expect(at('headline').props.children).toBe('45 sessions to first game')
    expect([0, 1, 2].map((i) => at(`phase-${i}`).props.accessibilityLabel)).toEqual([
      'Build, weeks 1 to 5, Dec 23 to Jan 26, 15 sessions',
      'Train, weeks 6 to 10, Jan 27 to Mar 2, 15 sessions',
      'Sharpen, weeks 11 to 15, Mar 3 to Apr 5, 15 sessions',
    ])
    for (const id of ['first-run-board', 'first-run-reveal-answers', 'first-run-reveal-week'])
      expect(screen.queryByTestId(id, hidden)).toBeNull()
    expect(testDraft.current.current()?.lastStep).toBe('reveal')
  })

  it('names a block with no season, and never a price or a coach’s phase code', async () => {
    await open({ seasonStart: null })
    expect(at('headline').props.children).toBe('36 sessions · 12-week block')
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

    it('fills about half of the screen', async () => {
      await open()
      const { height } = Dimensions.get('window')
      expect(figure().height).toBeGreaterThanOrEqual(Math.floor(height * 0.5))
      expect(figure().height).toBeLessThanOrEqual(Math.ceil(height * 0.56))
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

    it.each([
      ['soccer to its own move', 'soccer', null, 'Put it in the upper 90.'],
      [
        'a sport without one to its first game',
        'lacrosse',
        answers.seasonStart,
        'Take it to your first game.',
      ],
      [
        'a sport without one to game speed, with no season',
        'lacrosse',
        null,
        'Bring it to game speed.',
      ],
    ])('takes %s', async (_to, sportId, seasonStart, line) => {
      await open({ sportId, seasonStart })
      await reach({ phase: 'sharpen', beat: 'jump', cue: 'sharpen' })
      expect(at('cue').props.children).toBe(line)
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

  describe('in motion', () => {
    let frames: Map<number, FrameRequestCallback>
    let request: jest.SpyInstance
    let cancel: jest.SpyInstance
    beforeEach(() => {
      mockReduced = false
      frames = new Map()
      let id = 0
      request = jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((tick) => {
        frames.set(++id, tick)
        return id
      })
      cancel = jest
        .spyOn(globalThis, 'cancelAnimationFrame')
        .mockImplementation((frame) => void frames.delete(frame as number))
    })
    afterEach(() => {
      screen.unmount()
      request.mockRestore()
      cancel.mockRestore()
    })
    const runFrame = () =>
      act(async () => {
        const due = [...frames.values()]
        frames.clear()
        for (const tick of due) tick(0)
      })

    it('fills the lines from the athlete’s own clock, and fades one that goes out', async () => {
      await open()
      payoff.info = { ...payoff.info, progress: [0.4, 0, 0] }
      await runFrame()
      screen.rerender(reveal())
      expect(fill(0)).toMatchObject({ width: '40%', opacity: 1 })
      payoff.info = { ...payoff.info, progress: [0, 0, 0] }
      await runFrame()
      screen.rerender(reveal())
      expect(fill(0)).toMatchObject({ width: '40%', opacity: 0 })
    })

    it('asks for no frames behind a sheet', async () => {
      await open()
      await openWeek()
      await runFrame()
      payoff.info = { ...payoff.info, progress: [0.9, 0, 0] }
      await runFrame()
      screen.rerender(reveal())
      expect(fill(0).width).toBe('0%')
    })

    it('replays', async () => {
      await open()
      await press('first-run-reveal-replay')
      expect(payoff.replay).toHaveBeenCalledTimes(1)
    })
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
      expect([0, 1, 2].map((i) => screen.getByTestId(`first-run-reveal-phase-row-${i}`))).toEqual([
        expect.anything(),
        expect.anything(),
        expect.anything(),
      ])
      expect(at('phase-row-1')).toHaveTextContent('TrainWks 6–10 · 15 sessions')
    })

    it('is the plan’s own once it loads', async () => {
      mockTemplates = [
        { day: 1, name: 'Lower Body A - Foundation', estimatedDurationMinutes: 24 },
        { day: 2, name: 'Push & Pull - Foundation', estimatedDurationMinutes: 26 },
      ]
      await open()
      await openWeek()
      expect(at('workout-1')).toHaveTextContent('Push & Pull', { exact: false })
      expect(at('workout-1')).toHaveTextContent('~26 min', { exact: false })
    })
  })

  describe('the answers', () => {
    it('are each shown as given', async () => {
      await testDraft.seed({ answers })
      await show()
      await openAnswers()
      expect(value('sport')).toBe('Basketball')
      expect(value('season')).toBe(formatSeasonDate(answers.seasonStart!))
      expect(value('days')).toBe('Mon / Wed / Fri')
      // A draft from before the equipment step trains at the gym.
      expect(value('equipment')).toBe('Full gym')
      expect(value('about')).toBe('14–17 · New to training')
    })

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
