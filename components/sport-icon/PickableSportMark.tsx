import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { SPORT_MARKS, SPORT_MARK_GRID, type SportMarkLayer } from '../../lib/sportMarks'
import { resolveSportSlug } from '../../lib/sportTokens'
import { SportMark, sportMarkWeights } from './SportMark'

const AnimatedPath = Animated.createAnimatedComponent(Path)

/** The pen goes round the shape, then its seams, then the shape fills in. */
export const TRACE_MS = 680
/** The mark left behind is gone while the next one is still being drawn. */
export const LEAVE_MS = 320
const SHAPE = [0, 0.7] as const
const SEAMS = [0.25, 0.85] as const
const FILL = [0.64, 1] as const
/** The outline steps back first, so the pen has something to draw. */
const DIM = [0, 0.12] as const
const DIMMED = 0.82
/** The pen is a little heavier than the outline it goes over. */
const PEN = 1.4

function part(at: number, [from, to]: readonly [number, number]): number {
  'worklet'
  const t = Math.min(1, Math.max(0, (at - from) / (to - from)))
  return 1 - (1 - t) ** 3
}

function TraceStroke({
  layer,
  length,
  color,
  width,
  draw,
}: {
  layer: SportMarkLayer
  length: number
  color: string
  width: number
  draw: SharedValue<number>
}) {
  const span = layer.kind === 'seam' ? SEAMS : SHAPE
  const animatedProps = useAnimatedProps(() => {
    const drawn = part(draw.value, span)
    // A round cap would leave a dot where the pen has yet to land.
    return { strokeDashoffset: length * (1 - drawn), strokeOpacity: drawn > 0 ? 1 : 0 }
  })
  return (
    <AnimatedPath
      d={layer.d}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={[length, length]}
      animatedProps={animatedProps}
    />
  )
}

export interface PickableSportMarkProps {
  sport: string
  size: number
  picked: boolean
  /** The line colour while it isn't picked. */
  restColor: string
  /** The marker, once it is. */
  color: string
  ground: string
  testID?: string
}

/**
 * A sport's mark that is drawn on when it's picked: its lines in the marker,
 * then solid. The one picked before fades back to its outline at the same time.
 * A mark that arrives picked is just there, as every change is with Reduce Motion.
 */
export function PickableSportMark({
  sport,
  size,
  picked,
  restColor,
  color,
  ground,
  testID,
}: PickableSportMarkProps) {
  const still = useReducedMotion() !== false
  const draw = useSharedValue(picked ? 1 : 0)
  const shown = useSharedValue(picked ? 1 : 0)
  const [was, setWas] = useState(picked)
  // The marker's layers, only on the mark that has them. There are 27 marks.
  const [marked, setMarked] = useState(picked)
  if (was !== picked) {
    setWas(picked)
    if (picked) setMarked(true)
    else if (still) setMarked(false)
  }

  const last = useRef(picked)
  useEffect(() => {
    if (last.current === picked) return
    last.current = picked
    if (picked) {
      draw.value = still ? 1 : 0
      shown.value = 1
      if (!still) draw.value = withTiming(1, { duration: TRACE_MS, easing: Easing.linear })
      return
    }
    shown.value = still ? 0 : withTiming(0, { duration: LEAVE_MS, easing: Easing.out(Easing.quad) })
  }, [picked, still, draw, shown])
  useEffect(() => {
    if (picked || !marked) return
    const timer = setTimeout(() => setMarked(false), LEAVE_MS)
    return () => clearTimeout(timer)
  }, [picked, marked])

  // It is gone under the solid mark, so its colour never fringes it.
  const outline = useAnimatedStyle(() => ({
    opacity: 1 - Math.max(DIMMED * part(draw.value, DIM), part(draw.value, FILL)) * shown.value,
  }))
  const layers = useAnimatedStyle(() => ({ opacity: shown.value }))
  const solid = useAnimatedStyle(() => ({ opacity: part(draw.value, FILL) }))
  const weights = sportMarkWeights(size)

  return (
    <View style={{ width: size, height: size }} testID={testID}>
      <Animated.View style={outline}>
        <SportMark sport={sport} size={size} color={restColor} ground={ground} />
      </Animated.View>
      {picked || marked ? (
        <Animated.View
          testID={testID ? `${testID}-picked` : undefined}
          style={[StyleSheet.absoluteFill, layers]}
        >
          {still ? null : (
            <Svg
              width={size}
              height={size}
              viewBox={`0 0 ${SPORT_MARK_GRID} ${SPORT_MARK_GRID}`}
              aria-hidden
            >
              {SPORT_MARKS[resolveSportSlug(sport)].map((layer, index) =>
                layer.len ? (
                  <TraceStroke
                    key={index}
                    layer={layer}
                    length={layer.len}
                    color={color}
                    width={
                      PEN *
                      weights[layer.kind !== 'seam' ? 'outline' : layer.fine ? 'fine' : 'seam']
                    }
                    draw={draw}
                  />
                ) : null
              )}
            </Svg>
          )}
          <Animated.View style={[StyleSheet.absoluteFill, solid]}>
            <SportMark sport={sport} size={size} finish="solid" color={color} ground={ground} />
          </Animated.View>
        </Animated.View>
      ) : null}
    </View>
  )
}
