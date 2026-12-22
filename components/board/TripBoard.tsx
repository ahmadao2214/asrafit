import { memo, useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Platform, Text, View, type ViewStyle } from 'react-native'
import Svg, { Circle, G, Path, Rect } from 'react-native-svg'
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { MOTION } from '../../lib/motion'
import { ROUTE_WIDTH, type LabelNode, type StrokeNode } from '../../lib/sportBoards'
import {
  tripGeometry,
  tripLabel,
  tripMoveMs,
  tripPointAt,
  type TripGeometry,
  type TripTarget,
} from '../../lib/sportBoards/trip'
import { resolveSportSlug, sportTheme, type Scheme, type Sport } from '../../lib/sportTokens'
import {
  BallParts,
  BoardStroke,
  DAY_CROSS_ARM,
  DAY_CROSS_OUT_MS,
  FadeCircle,
  FadePath,
  LabelContent,
  type BoardColors,
} from './SportBoard'

const AnimatedPath = Animated.createAnimatedComponent(Path)
const AnimatedCircle = Animated.createAnimatedComponent(Circle)
const AnimatedG = Animated.createAnimatedComponent(G)

/** The pen's curve (MOTION.easeOut), the same as every other board. */
const PEN = Easing.bezier(0.45, 0, 0.25, 1)
const SHOT_MS = 420
/** A replayed play: a beat, then one run from the start to the finish. */
const REPLAY_DELAY_MS = 260
const REPLAY_RUN_MS = 1900
/** What is left of the marks around a highlighted leg or day. */
const LEG_DIM = 0.3
const DAY_DIM = 0.28
const LEG_BOLD = 4.4
const DAY_BOLD = 4.5
const HALO_R = 13
const HALO_WIDTH = 2.5
const RING_STEP = 5
const RING_WIDTH = 1.6

export interface TripBoardProps {
  sport: Sport | string
  scheme: Scheme
  /** Where the play has got to (`tripTarget`). A change moves the drawing on from where it is. */
  trip: TripTarget
  /** Weekday indexes (0 = Sunday) stamped on the route once `trip.days` is set. */
  dayMarks?: readonly number[]
  /** Extra rings around the athlete. */
  rings?: number
  /** Picks out one leg (0 Build, 1 Train, 2 Sharpen) and dims the others. */
  highlightedLeg?: number | null
  /** Rings one stamped weekday (0 = Sunday) in the words colour and dims the other days. */
  highlightedDay?: number | null
  /**
   * Each new number above 0 plays the route from the start to `trip`, the
   * first one on mount included. Back to 0 (or left out) settles at `trip` at once.
   */
  replayKey?: number
  /** The replayed play has reached `trip`. At once with Reduce Motion. */
  onFinaleComplete?: () => void
  /** Drawn size in points. The board keeps its shape inside it. */
  width: number
  height: number
  testID?: string
}

/**
 * The First Run board: one drawing that stays up through every question. The
 * field draws when the sport is picked; after that each answer moves the pen,
 * the athlete and the ball on from where they are. Reduce Motion shows each
 * new state at once. Hidden from screen readers but for one sentence, which
 * is announced when the play moves.
 */
export function TripBoard({
  sport,
  scheme,
  trip,
  dayMarks = [],
  rings = 0,
  highlightedLeg = null,
  highlightedDay = null,
  replayKey = 0,
  onFinaleComplete,
  width,
  height,
  testID = 'first-run-board',
}: TripBoardProps) {
  const slug = resolveSportSlug(sport)
  const theme = sportTheme(slug, scheme)
  const colors: BoardColors = {
    words: scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex,
    marker: theme.marker.hex,
    boardSurface: theme.boardSurface.hex,
  }
  const label = tripLabel(slug, trip)
  // Kept in a ref, so a new callback never restarts the play or redraws the board.
  const complete = useRef(onFinaleComplete)
  useEffect(() => {
    complete.current = onFinaleComplete
  })
  const [onPlayed] = useState(() => () => complete.current?.())
  const last = useRef({ slug, label })
  const [spoken, setSpoken] = useState({ text: '', seq: 0 })
  useEffect(() => {
    const before = last.current
    last.current = { slug, label }
    if (before.label === label) return
    // A new sport is announced by the sport's own radio.
    if (before.slug !== slug) {
      setSpoken((was) => (was.text ? { text: '', seq: was.seq + 1 } : was))
      return
    }
    if (Platform.OS === 'web') setSpoken((was) => ({ text: label, seq: was.seq + 1 }))
    else AccessibilityInfo.announceForAccessibility(label)
  }, [slug, label])

  return (
    <>
      <View
        testID={testID}
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
        style={{
          width,
          height,
          overflow: 'hidden',
          ...(Platform.OS === 'web' ? ({ userSelect: 'none' } as ViewStyle) : null),
        }}
      >
        <View
          style={{ flex: 1 }}
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          aria-hidden
        >
          <TripDrawing
            key={slug}
            geometry={tripGeometry(slug)}
            colors={colors}
            trip={trip}
            dayKey={dayMarks.join('.')}
            rings={rings}
            highlightedLeg={highlightedLeg}
            highlightedDay={highlightedDay}
            replayKey={replayKey}
            onPlayed={onPlayed}
            width={width}
            height={height}
          />
        </View>
      </View>
      {Platform.OS === 'web' ? (
        <View
          testID={`${testID}-live-region`}
          accessibilityLiveRegion="polite"
          aria-live="polite"
          style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 }}
        >
          <Text key={spoken.seq}>{spoken.text}</Text>
        </View>
      ) : null}
    </>
  )
}

