import React from 'react'
import { AccessibilityInfo, Platform } from 'react-native'
import { fireEvent, render, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import {
  RPE_EXPLANATION,
  exerciseDetailData,
  type ExerciseDetailData,
  type PrescribedExercise,
} from '../../../../lib/workoutScreens'
import { LiftSheet } from '../WorkoutDetailSheets'
import * as workout from './fixtures/workout'

// The lift sheet on Workout detail (#343): the same live form demo as Execute, the cues,
// and the one-line explanation of RPE, by tap and by VoiceOver.

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))
// Whether this device can run WebGPU. Jest has none, so each test says which device it is.
const mockGpu = { available: true }
jest.mock('../../../exercise-figure/loadWebGPU', () => ({
  loadWebGPU: () => (mockGpu.available ? {} : null),
}))
// The live figure stands in for the GPU: it draws a line of text and records its athlete
const mockFigure = { athlete: undefined as string | undefined, mounted: 0 }
jest.mock('../../../exercise-figure/LiveExerciseFigure', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react')
  const { Text: MockText } = jest.requireActual<typeof import('react-native')>('react-native')
  return {
    LiveExerciseFigure: ({ clip, athlete }: { clip: string; athlete?: string }) => {
      mockFigure.athlete = athlete
      ReactActual.useEffect(() => {
        mockFigure.mounted += 1
        return () => {
          mockFigure.mounted -= 1
        }
      }, [])
      return ReactActual.createElement(MockText, null, `live ${clip}`)
    },
  }
})

beforeEach(() => {
  mockGpu.available = true
  mockFigure.athlete = undefined
  mockFigure.mounted = 0
})

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const TEST_ID = 'lift'
const sheet = (props: {
  open?: boolean
  data?: ExerciseDetailData
  demoSlug?: string | null
  athlete?: 'standard' | 'female'
}) => (
  <LiftSheet
    sport="basketball"
    scheme="chalkboard"
    open={props.open ?? true}
    data={props.data ?? workout.EXERCISE_DETAIL}
    demoSlug={props.demoSlug}
    athlete={props.athlete}
    onClose={() => {}}
    testID={TEST_ID}
  />
)

/** The card measures its room before it draws: report a layout of this width. */
function layOut(view: ReturnType<typeof render>, width = 326) {
  fireEvent(view.getByTestId(`${TEST_ID}-figure-room`), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width, height: 0 } },
  })
}

