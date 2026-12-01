import type { ReactNode } from 'react'
import { figureClipForSlug } from '../../lib/exerciseFigure/clips'
import { useFigureInWorkout } from './figureSwitch'

export interface ExerciseDemoFigureProps {
  /** The exercise's slug. Exercises without a figure motion show `fallback`. */
  slug: string | null | undefined
  /** Width in points. The height follows the motion's frame shape. */
  width: number
  /** Tallest the figure may be, points. A motion that would be taller is drawn narrower. */
  maxHeight?: number
  /** What the card shows without the figure: switch off, no motion, no WebGPU, or a GPU error. */
  fallback: ReactNode
  /** Development: a frame-time readout under the figure. */
  showMeter?: boolean
  /** The figure stopped on a GPU error and `fallback` is showing in its place. */
  onUnavailable?: () => void
}

/**
 * The live exercise figure for a workout card. It draws only while the development switch
 * is on (`figureSwitch.ts`) and the exercise has a motion; otherwise it renders `fallback`,
 * so a card looks as it did before.
 *
 * The figure itself (motions, rig, shaders) is loaded on first use, not with the screen: a
 * card that never draws one, as in every release build, pays nothing for it.
 */
export function ExerciseDemoFigure({
  slug,
  width,
  maxHeight,
  fallback,
  showMeter,
  onUnavailable,
}: ExerciseDemoFigureProps) {
  const enabled = useFigureInWorkout()
  const clip = enabled ? figureClipForSlug(slug) : null
  if (!clip) return <>{fallback}</>
  const { LiveExerciseFigure } =
    require('./LiveExerciseFigure') as typeof import('./LiveExerciseFigure')
  return (
    <LiveExerciseFigure
      clip={clip}
      width={width}
      maxHeight={maxHeight}
      fallback={fallback}
      showMeter={showMeter}
      onUnavailable={onUnavailable}
    />
  )
}