interface TripClock {
  field: SharedValue<number>
  pen: SharedValue<number>
  runner: SharedValue<number>
  shot: SharedValue<number>
  words: SharedValue<number>
}

/**
 * The shared values every part of the drawing reads, moved on by each new
 * target, or run from the start by a new `replayKey`.
 */
function useTripClock(
  trip: TripTarget,
  fieldMs: number,
  replayKey: number,
  onPlayed: () => void
): TripClock {
  const reduced = useReducedMotion()
  const { pen: penTo, runner: runTo, finished, scores } = trip
  const shotTo = finished && scores ? 1 : 0
  const wordsTo = finished ? 1 : 0
  // Only an untouched board draws its field in; a relaunch mid-way finds it drawn.
  const [entersEmpty] = useState(() => penTo === 0 && reduced !== true)
  // One that mounts to be played starts at the beginning, so the end never flashes.
  const [entersPlaying] = useState(() => replayKey > 0 && reduced !== true)
  const field = useSharedValue(entersEmpty ? 0 : fieldMs)
  const pen = useSharedValue(entersPlaying ? 0 : penTo)
  const runner = useSharedValue(entersPlaying ? 0 : runTo)
  const shot = useSharedValue(entersPlaying ? 0 : shotTo)
  const words = useSharedValue(entersPlaying ? 0 : wordsTo)

  useEffect(() => {
    if (reduced === null) return
    field.value =
      reduced || !entersEmpty
        ? fieldMs
        : withTiming(fieldMs, { duration: fieldMs, easing: Easing.linear })
  }, [reduced, entersEmpty, field, fieldMs])

  const at = useRef({ pen: penTo, runner: runTo })
  const playing = useRef(false)
  useEffect(() => {
    const from = at.current
    at.current = { pen: penTo, runner: runTo }
    const settle = () => {
      pen.value = penTo
      runner.value = runTo
      shot.value = shotTo
      words.value = wordsTo
    }
    if (replayKey > 0) {
      // Not known yet whether to move: hold still, and play once it is.
      if (reduced === null) return
      if (reduced) {
        settle()
        onPlayed()
        return
      }
      playing.current = true
      const run = { duration: REPLAY_RUN_MS, easing: PEN }
      // The pen runs on with the athlete, so the two stay together past a finish line.
      const legs = Math.max(penTo, runTo)
      pen.value = 0
      runner.value = 0
      shot.value = 0
      words.value = 0
      pen.value = withDelay(REPLAY_DELAY_MS, withTiming(legs, run))
      runner.value = withDelay(REPLAY_DELAY_MS, withTiming(runTo, run))
      words.value = withDelay(
        REPLAY_DELAY_MS,
        withTiming(wordsTo, { duration: MOTION.drawOnMs, easing: PEN })
      )
      if (shotTo)
        shot.value = withDelay(
          REPLAY_DELAY_MS + REPLAY_RUN_MS,
          withTiming(1, { duration: SHOT_MS, easing: PEN })
        )
      const done = setTimeout(
        () => {
          playing.current = false
          onPlayed()
        },
        REPLAY_DELAY_MS + REPLAY_RUN_MS + (shotTo ? SHOT_MS : 0)
      )
      return () => clearTimeout(done)
    }
    // A play cut short finishes at once.
    if (reduced !== false || playing.current) {
      playing.current = false
      settle()
      return
    }
    const runMs = tripMoveMs(from.runner, runTo)
    if (from.pen !== penTo)
      pen.value = withTiming(penTo, { duration: tripMoveMs(from.pen, penTo), easing: PEN })
    if (from.runner !== runTo) runner.value = withTiming(runTo, { duration: runMs, easing: PEN })
    // The ball leaves once the athlete arrives.
    shot.value = shotTo
      ? withDelay(runMs, withTiming(1, { duration: SHOT_MS, easing: PEN }))
      : withTiming(0, { duration: DAY_CROSS_OUT_MS })
    words.value = withTiming(wordsTo, {
      duration: wordsTo ? MOTION.drawOnMs : DAY_CROSS_OUT_MS,
      easing: PEN,
    })
  }, [penTo, runTo, shotTo, wordsTo, reduced, replayKey, onPlayed, pen, runner, shot, words])

  return { field, pen, runner, shot, words }
}

