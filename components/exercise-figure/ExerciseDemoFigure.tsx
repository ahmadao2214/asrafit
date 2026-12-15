import type { ReactNode } from 'react'
import { teachingClipForSlug } from '../../lib/exerciseFigure/clips'
import type { Scheme, Sport } from '../../lib/sportTokens'
import { useFigureInWorkout } from './figureSwitch'

export interface ExerciseDemoFigureProps {
  /** The exercise's slug. Exercises without a figure motion show `fallback`. */
  slug: string | null | undefined
  /** The athlete's sport: the hue for muscle highlights. */
  sport: Sport | string
  /** The board the figure is drawn on (its background, chalk or ink). */
  scheme: Scheme
  /** Width in points. The height follows the motion's frame shape. */
  width: number
  /** Tallest the figure may be, points. A motion that would be taller is drawn narrower. */
  maxHeight?: number
  /** What the card shows without the figure: switch off (development), no motion, no WebGPU, or a GPU error. */
  fallback: ReactNode
  /** Development: a frame-time readout under the figure. */
  showMeter?: boolean
  /** Hide the decorative canvas from assistive tech while keeping any dev readout accessible. */
  hideCanvasFromAccessibility?: boolean
  /** The figure stopped on a GPU error and `fallback` is showing in its place. */
  onUnavailable?: () => void
}

/**
 * The live exercise figure for a workout card. It draws while the figure switch is on (the
 * default; `figureSwitch.ts`) and the exercise has a motion; otherwise, or where the device
 * has no WebGPU, it renders `fallback`, so a card looks as it did before.
 *
 * The figure itself (motions, rig, shaders) is loaded on first use, not with the screen: a
 * card that never draws one pays nothing for it.
 */
export function ExerciseDemoFigure({
  slug,
  sport,
  scheme,
  width,
  maxHeight,
  fallback,
  showMeter,
  hideCanvasFromAccessibility,
  onUnavailable,
}: ExerciseDemoFigureProps) {
  const enabled = useFigureInWorkout()
  const clip = enabled ? teachingClipForSlug(slug) : null
  if (!clip || !slug) return <>{fallback}</>
  const { LiveExerciseFigure } =
    require('./LiveExerciseFigure') as typeof import('./LiveExerciseFigure')
  return (
    <LiveExerciseFigure
      slug={slug}
      clip={clip}
      sport={sport}
      scheme={scheme}
      width={width}
      maxHeight={maxHeight}
      fallback={fallback}
      showMeter={showMeter}
      hideCanvasFromAccessibility={hideCanvasFromAccessibility}
      onUnavailable={onUnavailable}
    />
  )
}
