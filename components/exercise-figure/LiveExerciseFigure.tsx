import { useMemo, useState, type ReactNode } from 'react'
import { View } from 'react-native'
import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { createFigurePlayer } from '../../lib/exerciseFigure/figurePlayer'
import { base64ToBytes } from '../../lib/exerciseFigure/motion'
import { loadPropSdf } from '../../lib/exerciseFigure/props'
import { createFigureRenderer } from '../../lib/exerciseFigure/renderer/createFigureRenderer'
import { ExerciseFigure } from './ExerciseFigure'
import { FrameTimeMeter } from './FrameTimeMeter'
import { createFrameMeter } from './frameMeter'

export interface LiveExerciseFigureProps {
  /** A motion name from `assets/exercise-figure`. */
  clip: string
  /** Width in points. The height follows the motion's frame shape. */
  width: number
  /** Tallest the figure may be, points. A motion that would be taller is drawn narrower. */
  maxHeight?: number
  /** Shown where the figure cannot be drawn (no WebGPU, or a GPU error). */
  fallback: ReactNode
  /** Development: a frame-time readout under the figure, once it draws. */
  showMeter?: boolean
  /** The figure stopped on a GPU error and `fallback` is showing in its place. */
  onUnavailable?: () => void
}

/**
 * One motion drawn live for a card. `ExerciseDemoFigure` decides whether a card gets one;
 * this module holds everything the figure needs, and is loaded on first use.
 */
export function LiveExerciseFigure({
  clip,
  width: room,
  maxHeight,
  fallback,
  showMeter,
  onUnavailable,
}: LiveExerciseFigureProps) {
  const player = useMemo(() => createFigurePlayer(base64ToBytes(MOTION_BASE64[clip])), [clip])
  const propSdf = useMemo(() => loadPropSdf(player.motion.consts.prop), [player])
  const getPacked = useMemo(() => (t: number) => player.packed(t), [player])
  const [meter] = useState(() => createFrameMeter(120))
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
      <ExerciseFigure
        key={attempt}
        createRenderer={createFigureRenderer}
        getPacked={getPacked}
        propSdf={propSdf}
        width={width}
        height={height}
        paused={reducedMotion !== false}
        meter={showMeter ? meter : undefined}
        fallback={fallback}
        onReady={() => setDrawing(attempt)}
        onError={() => {
          setFailedClip(clip)
          setDrawing(null)
          onUnavailable?.()
        }}
      />
      {showMeter && drawing === attempt ? <FrameTimeMeter meter={meter} /> : null}
    </View>
  )
}