const TripDrawing = memo(function TripDrawing({
  geometry: g,
  colors,
  trip,
  dayKey,
  rings,
  highlightedLeg,
  highlightedDay,
  replayKey,
  onPlayed,
  width,
  height,
}: {
  geometry: TripGeometry
  colors: BoardColors
  trip: TripTarget
  dayKey: string
  rings: number
  highlightedLeg: number | null
  highlightedDay: number | null
  replayKey: number
  onPlayed: () => void
  width: number
  height: number
}) {
  const clock = useTripClock(trip, g.base.totalMs, replayKey, onPlayed)
  const { base } = g
  const chosen = new Set(dayKey === '' ? [] : dayKey.split('.').map(Number))
  const stamped = (day: number) => trip.days && chosen.has(day)
  const dimLeg = (i: number) => highlightedLeg !== null && highlightedLeg !== i
  const halo = g.days.find(({ day }) => day === highlightedDay && stamped(day))
  return (
    <>
      <Svg
        width={width}
        height={height}
        viewBox={base.viewBox}
        preserveAspectRatio="xMidYMid meet"
        accessible={Platform.OS === 'web' ? undefined : false}
        testID="trip-board-svg"
      >
        <Field geometry={g} colors={colors} clock={clock.field} />
        {g.legs.map((leg, i) => (
          <RouteLeg
            key={leg.id}
            node={leg}
            index={i}
            color={colors.marker}
            pen={clock.pen}
            bold={highlightedLeg === i}
            dim={dimLeg(i)}
          />
        ))}
        {g.ends.map((end, i) => (
          <LegEnd
            key={end.id}
            node={end}
            index={i}
            color={colors.marker}
            pen={clock.pen}
            dim={dimLeg(i)}
          />
        ))}
        {/* Under every cross, so the ring never covers the day beside it. */}
        {halo ? (
          <Circle
            testID="trip-day-halo"
            cx={halo.pt.x}
            cy={halo.pt.y}
            r={HALO_R}
            fill={colors.boardSurface}
            stroke={colors.words}
            strokeWidth={HALO_WIDTH}
          />
        ) : null}
        {g.days.map(({ day, at, node }) => (
          <DayStamp
            key={day}
            node={node}
            at={at}
            on={stamped(day)}
            color={colors.marker}
            pen={clock.pen}
            bold={highlightedDay === day}
            dim={highlightedDay !== null && highlightedDay !== day}
          />
        ))}
        {g.phases.map((node, i) => (
          <TripWord
            key={node.id}
            node={node}
            colors={colors}
            shown={clock.words}
            pen={clock.pen}
            at={i}
            dim={dimLeg(i)}
          />
        ))}
        <TripWord node={g.finish} colors={colors} shown={clock.shot} />
        {g.shot ? <Shot node={g.shot} color={colors.marker} shot={clock.shot} /> : null}
        <TripAthlete geometry={g} color={colors.marker} rings={rings} runner={clock.runner} />
      </Svg>
      {g.ball ? (
        <TripBall geometry={g} colors={colors} clock={clock} width={width} height={height} />
      ) : null}
    </>
  )
})

