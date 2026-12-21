import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import type { ExerciseDetailData } from '../../../../lib/workoutScreens'
import { RPE_EXPLANATION } from '../ExerciseDetailScreen'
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
  ])('shows the figure for the main lift %s, above the prescription', (slug, clip) => {
    const view = render(sheet({ demoSlug: slug }), { wrapper: AllTheProviders })
    expect(view.getByTestId(`${TEST_ID}-figure`)).toBeTruthy()
    layOut(view)
    // this lift's own clip, never another lift's
    expect(view.getByText(clip)).toBeTruthy()
    expect(view.queryAllByText(/^live /)).toHaveLength(1)
    const tree = JSON.stringify(view.toJSON())
    expect(tree.indexOf(`"${TEST_ID}-figure"`)).toBeLessThan(
      tree.indexOf(`"${TEST_ID}-prescription"`)
    )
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

describe('LiftSheet RPE explanation', () => {
  const withRpe: ExerciseDetailData = {
    ...workout.EXERCISE_DETAIL,
    prescription: '3 × 10',
    prescriptionLabel: '3 sets of 10 reps',
    detail: 'RPE 7 · Rest 1:30',
    explainsRpe: true,
  }

  it('opens and closes the one-line explanation by tap', () => {
    const view = render(sheet({ data: withRpe }), { wrapper: AllTheProviders })
    expect(view.queryByText(RPE_EXPLANATION)).toBeNull()
    fireEvent.press(view.getByTestId(`${TEST_ID}-rpe-term`))
    expect(view.getByText(RPE_EXPLANATION)).toBeTruthy()
    fireEvent.press(view.getByTestId(`${TEST_ID}-rpe-term`))
    expect(view.queryByText(RPE_EXPLANATION)).toBeNull()
  })

  it('is a button VoiceOver can find and activate, and says whether it is open', () => {
    const view = render(sheet({ data: withRpe }), { wrapper: AllTheProviders })
    const term = view.getByRole('button', { name: 'RPE 7 · Rest 1:30. What RPE means' })
    expect(term).toHaveStyle({ minWidth: 44, minHeight: 44 })
    expect(term.props.accessibilityState).toEqual(expect.objectContaining({ expanded: false }))
    fireEvent.press(term)
    expect(view.getByText(RPE_EXPLANATION)).toBeTruthy()
    expect(
      view.getByRole('button', { name: 'RPE 7 · Rest 1:30. What RPE means' }).props
        .accessibilityState
    ).toEqual(expect.objectContaining({ expanded: true }))
  })

  it('stays plain text when the detail names no RPE', () => {
    const view = render(sheet({}), { wrapper: AllTheProviders })
    expect(view.getByText('Rest 2:00')).toBeTruthy()
    expect(view.queryByTestId(`${TEST_ID}-rpe-term`)).toBeNull()
  })
})