describe('LiftSheet form demo', () => {
  it.each([
    ['back_squat', 'live back_squat'],
    ['bench_press', 'live bench_press'],
    ['trap_bar_deadlift', 'live trap_bar_deadlift'],
  ])('shows the figure for the main lift %s, under the prescription', (slug, clip) => {
    const view = render(sheet({ demoSlug: slug }), { wrapper: AllTheProviders })
    expect(view.getByTestId(`${TEST_ID}-figure`)).toBeTruthy()
    layOut(view)
    // this lift's own clip, never another lift's
    expect(view.getByText(clip)).toBeTruthy()
    expect(view.queryAllByText(/^live /)).toHaveLength(1)
    const tree = JSON.stringify(view.toJSON())
    // the numbers come first: under the figure they sat below the fold on a phone
    const order = ['prescription', 'figure', 'cues'].map((part) =>
      tree.indexOf(`"${TEST_ID}-${part}"`)
    )
    expect(order).not.toContain(-1)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it("draws the athlete's own figure", () => {
    const view = render(sheet({ demoSlug: 'back_squat', athlete: 'female' }), {
      wrapper: AllTheProviders,
    })
    layOut(view)
    expect(mockFigure.athlete).toBe('female')
  })

  it('leaves the card out where the lift has no clip or the device has no WebGPU', () => {
    const noClip = render(sheet({ demoSlug: 'unmapped_placeholder_lift' }), {
      wrapper: AllTheProviders,
    })
    expect(noClip.queryByTestId(`${TEST_ID}-figure`)).toBeNull()
    // the rest of the sheet reads as before
    expect(noClip.getByTestId(`${TEST_ID}-prescription`)).toBeTruthy()
    noClip.unmount()

    mockGpu.available = false
    const noGpu = render(sheet({ demoSlug: 'back_squat' }), { wrapper: AllTheProviders })
    expect(noGpu.queryByTestId(`${TEST_ID}-figure`)).toBeNull()
  })

  it('releases the figure when the sheet closes', () => {
    const view = render(sheet({ demoSlug: 'back_squat' }), { wrapper: AllTheProviders })
    layOut(view)
    expect(mockFigure.mounted).toBe(1)
    view.rerender(sheet({ demoSlug: 'back_squat', open: false }))
    expect(view.queryByText(/^live /)).toBeNull()
    expect(mockFigure.mounted).toBe(0)
  })

  it('keeps the coaching cues and shows the sets and reps in words, on screen and aloud', () => {
    const view = render(sheet({ demoSlug: 'back_squat' }), { wrapper: AllTheProviders })
    expect(view.getByText('Brace core before descending')).toBeTruthy()
    const value = view.getByTestId(`${TEST_ID}-prescription-value`)
    expect(value).toHaveTextContent('4 sets of 6 reps at 135 lb')
    expect(value.props.accessibilityLabel).toBe('4 sets of 6 reps at 135 lb')
    // gym shorthand stays on the workout page, never in the sheet
    expect(view.queryByText('4 × 6 @ 135 lb')).toBeNull()
  })
})

describe('LiftSheet terms', () => {
  const TEMPO = 'Lower for 2 seconds, pause for 1, lift for 2.'
  const withTerms: ExerciseDetailData = {
    ...workout.EXERCISE_DETAIL,
    prescription: '3 × 10',
    prescriptionLabel: '3 sets of 10 reps',
    terms: [
      { id: 'rpe', text: 'RPE 7', explanation: RPE_EXPLANATION },
      { id: 'tempo', text: 'Tempo 2-1-2', label: 'Tempo 2, 1, 2', explanation: TEMPO },
      { id: 'rest', text: 'Rest 1:30' },
    ],
  }

  it('shows effort, tempo and rest with the prescription, before any tap', () => {
    const view = render(sheet({ data: withTerms }), { wrapper: AllTheProviders })
    const card = within(view.getByTestId(`${TEST_ID}-prescription`))
    for (const text of ['3 sets of 10 reps', 'RPE 7', 'Tempo 2-1-2', 'Rest 1:30']) {
      expect(card.getByText(text)).toBeTruthy()
    }
  })

  it.each([
    ['rpe', RPE_EXPLANATION],
    ['tempo', TEMPO],
  ])('opens and closes what %s means by tap', (id, explanation) => {
    const view = render(sheet({ data: withTerms }), { wrapper: AllTheProviders })
    expect(view.queryByText(explanation)).toBeNull()
    fireEvent.press(view.getByTestId(`${TEST_ID}-${id}-term`))
    expect(view.getByText(explanation)).toBeTruthy()
    fireEvent.press(view.getByTestId(`${TEST_ID}-${id}-term`))
    expect(view.queryByText(explanation)).toBeNull()
  })

  it('opens one explanation at a time', () => {
    const view = render(sheet({ data: withTerms }), { wrapper: AllTheProviders })
    fireEvent.press(view.getByTestId(`${TEST_ID}-rpe-term`))
    fireEvent.press(view.getByTestId(`${TEST_ID}-tempo-term`))
    expect(view.queryByText(RPE_EXPLANATION)).toBeNull()
    expect(view.getByText(TEMPO)).toBeTruthy()
  })

  it.each([
    ['RPE 7. What RPE means', RPE_EXPLANATION],
    ['Tempo 2, 1, 2. What tempo means', TEMPO],
  ])('has a screen reader button "%s" that says whether it is open', (name, explanation) => {
    // The React Native preset already mocks it, and its calls outlive each test
    const announce = jest.mocked(AccessibilityInfo.announceForAccessibility)
    announce.mockClear()
    const view = render(sheet({ data: withTerms }), { wrapper: AllTheProviders })
    const term = view.getByRole('button', { name })
    expect(term).toHaveStyle({ minWidth: 44, minHeight: 44 })
    expect(term.props.accessibilityState).toEqual(expect.objectContaining({ expanded: false }))
    fireEvent.press(term)
    expect(view.getByRole('button', { name }).props.accessibilityState).toEqual(
      expect.objectContaining({ expanded: true })
    )
    // Jest runs as iOS, which has no live region
    expect(announce).toHaveBeenCalledWith(explanation)
    fireEvent.press(view.getByRole('button', { name }))
    expect(announce).toHaveBeenCalledTimes(1)
  })

  it('leaves the announcement on Android to a polite live region that is there before the tap', () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android')
    try {
      const announce = jest.mocked(AccessibilityInfo.announceForAccessibility)
      announce.mockClear()
      const view = render(sheet({ data: withTerms }), { wrapper: AllTheProviders })
      const region = () => view.getByTestId(`${TEST_ID}-explanation`)
      expect(region().props.accessibilityLiveRegion).toBe('polite')
      expect(region()).toHaveTextContent('')
      fireEvent.press(view.getByTestId(`${TEST_ID}-tempo-term`))
      expect(region()).toHaveTextContent(TEMPO)
      fireEvent.press(view.getByTestId(`${TEST_ID}-rpe-term`))
      expect(region()).toHaveTextContent(RPE_EXPLANATION)
      expect(announce).not.toHaveBeenCalled()
    } finally {
      platform.restore()
    }
  })

  it('leaves tempo out where the lift has none, and rest is plain text', () => {
    const view = render(
      sheet({ data: { ...withTerms, terms: [{ id: 'rest', text: 'Rest 2:00' }] } }),
      { wrapper: AllTheProviders }
    )
    expect(view.getByText('Rest 2:00')).toBeTruthy()
    expect(view.queryByText(/Tempo/)).toBeNull()
    expect(view.queryByRole('button', { name: /means$/ })).toBeNull()
  })
})

describe('LiftSheet suggested weight (docs/RELATED_LIFT_WEIGHTS.md)', () => {
  const lift: PrescribedExercise = {
    exerciseId: 'db_bench_press',
    sets: 3,
    reps: '8',
    rpeTarget: { min: 7, max: 8 },
    exercise: { name: 'Dumbbell Bench Press' },
  }
  const show = (exercise: PrescribedExercise, onAddMax?: () => void) =>
    render(
      <LiftSheet
        sport="basketball"
        scheme="chalkboard"
        open
        data={exerciseDetailData({ workoutName: 'W', exercise, primaryLabel: null })}
        onAddMax={onAddMax}
        testID={TEST_ID}
      />,
      { wrapper: AllTheProviders }
    )

  it('says about, and where the estimate came from when tapped', () => {
    const view = show({
      ...lift,
      targetWeight: 55,
      loadSource: 'estimate',
      estimatedFrom: { slug: 'bench_press', name: 'Bench Press', oneRepMax: 180 },
      eachHand: true,
    })
    const term = view.getByRole('button', {
      name: 'About 55 lb each hand. Where this weight comes from',
    })
    expect(view.queryByText(/Estimated from/)).toBeNull()
    fireEvent.press(term)
    expect(view.getByTestId(`${TEST_ID}-load-explanation`)).toHaveTextContent(
      'Estimated from your 180 lb bench press. Adjust to what feels right.'
    )
    // The weight has a line of its own, and its explanation opens under it
    const line = within(view.getByTestId(`${TEST_ID}-load-region`))
    expect(line.getByText(/Estimated from/)).toBeTruthy()
    expect(view.getByTestId(`${TEST_ID}-explanation`)).toHaveTextContent('')
    // There is a weight: nothing to add
    expect(view.queryByTestId(`${TEST_ID}-add-max`)).toBeNull()
  })

  it('offers the missing max, beside the effort to work at until then', () => {
    const onAddMax = jest.fn()
    const needs: PrescribedExercise = {
      ...lift,
      maxNeeded: { slug: 'bench_press', name: 'Bench Press' },
    }
    const view = show(needs, onAddMax)
    expect(view.getByText('RPE 7–8')).toBeTruthy()
    fireEvent.press(view.getByText('Add your bench press max'))
    expect(onAddMax).toHaveBeenCalledTimes(1)
    view.unmount()
    // Reading only, with nowhere to add it: no dead button
    expect(show(needs).queryByTestId(`${TEST_ID}-add-max`)).toBeNull()
  })
})