const Field = memo(function Field({
  geometry: { base },
  colors,
  clock,
}: {
  geometry: TripGeometry
  colors: BoardColors
  clock: SharedValue<number>
}) {
  return (
    <>
      <Rect
        x={base.crop.x}
        y={base.crop.y}
        width={base.crop.w}
        height={base.crop.h}
        fill={colors.boardSurface}
      />
      {base.tints.map((t) => (
        <FadePath
          key={t.id}
          d={t.d}
          fill={colors.marker}
          fillOpacity={t.opacity}
          evenOdd={t.evenOdd}
          fade={t.fade}
          clock={clock}
        />
      ))}
      {base.field.map((s) => (
        <BoardStroke key={s.id} node={s} colors={colors} clock={clock} />
      ))}
      {base.dots.map((d) => (
        <FadeCircle
          key={d.id}
          x={d.x}
          y={d.y}
          r={d.r}
          fill={colors[d.paint]}
          opacity={d.opacity}
          fade={d.fade}
          clock={clock}
        />
      ))}
      {base.labels.map((l) => (
        <G key={l.id}>
          <LabelContent node={l} colors={colors} />
        </G>
      ))}
    </>
  )
})

/** One leg of the route, drawn as far as the pen has got. */
function RouteLeg({
  node,
  index,
  color,
  pen,
  bold,
  dim,
}: {
  node: StrokeNode
  index: number
  color: string
  pen: SharedValue<number>
  bold: boolean
  dim: boolean
}) {
  const { length } = node
  const full = dim ? LEG_DIM : 1
  const animatedProps = useAnimatedProps(() => {
    const drawn = Math.min(1, Math.max(0, pen.value - index))
    return { strokeDashoffset: length * (1 - drawn), strokeOpacity: drawn > 0 ? full : 0 }
  })
  return (
    <AnimatedPath
      testID={`trip-${node.id}`}
      d={node.d}
      fill="none"
      stroke={color}
      strokeWidth={bold ? LEG_BOLD : ROUTE_WIDTH}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={[length, length]}
      animatedProps={animatedProps}
    />
  )
}

/** The arrow or screen closing a leg, as the pen reaches it. */
function LegEnd({
  node,
  index,
  color,
  pen,
  dim,
}: {
  node: StrokeNode
  index: number
  color: string
  pen: SharedValue<number>
  dim: boolean
}) {
  const full = dim ? LEG_DIM : 1
  const animatedProps = useAnimatedProps(() => ({
    strokeOpacity: full * Math.min(1, Math.max(0, (pen.value - index - 0.94) / 0.06)),
  }))
  return (
    <AnimatedPath
      testID={`trip-${node.id}`}
      d={node.d}
      fill="none"
      stroke={color}
      strokeWidth={node.width}
      strokeLinecap="round"
      strokeLinejoin="round"
      animatedProps={animatedProps}
    />
  )
}

/**
 * A training day on the route. The pen leaves it as it passes; a day picked
 * later is stamped on its own, heavy first and then settling. A dropped day
 * fades. No other day moves.
 */
function DayStamp({
  node,
  at,
  on,
  color,
  pen,
  bold,
  dim,
}: {
  node: StrokeNode
  at: number
  on: boolean
  color: string
  pen: SharedValue<number>
  bold: boolean
  dim: boolean
}) {
  const reduced = useReducedMotion()
  const stamp = useSharedValue(on ? 1 : 0)
  const was = useRef(on)
  useEffect(() => {
    if (was.current === on) return
    was.current = on
    const to = on ? 1 : 0
    stamp.value =
      reduced === false
        ? withTiming(to, {
            duration: on ? MOTION.instrumentMs : DAY_CROSS_OUT_MS,
            easing: on ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
          })
        : to
  }, [on, reduced, stamp])
  const width = bold ? DAY_BOLD : node.width
  const full = dim ? DAY_DIM : 1
  const animatedProps = useAnimatedProps(() => {
    const passed = Math.min(1, Math.max(0, (pen.value - at) * 12))
    const shown = Math.min(stamp.value, passed)
    return {
      strokeDashoffset: on ? DAY_CROSS_ARM * (1 - shown) : 0,
      strokeOpacity: full * (on ? Math.min(1, shown * 4) : shown),
      strokeWidth: width + (on ? (1 - shown) * 2.2 : 0),
    }
  })
  return (
    <AnimatedPath
      testID={`trip-${node.id}`}
      d={node.d}
      fill="none"
      stroke={color}
      strokeLinecap="round"
      strokeDasharray={[DAY_CROSS_ARM, DAY_CROSS_ARM]}
      animatedProps={animatedProps}
    />
  )
}

