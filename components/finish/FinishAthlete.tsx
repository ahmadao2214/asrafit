import { useMemo } from 'react'
import { View } from 'react-native'
import { useActiveSkinTone } from '../../hooks/useFigureSkinTone'
import { chalkPalette } from '../../lib/exerciseFigure/chalk/palette'
import type { FinishFigure } from '../../lib/finish'
import type { Scheme } from '../../lib/sportTokens'
import { ExerciseFigure } from '../exercise-figure/ExerciseFigure'

/** The app's athlete in a finish, over the drawing, with nothing behind them. */
export function FinishAthlete({
  figure,
  width,
  height,
  scheme,
  live,
  version,
  onShown,
  onFailed,
}: {
  figure: FinishFigure
  width: number
  height: number
  scheme: Scheme
  /** Something still moves. */
  live: boolean
  /** Goes up when a picture that holds still has changed. */
  version: number
  /** The athlete can be drawn now, or can't be at all. */
  onShown: () => void
  onFailed: () => void
}) {
  const tone = useActiveSkinTone()
  // Every working muscle is the finish's own to light, so the palette names no exercise
  const palette = useMemo(() => chalkPalette('', 'general-fitness', scheme, tone), [scheme, tone])
  // A new source is what makes a still canvas draw again
  const getPacked = useMemo(() => {
    void version
    return () => figure.packed()
  }, [figure, version])
  const canvas = figure.canvas({ width, height })
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: canvas.x, top: 0 }}>
      <ExerciseFigure
        createRenderer={figure.createRenderer}
        getPacked={getPacked}
        palette={palette}
        width={canvas.width}
        height={height}
        paused={!live}
        fallback={null}
        decorative
        onReady={onShown}
        onError={onFailed}
        testID="finish-athlete"
      />
    </View>
  )
}
