import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  Platform,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg'
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { MOTION } from '../../lib/motion'
import {
  athletePointAt,
  boardAccessibilityLabel,
  boardGeometry,
  BOARD_VIEWBOX,
  LABEL_SIZE,
  progressAt,
  type BallNode,
  type BoardGeometry,
  type BoardVariant,
  type LabelNode,
  type Paint,
  type StrokeNode,
} from '../../lib/sportBoards'
import { SPORT_BALLS, SPORT_BALL_RADIUS, SPORT_MARK_GRID } from '../../lib/sportMarks'
import {
  resolveSportSlug,
  sportTheme,
  type Scheme,
  type Sport,
  type SportSlug,
} from '../../lib/sportTokens'

const AnimatedPath = Animated.createAnimatedComponent(Path)
const AnimatedCircle = Animated.createAnimatedComponent(Circle)
const AnimatedG = Animated.createAnimatedComponent(G)

/** Variants that are already drawn: no entry animation, whatever Reduce Motion says. */
const STILL: ReadonlySet<BoardVariant> = new Set(['program', 'paywallStill'])

export type SportBoardProps = {
  sport: Sport | string
  scheme: Scheme
  variant: BoardVariant
  /** nextLeg only: the leg that draws on (0–2). Default 1. */
  nextLeg?: 0 | 1 | 2
  /** Weekday indexes (0 = Sunday) drawn as marker crosses on the route. */
  dayMarks?: readonly number[]
  /** Extra rings around the athlete. 0 keeps the plain dot. */
  rings?: number
  /** Reveal only. False withholds the shot. */
  shot?: boolean
  /** Overrides the one plain sentence the board reads aloud. */
  accessibilityLabel?: string
  testID?: string
  style?: StyleProp<ViewStyle>
}

export type BoardColors = Record<Paint, string>

/**
 * A sport's board, drawn from its spec (lib/sportBoards). Paint comes from
 * sportTheme only. The drawing is hidden from screen readers; the board reads
 * as one sentence, and nothing on it is tappable.
 */
