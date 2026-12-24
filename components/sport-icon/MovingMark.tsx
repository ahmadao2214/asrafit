import { View } from 'react-native'
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Path, type PathProps } from 'react-native-svg'
import { turnedSeam } from '../../lib/ballSpiral'
import type { MoveLayer } from '../../lib/moveProps'
import type { IconPart } from '../../lib/sportIconMoves'
import type { IconPose, PartPose } from '../../lib/sportIconPoses'
import { SPORT_MARK_GRID } from '../../lib/sportMarks'
import { layerPaint, type MarkPaint } from './markPaint'

const AnimatedPath = Animated.createAnimatedComponent(Path)

/** Room round a part for its line's own width, and for a bat or a racket far past the mark. */
const EDGE = 6
const REACH = 60
const MIDDLE = SPORT_MARK_GRID / 2

/** A part's place, as transforms about its box's middle. `unit` is one grid step in points. */
export function partTransform(pose: PartPose, pivotX: number, pivotY: number, unit: number) {
  'worklet'
  const scale = pose.scale ?? 1
  const stretch = pose.stretch ?? 1
  const tilt = pose.tilt ?? 0
  return [
    { translateX: (pivotX - MIDDLE + (pose.x ?? 0)) * unit },
    { translateY: (pivotY - MIDDLE + (pose.y ?? 0)) * unit },
    { rotate: `${(pose.turn ?? 0) + tilt}deg` },
    { scaleX: scale * (pose.scaleX ?? 1) * stretch },
    { scaleY: scale * (pose.scaleY ?? 1) },
    { rotate: `${-tilt}deg` },
    { translateX: (MIDDLE - pivotX) * unit },
    { translateY: (MIDDLE - pivotY) * unit },
  ]
}

function RedrawnPath({
  part,
  layer,
  pose,
  paint,
}: {
  part: IconPart
  layer: MoveLayer
  pose: SharedValue<IconPose>
  paint: MarkPaint
}) {
  const { id, redraw } = part
  const drawn = layer.d
  const animatedProps = useAnimatedProps((): Partial<PathProps> => {
    const now = pose.value[id]
    if (redraw?.kind === 'ring') {
      // Three pieces of the ring with a gap between, or one piece longer than all of it.
      const third = redraw.length / 3
      const gap = (now?.gap ?? 0) > 0.004 ? now!.gap! * third : 0
      return gap
        ? {
            strokeDasharray: [third - gap * 2, gap * 2],
            strokeDashoffset: -(now?.round ?? 0) * third,
          }
        : { strokeDasharray: [redraw.length * 2, 1], strokeDashoffset: 0 }
    }
    if (redraw?.kind === 'seam') {
      return { d: now?.spiral ? turnedSeam(redraw.seam, now.spiral) : drawn }
    }
    return { d: now?.d ?? drawn }
  })
  return <AnimatedPath {...layerPaint(layer, paint)} animatedProps={animatedProps} />
}

function MovingPart({
  part,
  pose,
  size,
  paint,
}: {
  part: IconPart
  pose: SharedValue<IconPose>
  size: number
  paint: MarkPaint
}) {
  const { id, layers, prop = false, redraw } = part
  const [pivotX, pivotY] = part.pivot ?? [MIDDLE, MIDDLE]
  const unit = size / SPORT_MARK_GRID
  const edge = prop ? REACH : EDGE
  const box = SPORT_MARK_GRID + edge * 2
  const style = useAnimatedStyle(() => {
    const now = pose.value[id] ?? {}
    return {
      opacity: prop ? (now.opacity ?? 0) : 1,
      transform: partTransform(now, pivotX, pivotY, unit),
    }
  })
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: -edge * unit,
          top: -edge * unit,
          width: box * unit,
          height: box * unit,
        },
        style,
      ]}
    >
      <Svg
        width={box * unit}
        height={box * unit}
        viewBox={`${-edge} ${-edge} ${box} ${box}`}
        aria-hidden
      >
        {layers.map((layer, index) =>
          redraw ? (
            <RedrawnPath key={index} part={part} layer={layer} pose={pose} paint={paint} />
          ) : (
            <Path key={index} {...layerPaint(layer, paint)} />
          )
        )}
      </Svg>
    </Animated.View>
  )
}

/**
 * A mark in parts, each where `pose` puts it. A part the pose leaves out is
 * where it is drawn, so an empty pose is the mark at rest.
 */
export function MovingMark({
  parts,
  pose,
  size,
  ...paint
}: MarkPaint & {
  parts: readonly IconPart[]
  pose: SharedValue<IconPose>
  size: number
}) {
  return (
    <View style={{ width: size, height: size }} pointerEvents="none" aria-hidden>
      {parts.map((part) => (
        <MovingPart key={part.id} part={part} pose={pose} size={size} paint={paint} />
      ))}
    </View>
  )
}
