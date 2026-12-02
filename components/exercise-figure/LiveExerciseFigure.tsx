import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { View } from 'react-native'
import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { FIGURE_KEY_PHASE } from '../../lib/exerciseFigure/clips'
import { createFigurePlayer } from '../../lib/exerciseFigure/figurePlayer'
import { base64ToBytes } from '../../lib/exerciseFigure/motion'
import { deriveFigurePalette } from '../../lib/exerciseFigure/palette'
import { loadPropSdf } from '../../lib/exerciseFigure/props'
import { createFigureRenderer } from '../../lib/exerciseFigure/renderer/createFigureRenderer'
import type { Scheme, Sport } from '../../lib/sportTokens'
import { ExerciseFigure } from './ExerciseFigure'
import { FrameTimeMeter } from './FrameTimeMeter'
import { useFigureTiming } from './figureSwitch'
import { createFrameMeter } from './frameMeter'

export interface LiveExerciseFigureProps {
  /** A motion name from `assets/exercise-figure`. */
  clip: string
  /** The athlete's sport (slug, display name or legacy alias): the kit's colours. */
  sport: Sport | string
  /** The board: the figure is drawn on its background, in its chalk or ink. */
  scheme: Scheme
  /** Width in points. The height follows the motion's frame shape. */
  width: number
  /** Tallest the figure may be, points. A motion that would be taller is drawn narrower. */
  maxHeight?: number
  /** Shown where the figure cannot be drawn (no WebGPU, or a GPU error). */
  fallback: ReactNode
  /** Development: a frame-time readout under the figure, once it draws. */
  showMeter?: boolean
  /** Hide the decorative canvas from assistive tech while leaving `FrameTimeMeter` accessible. */
  hideCanvasFromAccessibility?: boolean
  /** The figure stopped on a GPU error and `fallback` is showing in its place. */
  onUnavailable?: () => void
}

/**
 * One motion drawn live for a card. `ExerciseDemoFigure` decides whether a card gets one;
 * this module holds everything the figure needs, and is loaded on first use.
 */
export function LiveExerciseFigure({
  clip,
  sport,
  scheme,
  width: room,
  maxHeight,
  fallback,
  showMeter,
  hideCanvasFromAccessibility,
  onUnavailable,
}: LiveExerciseFigureProps) {
  const player = useMemo(() => createFigurePlayer(base64ToBytes(MOTION_BASE64[clip])), [clip])
  const propSdf = useMemo(
    () => loadPropSdf(player.motion.consts.prop) ?? loadPropSdf(player.motion.consts.prop2 ?? null),
    [player]
  )
  const getPacked = useMemo(() => (t: number) => player.packed(t), [player])
  const palette = useMemo(() => deriveFigurePalette(sport, scheme), [sport, scheme])
  // the clip's clearest teaching pose: where the clock starts, and the frame Reduce Motion holds
  const initialTime = (FIGURE_KEY_PHASE[clip] ?? 0) * player.period
  const [meter] = useState(() => createFrameMeter(120))
  // development: per-pass GPU timing, switched on from the figure's dev screen or Execute
  const timing = useFigureTiming()
  useEffect(() => {
    if (!timing) meter.clearPasses()
  }, [timing, meter])
  // Reduce Motion (or not yet known): hold one frame instead of looping
  const reducedMotion = useReducedMotion()
  const aspect = player.motion.consts.camera.aspect
  // whole points, and never past the limit, even one that is a fraction
  const width = maxHeight === undefined ? room : Math.min(room, Math.floor(maxHeight * aspect))
  const fitted = Math.round(width / aspect)
  const height = maxHeight === undefined ? fitted : Math.min(fitted, Math.floor(maxHeight))

  // A GPU error leaves the host on its fallback for good. The next exercise gets a new host
  // (and a new device); while nothing fails, one host and one device serve every exercise.
  const [attempt, setAttempt] = useState(0)
  const [failedClip, setFailedClip] = useState<string | null>(null)
  if (failedClip !== null && failedClip !== clip) {
    setFailedClip(null)
    setAttempt(attempt + 1)
  }
  /** The attempt whose host reported it is drawing. Until then there is nothing to measure. */
  const [drawing, setDrawing] = useState<number | null>(null)

  return (
    // touches pass through: the card under it owns the swipe between exercises
    <View pointerEvents="none" style={{ alignItems: 'center' }} testID="exercise-demo-figure">
      <View
        aria-hidden={hideCanvasFromAccessibility || undefined}
        testID="exercise-demo-canvas"
      >
        <ExerciseFigure
          key={attempt}
          createRenderer={createFigureRenderer}
          getPacked={getPacked}
          propSdf={propSdf}
          palette={palette}
          initialTime={initialTime}
          width={width}
          height={height}
          paused={reducedMotion !== false}
          meter={showMeter ? meter : undefined}
          timing={showMeter && timing}
          fallback={fallback}
          onReady={() => setDrawing(attempt)}
          onError={() => {
            setFailedClip(clip)
            setDrawing(null)
            onUnavailable?.()
          }}
        />
      </View>
      {showMeter && drawing === attempt ? <FrameTimeMeter meter={meter} /> : null}
    </View>
  )
}
