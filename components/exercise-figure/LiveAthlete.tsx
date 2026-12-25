import { useMemo } from 'react'
import { View } from 'react-native'
import { useActiveSkinTone } from '../../hooks/useFigureSkinTone'
import { chalkPalette } from '../../lib/exerciseFigure/chalk/palette'
import type { FinishFigure } from '../../lib/finish'
import type { Scheme } from '../../lib/sportTokens'
import { ExerciseFigure } from './ExerciseFigure'

/** The app's athlete in a playable move, over its drawing, with nothing behind them. */
export function LiveAthlete({
  figure,
  width,
  height,
  scheme,
  live,
  version = 0,
  over = 1,
  onShown,
  onFailed,
  testID,
}: {
  figure: Pick<FinishFigure, 'createRenderer' | 'packed' | 'canvas'>
  width: number
  height: number
  scheme: Scheme
  /** Something still moves. */
  live: boolean
  /** Goes up when a picture that holds still has changed. */
  version?: number
  /** Drawn this many times larger and shrunk: a small outline is a staircase otherwise. */
  over?: number
  /** The athlete can be drawn now, or can't be at all. */
  onShown: () => void
  onFailed: () => void
  testID: string
}) {
  const tone = useActiveSkinTone()
  // Every working muscle is the move's own to light, so the palette names no exercise
  const palette = useMemo(() => chalkPalette('', 'general-fitness', scheme, tone), [scheme, tone])
  // A new source is what makes a still canvas draw again
  const getPacked = useMemo(() => {
    void version
    return () => figure.packed()
  }, [figure, version])
  const canvas = figure.canvas({ width, height })
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: canvas.x + (canvas.width * (1 - over)) / 2,
        top: (height * (1 - over)) / 2,
        transform: over === 1 ? undefined : [{ scale: 1 / over }],
      }}
    >
      <ExerciseFigure
        createRenderer={figure.createRenderer}
        getPacked={getPacked}
        palette={palette}
        width={canvas.width * over}
        height={height * over}
        paused={!live}
        fallback={null}
        decorative
        onReady={onShown}
        onError={onFailed}
        testID={testID}
      />
    </View>
  )
}
