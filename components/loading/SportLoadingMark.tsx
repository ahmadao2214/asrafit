import { useEffect, useMemo, type ReactNode } from 'react'
import { View } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import {
  DRAW_IN_MS,
  LOADING_LOOP_MS,
  drawInFillWindow,
  drawInGroundWindow,
  drawInProgress,
  drawInWindow,
  drawProgress,
  drawWindow,
  hopFamily,
  hopPose,
  lapAngle,
  markFootroom,
  pathLength,
  type HopFamily,
  type LoadingMarkVariant,
} from '../../lib/loadingMark'
import { SPORT_MARKS, SPORT_MARK_GRID, type SportMarkLayer } from '../../lib/sportMarks'
import type { SportSlug } from '../../lib/sportTokens'
import outlines from '../../assets/images/brand/outline.json'
import { MarkDrawing, sportMarkWeights, type SportMarkFinish } from '../sport-icon/SportMark'

const AnimatedPath = Animated.createAnimatedComponent(Path)

export const DEFAULT_MARK_SIZE = 72
export function hopHeight(size = DEFAULT_MARK_SIZE) {
  return size * 1.6
}

const [stem, hole, ...arms] = outlines.map(
  ({ points }) => 'M' + points.map((point) => point.join(' ')).join('L') + 'Z'
)
/** The AsraFit AF as mark layers, from the brand outline: the A with its hole, then the F. */
const ASRAFIT_MARK: readonly SportMarkLayer[] = [
  { kind: 'body', d: stem + hole, evenOdd: true },
  ...arms.map((d) => ({ kind: 'body', d }) as const),
]

export interface SportLoadingMarkProps {
  /** Null draws the AsraFit AF, for a wait before the sport is known. */
  sport: SportSlug | null
  variant: LoadingMarkVariant
  /** The mark's width and height, points. */
  size?: number
  /** The accent. */
  color: string
  /** The words, for the lap's quiet mark and the hop's ground line. */
  words: string
  /** The screen's ground. */
  ground: string
  /** `solid` for a mark too small for its tint to read. The draw-in is always the tint. */
  finish?: SportMarkFinish
  /** Reduce Motion: draw the finished mark and move nothing. */
  still: boolean
  testID?: string
}

/**
 * Reanimated reads Reduce Motion once, at startup, so an athlete who turns it
 * off later would still have every clock skipped. The clocks start only when
 * `still` is false, which the caller takes from the current setting.
 */
const reduceMotion = ReduceMotion.Never

interface Clocks {
  /** The loop: 0 → 1 over one loop, repeating until unmount. */
  t: SharedValue<number>
  /** Draw → Hop's draw-in: 0 → 1 once, then the loop starts. 1 when there is none. */
  intro: SharedValue<number>
}

/** One shared clock per mark, and Draw → Hop's one-off draw-in before it. */
function useClocks(variant: LoadingMarkVariant, still: boolean): Clocks {
  const drawsIn = variant === 'draw-hop'
  const t = useSharedValue(0)
  const intro = useSharedValue(drawsIn && !still ? 0 : 1)
  useEffect(() => {
    if (still) {
      cancelAnimation(t)
      cancelAnimation(intro)
      t.value = 0
      intro.value = 1
      return
    }
    const loop = withRepeat(
      withTiming(1, { duration: LOADING_LOOP_MS[variant], easing: Easing.linear, reduceMotion }),
      -1,
      false,
      undefined,
      reduceMotion
    )
    t.value = 0
    if (drawsIn) {
      // the pen's easing is per layer (drawInProgress), so the clock itself is linear
      intro.value = 0
      intro.value = withTiming(1, { duration: DRAW_IN_MS, easing: Easing.linear, reduceMotion })
      // the hop waits at rest, where the draw-in leaves the mark, then loops
      t.value = withDelay(DRAW_IN_MS, loop, reduceMotion)
    } else {
      intro.value = 1
      t.value = loop
    }
    // the wait is over: stop the clocks with the screen
    return () => {
      cancelAnimation(t)
      cancelAnimation(intro)
    }
  }, [variant, still, drawsIn, t, intro])
  return { t, intro }
}