export function SportBoard({
  sport,
  scheme,
  variant,
  nextLeg,
  dayMarks,
  rings,
  shot,
  accessibilityLabel,
  testID,
  style,
}: SportBoardProps) {
  const dayKey = dayMarks?.join('.') ?? ''
  const geometry = useMemo(
    () => boardGeometry(sport, variant, { nextLeg, dayMarks, rings, shot }),
    [sport, variant, nextLeg, dayKey, dayMarks, rings, shot]
  )
  const theme = sportTheme(resolveSportSlug(sport), scheme)
  const colors: BoardColors = {
    words: scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex,
    marker: theme.marker.hex,
    boardSurface: theme.boardSurface.hex,
  }
  const reduced = useReducedMotion()
  const still = STILL.has(variant) || geometry.totalMs === 0
  const clock = useSharedValue(still || reduced === true ? geometry.totalMs : 0)
  const slug = resolveSportSlug(sport)
  // What makes this a different drawing. Picked days and rings are marks on
  // the same drawing, so they are not part of it.
  const drawKey = `${slug}|${variant}|${nextLeg ?? ''}|${shot === false ? 'open' : 'shot'}`
  const drawnKey = useRef<string | null>(null)

  useEffect(() => {
    const total = geometry.totalMs
    if (still || reduced === true) {
      // Reduce Motion: the board is already drawn, fades included.
      drawnKey.current = drawKey
      clock.value = withTiming(total, { duration: MOTION.reducedMotionMs })
      return
    }
    // Unknown yet: hold, so a draw never starts and then gets cut off.
    if (reduced === null) return
    if (drawnKey.current === drawKey) {
      // The same drawing with a mark added or removed. The line stays as it
      // is; the clock only runs on to the new end.
      const now = clock.value
      if (now < total)
        clock.value = withTiming(total, { duration: total - now, easing: Easing.linear })
      return
    }
    drawnKey.current = drawKey
    clock.value = 0
    clock.value = withTiming(total, { duration: total, easing: Easing.linear })
  }, [still, reduced, geometry, clock, drawKey])

  // A day picked after the drawing began marks its own X. A day dropped fades
  // its X out. Neither touches the line or the other days.
  const dayCrosses = geometry.marks.filter(isDayCross)
  const drawnDays = useRef<{ key: string; ids: Set<string> }>({ key: '', ids: new Set() })
  if (drawnDays.current.key !== drawKey) {
    drawnDays.current = { key: drawKey, ids: new Set(dayCrosses.map((n) => n.id)) }
  } else {
    const before = drawnDays.current.ids
    drawnDays.current.ids = new Set(dayCrosses.filter((n) => before.has(n.id)).map((n) => n.id))
  }
  const lateKey =
    reduced === false
      ? dayCrosses
          .filter((n) => !drawnDays.current.ids.has(n.id))
          .map((n) => n.id)
          .join(',')
      : ''
  const [leaving, setLeaving] = useState<readonly StrokeNode[]>([])
  const lastDays = useRef<{ key: string; nodes: readonly StrokeNode[] }>({ key: '', nodes: [] })
  useEffect(() => {
    const last = lastDays.current
    lastDays.current = { key: drawKey, nodes: dayCrosses }
    const here = new Set(dayCrosses.map((n) => n.id))
    const gone =
      last.key === drawKey && reduced === false ? last.nodes.filter((n) => !here.has(n.id)) : []
    setLeaving((was) => {
      const kept = last.key === drawKey ? was.filter((n) => !here.has(n.id)) : []
      const next = [...kept.filter((n) => !gone.some((g) => g.id === n.id)), ...gone]
      return next.length === was.length && next.every((n, i) => n === was[i]) ? was : next
    })
    // dayCrosses is derived from geometry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geometry, drawKey, reduced])
  const dropLeaving = useCallback(
    (id: string) => setLeaving((was) => was.filter((n) => n.id !== id)),
    []
  )

  const frame = geometry.frame ?? BOARD_VIEWBOX
  const label = accessibilityLabel ?? boardAccessibilityLabel(sport, variant, nextLeg)
  // Gate announcements on real athlete movement (independent of Reduce Motion so reduced motion still announces once).
  const athleteMoves = Boolean(
    geometry.athlete.visible &&
    (geometry.athlete.move || (geometry.athlete.segments && geometry.athlete.segments.length > 0))
  )
  const markerStateKey = !athleteMoves
    ? 'still'
    : variant === 'nextLeg'
      ? `nextLeg:${nextLeg ?? 1}`
      : variant
  const prevState = useRef<{ sport: string; markerStateKey: string } | null>(null)
  const [liveAnnouncement, setLiveAnnouncement] = useState<{ text: string; seq: number }>({
    text: '',
    seq: 0,
  })

  useEffect(() => {
    if (prevState.current === null) {
      prevState.current = { sport: slug, markerStateKey }
      return
    }
    const sameSport = prevState.current.sport === slug
    const stateChanged = prevState.current.markerStateKey !== markerStateKey
    const markerMoved = sameSport && stateChanged && athleteMoves
    prevState.current = { sport: slug, markerStateKey }
    if (markerMoved) {
      // DESIGN.md: A marker move is announced once (also under Reduce Motion).
      if (Platform.OS === 'web') {
        setLiveAnnouncement((prev) => ({ text: label, seq: prev.seq + 1 }))
      } else {
        AccessibilityInfo.announceForAccessibility(label)
      }
    } else if (Platform.OS === 'web' && (!sameSport || stateChanged)) {
      // Clear stale text on silent transitions (sport switches, Program/Finish Strip) so the region stays accurate.
      setLiveAnnouncement((prev) => (prev.text ? { text: '', seq: prev.seq + 1 } : prev))
    }
  }, [slug, markerStateKey, athleteMoves, label])

  return (
    <>
      <View
        testID={testID}
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
        style={[
          {
            width: '100%',
            aspectRatio: frame.w / frame.h,
            backgroundColor: colors.boardSurface,
            overflow: 'hidden',
            ...(Platform.OS === 'web' ? ({ userSelect: 'none' } as ViewStyle) : null),
          },
          style,
        ]}
      >
        <View
          style={{ flex: 1 }}
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          aria-hidden
        >
          <BoardDrawing
            geometry={geometry}
            colors={colors}
            clock={clock}
            lateKey={lateKey}
            leaving={leaving}
            onLeft={dropLeaving}
          />
        </View>
      </View>
      {Platform.OS === 'web' ? (
        <View
          testID={testID ? `${testID}-live-region` : 'sport-board-live-region'}
          accessibilityLiveRegion="polite"
          aria-live="polite"
          style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 }}
        >
          <Text key={liveAnnouncement.seq}>{liveAnnouncement.text}</Text>
        </View>
      ) : null}
    </>
  )
}

