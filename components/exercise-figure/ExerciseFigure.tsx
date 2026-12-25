import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AppState, PixelRatio, View } from 'react-native'
import type { CanvasRef, RNCanvasContext } from 'react-native-webgpu'
import { ReplayMask } from '../ReplayMask'
import { useScreenFocused } from '../../hooks/useScreenFocused'
import type { FigurePalette } from '../../lib/exerciseFigure/palette'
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

export interface ExerciseFigureProps<P = FigurePalette> {
  /** Builds the renderer for a device and target. Any `CreateFigureRenderer` works. */
  createRenderer: CreateFigureRenderer<P>
  /** The packed block for animation time `tSeconds`. */
  getPacked: (tSeconds: number) => Float32Array
  /** Size in points. */
  width: number
  height: number
  propSdf?: FigureRendererOptions['propSdf']
  /**
   * The colours. A change is one uniform write: no pipeline or canvas
   * is rebuilt, and a held still frame is redrawn.
   */
  palette: P
  /**
   * Animation time (seconds) of the clip's teaching pose. The clock starts here, and returns
   * here whenever the figure starts holding a still frame (Reduce Motion), so the held frame is
   * always that pose.
   */
  initialTime?: number
  /** Stops the loop while true; the animation clock stops with it. One still frame stays up. */
  paused?: boolean
  /** The most frames to draw in a second. Default: every one the display asks for. */
  maxFps?: number
  /**
   * Development, with `meter`: measure GPU time per pass (where the GPU has timestamp queries)
   * and report it to the meter.
   */
  timing?: boolean
  /** Shown where the figure cannot be drawn (no WebGPU, or a GPU error). Default: a plain tile. */
  fallback?: ReactNode
  /**
   * The canvas is decoration: hide it, and only it, from assistive tech. The fallback, when it
   * shows instead, stays readable.
   */
  decorative?: boolean
  /** Receives every presented frame and GPU timing. Read it outside React state. */
  meter?: FrameMeter
  onReady?: (info: ExerciseFigureInfo) => void
  onError?: (error: Error) => void
  testID?: string
}

/**
 * A figure that worked this long before its GPU failed gets a new one: a phone can take the
 * device away at any time. One that fails sooner can't be drawn here.
 */
const WORKED_MS = 5000

/**
 * Hosts a figure renderer on a WebGPU canvas: owns the device, the canvas and
 * its physical-pixel size, the animation loop (paused while the screen is not
 * focused or the app is in the background) and cleanup. Where WebGPU can't
 * run (Expo Go, Jest, browsers without it) it renders `fallback`, or a plain
 * view, instead.
 */