/**
 * The loading mark (#238): the sport's own picker mark, moving. Decoration
 * only: the words beside it, or the button it sits in, carry the status.
 */
export function SportLoadingMark({
  sport,
  variant,
  size = DEFAULT_MARK_SIZE,
  color,
  words,
  ground,
  finish = 'tint',
  still,
  testID = 'loading-mark',
}: SportLoadingMarkProps) {
  const layers = sport ? SPORT_MARKS[sport] : ASRAFIT_MARK
  const { t, intro } = useClocks(variant, still)
  const hops = variant === 'hop' || variant === 'draw-hop'
  const box = hops
    ? { width: size * 1.25, height: hopHeight(size) }
    : { width: size * 1.25, height: size * 1.25 }
  return (
    <View
      testID={testID}
      aria-hidden
      style={{ ...box, alignItems: 'center', justifyContent: 'flex-end', pointerEvents: 'none' }}
    >
      {hops ? (
        <HopMark
          layers={layers}
          t={t}
          intro={variant === 'draw-hop' && !still ? intro : null}
          family={sport ? hopFamily(sport) : 'tilt'}
          finish={finish}
          size={size}
          color={color}
          words={words}
          ground={ground}
        />
      ) : variant === 'draw' ? (
        <DrawMark t={t} layers={layers} size={size * 1.1} color={color} still={still} />
      ) : (
        <LapMark
          layers={layers}
          t={t}
          size={size * 1.25}
          color={color}
          words={words}
          ground={ground}
          still={still}
        />
      )}
    </View>
  )
}

interface PartProps {
  t: SharedValue<number>
  layers: readonly SportMarkLayer[]
  size: number
  color: string
}

/**
 * Hop: three hops that get lower on a short ground line, then a rest. With
 * an `intro` clock (Draw → Hop), the mark and its line first draw in where
 * the hop rests, so the first hop leaves from the finished drawing.
 */
function HopMark({
  layers,
  t,
  intro,
  family,
  finish,
  size,
  color,
  words,
  ground,
}: PartProps & {
  intro: SharedValue<number> | null
  family: HopFamily
  finish: SportMarkFinish
  words: string
  ground: string
}) {
  const footroom = useMemo(() => markFootroom(layers), [layers])
  return (
    <HopFrame t={t} intro={intro} family={family} size={size} footroom={footroom} line={words}>
      {intro ? (
        <DrawInMark intro={intro} layers={layers} size={size} color={color} />
      ) : (
        <MarkDrawing layers={layers} size={size} finish={finish} color={color} ground={ground} />
      )}
    </HopFrame>
  )
}

/** The hop's clock, for a drawing that keeps its own time before it (the AsraFit logo). */
export function hopLoop() {
  'worklet'
  return withRepeat(
    withTiming(1, { duration: LOADING_LOOP_MS.hop, easing: Easing.linear, reduceMotion }),
    -1,
    false,
    undefined,
    reduceMotion
  )
}

/** Where the AsraFit drawing's lowest point sits above the bottom of its grid, as a share of it. */
export const ASRAFIT_FOOTROOM = markFootroom(ASRAFIT_MARK)

