import { useMemo, useState, type ReactNode } from 'react'
import { View } from 'react-native'
import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { figureClipForSlug } from '../../lib/exerciseFigure/clips'
import { createFigurePlayer } from '../../lib/exerciseFigure/figurePlayer'
import { base64ToBytes } from '../../lib/exerciseFigure/motion'
import { loadPropSdf } from '../../lib/exerciseFigure/props'
import { createFigureRenderer } from '../../lib/exerciseFigure/renderer/createFigureRenderer'
import { ExerciseFigure } from './ExerciseFigure'
import { FrameTimeMeter } from './FrameTimeMeter'
import { createFrameMeter } from './frameMeter'
import { useFigureInWorkout } from './figureSwitch'

export interface ExerciseDemoFigureProps {
  /** The exercise's slug. Exercises without a figure motion show `fallback`. */
  slug: string | null | undefined
  /** Width in points. The height follows the motion's frame shape. */
  width: number
  /** What the card shows without the figure: switch off, no motion, no WebGPU, or a GPU error. */
  fallback: ReactNode
  /** Development: a frame-time readout under the figure. */
  showMeter?: boolean
}

/**
 * The live exercise figure for a workout card. It draws only while the development switch
 * is on (`figureSwitch.ts`) and the exercise has a motion; otherwise it renders `fallback`,
 * so a card looks as it did before.
 */
export function ExerciseDemoFigure({ slug, width, fallback, showMeter }: ExerciseDemoFigureProps) {
  const enabled = useFigureInWorkout()
  const clip = enabled ? figureClipForSlug(slug) : null
  if (!clip) return <>{fallback}</>
  return <LiveFigure clip={clip} width={width} fallback={fallback} showMeter={showMeter} />
}

function LiveFigure({
  clip,
  width,
  fallback,
  showMeter,
}: {
  clip: string
  width: number
  fallback: ReactNode
  showMeter?: boolean
}) {
  const player = useMemo(() => createFigurePlayer(base64ToBytes(MOTION_BASE64[clip])), [clip])
  const propSdf = useMemo(() => loadPropSdf(player.motion.consts.prop), [player])
  const getPacked = useMemo(() => (t: number) => player.packed(t), [player])
  const [meter] = useState(() => createFrameMeter(120))
  // Reduce Motion (or not yet known): hold one frame instead of looping
  const reducedMotion = useReducedMotion()
  const [failed, setFailed] = useState(false)
  const height = Math.round(width / player.motion.consts.camera.aspect)

  return (
    // touches pass through: the card under it owns the swipe between exercises
    <View pointerEvents="none" style={{ alignItems: 'center' }} testID="exercise-demo-figure">
      <ExerciseFigure
        createRenderer={createFigureRenderer}
        getPacked={getPacked}
        propSdf={propSdf}
        width={width}
        height={height}
        paused={reducedMotion !== false}
        meter={showMeter ? meter : undefined}
        fallback={fallback}
        onError={() => setFailed(true)}
      />
      {showMeter && !failed ? <FrameTimeMeter meter={meter} /> : null}
    </View>
  )
}