const BoardDrawing = memo(function BoardDrawing({
  geometry: g,
  colors,
  clock,
  lateKey,
  leaving,
  onLeft,
}: {
  geometry: BoardGeometry
  colors: BoardColors
  clock: SharedValue<number>
  /** Ids of the day crosses picked after the drawing began, joined by commas. */
  lateKey: string
  /** Day crosses that were just dropped and are fading out. */
  leaving: readonly StrokeNode[]
  onLeft: (id: string) => void
}) {
  const late = new Set(lateKey ? lateKey.split(',') : [])
  return (
    <Svg
      width="100%"
      height="100%"
      viewBox={g.viewBox}
      preserveAspectRatio="xMidYMid meet"
      accessible={Platform.OS === 'web' ? undefined : false}
      testID="sport-board-svg"
    >
      <Rect
        x={g.crop.x}
        y={g.crop.y}
        width={g.crop.w}
        height={g.crop.h}
        fill={colors.boardSurface}
      />
      <G transform={g.transform}>
        {g.tints.map((t) => (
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
        {g.field.map((s) => (
          <BoardStroke key={s.id} node={s} colors={colors} clock={clock} />
        ))}
        {g.dots.map((d) => (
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
        {g.route.map((s) => (
          <BoardStroke key={s.id} node={s} colors={colors} clock={clock} />
        ))}
        {g.marks.map((s) =>
          late.has(s.id) ? (
            <DayCrossIn key={s.id} node={s} colors={colors} />
          ) : (
            <BoardStroke key={s.id} node={s} colors={colors} clock={clock} />
          )
        )}
        {leaving.map((s) => (
          <DayCrossOut key={`leaving-${s.id}`} node={s} colors={colors} onLeft={onLeft} />
        ))}
        {g.labels.map((l) => (
          <BoardLabel key={l.id} node={l} colors={colors} clock={clock} />
        ))}
        {g.athlete.visible ? <Athlete geometry={g} fill={colors.marker} clock={clock} /> : null}
        {g.ball ? <Ball node={g.ball} sport={g.sport} colors={colors} clock={clock} /> : null}
      </G>
      {g.overlay.strokes.map((s) => (
        <BoardStroke key={s.id} node={s} colors={colors} clock={clock} />
      ))}
      {g.overlay.labels.map((l) => (
        <BoardLabel key={l.id} node={l} colors={colors} clock={clock} />
      ))}
    </Svg>
  )
})

/** A picked training day: a marker cross on the route. */
function isDayCross(node: StrokeNode): boolean {
  return node.paint === 'marker' && node.id.startsWith('day-')
}

/** One arm of a day cross, in board units. Both arms draw at once. */
export const DAY_CROSS_ARM = 14.2
/** A dropped day leaves faster than a picked day arrives. */
export const DAY_CROSS_OUT_MS = 120

/** A day picked after the drawing began. The pen marks this one X. */
function DayCrossIn({ node, colors }: { node: StrokeNode; colors: BoardColors }) {
  const shown = useSharedValue(0)
  useEffect(() => {
    shown.value = withTiming(1, { duration: MOTION.instrumentMs, easing: Easing.out(Easing.cubic) })
  }, [shown])
  const { opacity } = node
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: DAY_CROSS_ARM * (1 - shown.value),
    strokeOpacity: opacity * Math.min(1, shown.value * 4),
  }))
  return (
    <AnimatedPath
      d={node.d}
      fill="none"
      stroke={colors[node.paint]}
      strokeWidth={node.width}
      strokeLinecap="round"
      strokeDasharray={[DAY_CROSS_ARM, DAY_CROSS_ARM]}
      animatedProps={animatedProps}
    />
  )
}

/** A day that was just dropped. Its X fades and then leaves the board. */
function DayCrossOut({
  node,
  colors,
  onLeft,
}: {
  node: StrokeNode
  colors: BoardColors
  onLeft: (id: string) => void
}) {
  const shown = useSharedValue(1)
  const { id, opacity } = node
  useEffect(() => {
    shown.value = withTiming(0, { duration: DAY_CROSS_OUT_MS, easing: Easing.in(Easing.cubic) })
    const done = setTimeout(() => onLeft(id), DAY_CROSS_OUT_MS)
    return () => clearTimeout(done)
  }, [shown, id, onLeft])
  const animatedProps = useAnimatedProps(() => ({ strokeOpacity: opacity * shown.value }))
  return (
    <AnimatedPath
      d={node.d}
      fill="none"
      stroke={colors[node.paint]}
      strokeWidth={node.width}
      strokeLinecap="round"
      animatedProps={animatedProps}
    />
  )
}

export function BoardStroke({
  node,
  colors,
  clock,
}: {
  node: StrokeNode
  colors: BoardColors
  clock: SharedValue<number>
}) {
  if (!node.draw && !node.fade) {
    const dash = node.dash ? [...node.dash] : undefined
    return (
      <Path
        d={node.d}
        fill="none"
        stroke={colors[node.paint]}
        strokeWidth={node.width}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity={node.opacity}
        strokeDasharray={dash}
      />
    )
  }
  return <AnimatedBoardStroke node={node} colors={colors} clock={clock} />
}

function AnimatedBoardStroke({
  node,
  colors,
  clock,
}: {
  node: StrokeNode
  colors: BoardColors
  clock: SharedValue<number>
}) {
  const { draw, fade, length, opacity } = node
  const animatedProps = useAnimatedProps(() => {
    const drawn = progressAt(clock.value, draw)
    const shown = progressAt(clock.value, fade)
    return {
      strokeDashoffset: draw ? length * (1 - drawn) : 0,
      strokeOpacity: opacity * shown * (draw && drawn <= 0 ? 0 : 1),
    }
  })
  const dash = node.dash ? [...node.dash] : draw ? [length, length] : undefined
  return (
    <AnimatedPath
      d={node.d}
      fill="none"
      stroke={colors[node.paint]}
      strokeWidth={node.width}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={dash}
      animatedProps={animatedProps}
    />
  )
}

export function FadePath({
  d,
  fill,
  fillOpacity,
  evenOdd,
  fade,
  clock,
}: {
  d: string
  fill: string
  fillOpacity: number
  evenOdd: boolean
  fade: StrokeNode['fade']
  clock: SharedValue<number>
}) {
  if (!fade) {
    return (
      <Path
        d={d}
        fill={fill}
        fillOpacity={fillOpacity}
        fillRule={evenOdd ? 'evenodd' : 'nonzero'}
      />
    )
  }
  return (
    <AnimatedFadePath
      d={d}
      fill={fill}
      fillOpacity={fillOpacity}
      evenOdd={evenOdd}
      fade={fade}
      clock={clock}
    />
  )
}

function AnimatedFadePath({
  d,
  fill,
  fillOpacity,
  evenOdd,
  fade,
  clock,
}: {
  d: string
  fill: string
  fillOpacity: number
  evenOdd: boolean
  fade: StrokeNode['fade']
  clock: SharedValue<number>
}) {
  const animatedProps = useAnimatedProps(() => ({
    fillOpacity: fillOpacity * progressAt(clock.value, fade),
  }))
  return (
    <AnimatedPath
      d={d}
      fill={fill}
      fillRule={evenOdd ? 'evenodd' : 'nonzero'}
      animatedProps={animatedProps}
    />
  )
}

export function FadeCircle({
  x,
  y,
  r,
  fill,
  opacity,
  fade,
  clock,
}: {
  x: number
  y: number
  r: number
  fill: string
  opacity: number
  fade: StrokeNode['fade']
  clock: SharedValue<number>
}) {
  if (!fade) {
    return <Circle cx={x} cy={y} r={r} fill={fill} opacity={opacity} />
  }
  return (
    <AnimatedFadeCircle x={x} y={y} r={r} fill={fill} opacity={opacity} fade={fade} clock={clock} />
  )
}

function AnimatedFadeCircle({
  x,
  y,
  r,
  fill,
  opacity,
  fade,
  clock,
}: {
  x: number
  y: number
  r: number
  fill: string
  opacity: number
  fade: StrokeNode['fade']
  clock: SharedValue<number>
}) {
  const animatedProps = useAnimatedProps(() => ({
    fillOpacity: opacity * progressAt(clock.value, fade),
  }))
  return <AnimatedCircle cx={x} cy={y} r={r} fill={fill} animatedProps={animatedProps} />
}

export function LabelContent({ node, colors }: { node: LabelNode; colors: BoardColors }) {
  const { halo } = node
  return (
    <>
      <Rect
        x={halo.x0}
        y={halo.y0}
        width={halo.x1 - halo.x0}
        height={halo.y1 - halo.y0}
        rx={3}
        fill={colors.boardSurface}
      />
      <SvgText
        x={node.x}
        y={node.y}
        textAnchor={node.anchor}
        fontFamily="BarlowCondensedBold"
        fontSize={LABEL_SIZE}
        fontWeight="700"
        letterSpacing={1}
        fill={colors[node.paint]}
      >
        {node.text}
      </SvgText>
    </>
  )
}

/** A word on the board, on an opaque boardSurface halo so a line never runs through it. */
function BoardLabel({
  node,
  colors,
  clock,
}: {
  node: LabelNode
  colors: BoardColors
  clock: SharedValue<number>
}) {
  if (!node.fade) {
    return (
      <G>
        <LabelContent node={node} colors={colors} />
      </G>
    )
  }
  return <AnimatedBoardLabel node={node} colors={colors} clock={clock} />
}

function AnimatedBoardLabel({
  node,
  colors,
  clock,
}: {
  node: LabelNode
  colors: BoardColors
  clock: SharedValue<number>
}) {
  const { fade } = node
  const animatedProps = useAnimatedProps(() => ({ opacity: progressAt(clock.value, fade) }))
  return (
    <AnimatedG animatedProps={animatedProps}>
      <LabelContent node={node} colors={colors} />
    </AnimatedG>
  )
}

const RING_STEP = 5

function ringRadii(body: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => body + RING_STEP * (i + 1))
}

/** The athlete: a plain marker dot, no number. Rings stack when the intake says who they are. */
function Athlete({
  geometry,
  fill,
  clock,
}: {
  geometry: BoardGeometry
  fill: string
  clock: SharedValue<number>
}) {
  const { athlete } = geometry
  const still =
    !athlete.fade && !athlete.move && (!athlete.segments || athlete.segments.length === 0)
  if (still) {
    return (
      <>
        <AthleteRings
          x={athlete.x}
          y={athlete.y}
          body={athlete.r}
          count={athlete.rings}
          stroke={fill}
        />
        <Circle cx={athlete.x} cy={athlete.y} r={athlete.r} fill={fill} />
      </>
    )
  }
  return <AnimatedAthlete geometry={geometry} fill={fill} clock={clock} />
}

function AthleteRings({
  x,
  y,
  body,
  count,
  stroke,
}: {
  x: number
  y: number
  body: number
  count: number
  stroke: string
}) {
  return (
    <>
      {ringRadii(body, count).map((r) => (
        <Circle key={r} cx={x} cy={y} r={r} fill="none" stroke={stroke} strokeWidth={1.6} />
      ))}
    </>
  )
}

function AnimatedAthlete({
  geometry,
  fill,
  clock,
}: {
  geometry: BoardGeometry
  fill: string
  clock: SharedValue<number>
}) {
  const { athlete } = geometry
  const animatedProps = useAnimatedProps(() => {
    const at = athletePointAt(athlete, clock.value)
    return { cx: at.x, cy: at.y, fillOpacity: progressAt(clock.value, athlete.fade) }
  })
  return (
    <>
      {ringRadii(athlete.r, athlete.rings).map((r) => (
        <AnimatedRing key={r} r={r} geometry={geometry} stroke={fill} clock={clock} />
      ))}
      <AnimatedCircle r={athlete.r} fill={fill} animatedProps={animatedProps} />
    </>
  )
}

function AnimatedRing({
  r,
  geometry,
  stroke,
  clock,
}: {
  r: number
  geometry: BoardGeometry
  stroke: string
  clock: SharedValue<number>
}) {
  const animatedProps = useAnimatedProps(() => {
    const at = athletePointAt(geometry.athlete, clock.value)
    return { cx: at.x, cy: at.y, strokeOpacity: progressAt(clock.value, geometry.athlete.fade) }
  })
  return (
    <AnimatedCircle
      r={r}
      fill="none"
      stroke={stroke}
      strokeWidth={1.6}
      animatedProps={animatedProps}
    />
  )
}

/** Line weights for a ball, in board units. A ball is too small for the mark's own weights. */
const BALL_WEIGHT = { outline: 1.1, seam: 0.8, fine: 0.6 } as const

/**
 * The sport's own ball from `SPORT_BALLS`, filled in the words colour with
 * its seams cut out in the board colour. The athlete is the marker dot, so
 * the two never read as one shape.
 */
export function BallParts({
  node,
  sport,
  colors,
}: {
  node: BallNode
  sport: SportSlug
  colors: BoardColors
}) {
  const layers = SPORT_BALLS[sport]
  if (!layers) return null
  const scale = (node.prop.r * node.scale) / SPORT_BALL_RADIUS
  const half = SPORT_MARK_GRID / 2
  return (
    <G transform={`translate(${node.x} ${node.y}) scale(${scale}) translate(${-half} ${-half})`}>
      {layers.map((layer, i) => {
        if (layer.kind === 'patch') return <Path key={i} d={layer.d} fill={colors.boardSurface} />
        if (layer.kind === 'seam') {
          return (
            <Path
              key={i}
              d={layer.d}
              fill="none"
              stroke={colors.boardSurface}
              strokeWidth={(layer.fine ? BALL_WEIGHT.fine : BALL_WEIGHT.seam) / scale}
              strokeLinecap="round"
            />
          )
        }
        return (
          <Path
            key={i}
            d={layer.d}
            fill={layer.kind === 'body' ? colors.words : 'none'}
            fillRule={layer.evenOdd ? 'evenodd' : 'nonzero'}
            stroke={colors.words}
            strokeWidth={BALL_WEIGHT.outline / scale}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )
      })}
    </G>
  )
}

/** The ball beside the athlete, and in the target on the payoff. */
function Ball({
  node,
  sport,
  colors,
  clock,
}: {
  node: BallNode
  sport: SportSlug
  colors: BoardColors
  clock: SharedValue<number>
}) {
  if (!node.fade) {
    return <BallParts node={node} sport={sport} colors={colors} />
  }
  return <AnimatedBall node={node} sport={sport} colors={colors} clock={clock} />
}

function AnimatedBall({
  node,
  sport,
  colors,
  clock,
}: {
  node: BallNode
  sport: SportSlug
  colors: BoardColors
  clock: SharedValue<number>
}) {
  const { fade } = node
  const animatedProps = useAnimatedProps(() => ({ opacity: progressAt(clock.value, fade) }))
  return (
    <AnimatedG animatedProps={animatedProps}>
      <BallParts node={node} sport={sport} colors={colors} />
    </AnimatedG>
  )
}
