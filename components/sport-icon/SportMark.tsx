import { Platform } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { SPORT_MARKS, SPORT_MARK_GRID, type SportMarkLayer } from '../../lib/sportMarks'
import { resolveSportSlug } from '../../lib/sportTokens'

/**
 * - `line`: the outline alone. Use it for a sport that is not picked.
 * - `tint`: the outline over the same colour at 18%.
 * - `solid`: the shape filled, with its seams cut out in `ground`. Use it for
 *   the sport that is picked.
 */
export type SportMarkFinish = 'line' | 'tint' | 'solid'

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
  testID?: string
}

/**
 * Line weights on the 100-unit grid: outline 2, seam 1.4, fine seam 1. Below
 * 60pt each keeps a floor on screen (1pt, 0.7pt, 0.6pt), so a small mark does
 * not thin to a hairline.
 */
export function sportMarkWeights(size: number) {
  const point = SPORT_MARK_GRID / size
  return {
    outline: Math.max(2, point),
    seam: Math.max(1.4, 0.7 * point),
    fine: Math.max(1, 0.6 * point),
  }
}

// Hidden from screen readers. On web the native props would reach the DOM as
// unknown attributes, so the web gets aria-hidden instead.
const HIDDEN =
  Platform.OS === 'web'
    ? ({ 'aria-hidden': true } as const)
    : ({ accessible: false, importantForAccessibility: 'no-hide-descendants' } as const)

/** A sport's mark, drawn in one colour. It is decoration: the sport's name sits beside it. */
export function SportMark({ sport, ...rest }: SportMarkProps) {
  return <MarkDrawing layers={SPORT_MARKS[resolveSportSlug(sport)]} {...rest} />
}

/** The drawing itself, for a mark that is not a sport's (the AsraFit mark while loading). */
export function MarkDrawing({
  layers,
  size = 44,
  finish = 'line',
  color,
  ground,
  testID,
}: Omit<SportMarkProps, 'sport'> & { layers: readonly SportMarkLayer[] }) {
  const weights = sportMarkWeights(size)
  const solid = finish === 'solid'
  const detail = solid ? ground : color
  return (
    <Svg
      width={size}
      height={size}
      viewBox={`0 0 ${SPORT_MARK_GRID} ${SPORT_MARK_GRID}`}
      testID={testID}
      {...HIDDEN}
    >
      {layers.map((layer, index) => {
        if (layer.kind === 'patch') return <Path key={index} d={layer.d} fill={detail} />
        if (layer.kind === 'seam') {
          return (
            <Path
              key={index}
              d={layer.d}
              stroke={detail}
              strokeWidth={layer.fine ? weights.fine : weights.seam}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={layer.dash ? layer.dash.join(' ') : undefined}
              fill="none"
            />
          )
        }
        const filled = layer.kind === 'body' && finish !== 'line'
        return (
          <Path
            key={index}
            d={layer.d}
            stroke={color}
            strokeWidth={weights.outline}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill={filled ? color : 'none'}
            fillOpacity={solid ? 1 : 0.18}
            fillRule={layer.evenOdd ? 'evenodd' : 'nonzero'}
          />
        )
      })}
    </Svg>
  )
}
