import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedProps,
  cancelAnimation,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { SPORT_MARKS, SPORT_MARK_GRID, type SportMarkLayer } from '../../lib/sportMarks'
import { iconMove } from '../../lib/sportIconMoves'
import type { IconPose } from '../../lib/sportIconPoses'
import { resolveSportSlug, type SportSlug } from '../../lib/sportTokens'
import { MOVING_WEIGHTS } from './markPaint'
import { MovingMark } from './MovingMark'
import { SportMark } from './SportMark'

const AnimatedPath = Animated.createAnimatedComponent(Path)

/** The pen goes round the shape and its seams, then the shape fills in. */
export const TRACE_MS = 430
/** The solid mark starts its move here, once it is all there. */
export const MOVE_DELAY_MS = 450
/** The mark left behind is gone while the next one is still being drawn. */
export const LEAVE_MS = 320
const LINES = [0, 350 / TRACE_MS] as const
const FILL = [280 / TRACE_MS, 1] as const
/** The outline steps back first, so the pen has something to draw. */
const DIM = [0, 0.19] as const
const DIMMED = 0.82
/** The pen is a little heavier than the line it leaves. */
const PEN = 1.25
const AT_REST: IconPose = {}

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
  const animatedProps = useAnimatedProps(() => {
    const drawn = part(draw.value, LINES)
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

/** The picked mark, filled in, as its move takes its parts. */
function SolidMark({
  sport,
  moved,
  ...paint
}: {
  sport: SportSlug
  /** 0 to 1 through the move. */
  moved: SharedValue<number>
  size: number
  color: string
  ground: string
  words: string
}) {
  const move = iconMove(sport)
  const pose = useDerivedValue(() => {
    const t = moved.value
    return t > 0 && t < 1 ? move.pose(t) : AT_REST
  })
  return (
    <MovingMark parts={move.parts} pose={pose} finish="solid" weights={MOVING_WEIGHTS} {...paint} />
  )
}

export interface PickableSportMarkProps {
  sport: string
  size: number
  picked: boolean
  /** A pick by key or screen reader is just there, with nothing drawn or moved. */
  quiet?: boolean
  /** The line colour while it isn't picked. */
  restColor: string
  /** The marker, once it is. */
  color: string
  ground: string
  testID?: string
}

/**
 * A sport's mark that is drawn on when it's picked: its lines in the marker,
 * then solid, and then it makes its sport's own move once and stops. The one picked before fades back to its outline at the same time.
 * A mark that arrives picked is just there, as every change is with Reduce Motion.
 */
export function PickableSportMark({
  sport,
  size,
  picked,
  quiet = false,
  restColor,
  color,
  ground,
  testID,
}: PickableSportMarkProps) {
  const reduced = useReducedMotion() !== false
  const still = reduced || quiet
  const slug = resolveSportSlug(sport)
  const { ms } = iconMove(slug)
  const moved = useSharedValue(0)
  const draw = useSharedValue(picked ? 1 : 0)
  const shown = useSharedValue(picked ? 1 : 0)
  const [was, setWas] = useState(picked)
  // The marker's layers, only on the mark that has them. There are 27 marks.
  const [marked, setMarked] = useState(picked)
  if (was !== picked) {
    setWas(picked)
    if (picked) setMarked(true)
    else if (reduced) setMarked(false)
  }

  const last = useRef(picked)
  useEffect(() => {
    if (last.current === picked) return
    last.current = picked
    if (picked) {
      cancelAnimation(moved)
      moved.value = 0
      draw.value = still ? 1 : 0
      shown.value = 1
      if (still) return
      draw.value = withTiming(1, { duration: TRACE_MS, easing: Easing.linear })
      moved.value = withDelay(MOVE_DELAY_MS, withTiming(1, { duration: ms, easing: Easing.linear }))
      return
    }
    shown.value = reduced
      ? 0
      : withTiming(0, { duration: LEAVE_MS, easing: Easing.out(Easing.quad) })
  }, [picked, still, reduced, ms, draw, shown, moved])
  // Turned on while it is drawn or moves, Reduce Motion ends it there and then.
  useEffect(() => {
    if (!reduced || !picked) return
    draw.value = 1
    moved.value = 1
  }, [reduced, picked, draw, moved])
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
  // The pen's lines stay where they were drawn, so they go before anything moves off them.
  const lines = useAnimatedStyle(() => ({ opacity: moved.value > 0 ? 0 : 1 }))
  const solid = useAnimatedStyle(() => ({ opacity: part(draw.value, FILL) }))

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
            <Animated.View style={lines}>
              <Svg
                width={size}
                height={size}
                viewBox={`0 0 ${SPORT_MARK_GRID} ${SPORT_MARK_GRID}`}
                aria-hidden
              >
                {SPORT_MARKS[slug].map((layer, index) =>
                  layer.len ? (
                    <TraceStroke
                      key={index}
                      layer={layer}
                      length={layer.len}
                      color={color}
                      width={PEN * MOVING_WEIGHTS[layer.kind === 'seam' ? 'seam' : 'outline']}
                      draw={draw}
                    />
                  ) : null
                )}
              </Svg>
            </Animated.View>
          )}
          <Animated.View style={[StyleSheet.absoluteFill, solid]}>
            <SolidMark
              sport={slug}
              moved={moved}
              size={size}
              color={color}
              ground={ground}
              words={restColor}
            />
          </Animated.View>
        </Animated.View>
      ) : null}
    </View>
  )
}
