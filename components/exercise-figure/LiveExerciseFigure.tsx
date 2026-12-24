import { useMemo, useState, type ReactNode } from 'react'
import { View } from 'react-native'
import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { useActiveSkinTone } from '../../hooks/useFigureSkinTone'
import type { Athlete } from '../../lib/exerciseFigure/athlete'
import { FIGURE_KEY_PHASE } from '../../lib/exerciseFigure/clips'
import { createChalkPlayer } from '../../lib/exerciseFigure/chalk/player'
import { chalkPalette } from '../../lib/exerciseFigure/chalk/palette'
import type { SkinTone } from '../../lib/exerciseFigure/skinTone'
import { loadPropSdf } from '../../lib/exerciseFigure/props'
import type { Scheme, Sport } from '../../lib/sportTokens'
import { ExerciseFigure } from './ExerciseFigure'
import { FigureTurner, useFigureTurn } from './figureTurn'

export interface LiveExerciseFigureProps {
  slug: string
  /** A motion name from `assets/exercise-figure`. */
  clip: string
  /** The athlete's sport (slug, display name or legacy alias): the hue for muscle highlights. */
  sport: Sport | string
  /** The board: the figure is drawn on its background, in its chalk or ink. */
  scheme: Scheme
  /** Which athlete is drawn. A change builds a new player and renderer, as a change of clip does. */
  athlete?: Athlete
  /** Skin tone to draw. Default: the signed-in athlete's choice (Warm skin B until they choose). */
  skinTone?: SkinTone
  /** Hold the opening pose for comparing colours in Settings. */
  holdOpeningPose?: boolean
  /** Rest on the teaching pose, for a figure behind a sheet or in the background. Default false. */
  paused?: boolean
  /** Width in points. The height follows the motion's frame shape. */
  width: number
  /** Tallest the figure may be, points. A motion that would be taller is drawn narrower. */
  maxHeight?: number
  /** Shown where the figure cannot be drawn (no WebGPU, or a GPU error). */
  fallback: ReactNode
  /** Hide the decorative canvas from assistive tech. The fallback stays readable. */
  hideCanvasFromAccessibility?: boolean
  /** Lets the athlete turn the figure, and names it for a screen reader. */
  turnLabel?: string
  /** The figure stopped on a GPU error and `fallback` is showing in its place. */
  onUnavailable?: () => void
}

/**
 * One motion drawn live for a card. `ExerciseDemoFigure` decides whether a card gets one;
 * this module holds everything the figure needs, and is loaded on first use.
 */
export function LiveExerciseFigure({
  slug,
  clip,
  sport,
  scheme,
  athlete = 'standard',
  skinTone,
  holdOpeningPose = false,
  paused: pausedProp = false,
  width: room,
  maxHeight,
  fallback,
  hideCanvasFromAccessibility,
  turnLabel,
  onUnavailable,
}: LiveExerciseFigureProps) {
  const player = useMemo(
    () => createChalkPlayer(clip, MOTION_BASE64[clip], { athlete }),
    [clip, athlete]
  )
  const propSdf = useMemo(
    () => loadPropSdf(player.motion.consts.prop) ?? loadPropSdf(player.motion.consts.prop2 ?? null),
    [player]
  )
  const activeTone = useActiveSkinTone()
  const tone = skinTone ?? activeTone
  const palette = useMemo(
    () => chalkPalette(slug, sport, scheme, tone),
    [slug, sport, scheme, tone]
  )
  // Workouts start on the teaching pose. Settings compares tones on the upright first frame.
  const initialTime = holdOpeningPose ? 0 : (FIGURE_KEY_PHASE[clip] ?? 0) * player.period
  // Reduce Motion (or not yet known): hold one frame instead of looping
  const reducedMotion = useReducedMotion()
  const paused = Boolean(pausedProp) || holdOpeningPose || reducedMotion !== false
  const turn = useFigureTurn(player, paused, turnLabel !== undefined)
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

  const figure = (
    // touches pass through: the card under it owns the swipe between exercises, or the turn
    <View pointerEvents="none" style={{ alignItems: 'center' }} testID="exercise-demo-figure">
      <ExerciseFigure
        key={attempt}
        createRenderer={player.createRenderer}
        getPacked={turn.getPacked}
        propSdf={propSdf}
        palette={palette}
        initialTime={initialTime}
        width={width}
        height={height}
        paused={paused}
        fallback={fallback}
        decorative={hideCanvasFromAccessibility || turnLabel !== undefined}
        onError={() => {
          setFailedClip(clip)
          onUnavailable?.()
        }}
      />
    </View>
  )
  if (turnLabel === undefined) return figure
  return (
    <FigureTurner turn={turn} label={turnLabel}>
      {figure}
    </FigureTurner>
  )
}