export function ExerciseFigure<P>(props: ExerciseFigureProps<P>) {
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const reported = useRef(-1)
  const readyAt = useRef(Infinity)
  const wgpu = loadWebGPU()
  if (!wgpu || failed) {
    if (props.fallback !== undefined) return <>{props.fallback}</>
    return <FigureFallback width={props.width} height={props.height} testID={props.testID} />
  }
  return (
    <FigureCanvas
      key={attempt}
      {...props}
      wgpu={wgpu}
      onReady={(info) => {
        readyAt.current = Math.min(readyAt.current, performance.now())
        props.onReady?.(info)
      }}
      onError={(error) => {
        // one failure can be reported more than once (a throw and an error scope): only
        // the first counts
        if (reported.current === attempt) return
        reported.current = attempt
        console.error('[exercise-figure]', error)
        const worked = performance.now() - readyAt.current >= WORKED_MS
        readyAt.current = Infinity
        if (worked) return setAttempt(attempt + 1)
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
/** Cap the drawing buffer at 2x DPR (2.25x fewer pixels on 3x phones while keeping chalk edges crisp). */
export const MAX_FIGURE_PIXEL_RATIO = 2
/**
 * With `maxFps`, a frame this much too soon still counts: displays are never exactly on time, and
 * waiting for the next one would halve the rate.
 */
export const EARLY_FRAME_MS = 4
/** With timing on, per-pass GPU times are read back once every this many frames. */
const TIMING_EVERY = 30

const isDev = () => typeof __DEV__ !== 'undefined' && __DEV__

interface GpuState<P> {
  device: GPUDevice
  context: RNCanvasContext | GPUCanvasContext
  renderer: FigureRenderer<P>
}

function FigureCanvas<P>({
  wgpu,
  createRenderer,
  getPacked,
  width,
  height,
  propSdf,
  palette,
  initialTime,
  paused = false,
  maxFps,
  timing = false,
  meter,
  onReady,
  onError,
  decorative = false,
  testID,
}: Omit<ExerciseFigureProps<P>, 'fallback'> & {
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
  const callbacks = useRef({ getPacked, maxFps, meter, onReady, onError })
  useEffect(() => {
    callbacks.current = { getPacked, maxFps, meter, onReady, onError }
  })
  // The latest palette, for a renderer built after it changed (setup can wait for layout).
  // It stays out of the renderer's dependencies: a sport or scheme change rebuilds nothing.
  const paletteRef = useRef(palette)
  paletteRef.current = palette
  /** Per-pass GPU timing: development only, and only with a meter to report to. */
  const profiling = isDev() && timing && !!meter

  // 1. The device, once per mount.
  const [gpu, setGpu] = useState<{ adapter: GPUAdapter; device: GPUDevice } | null>(null)
  useEffect(() => {
    let cancelled = false
    let device: GPUDevice | null = null
    ;(async () => {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
      if (!adapter) throw new Error('No WebGPU adapter')
      // Development builds ask for GPU timestamps where the GPU has them, so per-pass timing
      // can be switched on without a new device. Release builds never do.
      const timestamps = isDev() && adapter.features?.has('timestamp-query') === true
      device = await adapter.requestDevice(
        timestamps ? { requiredFeatures: ['timestamp-query'] } : undefined
      )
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
  const gpuState = useRef<GpuState<P> | null>(null)
  const [configured, setConfigured] = useState(0)
  useEffect(() => {
    if (!gpu) return
    const { adapter, device } = gpu
    let cancelled = false
    let retry = 0
    let layoutRetries = 0
    let renderer: FigureRenderer<P> | null = null

    const setup = () => {
      if (cancelled) return
      try {
        const context = canvasRef.current?.getContext('webgpu')
        if (!context) {
          if (layoutRetries >= 30) throw new Error('WebGPU canvas unavailable')
          layoutRetries++
          retry = wgpu.requestAnimationFrame(setup)
          return
        }
        const pixelRatio = Math.min(PixelRatio.get(), MAX_FIGURE_PIXEL_RATIO)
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
            palette: paletteRef.current,
            ...(profiling && device.features?.has('timestamp-query') ? { timing: true } : {}),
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
  }, [gpu, wgpu, createRenderer, width, height, propSdf, profiling])

  // 3. A new palette is one uniform write. Declared before the loop, so a held still frame
  // (below) is redrawn with it.
  useEffect(() => {
    gpuState.current?.renderer.setPalette(palette)
  }, [palette])

  // 4. The loop. The animation clock only advances while running.
  const clock = useRef(initialTime ?? 0)
  const prevStill = useRef(false)
  const prevSource = useRef(getPacked)
  /** What the still frame on screen was drawn with: a change of exercise and of canvas size arrive as two updates, and the frame is drawn once. */
  const stillDrawn = useRef<{
    renderer: FigureRenderer<P>
    getPacked: unknown
    palette: P
  } | null>(null)
  useEffect(() => {
    // Every new source starts at its teaching pose, including a switch during playback.
    // Entering Reduce Motion mid-loop returns the current source to that pose too.
    if (prevSource.current !== getPacked || (still && !prevStill.current)) {
      clock.current = initialTime ?? 0
    }
    prevStill.current = still
    prevSource.current = getPacked
    if (!still) stillDrawn.current = null
    if (!gpuState.current || configured === 0) return
    if (still) {
      const { context, renderer } = gpuState.current
      const source = callbacks.current.getPacked
      const drawn = stillDrawn.current
      if (
        drawn &&
        drawn.renderer === renderer &&
        drawn.getPacked === source &&
        drawn.palette === paletteRef.current
      )
        return
      try {
        renderer.render(context.getCurrentTexture().createView(), source(clock.current))
        if ('present' in context && typeof context.present === 'function') context.present()
        stillDrawn.current = { renderer, getPacked: source, palette: paletteRef.current }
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
    let drawnAt = -Infinity
    let frames = 0
    let reading = false
    const startClock = clock.current
    callbacks.current.meter?.restart()

    const frame = (now: number) => {
      if (stopped) return
      // Display callback cadence before GPU backpressure skips frames.
      callbacks.current.meter?.tick(now)
      const { maxFps } = callbacks.current
      if (maxFps && now - drawnAt < 1000 / maxFps - EARLY_FRAME_MS) {
        handle = wgpu.requestAnimationFrame(frame)
        return
      }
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
      drawnAt = now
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

        // Development: per-pass GPU time, read back now and then (never two reads at once).
        frames++
        if (renderer.readTimings && !reading && frames % TIMING_EVERY === 0) {
          reading = true
          renderer.readTimings().then(
            (ms) => {
              reading = false
              if (!stopped) callbacks.current.meter?.passes(ms)
            },
            () => {
              reading = false
            }
          )
        }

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
    // a still frame follows the exercise and the colours: redraw it when either changes
  }, [running, still, configured, wgpu, getPacked, still ? palette : null])

  return (
    <View
      style={{ width, height }}
      testID={testID ?? 'exercise-figure'}
      aria-hidden={decorative || undefined}
      accessibilityElementsHidden={decorative || undefined}
      importantForAccessibility={decorative ? 'no-hide-descendants' : undefined}
    >
      {/* The figure is drawn from the athlete's gender, so a replay never shows it */}
      <ReplayMask style={{ width, height }}>
        <wgpu.Canvas ref={canvasRef} style={{ width, height }} />
      </ReplayMask>
    </View>
  )
}