/** Moves any drawing through the hop, set down on its ground line. */
export function HopFrame({
  t,
  intro = null,
  family,
  size,
  footroom,
  hop = size,
  line,
  children,
}: {
  t: SharedValue<number>
  /** 0 → 1 while the drawing writes in: the line draws out with it. */
  intro?: Readonly<SharedValue<number>> | null
  family: HopFamily
  /** The drawing's width and height, points. */
  size: number
  /** The empty share of the drawing under its lowest point. */
  footroom: number
  /** The size the hop's height is a share of, when the drawing carries a wide margin. */
  hop?: number
  /** The ground line's colour. */
  line: string
  children: ReactNode
}) {
  // set the drawing itself, not its grid square, down on the line
  const rest = footroom * size
  const body = useAnimatedStyle(() => {
    const pose = hopPose(t.value, family)
    // squash around the drawing's lowest point, not the centre
    const sink = (1 - pose.scaleY) * (size / 2 - rest)
    return {
      transform: [
        { translateY: rest - pose.lift * hop + sink },
        { scaleX: pose.scaleX },
        { scaleY: pose.scaleY },
      ],
    }
  })
  const spin = useAnimatedStyle(() => ({
    transform: [{ rotate: `${hopPose(t.value, family).rotate}deg` }],
  }))
  // the ground line tightens under the mark as it leaves, like a shadow
  const [groundFrom, groundTo] = drawInGroundWindow()
  const shadow = useAnimatedStyle(() => {
    const { lift } = hopPose(t.value, family)
    // Draw → Hop: the line draws out from the centre with the outline
    const drawn = intro ? drawInProgress(intro.value, groundFrom, groundTo) : 1
    return { transform: [{ scaleX: (1 - lift * 1.1) * drawn }], opacity: 0.4 * (1 - lift) }
  })
  return (
    <View style={{ alignItems: 'center' }}>
      <Animated.View style={[{ width: size, height: size }, body]}>
        <Animated.View style={[{ width: size, height: size }, spin]}>{children}</Animated.View>
      </Animated.View>
      <Animated.View
        testID="loading-mark-ground"
        style={[
          {
            width: size * 0.56,
            height: 2,
            borderRadius: 1,
            marginTop: 4,
            backgroundColor: line,
          },
          shadow,
        ]}
      />
    </View>
  )
}

/**
 * Draw → Hop's draw-in: SportMark's tint finish, written in by the pen. Same
 * grid, size, line weights and fills, so its last frame is the resting mark.
 */
function DrawInMark({
  intro,
  layers,
  size,
  color,
}: {
  intro: SharedValue<number>
  layers: readonly SportMarkLayer[]
  size: number
  color: string
}) {
  const weights = sportMarkWeights(size)
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${SPORT_MARK_GRID} ${SPORT_MARK_GRID}`}>
      {layers.map((layer, index) => (
        <DrawInLayer
          key={`${index}-${layer.d.length}`}
          intro={intro}
          layer={layer}
          window={drawInWindow(index, layers.length)}
          color={color}
          width={
            layer.kind === 'seam' ? (layer.fine ? weights.fine : weights.seam) : weights.outline
          }
        />
      ))}
    </Svg>
  )
}

function DrawInLayer({
  intro,
  layer,
  window: [start, end],
  color,
  width,
}: {
  intro: SharedValue<number>
  layer: SportMarkLayer
  window: [number, number]
  color: string
  width: number
}) {
  // A little longer than the measured length (arcs are measured as chords),
  // so the finished dash covers the whole path and the gap hides all of it.
  const dash = useMemo(() => pathLength(layer.d) * 1.05 + 1, [layer.d])
  const [fillFrom, fillTo] = drawInFillWindow()
  const patch = layer.kind === 'patch'
  // A dashed seam keeps its own dash, so it fades in over its window instead.
  const dashed = layer.kind === 'seam' && !!layer.dash
  const props = useAnimatedProps(
    (): {
      strokeDashoffset?: number
      strokeOpacity?: number
      fillOpacity?: number
    } => {
      const head = drawInProgress(intro.value, start, end)
      if (patch) return { fillOpacity: head }
      if (dashed) return { strokeOpacity: head }
      return {
        strokeDashoffset: dash * (1 - head),
        // a round cap would leave a dot at the pen's start before it moves
        strokeOpacity: head > 0 ? 1 : 0,
        fillOpacity:
          layer.kind === 'body' ? 0.18 * drawInProgress(intro.value, fillFrom, fillTo) : 0,
      }
    }
  )
  if (patch) {
    return <AnimatedPath d={layer.d} fill={color} animatedProps={props} />
  }
  if (layer.kind === 'seam') {
    return (
      <AnimatedPath
        d={layer.d}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={layer.dash ? layer.dash.join(' ') : [dash, dash]}
        fill="none"
        animatedProps={props}
      />
    )
  }
  return (
    <AnimatedPath
      d={layer.d}
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={[dash, dash]}
      fill={layer.kind === 'body' ? color : 'none'}
      fillRule={layer.evenOdd ? 'evenodd' : 'nonzero'}
      animatedProps={props}
    />
  )
}

/** Draw: the outline writes in like chalk, the seams follow, it holds, then wipes. */
function DrawMark({ t, layers, size, color, still }: PartProps & { still: boolean }) {
  // a chalk line, a little heavier than the picker's, so the stroke reads as it moves
  const base = sportMarkWeights(size)
  const weights = { outline: base.outline * 1.5, seam: base.seam * 1.4, fine: base.fine * 1.4 }
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${SPORT_MARK_GRID} ${SPORT_MARK_GRID}`}>
      {layers.map((layer, index) => (
        <DrawLayer
          key={`${index}-${layer.d.length}`}
          t={t}
          layer={layer}
          window={drawWindow(index, layers.length)}
          color={color}
          width={
            layer.kind === 'seam' ? (layer.fine ? weights.fine : weights.seam) : weights.outline
          }
          still={still}
        />
      ))}
    </Svg>
  )
}

