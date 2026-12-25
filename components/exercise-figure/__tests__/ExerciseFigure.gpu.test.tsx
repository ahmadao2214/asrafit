import React from 'react'
import { PixelRatio, Text } from 'react-native'
import { act, render } from '@testing-library/react-native'
import { MOTION_BASE64 } from '../../../assets/exercise-figure'
import { FIGURE_KEY_PHASE } from '../../../lib/exerciseFigure/clips'
import { createChalkPlayer } from '../../../lib/exerciseFigure/chalk/player'
import { deriveFigurePalette } from '../../../lib/exerciseFigure/palette'
import type { FigureRenderer, FigureRendererOptions } from '../../../lib/exerciseFigure/types'
import { ExerciseFigure, MAX_FIGURE_PIXEL_RATIO } from '../ExerciseFigure'

const PALETTE = deriveFigurePalette('basketball', 'chalkboard')

jest.mock('expo-router', () => ({ useIsFocused: () => true }))

// A stand-in for react-native-webgpu: a canvas whose context records what is configured,
// and animation frames the test runs by hand.
const mockFrames: ((now: number) => void)[] = []
/** False while the canvas has no context yet (not laid out). */
const mockLaidOut = { value: true, throws: false }
const mockContext = {
  canvas: { width: 0, height: 0 },
  configure: jest.fn(),
  getCurrentTexture: () => ({ createView: () => ({}) }),
  present: jest.fn(),
}
jest.mock('@sentry/react-native', () => {
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native')
  return { Mask: (props: object) => <MockView testID="replay-mask" {...props} /> }
})
jest.mock('../loadWebGPU', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react')
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native')
  const Canvas = ReactActual.forwardRef((props: object, ref) => {
    ReactActual.useImperativeHandle(ref, () => ({
      getContext: () => {
        if (mockLaidOut.throws) throw new Error('Canvas failed')
        return mockLaidOut.value ? mockContext : null
      },
    }))
    return ReactActual.createElement(MockView, props)
  })
  // one module object, as the real loader caches it: the host's effects depend on its identity
  const module = {
    Canvas,
    requestAnimationFrame: (cb: (now: number) => void) => mockFrames.push(cb),
    cancelAnimationFrame: () => {},
  }
  return { loadWebGPU: () => module }
})

interface FakeGpu {
  device: { destroy: jest.Mock; workDone: (() => void)[] }
  /** What each popErrorScope resolves to, innermost scope first. */
  scopeErrors: ({ message: string } | null)[]
  pushed: string[]
  popped: number
  /** Deliver an event to the listeners the host added (the only way the native library reports one). */
  fire: (type: string, event: object) => void
  /** The phone takes the newest device away. */
  lose: () => void
}

function installGpu(): FakeGpu {
  const listeners: Record<string, ((event: object) => void)[]> = {}
  const gpu: FakeGpu = {
    scopeErrors: [],
    pushed: [],
    popped: 0,
    device: { destroy: jest.fn(), workDone: [] },
    lose: () => {},
    fire: (type, event) => (listeners[type] ?? []).forEach((listener) => listener(event)),
  }
  const device = Object.assign(gpu.device, {
    addEventListener: (type: string, listener: (event: object) => void) => {
      ;(listeners[type] ??= []).push(listener)
    },
    pushErrorScope: (filter: string) => void gpu.pushed.push(filter),
    popErrorScope: () => {
      gpu.popped++
      return Promise.resolve(gpu.scopeErrors.shift() ?? null)
    },
    queue: {
      onSubmittedWorkDone: () => new Promise<void>((resolve) => gpu.device.workDone.push(resolve)),
    },
  })
  const requestDevice = async () => {
    const lost = new Promise((resolve) => {
      gpu.lose = () => resolve({ reason: 'unknown', message: 'taken away' })
    })
    return Object.assign(device, { lost })
  }
  Object.defineProperty(globalThis.navigator, 'gpu', {
    configurable: true,
    value: {
      requestAdapter: async () => ({ info: { vendor: 'test' }, requestDevice }),
      getPreferredCanvasFormat: () => 'bgra8unorm',
    },
  })
  return gpu
}

