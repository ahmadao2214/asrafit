import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AppState, PixelRatio, View } from 'react-native'
import { useIsFocused } from 'expo-router'
import type { CanvasRef, RNCanvasContext } from 'react-native-webgpu'
import type {
  CreateFigureRenderer,
  FigureRenderer,
  FigureRendererOptions,
} from '../../lib/exerciseFigure/types'
import type { FrameMeter } from './frameMeter'
import { loadWebGPU, type WebGPUModule } from './loadWebGPU'

/** What the host set up, reported once per (re)configuration. */
export interface ExerciseFigureInfo {
  /** Drawing-buffer size in physical pixels. */
  pixelWidth: number
  pixelHeight: number
  pixelRatio: number
  format: GPUTextureFormat
  adapter: string
}

export interface ExerciseFigureProps {
  /** Builds the renderer for a device and target. Any `CreateFigureRenderer` works. */
  createRenderer: CreateFigureRenderer
  /** The packed block (PACKED_FLOATS floats) for animation time `tSeconds`. */
  getPacked: (tSeconds: number) => Float32Array
  /** Size in points. */
  width: number
  height: number
  propSdf?: FigureRendererOptions['propSdf']
  /** Stops the loop while true; the animation clock stops with it. One still frame stays up. */
  paused?: boolean
  /** Shown where the figure cannot be drawn (no WebGPU, or a GPU error). Default: a plain tile. */
  fallback?: ReactNode
  /** Receives every presented frame and GPU timing. Read it outside React state. */
  meter?: FrameMeter
  onReady?: (info: ExerciseFigureInfo) => void
  onError?: (error: Error) => void
  testID?: string
}

/**
 * Hosts a figure renderer on a WebGPU canvas: owns the device, the canvas and
 * its physical-pixel size, the animation loop (paused while the screen is not
 * focused or the app is in the background) and cleanup. Where WebGPU can't
 * run (Expo Go, Jest, browsers without it) it renders `fallback`, or a plain
 * view, instead.
 */
export function ExerciseFigure(props: ExerciseFigureProps) {
  const [failed, setFailed] = useState(false)
  const reported = useRef(false)
  const wgpu = loadWebGPU()
  if (!wgpu || failed) {
    if (props.fallback !== undefined) return <>{props.fallback}</>
    return <FigureFallback width={props.width} height={props.height} testID={props.testID} />
  }
  return (
    <FigureCanvas
      {...props}
      wgpu={wgpu}
      onError={(error) => {
        // one failure can be reported more than once (a throw and an error scope): tell
        // the caller about the first only
        if (reported.current) return
        reported.current = true
        console.error('[exercise-figure]', error)
        setFailed(true)
        props.onError?.(error)
      }}
    />
  )
}

function FigureFallback({
  width,
  height,
  testID,
}: {
  width: number
  height: number
  testID?: string
}) {
  return (
    <View
      testID={testID ? `${testID}-fallback` : 'exercise-figure-fallback'}
      accessibilityLabel="Exercise figure unavailable"
      style={{ width, height, borderRadius: 12, backgroundColor: 'rgba(127,127,127,0.12)' }}
    />
  )
}

/**
 * True while the enclosing screen is focused; true outside a route tree.
 * Expo Router ships its own copy of React Navigation, so this must be its
 * `useIsFocused`: the context of `@react-navigation/native` is never set.
 */
function useScreenFocused(): boolean {
  try {
    return useIsFocused()
  } catch {
    return true
  }
}

function useAppActive(): boolean {
  const [active, setActive] = useState(
    AppState.currentState !== 'background' && AppState.currentState !== 'inactive'
  )
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state === 'active'))
    return () => sub.remove()
  }, [])
  return active
}

/** Frames submitted to the GPU and not yet done before the loop skips a frame. */
const MAX_FRAMES_IN_FLIGHT = 1

interface GpuState {
  device: GPUDevice
  context: RNCanvasContext | GPUCanvasContext
  renderer: FigureRenderer
}