/** A word on the finished play. A phase word waits until the pen is on its leg. */
function TripWord({
  node,
  colors,
  shown,
  pen,
  at = 0,
  dim = false,
}: {
  node: LabelNode
  colors: BoardColors
  shown: SharedValue<number>
  pen?: SharedValue<number>
  at?: number
  dim?: boolean
}) {
  const full = dim ? LEG_DIM : 1
  const animatedProps = useAnimatedProps(() => {
    const reached = pen ? Math.min(1, Math.max(0, (pen.value - at - 0.4) * 4)) : 1
    return { opacity: full * shown.value * reached }
  })
  return (
    <AnimatedG testID={`trip-${node.id}`} animatedProps={animatedProps}>
      <LabelContent node={node} colors={colors} />
    </AnimatedG>
  )
}

/** The dotted shot to the target. */
function Shot({
  node,
  color,
  shot,
}: {
  node: StrokeNode
  color: string
  shot: SharedValue<number>
}) {
  const { opacity } = node
  const animatedProps = useAnimatedProps(() => ({
    strokeOpacity: opacity * Math.min(1, shot.value * 3),
  }))
  return (
    <AnimatedPath
      testID="trip-shot"
      d={node.d}
      fill="none"
      stroke={color}
      strokeWidth={node.width}
      strokeLinecap="round"
      strokeDasharray={node.dash ? [...node.dash] : undefined}
      animatedProps={animatedProps}
    />
  )
}

/** The athlete: a plain marker dot, with its rings, wherever the run has got to. */
function TripAthlete({
  geometry,
  color,
  rings,
  runner,
}: {
  geometry: TripGeometry
  color: string
  rings: number
  runner: SharedValue<number>
}) {
  const { paths, athleteR } = geometry
  const animatedProps = useAnimatedProps(() => {
    const at = tripPointAt(paths, runner.value)
    return { cx: at.x, cy: at.y }
  })
  return (
    <>
      {Array.from({ length: Math.max(0, Math.min(3, rings)) }, (_, i) => (
        <AnimatedCircle
          key={i}
          r={athleteR + RING_STEP * (i + 1)}
          fill="none"
          stroke={color}
          strokeWidth={RING_WIDTH}
          animatedProps={animatedProps}
        />
      ))}
      <AnimatedCircle
        testID="trip-athlete"
        r={athleteR}
        fill={color}
        animatedProps={animatedProps}
      />
    </>
  )
}

/**
 * The ball: carried on the open side of the athlete, over the top when the
 * side changes, then away to the target. A view of its own, so it moves on
 * the UI thread without redrawing the board.
 */
function TripBall({
  geometry: g,
  colors,
  clock,
  width,
  height,
}: {
  geometry: TripGeometry
  colors: BoardColors
  clock: TripClock
  width: number
  height: number
}) {
  const { crop } = g.base
  const { prop, rest, restScale } = g.ball!
  const { paths, athleteR } = g
  const { runner, shot } = clock
  const fit = Math.min(width / crop.w, height / crop.h)
  const left = (width - crop.w * fit) / 2
  const top = (height - crop.h * fit) / 2
  const reach = prop.r + 2
  const size = reach * 2 * fit
  const center = 170
  const style = useAnimatedStyle(() => {
    const at = tripPointAt(paths, runner.value)
    const side = Math.min(1, Math.max(-1, (center - at.x) / 22))
    const away = athleteR + prop.r + 3
    const x = at.x + side * away
    const y = at.y - 4 - (1 - Math.abs(side)) * (athleteR + prop.r)
    const s = shot.value
    const bx = x + (rest.x - x) * s
    const by = y + (rest.y - y) * s
    // A small lift in flight, then down to its size in the target.
    const scale = 1 + (restScale - 1) * s + 0.22 * 4 * s * (1 - s)
    return {
      transform: [
        { translateX: left + (bx - crop.x) * fit - size / 2 },
        { translateY: top + (by - crop.y) * fit - size / 2 },
        { scale },
      ],
    }
  })
  return (
    <Animated.View
      testID="trip-ball"
      style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size }, style]}
    >
      <Svg width={size} height={size} viewBox={`${-reach} ${-reach} ${reach * 2} ${reach * 2}`}>
        <BallParts
          node={{ x: 0, y: 0, scale: 1, prop, fade: null }}
          sport={g.sport}
          colors={colors}
        />
      </Svg>
    </Animated.View>
  )
}
