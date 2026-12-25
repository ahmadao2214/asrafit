import React from 'react'
import { StyleSheet, type ViewStyle } from 'react-native'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import type { ExerciseFigureProps } from '../../../exercise-figure/ExerciseFigure'
import { FirstRunRevealScreen, type FirstRunRevealScreenProps } from '../FirstRunRevealScreen'

// The finish with the real payoff figure, where it can't be drawn. Only the canvas host is a stand-in.
const mockGpu = { on: false }
let mockHost: ExerciseFigureProps<Float32Array> | null = null
jest.mock('../../../exercise-figure/loadWebGPU', () => ({
  loadWebGPU: () => (mockGpu.on ? {} : null),
}))
jest.mock('../../../exercise-figure/ExerciseFigure', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native')
  return {
    ExerciseFigure: (props: ExerciseFigureProps<Float32Array>) => {
      mockHost = props
      return <View testID={props.testID} />
    },
  }
})
jest.mock('../../../../hooks/useFigureSkinTone', () => ({ useActiveSkinTone: () => 'b' }))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react')
  return { useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) }
})
jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

const hidden = { includeHiddenElements: true }
const at = (id: string) => screen.getByTestId(`reveal-${id}`, hidden)
const words = (id: string) => at(id).props.children
const press = (id: string) => fireEvent.press(screen.getByTestId(id))
const page = () =>
  StyleSheet.flatten(
    screen.getByTestId('first-run-reveal-scroll').props.contentContainerStyle
  ) as ViewStyle

const onSavePlan = jest.fn()
const onBack = jest.fn()
const onEditSport = jest.fn()
const reveal = (answers: Partial<FirstRunRevealScreenProps> = {}) => (
  <FirstRunRevealScreen
    sport="soccer"
    scheme="chalkboard"
    seasonStart={null}
    trainingDays={[1, 3, 5]}
    equipment={{ preset: 'gym', gear: [] }}
    categoryId={1}
    now={new Date(2026, 11, 22, 9)}
    onSavePlan={onSavePlan}
    onBack={onBack}
    onEditSport={onEditSport}
    onEditSeason={jest.fn()}
    onEditDays={jest.fn()}
    onEditEquipment={jest.fn()}
    onEditAbout={jest.fn()}
    testID="reveal"
    {...answers}
  />
)
const show = (answers?: Partial<FirstRunRevealScreenProps>) =>
  render(reveal(answers), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <TamaguiProvider config={config}>{children}</TamaguiProvider>
    ),
  })

/** No stage, no dead control, and everything else on the page works. */
function expectWordsAlone() {
  for (const id of ['', '-canvas', '-poster'])
    expect(screen.queryByTestId(`first-run-payoff-figure${id}`, hidden)).toBeNull()
  expect(screen.queryByTestId('reveal-replay', hidden)).toBeNull()

  // The words are in the middle of what Back's row leaves: 44 of inset, then 8 + 44 + 8.
  expect(page()).toMatchObject({ paddingTop: 44 + 60, justifyContent: 'center', flexGrow: 1 })
  expect(StyleSheet.flatten(at('bar').props.style).top).toBe(44 + 8)

  expect(words('category')).toBe('ENDURANCE · NOVICE')
  expect(words('headline')).toBe('12-week plan')
  for (const [i, line] of [
    [1, 'Add speed.'],
    [2, 'Put it in the upper 90.'],
    [0, 'Master the base.'],
  ] as const) {
    press(`reveal-phase-${i}`)
    expect(words('cue')).toBe(line)
    const phases = [0, 1, 2].map((n) => at(`phase-${n}`).props.accessibilityState.selected)
    expect(phases).toEqual([0, 1, 2].map((n) => n === i))
    // The animation mock reads a value on the render after it is set.
    screen.rerender(reveal())
    expect(StyleSheet.flatten(at(`phase-${i}-fill`).props.style)).toMatchObject({
      width: '100%',
      opacity: 1,
    })
  }

  press('reveal-preview-week')
  expect(at('workout-0')).toHaveTextContent('Lower Body A', { exact: false })
  press('reveal-week-done')
  press('reveal-edit-answers')
  press('reveal-sport')
  expect(onEditSport).toHaveBeenCalledTimes(1)
  press('reveal-save-plan')
  expect(onSavePlan).toHaveBeenCalledTimes(1)
  press('first-run-back')
  expect(onBack).toHaveBeenCalledTimes(1)
}

