import React from 'react'
import { PixelRatio, Text } from 'react-native'
import { act, render } from '@testing-library/react-native'
import type { FigureRenderer, FigureRendererOptions } from '../../../lib/exerciseFigure/types'
import { ExerciseFigure } from '../ExerciseFigure'

jest.mock('expo-router', () => ({ useIsFocused: () => true }))

// A stand-in for react-native-webgpu: a canvas whose context records what is configured,
// and animation frames the test runs by hand.
const mockFrames: ((now: number) => void)[] = []
/** False while the canvas has no context yet (not laid out). */
const mockLaidOut = { value: true }
const mockContext = {
  canvas: { width: 0, height: 0 },
  configure: jest.fn(),
  getCurrentTexture: () => ({ createView: () => ({}) }),
  present: jest.fn(),
}
jest.mock('../loadWebGPU', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react')
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native')
  const Canvas = ReactActual.forwardRef((props: object, ref) => {
    ReactActual.useImperativeHandle(ref, () => ({
      getContext: () => (mockLaidOut.value ? mockContext : null),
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
}

function installGpu(): FakeGpu {
  const listeners: Record<string, ((event: object) => void)[]> = {}
  const gpu: FakeGpu = {
    scopeErrors: [],
    pushed: [],
    popped: 0,
    device: { destroy: jest.fn(), workDone: [] },
    fire: (type, event) => (listeners[type] ?? []).forEach((listener) => listener(event)),
  }
  const device = Object.assign(gpu.device, {
    lost: new Promise(() => {}),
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
  Object.defineProperty(globalThis.navigator, 'gpu', {
    configurable: true,
    value: {
      requestAdapter: async () => ({ info: { vendor: 'test' }, requestDevice: async () => device }),
      getPreferredCanvasFormat: () => 'bgra8unorm',
    },
  })
  return gpu
}

const flush = () => act(async () => {})
let clock = 0
const runFrame = () =>
  act(async () => {
    const due = mockFrames.splice(0, mockFrames.length)
    clock += 16
    for (const cb of due) cb(clock)
  })

function makeRenderers() {
  const made: (FigureRenderer & { render: jest.Mock; destroy: jest.Mock; destroyed: boolean })[] =
    []
  const createRenderer = jest.fn((_device: GPUDevice, _opts: FigureRendererOptions) => {
    const r = {
      destroyed: false,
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
    jest.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => jest.restoreAllMocks())

  it('builds the renderer at physical pixels and keeps one frame in flight', async () => {
    const gpu = installGpu()
    const { made, createRenderer } = makeRenderers()
    const getPacked = jest.fn(() => packed)
    render(
      <ExerciseFigure
        createRenderer={createRenderer}
        getPacked={getPacked}
        width={330}
        height={300}
      />
    )
    await flush()
    const ratio = PixelRatio.get()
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

  it('never draws with the old renderer after a resize', async () => {
    const gpu = installGpu()
    const { made, createRenderer } = makeRenderers()
    const getPacked = () => packed
    const view = render(
      <ExerciseFigure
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

  it('holds one still frame while paused, follows the pose source, and loops again after', async () => {
    installGpu()
    const { made, createRenderer } = makeRenderers()
    const first = new Float32Array(2440)
    const second = new Float32Array(2440)
    const figure = (getPacked: () => Float32Array, paused: boolean) => (
      <ExerciseFigure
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

  it('destroys the renderer and the device on unmount', async () => {
    const gpu = installGpu()
    const { made, createRenderer } = makeRenderers()
    const view = render(
      <ExerciseFigure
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

  it('falls back when the shader does not compile on this GPU', async () => {
    const gpu = installGpu()
    gpu.scopeErrors = [null, { message: 'WGSL: unknown function' }]
    const { createRenderer } = makeRenderers()
    const onError = jest.fn()
    const view = render(
      <ExerciseFigure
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
})