function FigureCanvas({
  wgpu,
  createRenderer,
  getPacked,
  width,
  height,
  propSdf,
  paused = false,
  meter,
  onReady,
  onError,
  testID,
}: Omit<ExerciseFigureProps, 'fallback'> & {
  wgpu: WebGPUModule
  onError: (error: Error) => void
}) {
  const canvasRef = useRef<CanvasRef>(null)
  const focused = useScreenFocused()
  const appActive = useAppActive()
  const visible = focused && appActive
  const running = visible && !paused
  /** Paused from outside while on screen (Reduce Motion): hold one frame instead of a blank canvas. */
  const still = visible && paused

  // Latest callbacks, read by the loop without restarting it.
  const callbacks = useRef({ getPacked, meter, onReady, onError })
  useEffect(() => {
    callbacks.current = { getPacked, meter, onReady, onError }
  })

  // 1. The device, once per mount.
  const [gpu, setGpu] = useState<{ adapter: GPUAdapter; device: GPUDevice } | null>(null)
  useEffect(() => {
    let cancelled = false
    let device: GPUDevice | null = null
    ;(async () => {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
      if (!adapter) throw new Error('No WebGPU adapter')
      device = await adapter.requestDevice()
      if (cancelled) {
        device.destroy()
        return
      }
      device.lost.then((info) => {
        if (!cancelled)
          callbacks.current.onError(new Error(`GPU device lost: ${info.reason} ${info.message}`))
      })
      // WebGPU reports a bad shader or pipeline here, not by throwing. Without this the
      // canvas would stay blank instead of falling back.
      // A listener, not `onuncapturederror`: react-native-webgpu only delivers the event to
      // listeners. It cannot be removed; the cleanup below lets the device go anyway.
      device.addEventListener('uncapturederror', (event) => {
        const message = (event as GPUUncapturedErrorEvent).error?.message ?? 'unknown'
        if (!cancelled) callbacks.current.onError(new Error(`GPU error: ${message}`))
      })
      setGpu({ adapter, device })
    })().catch((error: unknown) => {
      if (!cancelled)
        callbacks.current.onError(error instanceof Error ? error : new Error(String(error)))
    })
    return () => {
      cancelled = true
      device?.destroy()
      // The native device keeps the error listener for good (it has no working
      // removeEventListener), and the listener's scope holds this variable. Clearing it
      // stops a destroyed device from keeping itself alive through that loop.
      device = null
    }
  }, [])

  // 2. Canvas context and renderer, rebuilt when the size or renderer changes.
  const gpuState = useRef<GpuState | null>(null)
  const [configured, setConfigured] = useState(0)
  useEffect(() => {
    if (!gpu) return
    const { adapter, device } = gpu
    let cancelled = false
    let retry = 0
    let renderer: FigureRenderer | null = null

    const setup = () => {
      if (cancelled) return
      const context = canvasRef.current?.getContext('webgpu')
      if (!context) {
        // Not laid out yet: try again next frame.
        retry = wgpu.requestAnimationFrame(setup)
        return
      }
      try {
        const pixelRatio = PixelRatio.get()
        const pixelWidth = Math.max(1, Math.round(width * pixelRatio))
        const pixelHeight = Math.max(1, Math.round(height * pixelRatio))
        const canvas = context.canvas as { width: number; height: number }
        canvas.width = pixelWidth
        canvas.height = pixelHeight
        const format = navigator.gpu.getPreferredCanvasFormat()
        context.configure({ device, format, alphaMode: 'premultiplied' })
        // Shader and pipeline creation never throw: a compile error on this GPU arrives
        // through the error scope.
        // (validation: bad WGSL; internal: the backend's own compiler refused it.)
        const report = (error: GPUError | null) => {
          if (error && !cancelled)
            callbacks.current.onError(new Error(`Figure renderer: ${error.message}`))
        }
        device.pushErrorScope('validation')
        device.pushErrorScope('internal')
        try {
          renderer = createRenderer(device, {
            format,
            width: pixelWidth,
            height: pixelHeight,
            propSdf,
          })
        } finally {
          // scopes pop innermost first, and are popped even when creation throws
          device.popErrorScope().then(report, () => {})
          device.popErrorScope().then(report, () => {})
        }
        gpuState.current = { device, context, renderer }
        const info = adapter.info
        callbacks.current.onReady?.({
          pixelWidth,
          pixelHeight,
          pixelRatio,
          format,
          adapter:
            [info?.vendor, info?.architecture, info?.device, info?.description]
              .filter(Boolean)
              .join(' ') || 'unknown',
        })
        setConfigured((n) => n + 1)
      } catch (error) {
        callbacks.current.onError(error instanceof Error ? error : new Error(String(error)))
      }
    }
    setup()

    return () => {
      cancelled = true
      wgpu.cancelAnimationFrame(retry)
      gpuState.current = null
      renderer?.destroy()
    }
  }, [gpu, wgpu, createRenderer, width, height, propSdf])

  // 3. The loop. The animation clock only advances while running.
  const clock = useRef(0)
  /** What the still frame on screen was drawn with: a change of exercise and of canvas size arrive as two updates, and the frame is drawn once. */
  const stillDrawn = useRef<{ renderer: FigureRenderer; getPacked: unknown } | null>(null)
  useEffect(() => {
    if (!still) stillDrawn.current = null
    if (!gpuState.current || configured === 0) return
    if (still) {
      const { context, renderer } = gpuState.current
      const source = callbacks.current.getPacked
      const drawn = stillDrawn.current
      if (drawn && drawn.renderer === renderer && drawn.getPacked === source) return
      try {
        renderer.render(context.getCurrentTexture().createView(), source(clock.current))
        if ('present' in context && typeof context.present === 'function') context.present()
        stillDrawn.current = { renderer, getPacked: source }
      } catch (error) {
        callbacks.current.onError(error instanceof Error ? error : new Error(String(error)))
      }
      return
    }
    if (!running) return
    let stopped = false
    let handle = 0
    let inFlight = 0
    let start: number | null = null
    const startClock = clock.current
    callbacks.current.meter?.restart()

    const frame = (now: number) => {
      if (stopped) return
      if (start === null) start = now
      const t = startClock + (now - start) / 1000
      clock.current = t
      // Backpressure: while the GPU still has a frame in flight, skip this
      // one. Without it a slow GPU queues frames without limit, and on the
      // iOS Simulator that starves the compositor (the whole UI freezes).
      if (inFlight >= MAX_FRAMES_IN_FLIGHT) {
        handle = wgpu.requestAnimationFrame(frame)
        return
      }
      try {
        // Read the renderer every frame: a size or renderer change destroys the old one
        // before this effect restarts, and drawing with it would be a GPU error.
        const state = gpuState.current
        if (!state) {
          handle = wgpu.requestAnimationFrame(frame)
          return
        }
        const { device, context, renderer } = state
        const packed = callbacks.current.getPacked(t)
        renderer.render(context.getCurrentTexture().createView(), packed)
        if ('present' in context && typeof context.present === 'function') context.present()
        // performance.now(), not the frame timestamp: the same clock as the GPU timing.
        callbacks.current.meter?.frame(performance.now())

        // Submit-to-done time; with one frame in flight it is close to the
        // GPU time of the frame.
        inFlight++
        const submitted = performance.now()
        device.queue.onSubmittedWorkDone().then(
          () => {
            inFlight--
            callbacks.current.meter?.gpu(performance.now() - submitted)
          },
          () => {
            inFlight--
          }
        )
      } catch (error) {
        stopped = true
        callbacks.current.onError(error instanceof Error ? error : new Error(String(error)))
        return
      }
      handle = wgpu.requestAnimationFrame(frame)
    }
    handle = wgpu.requestAnimationFrame(frame)

    return () => {
      stopped = true
      wgpu.cancelAnimationFrame(handle)
    }
    // a still frame follows the exercise: redraw it when the pose source changes
  }, [running, still, configured, wgpu, still ? getPacked : null])

  return (
    <View style={{ width, height }} testID={testID ?? 'exercise-figure'}>
      <wgpu.Canvas ref={canvasRef} style={{ width, height }} />
    </View>
  )
}
