import { useMemo } from 'react'
import { PixelRatio, StyleSheet, View } from 'react-native'
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
} from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import { easeOut, span } from '../../lib/motionCurves'
import { POSITION_TOOLS, type PositionTool } from '../../lib/moveProps'
import { traveller } from '../../lib/positionMoves'
import { ROPE_WAVE, STRIKE, ropeShape, toolSwing } from '../../lib/positionPoses'
import type { PositionSport } from '../../lib/positions'
import { iconMove } from '../../lib/sportIconMoves'
import { loadedBar, type IconPose } from '../../lib/sportIconPoses'
import { SPORT_MARKS } from '../../lib/sportMarks'
import { MOVING_WEIGHTS, layerPaint, sportMarkWeights } from '../sport-icon/markPaint'
import { MovingMark } from '../sport-icon/MovingMark'
import { SportMark } from '../sport-icon/SportMark'
import type { TripState } from './useTrip'

const AnimatedPath = Animated.createAnimatedComponent(Path)

export interface TravelColors {
  words: string
  marker: string
  board: string
  /** On the marker. */
  ink: string
}

interface TravelProps {
  sport: PositionSport
  trip: TripState
  size: number
  colors: TravelColors
}

const AT_REST: IconPose = {}

/** The parts of the mark as the move turns, shakes or loads them. */
function useMarkPose(sport: PositionSport, { mark }: TripState) {
  const move = iconMove(sport)
  return useDerivedValue((): IconPose => {
    const { flying, pose } = mark.value
    if (!flying) return AT_REST
    if (pose.apart !== undefined) return loadedBar(pose.apart)
    if (pose.icon !== undefined) {
      return pose.icon > 0 && pose.icon < 1 ? move.pose(pose.icon) : AT_REST
    }
    if (pose.spiral !== undefined) {
      const seam = { spiral: pose.spiral }
      return { seam, second: seam, laces: seam }
    }
    return AT_REST
  })
}

function usePlace({ mark, flight, moves }: TripState, size: number) {
  return useAnimatedStyle(() => {
    const { x, y, turn, scaleX, scaleY, flying } = mark.value
    const { id } = flight.value
    // It has no place until the first answer is laid out, and while the rope is out, that is the mark.
    const roped = flying && !!id && !!moves[id]?.rope
    return {
      opacity: !id || roped ? 0 : 1,
      transform: [
        { translateX: x - size / 2 },
        { translateY: y - size / 2 },
        { rotate: `${turn}deg` },
        { scaleX },
        { scaleY },
      ],
    }
  })
}

const LANDED_EDGE = 3

/** On a field: the sport's ball in the words colour as it flies, and in the ink once it lands. */
export function FieldTraveller({ sport, trip, size, colors }: TravelProps) {
  const { layers, parts } = useMemo(() => traveller(sport), [sport])
  const { mark } = trip
  const pose = useMarkPose(sport, trip)
  const place = usePlace(trip, size)
  const flying = useAnimatedStyle(() => ({ opacity: mark.value.flying ? 1 : 0 }))
  const landed = useAnimatedStyle(() => ({ opacity: mark.value.flying ? 0 : 1 }))
  return (
    <Animated.View
      testID="position-mark"
      style={[styles.corner, { width: size, height: size }, place]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, flying]}>
        <MovingMark
          parts={parts}
          pose={pose}
          size={size}
          finish="line"
          color={colors.words}
          ground={colors.board}
          weights={sportMarkWeights(size)}
        />
      </Animated.View>
      {/* The marker behind it clears the field's lines from under the mark. */}
      <Animated.View
        style={[
          {
            margin: -LANDED_EDGE,
            padding: LANDED_EDGE,
            width: size + LANDED_EDGE * 2,
            height: size + LANDED_EDGE * 2,
            borderRadius: size / 2 + LANDED_EDGE,
            backgroundColor: colors.marker,
          },
          landed,
        ]}
      >
        <SportMark
          sport={sport}
          layers={layers}
          size={size}
          color={colors.ink}
          ground={colors.marker}
        />
      </Animated.View>
    </Animated.View>
  )
}

/** Beside a word: the sport's icon, filled in with the marker. */
export function WordTraveller({ sport, trip, size, colors }: TravelProps) {
  const { parts } = useMemo(() => traveller(sport), [sport])
  const pose = useMarkPose(sport, trip)
  const place = usePlace(trip, size)
  return (
    <Animated.View
      testID="position-mark"
      style={[styles.corner, { width: size, height: size }, place]}
    >
      {/* The glove faces the word it hits. */}
      <View style={sport === 'martial-arts' ? styles.mirrored : null}>
        <MovingMark
          parts={parts}
          pose={pose}
          size={size}
          finish="solid"
          color={colors.marker}
          ground={colors.board}
          words={colors.words}
          weights={MOVING_WEIGHTS}
        />
      </View>
    </Animated.View>
  )
}

const SHADOW = 18

