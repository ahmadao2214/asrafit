import React, { createRef } from 'react'
import { Text } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import type { ExerciseFigureProps } from '../ExerciseFigure'
import {
  FirstRunPayoffFigure,
  isPayoffFigureSupported,
  type FirstRunPayoffFigureHandle,
} from '../FirstRunPayoffFigure'

/** What the canvas host was last given, and how many hosts are mounted. */
const mockHost: {
  props: ExerciseFigureProps<Float32Array> | null
  mounted: number
} = {
  props: null,
  mounted: 0,
}
const mockGpu = { on: true }
jest.mock('../loadWebGPU', () => ({
  loadWebGPU: () => (mockGpu.on ? {} : null),
}))
jest.mock('../ExerciseFigure', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react')
  const { View } = jest.requireActual<typeof import('react-native')>('react-native')
  return {
    ExerciseFigure: (props: ExerciseFigureProps<Float32Array>) => {
      const [failed, setFailed] = ReactActual.useState(false)
      mockHost.props = {
        ...props,
        onError: (error) => {
          setFailed(true)
          props.onError?.(error)
        },
      }
      ReactActual.useEffect(() => {
        mockHost.mounted++
        return () => void mockHost.mounted--
      }, [])
      return mockGpu.on && !failed ? <View testID={props.testID} /> : <>{props.fallback}</>
    },
  }
})
const mockReduced: { value: boolean | null } = { value: false }
jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced.value,
}))
const mockTone = { value: 'b' }
jest.mock('../../../hooks/useFigureSkinTone', () => ({
  useActiveSkinTone: () => mockTone.value,
}))

const SIZE = {
  width: 360,
  height: 440,
  scheme: 'chalkboard',
  sport: 'basketball',
} as const
let clock = 0
/** Runs the host's frame loop for `seconds`. */
const play = (seconds: number) =>
  act(async () => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      clock += 1 / 60
      mockHost.props!.getPacked(clock)
    }
  })

