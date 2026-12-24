import { Platform } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import type { MoveLayer } from '../../lib/moveProps'
import { SPORT_MARKS, SPORT_MARK_GRID } from '../../lib/sportMarks'
import { resolveSportSlug } from '../../lib/sportTokens'
import { layerPaint, sportMarkWeights, type SportMarkFinish } from './markPaint'

export { sportMarkWeights, type SportMarkFinish } from './markPaint'

export interface SportMarkProps {
  /** Sport slug or the name stored in Convex. An unknown sport draws basketball. */
  sport: string
  /** Width and height in points. */
  size?: number
  finish?: SportMarkFinish
  /** The line colour: the marker, or the words colour for a quiet mark. */
  color: string
  /** The surface behind the mark. A solid mark cuts its seams out in this colour. */
  ground: string
  /** Another drawing on the same grid, in place of the sport's mark. */
  layers?: readonly MoveLayer[]
  testID?: string
}

// Hidden from screen readers. On web the native props would reach the DOM as
// unknown attributes, so the web gets aria-hidden instead.
const HIDDEN =
  Platform.OS === 'web'
    ? ({ 'aria-hidden': true } as const)
    : ({ accessible: false, importantForAccessibility: 'no-hide-descendants' } as const)

/** A sport's mark, drawn in one colour. It is decoration: the sport's name sits beside it. */
export function SportMark({
  sport,
  size = 44,
  finish = 'line',
  color,
  ground,
  layers = SPORT_MARKS[resolveSportSlug(sport)],
  testID,
}: SportMarkProps) {
  const paint = { finish, color, ground, weights: sportMarkWeights(size) }
  return (
    <Svg
      width={size}
      height={size}
      viewBox={`0 0 ${SPORT_MARK_GRID} ${SPORT_MARK_GRID}`}
      testID={testID}
      {...HIDDEN}
    >
      {layers.map((layer, index) => (
        <Path key={index} {...layerPaint(layer, paint)} />
      ))}
    </Svg>
  )
}