/** The ball's shadow, on the ground under it. */
export function BallShadow({
  trip,
  size,
  color,
}: {
  trip: TripState
  size: number
  color: string
}) {
  const { mark, flight, moves } = trip
  const style = useAnimatedStyle(() => {
    const { x, y, pose, flying } = mark.value
    const { id } = flight.value
    const move = id ? moves[id] : undefined
    const up = pose.up ?? 0
    const floor = (pose.along ?? 1) < 1 ? (move?.floor ?? 0) : 0
    const height = up + floor
    const seen = flying && !!move && !move.trail && (up > 0 || !!move.floor)
    const scale = 1 - Math.min(0.45, Math.abs(height) * 0.008)
    return {
      opacity: seen ? 0.5 * Math.min(1, Math.max(0, height) / 12) : 0,
      transform: [
        { translateX: x - SHADOW / 2 },
        { translateY: y + up + size * 0.34 + floor - SHADOW / 2 },
        { scaleX: scale },
        { scaleY: scale / 3 },
      ],
    }
  })
  return (
    <Animated.View
      style={[
        styles.corner,
        { width: SHADOW, height: SHADOW, borderRadius: SHADOW / 2, backgroundColor: color },
        style,
      ]}
    />
  )
}

const TRAIL = 2.5

/**
 * The streak a slap shot leaves on the ice. A view the UI thread stretches:
 * Android would draw a path the size of the rink again on every frame.
 */
export function PuckTrail({
  trip: { mark, flight, clock },
  width,
  height,
  color,
}: {
  trip: TripState
  width: number
  height: number
  color: string
}) {
  // As long as any shot, so it is only ever made shorter and its ends stay round.
  const length = Math.ceil(Math.hypot(width, height))
  const style = useAnimatedStyle(() => {
    const { id, trip } = flight.value
    const { from } = trip
    const { x, y } = mark.value
    const [dx, dy] = [x - from.x, y - from.y]
    return {
      // An answer with no name of its own cuts the shot short, and there is no puck then.
      opacity: id && clock.value > STRIKE ? 0.6 * (1 - span(clock.value, 0.7, 1)) : 0,
      transform: [
        { translateX: (from.x + x - length) / 2 },
        { translateY: (from.y + y - TRAIL) / 2 },
        { rotate: `${Math.atan2(dy, dx)}rad` },
        { scaleX: (Math.hypot(dx, dy) + TRAIL) / length },
      ],
    }
  })
  return (
    <Animated.View
      testID="puck-trail"
      style={[
        styles.corner,
        { width: length, height: TRAIL, borderRadius: TRAIL / 2, backgroundColor: color },
        style,
      ]}
    />
  )
}

/** A stick is this many points to a grid step beside a ball of `TOOL_BALL` points. */
const TOOL_SCALE = 0.74
const TOOL_BALL = 25
const TOOL_MAX = 1.1
const TOOL_BOX = 200
/** Where it is held, and the ball it meets, on the tool's grid. */
const GRIP = { x: 72, y: 9 }
const BALL = { x: 78, y: 80 }

/** The bat or the stick that sends the ball off, from where the ball lies. */
export function SwungTool({
  tool,
  trip: { flight, clock, moves },
  size,
  colors,
}: {
  tool: PositionTool
  trip: TripState
  size: number
  colors: TravelColors
}) {
  const unit = Math.min(TOOL_MAX, (TOOL_SCALE * size) / TOOL_BALL)
  const box = TOOL_BOX * unit
  const style = useAnimatedStyle(() => {
    const { id, trip } = flight.value
    const swung = clock.value < 1 && !!id && moves[id]?.tool === tool
    const { turn, opacity } = toolSwing(clock.value)
    return {
      opacity: swung ? opacity : 0,
      transform: [
        { translateX: trip.from.x - box / 2 },
        { translateY: trip.from.y - box / 2 },
        { rotate: `${trip.angle}deg` },
        // Sent down the field, it is held from the other side.
        { scaleY: trip.angle > 5 ? -1 : 1 },
        { translateX: (GRIP.x - BALL.x) * unit },
        { translateY: (GRIP.y - BALL.y) * unit },
        { rotate: `${turn}deg` },
      ],
    }
  })
  // The outfield fills with the marker, so the bat over it is in the words' color.
  const color = tool === 'bat' ? colors.words : colors.marker
  const paint = {
    finish: 'solid',
    color,
    ground: colors.board,
    weights: MOVING_WEIGHTS,
  } as const
  return (
    <Animated.View style={[styles.corner, { width: box, height: box }, style]}>
      <Svg
        width={box}
        height={box}
        viewBox={`${GRIP.x - TOOL_BOX / 2} ${GRIP.y - TOOL_BOX / 2} ${TOOL_BOX} ${TOOL_BOX}`}
        aria-hidden
      >
        {POSITION_TOOLS[tool].map((layer, index) => (
          <Path key={index} {...layerPaint(layer, paint)} />
        ))}
      </Svg>
    </Animated.View>
  )
}

const HIT_MS = 130
const HIT_BOX = 72

