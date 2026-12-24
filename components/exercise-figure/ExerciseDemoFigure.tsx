import type { ReactNode } from 'react'
import type { Athlete } from '../../lib/exerciseFigure/athlete'
import { teachingClipForSlug } from '../../lib/exerciseFigure/clips'
import type { Scheme, Sport } from '../../lib/sportTokens'
import { useFigureInWorkout } from './figureSwitch'
import type { SkinTone } from '../../lib/exerciseFigure/skinTone'

export interface ExerciseDemoFigureProps {
  /** The exercise's slug. Exercises without a figure motion show `fallback`. */
  slug: string | null | undefined
  /** The athlete's sport: the hue for muscle highlights. */
  sport: Sport | string
  /** The board the figure is drawn on (its background, chalk or ink). */
  scheme: Scheme
  /**
   * Which athlete is drawn: `athleteForGender` of the athlete's gender. Default `standard`.
   * It reveals gender, so it goes to the figure and nowhere else.
   */
  athlete?: Athlete
  /** Skin tone override (the Settings preview). Default: the signed-in athlete's choice. */
  skinTone?: SkinTone
  /** Hold the opening pose for comparing colours in Settings. */
  holdOpeningPose?: boolean
  /** Rest on the teaching pose, for a figure behind a sheet or in the background. Default false. */
  paused?: boolean
  /** Width in points. The height follows the motion's frame shape. */
  width: number
  /** Tallest the figure may be, points. A motion that would be taller is drawn narrower. */
  maxHeight?: number
  /** What the card shows without the figure: switch off (development), no motion, no WebGPU, or a GPU error. */
  fallback: ReactNode
  /** Hide the decorative canvas from assistive tech. The fallback stays readable. */
  hideCanvasFromAccessibility?: boolean
  /**
   * Lets the athlete turn the figure with a sideways drag, and names it for a screen reader
   * ("Goblet Squat"). Without it the figure takes no touches.
   */
  turnLabel?: string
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
  athlete = 'standard',
  skinTone,
  holdOpeningPose = false,
  paused = false,
  width,
  maxHeight,
  fallback,
  hideCanvasFromAccessibility,
  turnLabel,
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
      athlete={athlete}
      skinTone={skinTone}
      holdOpeningPose={holdOpeningPose}
      paused={paused}
      width={width}
      maxHeight={maxHeight}
      fallback={fallback}
      hideCanvasFromAccessibility={hideCanvasFromAccessibility}
      turnLabel={turnLabel}
      onUnavailable={onUnavailable}
    />
  )
}
