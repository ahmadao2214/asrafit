import React from 'react'
import { AccessibilityInfo } from 'react-native'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { TextScalePreview } from '../../components/system'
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
jest.mock('../../components/exercise-figure/ExerciseDemoFigure', () => {
  const { View: MockView } = jest.requireActual('react-native')
  return {
    ExerciseDemoFigure: (props: object) => <MockView testID="exercise-figure" {...props} />,
  }
})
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
  // Never more than one live figure, whatever the stage is showing.
  const figures = screen.getAllByTestId('exercise-figure', hidden)
  expect(figures).toHaveLength(1)
  return figures[0].props
}
const source = () => at('stage-source').props.children
const halo = () => screen.queryByTestId('trip-day-halo', hidden)
const pressed = (id: string) => at(id).props['aria-pressed']

const value = (row: string) => screen.getByTestId(`first-run-reveal-${row}-value`).props.children

beforeEach(() => {
  testDraft.reset()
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
    expect([0, 1, 2].map((i) => at(`workout-${i}-name`).props.children)).toEqual([
      'Lower Body A',
      'Upper Body A',
      'Power & Conditioning',
    ])
    expect(at('workout-0-minutes').props.children).toBe('42 min')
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

  it('shows the plan over the answers it is made from', async () => {
    await testDraft.seed({ answers })
    await show()
    expect(at('category').props.children).toBe('POWER')
    expect(at('level').props.children).toBe('Novice · starting level')
    // 15 weeks out is five a phase; three days a week makes 45.
    expect(at('countdown').props.accessibilityLabel).toMatch(
      /^45 sessions to first game, \w{3} \d+, 15 weeks$/
    )
    expect(at('count-value').props.children).toBe('45')
    expect([0, 1, 2].map((i) => at(`phase-${i}`).props.accessibilityLabel)).toEqual([
      'Build, weeks 1 to 5, 15 sessions',
      'Train, weeks 6 to 10, 15 sessions',
      'Sharpen, weeks 11 to 15, 15 sessions',
    ])
    expect(value('sport')).toBe('Basketball')
    expect(value('season')).toBe(formatSeasonDate(answers.seasonStart!))
    expect(value('days')).toBe('Mon / Wed / Fri')
    // A draft from before the equipment step trains at the gym.
    expect(value('equipment')).toBe('Full gym')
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
    expect(value('sport')).toBe('Soccer')
    expect(at('category').props.children).toBe('ENDURANCE')
    expect(value('equipment')).toBe('Dumbbells, Bands')
    expect(figure()).toMatchObject({ sport: 'soccer' })
  })

  it('finishes a draft saved before the strength question', async () => {
    expect(answers).not.toHaveProperty('strengthTrainingExperience')
    await testDraft.seed({ answers })
    await show()
    expect(screen.queryByTestId('redirect')).toBeNull()
    expect(screen.getByTestId('first-run-reveal-save-plan')).toBeTruthy()
  })

  it('names a block with no season, and never a price or a coach’s phase code', async () => {
    await testDraft.seed({ answers: { ...answers, seasonStart: null } })
    await show()
    expect(at('countdown').props.accessibilityLabel).toBe('36 sessions, 12-week block')
    const text = renderedText(screen.toJSON())
    expect(text).not.toMatch(/\$/)
    expect(text).not.toMatch(/\b(GPP|SPP|SSP)\b/)
    expect(text).not.toMatch(/\brings?\b/i)
  })

  describe('the stage', () => {
    const open = async (over: object = {}, textScale?: number) => {
      await testDraft.seed({ answers: { ...answers, ageGroup: '18-35', ...over } })
      await show(textScale)
    }

    it('opens on Build with one figure, and takes no turns', async () => {
      await open()
      expect(source()).toBe('Build · Wks 1–5')
      expect(pressed('phase-0')).toBe(true)
      expect(figure()).toMatchObject({ slug: 'goblet_squat', paused: false })
      expect(figure()).not.toHaveProperty('turnLabel')
      expect(at('stage-exercise').props.children).toBe('Goblet Squat')
      expect(screen.queryByTestId('first-run-reveal-back-to-phases')).toBeNull()
    })

    it('shows a phase on the stage and on the court', async () => {
      await open()
      await press('first-run-reveal-phase-1')
      expect(source()).toBe('Train · Wks 6–10')
      expect(figure().slug).toBe('box_jump')
      expect([0, 1, 2].map((i) => pressed(`phase-${i}`))).toEqual([false, true, false])
      expect(screen.getByTestId('trip-leg-1', hidden).props.strokeWidth).toBe(4.4)
      expect(halo()).toBeNull()
    })

    it('shows a workout everywhere at once, and comes back to the phase it left', async () => {
      const announce = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => {})
      await open()
      await press('first-run-reveal-phase-2')
      await press('first-run-reveal-workout-1')
      expect(announce).toHaveBeenLastCalledWith('Upper Body A. Push-Up')
      announce.mockRestore()
      expect(source()).toMatch(/^\w{3}, \w{3} \d+ · Upper Body A$/)
      expect(figure().slug).toBe('push_up')
      expect(pressed('workout-1')).toBe(true)
      expect([0, 1, 2].map((i) => pressed(`phase-${i}`))).toEqual([false, false, false])
      // The court rings the day, the cue dims the others, and the bracket marks the session.
      expect(halo()).toBeTruthy()
      const dimmed = [1, 3, 5].filter((day) => at(`daycue-${day}`).props.style.opacity !== 1)
      expect(dimmed).toHaveLength(2)
      expect(at('tick-now')).toBeTruthy()

      await press('first-run-reveal-back-to-phases')
      expect(source()).toBe('Sharpen · Wks 11–15')
      expect(halo()).toBeNull()
      expect(screen.queryByTestId('first-run-reveal-tick-now', hidden)).toBeNull()
    })

    it('steps through the phases, and through the week, round to the start', async () => {
      await open()
      await press('first-run-reveal-stage-prev')
      expect(source()).toMatch(/^Sharpen/)
      await press('first-run-reveal-stage-next')
      expect(source()).toMatch(/^Build/)
      await press('first-run-reveal-workout-2')
      await press('first-run-reveal-stage-next')
      expect(source()).toMatch(/Lower Body A$/)
      expect(pressed('workout-0')).toBe(true)
    })

    it('lists the week in date order, from the next training day', async () => {
      await open()
      const now = new Date()
      const first = firstTrainingDate([1, 3, 5], now)
      const label = dayLabel(first, now)
      expect(at('week-title').props.children).toBe(
        `Week 1 · Starts ${label.startsWith('To') ? label.toLowerCase() : label}`
      )
      expect([0, 1, 2].map((i) => at(`workout-${i}-name`).props.children)).toEqual([
        'Lower Body A',
        'Upper Body A',
        'Power & Conditioning',
      ])
      expect(screen.queryByTestId('first-run-reveal-workout-3')).toBeNull()
    })

    it('shows the plan’s own workouts once they load', async () => {
      mockTemplates = [
        { day: 1, name: 'Lower Body A - Foundation', estimatedDurationMinutes: 24 },
        { day: 2, name: 'Push & Pull - Foundation', estimatedDurationMinutes: 26 },
      ]
      await open()
      expect(at('workout-1-name').props.children).toBe('Push & Pull')
      expect(at('workout-1-minutes').props.children).toBe('26 min')
    })

    it('rests the figure while the Save sheet is over it', async () => {
      await open()
      await press('first-run-reveal-save-plan')
      expect(figure().paused).toBe(true)
    })

    it('pins to the top, except with large text', async () => {
      const sticky = () =>
        screen.getByTestId('first-run-reveal-scroll').props.stickyHeaderIndices as unknown
      await open()
      expect(sticky()).toEqual([1])
      screen.unmount()
      await open({}, 1.3)
      expect(sticky()).toBeUndefined()
    })

    it('marks its edge only while pinned', async () => {
      await open()
      const edge = () => at('stage-pin').props.style.borderBottomColor
      const scrollTo = (y: number) =>
        act(async () => {
          fireEvent.scroll(screen.getByTestId('first-run-reveal-scroll'), {
            nativeEvent: { contentOffset: { x: 0, y } },
          })
        })
      await act(async () => {
        fireEvent(at('hero'), 'layout', { nativeEvent: { layout: { height: 400 } } })
      })
      const resting = edge()
      await scrollTo(399)
      expect(edge()).toBe(resting)
      await scrollTo(400)
      expect(edge()).not.toBe(resting)
      await scrollTo(0)
      expect(edge()).toBe(resting)
    })
  })

  describe('the play and the tour', () => {
    beforeEach(() => {
      jest.useFakeTimers()
      mockReduced = false
    })
    afterEach(() => {
      screen.unmount()
      jest.useRealTimers()
    })
    const wait = (ms: number) =>
      act(async () => {
        jest.advanceTimersByTime(ms)
      })
    const open = async () => {
      await testDraft.seed({ answers: { ...answers, ageGroup: '18-35' } })
      await show()
    }
    const PLAY = 2600
    const chosen = () => [0, 1, 2].find((i) => pressed(`phase-${i}`))

    it('counts up with the play, then shows each phase once and comes back', async () => {
      await open()
      expect(at('count-value').props.children).toBe('0')
      await wait(1200)
      const midway = Number(at('count-value').props.children)
      expect(midway).toBeGreaterThan(0)
      expect(midway).toBeLessThan(45)
      await wait(PLAY - 1200)
      expect(at('count-value').props.children).toBe('45')
      const seen = [chosen()]
      await wait(900)
      for (let i = 0; i < 3; i++) {
        await wait(2800)
        seen.push(chosen())
      }
      expect(seen).toEqual([0, 1, 2, 0])
      await wait(20000)
      expect(chosen()).toBe(0)
    })

    it('stops for the athlete’s tap, with the play finished', async () => {
      await open()
      await wait(500)
      await press('first-run-reveal-workout-0')
      expect(at('count-value').props.children).toBe('45')
      await wait(20000)
      expect(source()).toMatch(/Lower Body A$/)
    })

    it('stops for the Save sheet', async () => {
      await open()
      await wait(PLAY + 900)
      await press('first-run-reveal-save-plan')
      await wait(20000)
      expect(chosen()).toBe(0)
    })

    it('ends at rest on Build when Reduce Motion comes on during it', async () => {
      await open()
      await wait(PLAY)
      await wait(900)
      await wait(2800)
      expect(chosen()).toBe(1)
      mockReduced = true
      screen.rerender(reveal())
      await act(async () => {})
      expect(chosen()).toBe(0)
      expect(screen.getByTestId('trip-leg-0', hidden).props.strokeWidth).not.toBe(4.4)
      await wait(20000)
      expect(chosen()).toBe(0)
      // Turning it off again doesn't pick the tour back up.
      mockReduced = false
      screen.rerender(reveal())
      await wait(20000)
      expect(chosen()).toBe(0)
    })

    it('replays the play without a second tour', async () => {
      await open()
      await wait(PLAY)
      await press('first-run-reveal-phase-2')
      await press('first-run-reveal-replay')
      expect(chosen()).toBe(0)
      expect(at('count-value').props.children).toBe('0')
      await wait(PLAY)
      expect(at('count-value').props.children).toBe('45')
      await wait(20000)
      expect(chosen()).toBe(0)
    })
  })

  it('has nothing to replay with Reduce Motion', async () => {
    await testDraft.seed({ answers })
    await show()
    expect(screen.queryByTestId('first-run-reveal-replay')).toBeNull()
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