/** Three short lines where something is hit. */
export function HitLines({
  trip: { flight, clock, moves },
  size,
  color,
}: {
  trip: TripState
  size: number
  color: string
}) {
  const style = useAnimatedStyle(() => {
    const { id, trip } = flight.value
    const move = id ? moves[id] : undefined
    const t = clock.value
    const hit = move?.hit
    const at = move?.tool ? STRIKE : hit?.at
    if (!move || at === undefined || t < at || t >= 1 || t >= at + HIT_MS / move.ms) {
      return { opacity: 0, transform: [{ translateX: 0 }] }
    }
    const u = (t - at) / (HIT_MS / move.ms)
    const { from, to, angle } = trip
    const x = move.tool ? from.x : hit?.side ? to.x - 15 - size * 0.35 : to.x
    const y = move.tool ? from.y : to.y - (hit?.under ?? 0)
    const facing = move.tool ? angle : hit?.side ? 180 : (hit?.under ?? 0) > 0 ? 90 : -90
    return {
      opacity: 1 - u * u,
      transform: [
        { translateX: x - HIT_BOX / 2 },
        { translateY: y - HIT_BOX / 2 },
        { rotate: `${facing}deg` },
        { scale: 0.7 + 0.5 * easeOut(u) },
      ],
    }
  })
  return (
    <Animated.View style={[styles.corner, { width: HIT_BOX, height: HIT_BOX }, style]}>
      <Svg
        width={HIT_BOX}
        height={HIT_BOX}
        viewBox={`${-HIT_BOX / 2} ${-HIT_BOX / 2} ${HIT_BOX} ${HIT_BOX}`}
        aria-hidden
      >
        <Path
          d="M13 -10L23 -17M16 0H29M13 10L23 17"
          fill="none"
          stroke={color}
          strokeWidth={2.5}
          strokeLinecap="round"
        />
      </Svg>
    </Animated.View>
  )
}

const ROPE_EDGE = 24
const [, , ...WATER] = SPORT_MARKS.swimming

/** Over and under the rope, the room its floats need as they tilt, as a share of the mark. */
const FLOAT_ROOM = 0.2

/**
 * The lane rope, out of its icon and under the picked word. Its water fades as
 * it goes. The drawing is only as tall as the wave, and a transform takes it down
 * the page: Android draws all of it again on every frame.
 */
export function LaneRope({
  trip: { flight, clock, moves },
  width,
  size,
  type,
  colors,
}: {
  trip: TripState
  width: number
  size: number
  /** The size of the names. */
  type: number
  colors: TravelColors
}) {
  const over = Math.ceil(type * ROPE_WAVE + size * FLOAT_ROOM)
  const box = { width: width + ROPE_EDGE * 2, height: over + Math.ceil(size * FLOAT_ROOM) }
  const pixels = PixelRatio.get()
  const shape = useDerivedValue(() => {
    const { id, trip } = flight.value
    const rope = id ? moves[id]?.rope : undefined
    const t = clock.value
    if (!rope || t >= 1) return null
    const pose = rope(t)
    return { ...ropeShape(pose, trip, t < 0.5), out: pose.out, by: t < 0.5 ? trip.from : trip.to }
  })
  const shown = useAnimatedStyle(() => ({ opacity: shape.value ? 1 : 0 }))
  // On whole pixels, so the drawing stays sharp.
  const down = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.round(((shape.value?.y ?? 0) - over) * pixels) / pixels }],
  }))
  const line = useAnimatedProps(() => ({
    d: shape.value?.line ?? 'M0 0',
    strokeWidth: shape.value?.lineWidth ?? 1,
  }))
  const floats = useAnimatedProps(() => ({
    d: shape.value?.floats ?? 'M0 0',
    strokeWidth: shape.value?.floatWidth ?? 1,
  }))
  const water = useAnimatedStyle(() => ({
    opacity: shape.value ? Math.max(0, 1 - shape.value.out / 0.6) : 0,
    transform: [
      { translateX: (shape.value?.by.x ?? 0) - size / 2 },
      { translateY: (shape.value?.by.y ?? 0) - size / 2 },
    ],
  }))
  const round = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const
  return (
    <Animated.View style={[StyleSheet.absoluteFill, shown]}>
      <Animated.View style={[styles.corner, { left: -ROPE_EDGE }, down]}>
        <Svg {...box} viewBox={`${-ROPE_EDGE} ${-over} ${box.width} ${box.height}`} aria-hidden>
          <AnimatedPath
            d="M0 0"
            fill="none"
            stroke={colors.marker}
            {...round}
            animatedProps={line}
          />
          <AnimatedPath
            d="M0 0"
            fill={colors.marker}
            stroke={colors.marker}
            {...round}
            animatedProps={floats}
          />
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.corner, water]}>
        <SportMark
          sport="swimming"
          layers={WATER}
          size={size}
          color={colors.marker}
          ground="none"
        />
      </Animated.View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  corner: { position: 'absolute', left: 0, top: 0 },
  mirrored: { transform: [{ scaleX: -1 }] },
})
