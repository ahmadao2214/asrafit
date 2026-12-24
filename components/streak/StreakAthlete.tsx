import { useMemo, type RefObject } from 'react'
import { View } from 'react-native'
import { useActiveSkinTone } from '../../hooks/useFigureSkinTone'
import { chalkPalette } from '../../lib/exerciseFigure/chalk/palette'
import { loadPropSdf } from '../../lib/exerciseFigure/props'
import type { Scheme, SportSlug } from '../../lib/sportTokens'
import type { Moment, StreakPicture } from '../../lib/streakPicture'
import type { MoveFigure } from '../../lib/streakPicture/figure'
import { ExerciseFigure } from '../exercise-figure/ExerciseFigure'

const SMALL_OVERSIZE = 2

/** The app's athlete in the streak's picture, with nothing behind them. */
export function StreakAthlete({
  figure,
  stand,
  moment,
  moving,
  sport,
  scheme,
  width,
  height,
  small,
  onSettled,
}: {
  figure: MoveFigure
  stand: NonNullable<StreakPicture['stand']>
  /** The picture's clock, read on every frame. */
  moment: RefObject<Moment>
  moving: boolean
  sport: SportSlug
  scheme: Scheme
  width: number
  height: number
  small: boolean
  /** The athlete can be drawn now, or can't be at all. */
  onSettled: () => void
}) {
  const tone = useActiveSkinTone()
  const palette = useMemo(() => chalkPalette('', sport, scheme, tone), [sport, scheme, tone])
  const propSdf = useMemo(() => loadPropSdf(figure.prop), [figure])
  const getPacked = useMemo(
    () => () => {
      const { frame, view } = stand(moment.current)
      return figure.packed(frame, view)
    },
    [figure, stand, moment]
  )
  // Drawn larger and shrunk: at this size the figure's outline is a staircase otherwise
  const over = small ? SMALL_OVERSIZE : 1
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: (width * (1 - over)) / 2,
        top: (height * (1 - over)) / 2,
        transform: [{ scale: 1 / over }],
      }}
    >
      <ExerciseFigure
        createRenderer={figure.createRenderer}
        getPacked={getPacked}
        propSdf={propSdf}
        palette={palette}
        width={width * over}
        height={height * over}
        paused={!moving}
        fallback={null}
        decorative
        onReady={onSettled}
        onError={onSettled}
        testID="streak-athlete"
      />
    </View>
  )
}