describe('the finish where the athlete can’t be drawn', () => {
  let errors: jest.SpyInstance
  let frames: jest.SpyInstance
  beforeEach(() => {
    jest.clearAllMocks()
    mockHost = null
    errors = jest.spyOn(console, 'error')
    frames = jest.spyOn(globalThis, 'requestAnimationFrame').mockReturnValue(1)
  })
  afterEach(() => {
    screen.unmount()
    errors.mockRestore()
    frames.mockRestore()
  })

  it('has no stage and no Replay without WebGPU, from the first render', () => {
    mockGpu.on = false
    show()
    expect(mockHost).toBeNull()
    expectWordsAlone()
    expect(frames).not.toHaveBeenCalled()
    expect(errors).not.toHaveBeenCalled()
  })

  it('closes the stage and takes Replay away on a GPU error', () => {
    mockGpu.on = true
    show()
    expect(screen.getByTestId('first-run-payoff-figure-canvas', hidden)).toBeTruthy()
    expect(screen.getByTestId('reveal-replay')).toBeTruthy()
    expect(page().paddingTop).toBe(44)
    act(() => mockHost!.onError?.(new Error('GPU device lost')))
    expectWordsAlone()
    expect(errors).not.toHaveBeenCalled()
  })
})

describe('the finish of a plan for a date', () => {
  beforeEach(() => {
    mockGpu.on = false
  })
  afterEach(() => screen.unmount())
  const adult = { ageGroup: '18-35', strengthTrainingExperience: '3+' } as const
  const phaseNames = () =>
    screen
      .getAllByTestId(/^reveal-phase-\d$/, hidden)
      .map((bar) => String(bar.props.accessibilityLabel).split(/[^A-Za-z]/)[0])

  it('shows only the phases that fit, each with the line of its own move', () => {
    const eightWeeks = { ...adult, seasonStart: '2027-02-16' }
    show(eightWeeks)
    expect(words('headline')).toBe('8 weeks to February\u00a016')
    expect(phaseNames()).toEqual(['Train', 'Sharpen'])
    // It opens on the plan's first phase, not on the Build it doesn't have
    expect(words('cue')).toBe('Add speed.')
    expect(at('phase-0').props.accessibilityState.selected).toBe(true)
    press('reveal-phase-1')
    expect(words('cue')).toBe('Put it in the upper 90.')
    expect(at('phase-1').props.accessibilityState.selected).toBe(true)

    // An edit that changes the plan opens the new one on its first phase
    press('reveal-phase-0')
    screen.rerender(reveal({ ...eightWeeks, strengthTrainingExperience: 'new' }))
    expect(phaseNames()).toEqual(['Build', 'Train'])
    expect(words('cue')).toBe('Master the base.')
    expect(at('phase-0').props.accessibilityState.selected).toBe(true)
  })

  it('says the workouts are light until a date ten days away', () => {
    show({ ...adult, ageGroup: '14-17', seasonStart: '2027-01-01' })
    expect(words('headline')).toBe('10 days to January\u00a01')
    expect(phaseNames()).toEqual(['Build'])
    expect(words('cue')).toBe('Light workouts until your date. Your full plan starts after.')
    expect(at('preview-week')).toBeTruthy()
  })

  it.each([
    ['tomorrow', '2026-12-23', [1, 3, 5]],
    ['in two days, with today no training day', '2026-12-24', [1, 5]],
  ])('says to rest until a date %s, with no week to preview', (_, seasonStart, trainingDays) => {
    show({ ...adult, seasonStart, trainingDays })
    expect(words('cue')).toBe('Rest until your date. Your full plan starts after.')
    expect(screen.queryByTestId('reveal-preview-week')).toBeNull()
    expect(screen.queryByText('·', hidden)).toBeNull()
    expect(at('edit-answers')).toBeTruthy()
    expect(at('save-plan')).toBeTruthy()
  })
})