const flush = () => act(async () => {})
let clock = 0
const runFrame = (milliseconds = 16) =>
  act(async () => {
    const due = mockFrames.splice(0, mockFrames.length)
    clock += milliseconds
    for (const cb of due) cb(clock)
  })

function makeRenderers() {
  const made: (FigureRenderer & {
    render: jest.Mock
    destroy: jest.Mock
    setPalette: jest.Mock
    destroyed: boolean
  })[] = []
  const createRenderer = jest.fn((_device: GPUDevice, _opts: FigureRendererOptions) => {
    const r = {
      destroyed: false,
      setPalette: jest.fn(),
      render: jest.fn(() => {
        if (r.destroyed) throw new Error('drew with a destroyed renderer')
      }),
      destroy: jest.fn(() => {
        r.destroyed = true
      }),
    }
    made.push(r)
    return r
  })
  return { made, createRenderer }
}

const packed = new Float32Array(2440)

describe('ExerciseFigure on a GPU', () => {
  beforeEach(() => {
    mockFrames.length = 0
    mockLaidOut.value = true
    mockLaidOut.throws = false
    jest.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => jest.restoreAllMocks())

  it('builds the renderer at physical pixels and keeps one frame in flight', async () => {
    const gpu = installGpu()
    const { made, createRenderer } = makeRenderers()
    const getPacked = jest.fn(() => packed)
    render(
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={getPacked}
        width={330}
        height={300}
      />
    )
    await flush()
    const ratio = Math.min(PixelRatio.get(), MAX_FIGURE_PIXEL_RATIO)
    expect(createRenderer).toHaveBeenCalledTimes(1)
    expect(createRenderer.mock.calls[0][1]).toMatchObject({
      format: 'bgra8unorm',
      width: Math.round(330 * ratio),
      height: Math.round(300 * ratio),
    })
    expect(mockContext.canvas).toMatchObject({
      width: Math.round(330 * ratio),
      height: Math.round(300 * ratio),
    })

    await runFrame()
    expect(made[0].render).toHaveBeenCalledTimes(1)
    // the GPU has not finished that frame: the next animation frame draws nothing
    await runFrame()
    await runFrame()
    expect(made[0].render).toHaveBeenCalledTimes(1)
    await act(async () => gpu.device.workDone.splice(0).forEach((done) => done()))
    await runFrame()
    expect(made[0].render).toHaveBeenCalledTimes(2)
    expect(getPacked).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['no cap', undefined, 24],
    ['a cap of 30', 30, 6],
  ])('draws with %s on a 120 Hz display, on the same clock', async (_name, maxFps, drawn) => {
    const gpu = installGpu()
    const { made, createRenderer } = makeRenderers()
    const getPacked = jest.fn(() => packed)
    render(
      <ExerciseFigure
        createRenderer={createRenderer}
        getPacked={getPacked}
        palette={PALETTE}
        width={150}
        height={200}
        maxFps={maxFps}
      />
    )
    await flush()
    await flush()
    for (let i = 0; i < 24; i++) {
      await runFrame(1000 / 120)
      gpu.device.workDone.splice(0).forEach((done) => done())
      await flush()
    }
    expect(made[0].render).toHaveBeenCalledTimes(drawn)
    const lastFrame = 24 - 24 / drawn
    expect(getPacked).toHaveBeenLastCalledWith(expect.closeTo(lastFrame / 120, 5))
  })

  it('never draws with the old renderer after a resize', async () => {
    const gpu = installGpu()
    const { made, createRenderer } = makeRenderers()
    const getPacked = () => packed
    const view = render(
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={getPacked}
        width={330}
        height={330}
      />
    )
    await flush()
    await runFrame()
    await act(async () => gpu.device.workDone.splice(0).forEach((done) => done()))

    // The resized canvas is not laid out for one frame: the old renderer is already
    // destroyed, the new one not built, and the draw loop is still running.
    mockLaidOut.value = false
    view.rerender(
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={getPacked}
        width={200}
        height={200}
      />
    )
    expect(made[0].destroy).toHaveBeenCalledTimes(1)
    expect(made).toHaveLength(1)
    mockLaidOut.value = true
    await runFrame()
    await flush()
    await runFrame()
    expect(made).toHaveLength(2)
    expect(made[0].destroy).toHaveBeenCalledTimes(1)
    expect(made[1].render).toHaveBeenCalled()
    // made[0].render throws once destroyed, which would have switched to the fallback
    expect(view.queryByTestId('exercise-figure-fallback')).toBeNull()
  })

  it('starts a new exercise at its teaching pose during playback without replacing the GPU', async () => {
    const gpu = installGpu()
    const { createRenderer } = makeRenderers()
    const first = jest.fn((_t: number) => packed)
    const clip = 'single_leg_hip_thrust'
    const player = createChalkPlayer(clip, MOTION_BASE64[clip], { athlete: 'female' })
    const start = FIGURE_KEY_PHASE[clip] * player.period
    const second = jest.fn((t: number) => player.packed(t))
    const figure = (getPacked: (t: number) => Float32Array, initialTime: number) => (
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={getPacked}
        initialTime={initialTime}
        width={330}
        height={330}
      />
    )
    const view = render(figure(first, 9.647))
    await flush()
    await runFrame()
    await act(async () => gpu.device.workDone.splice(0).forEach((done) => done()))
    await runFrame()
    expect(first.mock.calls.at(-1)?.[0]).toBeCloseTo(9.663)
    await act(async () => gpu.device.workDone.splice(0).forEach((done) => done()))
    view.rerender(figure(second, start))
    await flush()
    await runFrame()
    expect(second).toHaveBeenCalledWith(start)
    expect(gpu.device.destroy).not.toHaveBeenCalled()
  })

  it('holds one still frame while paused, follows the pose source, and loops again after', async () => {
    installGpu()
    const { made, createRenderer } = makeRenderers()
    const first = new Float32Array(2440)
    const second = new Float32Array(2440)
    const figure = (getPacked: () => Float32Array, paused: boolean) => (
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={getPacked}
        width={330}
        height={330}
        paused={paused}
      />
    )
    const view = render(figure(() => first, true))
    await flush()
    // one frame on screen, and no loop
    expect(made[0].render).toHaveBeenCalledTimes(1)
    expect(made[0].render.mock.calls[0][1]).toBe(first)
    expect(mockFrames.length).toBe(0)

    // another exercise at the same size: the still frame is redrawn from the new source
    view.rerender(figure(() => second, true))
    await flush()
    expect(made[0].render).toHaveBeenCalledTimes(2)
    expect(made[0].render.mock.calls[1][1]).toBe(second)
    expect(mockFrames.length).toBe(0)

    view.rerender(figure(() => second, false))
    await flush()
    await runFrame()
    expect(made[0].render).toHaveBeenCalledTimes(3)
    expect(mockFrames.length).toBe(1)
  })

  it('draws a still frame once when the exercise and the canvas size change together', async () => {
    installGpu()
    const { made, createRenderer } = makeRenderers()
    const first = new Float32Array(2440)
    const second = new Float32Array(2440)
    const figure = (getPacked: () => Float32Array, height: number) => (
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={getPacked}
        width={240}
        height={height}
        paused
      />
    )
    const view = render(figure(() => first, 240))
    await flush()
    expect(made[0].render).toHaveBeenCalledTimes(1)

    view.rerender(figure(() => second, 120))
    await flush()
    await flush()
    expect(made.length).toBe(2)
    expect(made[1].render).toHaveBeenCalledTimes(1)
    expect(made[1].render.mock.calls[0][1]).toBe(second)
  })

  it('shows the fallback it was given after a GPU error', async () => {
    const gpu = installGpu()
    const { createRenderer } = makeRenderers()
    const view = render(
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={() => packed}
        width={330}
        height={330}
        fallback={<Text>icon tile</Text>}
      />
    )
    await flush()
    expect(view.queryByText('icon tile')).toBeNull()
    await act(async () => gpu.fire('uncapturederror', { error: { message: 'device broke' } }))
    expect(view.getByText('icon tile')).toBeTruthy()
    expect(view.queryByTestId('exercise-figure-fallback')).toBeNull()
  })

  it('hides a decorative canvas, and only the canvas: its fallback stays readable', async () => {
    const gpu = installGpu()
    const { createRenderer } = makeRenderers()
    const view = render(
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={() => packed}
        width={330}
        height={330}
        decorative
        fallback={<Text>icon tile</Text>}
      />
    )
    await flush()
    const hidden = { includeHiddenElements: true }
    expect(view.getByTestId('exercise-figure', hidden).props).toMatchObject({
      'aria-hidden': true,
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no-hide-descendants',
    })
    expect(view.queryByTestId('exercise-figure')).toBeNull()
    await act(async () => gpu.fire('uncapturederror', { error: { message: 'device broke' } }))
    // found without includeHiddenElements
    expect(view.getByText('icon tile')).toBeTruthy()
  })

  it('hides the canvas from replays, and only in a build with the replay switch', async () => {
    installGpu()
    const { createRenderer } = makeRenderers()
    const figure = (
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={() => packed}
        width={330}
        height={330}
      />
    )
    const plain = render(figure)
    await flush()
    expect(plain.queryByTestId('replay-mask')).toBeNull()
    plain.unmount()

    process.env.EXPO_PUBLIC_SENTRY_MOBILE_REPLAY = '1'
    try {
      const view = render(figure)
      await flush()
      // The mask fills the figure, so a frame never shows which athlete is drawn
      expect(view.getByTestId('replay-mask').props.style).toEqual({ width: 330, height: 330 })
      expect(view.getByTestId('replay-mask').props.children.props.style).toEqual({
        width: 330,
        height: 330,
      })
    } finally {
      delete process.env.EXPO_PUBLIC_SENTRY_MOBILE_REPLAY
    }
  })

  it('leaves a canvas that is not decorative to assistive tech', async () => {
    installGpu()
    const { createRenderer } = makeRenderers()
    const view = render(
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={() => packed}
        width={330}
        height={330}
      />
    )
    await flush()
    expect(view.getByTestId('exercise-figure').props['aria-hidden']).toBeUndefined()
  })

  it('destroys the renderer and the device on unmount', async () => {
    const gpu = installGpu()
    const { made, createRenderer } = makeRenderers()
    const view = render(
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={() => packed}
        width={330}
        height={330}
      />
    )
    await flush()
    view.unmount()
    expect(made[0].destroy).toHaveBeenCalledTimes(1)
    expect(gpu.device.destroy).toHaveBeenCalledTimes(1)
  })

  it.each(['missing', 'throwing'])('stops retrying a %s canvas context', async (mode) => {
    installGpu()
    mockLaidOut.value = false
    mockLaidOut.throws = mode === 'throwing'
    const { createRenderer } = makeRenderers()
    const onError = jest.fn()
    const view = render(
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={() => packed}
        width={330}
        height={330}
        onError={onError}
      />
    )
    await flush()
    for (let frame = 0; frame < 35 && mockFrames.length; frame++) await runFrame()
    expect(mockFrames).toHaveLength(0)
    expect(onError).toHaveBeenCalledTimes(1)
    expect(view.getByTestId('exercise-figure-fallback')).toBeTruthy()
  })

  it('gets a new device when the phone takes a working one away, and falls back when that fails too', async () => {
    const gpu = installGpu()
    const { made, createRenderer } = makeRenderers()
    const onError = jest.fn()
    let now = 1000
    jest.spyOn(performance, 'now').mockImplementation(() => now)
    const { queryByText } = render(
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={() => packed}
        width={330}
        height={300}
        paused
        fallback={<Text>no figure</Text>}
        onError={onError}
      />
    )
    await flush()
    expect(made[0].render).toHaveBeenCalledTimes(1)

    now += 60_000
    await act(async () => gpu.lose())
    await flush()
    expect(made).toHaveLength(2)
    expect(made[0].destroy).toHaveBeenCalledTimes(1)
    // Held still, it is there again without anybody touching it
    expect(made[1].render).toHaveBeenCalledTimes(1)
    expect(onError).not.toHaveBeenCalled()
    expect(queryByText('no figure')).toBeNull()

    now += 100
    await act(async () => gpu.lose())
    await flush()
    expect(made).toHaveLength(2)
    expect(onError).toHaveBeenCalledTimes(1)
    expect(queryByText('no figure')).toBeTruthy()
  })

  it('falls back when the shader does not compile on this GPU', async () => {
    const gpu = installGpu()
    gpu.scopeErrors = [null, { message: 'WGSL: unknown function' }]
    const { createRenderer } = makeRenderers()
    const onError = jest.fn()
    const view = render(
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={() => packed}
        width={330}
        height={330}
        onError={onError}
      />
    )
    await flush()
    await flush()
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('WGSL') })
    )
    expect(view.getByTestId('exercise-figure-fallback')).toBeTruthy()
  })

  it('falls back on a GPU error raised later, and when getPacked throws', async () => {
    const gpu = installGpu()
    const { createRenderer } = makeRenderers()
    const view = render(
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={() => packed}
        width={330}
        height={330}
      />
    )
    await flush()
    await act(async () => gpu.fire('uncapturederror', { error: { message: 'validation failed' } }))
    expect(view.getByTestId('exercise-figure-fallback')).toBeTruthy()

    installGpu()
    const second = render(
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={makeRenderers().createRenderer}
        getPacked={() => {
          throw new Error('bad motion file')
        }}
        width={330}
        height={330}
      />
    )
    await flush()
    await runFrame()
    expect(second.getByTestId('exercise-figure-fallback')).toBeTruthy()
  })
  it('falls back when the GPU backend refuses the shader (an internal error)', async () => {
    const gpu = installGpu()
    gpu.scopeErrors = [{ message: 'Metal: failed to compile' }, null]
    const view = render(
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={makeRenderers().createRenderer}
        getPacked={() => packed}
        width={330}
        height={330}
      />
    )
    await flush()
    await flush()
    expect(gpu.pushed).toEqual(['validation', 'internal'])
    expect(view.getByTestId('exercise-figure-fallback')).toBeTruthy()
  })

  it('closes both error scopes and falls back when building the renderer throws', async () => {
    const gpu = installGpu()
    // the GPU reports the same failure through a scope as well: the caller hears of it once
    gpu.scopeErrors = [null, { message: 'no such texture format' }]
    const onError = jest.fn()
    const view = render(
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={() => {
          throw new Error('no such texture format')
        }}
        getPacked={() => packed}
        width={330}
        height={330}
        onError={onError}
      />
    )
    await flush()
    await flush()
    expect(gpu.pushed).toHaveLength(2)
    expect(gpu.popped).toBe(2)
    expect(onError).toHaveBeenCalledTimes(1)
    expect(view.getByTestId('exercise-figure-fallback')).toBeTruthy()
  })

  it('builds a renderer that was waiting for layout with the latest palette', async () => {
    installGpu()
    const { made, createRenderer } = makeRenderers()
    const light = deriveFigurePalette('soccer', 'whiteboard')
    mockLaidOut.value = false
    const figure = (palette: typeof PALETTE) => (
      <ExerciseFigure
        palette={palette}
        createRenderer={createRenderer}
        getPacked={() => packed}
        width={330}
        height={330}
      />
    )
    const view = render(figure(PALETTE))
    await flush()
    expect(createRenderer).not.toHaveBeenCalled()
    // the scheme changes before the canvas is laid out
    view.rerender(figure(light))
    await flush()
    mockLaidOut.value = true
    await runFrame()
    await flush()
    expect(createRenderer).toHaveBeenCalledTimes(1)
    expect(createRenderer.mock.calls[0][1].palette).toBe(light)
    expect(made).toHaveLength(1)
  })

  it('recolours a held still frame without rebuilding anything', async () => {
    installGpu()
    const { made, createRenderer } = makeRenderers()
    const getPacked = () => packed
    const light = deriveFigurePalette('soccer', 'whiteboard')
    const figure = (palette: typeof PALETTE) => (
      <ExerciseFigure
        palette={palette}
        createRenderer={createRenderer}
        getPacked={getPacked}
        width={330}
        height={330}
        paused
      />
    )
    const view = render(figure(PALETTE))
    await flush()
    const configured = mockContext.configure.mock.calls.length
    expect(createRenderer.mock.calls[0][1].palette).toBe(PALETTE)
    expect(made[0].render).toHaveBeenCalledTimes(1)

    view.rerender(figure(light))
    await flush()
    expect(made[0].setPalette).toHaveBeenLastCalledWith(light)
    // the uniform is written before the still frame is drawn again
    expect(made[0].setPalette.mock.invocationCallOrder.at(-1)).toBeLessThan(
      made[0].render.mock.invocationCallOrder.at(-1) ?? 0
    )
    expect(made[0].render).toHaveBeenCalledTimes(2)
    expect(createRenderer).toHaveBeenCalledTimes(1)
    expect(mockContext.configure).toHaveBeenCalledTimes(configured)
    expect(mockFrames.length).toBe(0)
  })

  it('holds the teaching pose when Reduce Motion turns on mid-loop, and starts the loop there', async () => {
    const gpu = installGpu()
    const { made, createRenderer } = makeRenderers()
    const getPacked = jest.fn((_t: number) => packed)
    const figure = (paused: boolean) => (
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={getPacked}
        initialTime={1.5}
        width={330}
        height={330}
        paused={paused}
      />
    )
    const view = render(figure(false))
    await flush()
    await runFrame()
    // the loop starts on the teaching pose
    expect(getPacked.mock.calls[0][0]).toBeCloseTo(1.5)
    for (let i = 0; i < 4; i++) {
      await act(async () => gpu.device.workDone.splice(0).forEach((done) => done()))
      await runFrame()
    }
    const playing = getPacked.mock.calls.at(-1)?.[0] ?? 0
    expect(playing).toBeGreaterThan(1.5)

    view.rerender(figure(true))
    await flush()
    expect(getPacked.mock.calls.at(-1)?.[0]).toBe(1.5)
    expect(made[0].render).toHaveBeenCalledTimes(getPacked.mock.calls.length)
  })

  it('caps the drawing buffer at MAX_FIGURE_PIXEL_RATIO on 3x screens', async () => {
    installGpu()
    jest.spyOn(PixelRatio, 'get').mockReturnValue(3)
    const { createRenderer } = makeRenderers()
    const onReady = jest.fn()
    render(
      <ExerciseFigure
        palette={PALETTE}
        createRenderer={createRenderer}
        getPacked={() => packed}
        width={330}
        height={330}
        onReady={onReady}
      />
    )
    await flush()
    expect(createRenderer.mock.calls[0][1]).toMatchObject({ width: 660, height: 660 })
    expect(onReady).toHaveBeenCalledWith(
      expect.objectContaining({ pixelWidth: 660, pixelHeight: 660, pixelRatio: 2 })
    )
  })
})