function DrawLayer({
  t,
  layer,
  window: [start, end],
  color,
  width,
  still,
}: {
  t: SharedValue<number>
  layer: SportMarkLayer
  window: [number, number]
  color: string
  width: number
  still: boolean
}) {
  const length = useMemo(() => pathLength(layer.d), [layer.d])
  const patch = layer.kind === 'patch'
  const props = useAnimatedProps(() => {
    if (still) return { strokeDashoffset: 0, strokeOpacity: 1, fillOpacity: patch ? 1 : 0 }
    const [head, tail] = drawProgress(t.value, start, end)
    const shown = head > 0 && tail < 1
    return {
      // draw: the dash grows from the start; wipe: it leaves from the start
      strokeDashoffset: tail > 0 ? -tail * length : length * (1 - head),
      strokeOpacity: shown ? 1 : 0,
      fillOpacity: patch ? head * (1 - tail) : 0,
    }
  })
  return (
    <AnimatedPath
      d={layer.d}
      stroke={patch ? 'none' : color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={[length, length]}
      fill={patch ? color : 'none'}
      fillRule={layer.evenOdd ? 'evenodd' : 'nonzero'}
      animatedProps={props}
    />
  )
}

/** Lap: the mark holds still in the words while the sport's pen runs laps around it. */
function LapMark({
  t,
  layers,
  size,
  color,
  words,
  ground,
  still,
}: PartProps & {
  words: string
  ground: string
  still: boolean
}) {
  const ring = useAnimatedStyle(() => ({
    transform: [{ rotate: `${lapAngle(t.value)}deg` }],
  }))
  const r = 46
  const circumference = 2 * Math.PI * r
  const inner = size * 0.6
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {still ? null : (
        <Animated.View style={[{ position: 'absolute', width: size, height: size }, ring]}>
          <Svg width={size} height={size} viewBox="0 0 100 100">
            <Circle
              cx={50}
              cy={50}
              r={r}
              stroke={color}
              strokeWidth={3}
              strokeLinecap="round"
              strokeDasharray={[circumference * 0.22, circumference]}
              fill="none"
              // start the lap at 12 o'clock
              transform="rotate(-90 50 50)"
            />
          </Svg>
        </Animated.View>
      )}
      <MarkDrawing layers={layers} size={inner} color={still ? color : words} ground={ground} />
    </View>
  )
}