describe('FirstRunPayoffFigure', () => {
  beforeEach(() => {
    mockGpu.on = true
    mockReduced.value = false
    mockTone.value = 'b'
    clock = 0
  })

  it('performs the opening on one canvas and reports each phase', async () => {
    const onPhaseChange = jest.fn()
    const onBeatChange = jest.fn()
    render(
      <FirstRunPayoffFigure {...SIZE} onPhaseChange={onPhaseChange} onBeatChange={onBeatChange} />
    )
    expect(mockHost.mounted).toBe(1)
    expect(mockHost.props).toMatchObject({
      width: 360,
      height: 440,
      paused: false,
      decorative: true,
    })
    await play(5)
    expect(onPhaseChange.mock.calls.map(([phase]) => phase)).toEqual([
      'build',
      'train',
      'sharpen',
      'build',
    ])
    expect(onBeatChange.mock.calls.map(([beat]) => beat)).toEqual([
      'squat',
      'jump',
      'gather',
      'takeoff',
      'slam',
      'land',
    ])
    expect(mockHost.mounted).toBe(1)
  })

  it('replays on a tap, a new key and the handle', async () => {
    const onPress = jest.fn()
    const ref = createRef<FirstRunPayoffFigureHandle>()
    const view = render(
      <FirstRunPayoffFigure {...SIZE} ref={ref} onPress={onPress} replayKey={0} />
    )
    const landed = { mode: 'open', cue: 'ready' }
    const opening = { mode: 'open', cue: 'build' }
    await play(5)
    expect(ref.current!.getPhaseInfo()).toMatchObject(landed)
    fireEvent.press(view.getByRole('button', { name: 'Play the moves again' }))
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(ref.current!.getPhaseInfo()).toMatchObject(opening)
    await play(5)
    view.rerender(<FirstRunPayoffFigure {...SIZE} ref={ref} onPress={onPress} replayKey={1} />)
    expect(ref.current!.getPhaseInfo()).toMatchObject(opening)
    await play(5)
    act(() => ref.current!.replay())
    expect(ref.current!.getPhaseInfo()).toMatchObject(opening)
  })

  it('follows activePhase without cutting the opening short when it echoes the phase', async () => {
    const ref = createRef<FirstRunPayoffFigureHandle>()
    function Echo() {
      const [phase, setPhase] = React.useState<'build' | 'train' | 'sharpen' | null>(null)
      return (
        <FirstRunPayoffFigure {...SIZE} ref={ref} activePhase={phase} onPhaseChange={setPhase} />
      )
    }
    const echo = render(<Echo />)
    await play(5)
    expect(ref.current!.getPhaseInfo()).toMatchObject({
      mode: 'open',
      cue: 'ready',
    })
    echo.unmount()

    const view = render(<FirstRunPayoffFigure {...SIZE} ref={ref} />)
    view.rerender(<FirstRunPayoffFigure {...SIZE} ref={ref} activePhase="train" />)
    expect(ref.current!.getPhaseInfo()).toMatchObject({
      mode: 'train',
      phase: 'train',
    })
  })

  it('holds a pose for each phase under Reduce Motion, and redraws it on a change', () => {
    const onPhaseChange = jest.fn()
    const props = { ...SIZE, reduceMotion: true, onPhaseChange }
    const view = render(<FirstRunPayoffFigure {...props} />)
    const source = mockHost.props!.getPacked
    const before = source(0).slice()
    expect(mockHost.props!.paused).toBe(true)
    expect(view.queryByRole('button')).toBeNull()
    view.rerender(<FirstRunPayoffFigure {...props} activePhase="sharpen" />)
    // the host redraws a still frame only for a new source
    expect(mockHost.props!.getPacked).not.toBe(source)
    expect(mockHost.props!.getPacked(0)).not.toEqual(before)
    expect(onPhaseChange).toHaveBeenLastCalledWith('sharpen', expect.anything())
  })

  it('stays still until the device says motion is fine', () => {
    mockReduced.value = null
    const view = render(<FirstRunPayoffFigure {...SIZE} />)
    expect(mockHost.props!.paused).toBe(true)
    mockReduced.value = false
    view.rerender(<FirstRunPayoffFigure {...SIZE} />)
    expect(mockHost.props!.paused).toBe(false)
  })

  it('keeps the same canvas source and renderer while playing, paused or recoloured', async () => {
    const view = render(<FirstRunPayoffFigure {...SIZE} />)
    const { getPacked, createRenderer, palette } = mockHost.props!
    await play(3)
    mockTone.value = 'd'
    view.rerender(<FirstRunPayoffFigure {...SIZE} scheme="whiteboard" paused />)
    expect(mockHost.props!.paused).toBe(true)
    expect(mockHost.props!.getPacked).toBe(getPacked)
    expect(mockHost.props!.createRenderer).toBe(createRenderer)
    expect(mockHost.props!.palette).not.toEqual(palette)
  })

  it.each([1, 2, 3, 4])('draws category %i for both athletes', async (categoryId) => {
    for (const athlete of ['standard', 'female'] as const) {
      const view = render(
        <FirstRunPayoffFigure {...SIZE} sport="soccer" categoryId={categoryId} athlete={athlete} />
      )
      await play(1)
      expect(mockHost.props!.getPacked(clock).every(Number.isFinite)).toBe(true)
      view.unmount()
    }
  })

  it('draws nothing without WebGPU, says so once, and still answers a phase tap', () => {
    mockGpu.on = false
    expect(isPayoffFigureSupported()).toBe(false)
    const ref = createRef<FirstRunPayoffFigureHandle>()
    const onUnavailable = jest.fn()
    const onPhaseChange = jest.fn()
    const props = { ...SIZE, ref, onUnavailable, onPhaseChange }
    const view = render(<FirstRunPayoffFigure {...props} />)
    expect(view.toJSON()).toBeNull()
    act(() => ref.current!.selectPhase('sharpen'))
    expect(ref.current!.getPhaseInfo().phase).toBe('sharpen')
    expect(onPhaseChange).toHaveBeenLastCalledWith('sharpen', expect.anything())
    view.rerender(<FirstRunPayoffFigure {...props} fallback={<Text>Poster</Text>} />)
    expect(view.getByText('Poster')).toBeTruthy()
    expect(onUnavailable).toHaveBeenCalledTimes(1)
  })

  it('goes after a GPU error, and says so once', () => {
    expect(isPayoffFigureSupported()).toBe(true)
    const onUnavailable = jest.fn()
    const props = { ...SIZE, onUnavailable }
    const view = render(<FirstRunPayoffFigure {...props} />)
    expect(onUnavailable).not.toHaveBeenCalled()
    act(() => {
      mockHost.props!.onError?.(new Error('lost'))
      mockHost.props!.onError?.(new Error('lost again'))
    })
    expect(view.toJSON()).toBeNull()
    expect(mockHost.mounted).toBe(0)
    view.rerender(<FirstRunPayoffFigure {...props} paused />)
    expect(onUnavailable).toHaveBeenCalledTimes(1)
  })

  it('shows a given fallback after a GPU error', () => {
    const view = render(<FirstRunPayoffFigure {...SIZE} fallback={<Text>Poster</Text>} />)
    act(() => mockHost.props!.onError?.(new Error('lost')))
    expect(view.getByText('Poster')).toBeTruthy()
    expect(view.queryByRole('button')).toBeNull()
  })
})
