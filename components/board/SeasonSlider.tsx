import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  PanResponder,
  Platform,
  Pressable,
  View as RNView,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native'
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg'
import * as Haptics from 'expo-haptics'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { boardLettering } from '../../lib/sportBoards'
import { RADIUS_ROLES } from '../../lib/spaceScale'
import {
  MUTED_ALPHA,
  phaseMarker,
  resolveSportSlug,
  sportTheme,
  type Scheme,
  type Sport,
} from '../../lib/sportTokens'
import type { SeasonPhase } from '../../lib/trainingScreens'

/** The ruler's height in points: well above the 44pt touch minimum, so it needs no hit slop. */
export const SEASON_STRIP_HEIGHT = 88
/** One week on the tape, whatever the season's length: a thumb's width apart. */
export const WEEK_PITCH = 34
/** Tape before the first week and after the last, so the end walls and words have room. */
const TAPE_PAD = 24
/** Phase words along the top, the rail with its ticks, the week numbers under it. */
const LABEL_Y = 16
const LABEL_SIZE = 12
const RAIL_Y = 60
const NUMBER_Y = 82
const NUMBER_SIZE = 11
/** The upright wall between two phases. */
const WALL = 12
const TICK = 11
const TICK_PHASE_START = 17
/** The week the ruler is on: a tall tally mark with the coach's second pass over it. */
const TALLY = 25
/** Double Pass: the second stroke traced over the landed week. */
export const DOUBLE_PASS_MS = 210
/** The drag trail wipes away from its tail this fast. */
export const TRAIL_MS = 270
/** The athlete's own week: a small solid dot under its tick. */
const HERE_R = 2.6
/** The caret over the middle of the ruler: the playhead. */
const CARET = 7
/**
 * The soft fade at each edge of the tape. It covers only the marks (rails,
 * ticks, trail): the words ride above it, so a phase name or week number near
 * an edge never drops below AA.
 */
export const EDGE_FADE = 18
/**
 * Locked phases stay in the words, never a phase ink (DESIGN.md). Words you
 * read (phase names, week numbers) keep the muted 0.72, which clears AA on
 * every board; the marks are drawn fainter.
 */
/** An unlocked phase you aren't looking at. Every phase ink stays at 3:1 on the board. */
export const RESTING_RAIL = 0.8
const LOCKED_TEXT = MUTED_ALPHA
const LOCKED_RAIL = { active: 0.44, rest: 0.28 } as const
const LOCKED_TICK = 0.36
const LOCKED_TRAIL = 0.52
const LOCKED_CARET = 0.55
const HATCH_GAP = 6.5
/** How far a finger moves sideways before the strip takes the drag from the scroll. */
const DRAG_SLOP = 8
/** A release carries on this long at its speed before it picks a week. */
const MOMENTUM_MS = 120
/**
 * The snap after a release or a tap: a strong ease-out, no bounce. A timing
 * curve, not a spring: retargeted mid-flight it starts again from where the
 * tape is with no carried velocity, so it never overshoots and always lands
 * 220ms after its last start. Both y control points sit in [0, 1].
 */
export const SNAP_BEZIER = [0.23, 1, 0.32, 1] as const
export const SNAP_MS = 220
/** After a drag lets go, the browser's trailing click is not a tap. */
export const TAP_SUPPRESS_MS = 150
/** The trail is broad on a slow drag and sleek on a fast one (speed in pt/ms). */
export function trailTaper(speed: number): number {
  return Math.max(0.55, Math.min(1.25, 1.25 - Math.abs(speed) * 0.3))
}

/** Where things sit on the tape, and where the tape sits in a ruler `width` wide. */
export function rulerGeometry(phases: readonly SeasonPhase[], width: number) {
  const firstWeek = phases[0]?.from ?? 1
  const lastWeek = phases[phases.length - 1]?.to ?? firstWeek
  const totalWeeks = Math.max(1, lastWeek - firstWeek + 1)
  const tapeWidth = TAPE_PAD * 2 + (totalWeeks - 1) * WEEK_PITCH
  /** A week (or a point between weeks) along the tape. */
  const tapeX = (week: number) => TAPE_PAD + (week - firstWeek) * WEEK_PITCH
  const center = width / 2
  const clampWeek = (week: number) => Math.max(firstWeek, Math.min(lastWeek, week))
  /** The week under x (from the ruler's left edge) while the ruler is on `shown`. */
  const weekAtTap = (x: number, shown: number) =>
    clampWeek(Math.round(shown + (x - center) / WEEK_PITCH))
  return { firstWeek, lastWeek, totalWeeks, tapeWidth, tapeX, center, clampWeek, weekAtTap }
}

/**
 * Where a press landed, from the ruler's left edge. Native presses carry
 * `locationX`; react-native-web clicks may not, so they measure `clientX`
 * against the element. Not a finite number: the press is ignored.
 */
export function pressX(e: GestureResponderEvent, fallback?: Element | null): number {
  const ne = e.nativeEvent as unknown as {
    locationX?: number
    clientX?: number
    pageX?: number
  }
  const target = (e as unknown as { currentTarget?: unknown }).currentTarget as
    | { getBoundingClientRect?: () => { left: number } }
    | null
    | undefined
  const rectOf = target?.getBoundingClientRect ? target : (fallback ?? null)
  const client = ne.clientX ?? ne.pageX
  if (Platform.OS === 'web' || !Number.isFinite(ne.locationX)) {
    if (rectOf?.getBoundingClientRect && Number.isFinite(client)) {
      const x = (client as number) - rectOf.getBoundingClientRect().left
      if (Number.isFinite(x)) return x
    }
  }
  return Number.isFinite(ne.locationX) ? (ne.locationX as number) : Number.NaN
}

/** One light selection tick per week crossed. Native only; the web has no haptics. */
function tick() {
  if (Platform.OS === 'web') return
  Haptics.selectionAsync().catch(() => {})
}

/** The inks the ruler draws with, for one sport and scheme. */
export function rulerInks(sport: Sport | string, scheme: Scheme) {
  const slug = resolveSportSlug(sport)
  const theme = sportTheme(slug, scheme)
  return {
    board: theme.boardSurface.hex,
    words: scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex,
    phase: (phase: SeasonPhase['phase']) => phaseMarker(slug, scheme, phase).hex,
  }
}

/** A phase's bracket on the tape: from half a week before its first week to half after its last. */
function phaseSpan(
  geo: ReturnType<typeof rulerGeometry>,
  phase: SeasonPhase,
  index: number,
  count: number
) {
  const xL = index === 0 ? geo.tapeX(phase.from) - 10 : geo.tapeX(phase.from - 0.5)
  const xR = index === count - 1 ? geo.tapeX(phase.to) + 10 : geo.tapeX(phase.to + 0.5)
  return { xL, xR }
}

/** A padlock, drawn only: the phase word beside it already says "locked" to the reader. */
function Padlock({
  x,
  y,
  color,
  opacity,
}: {
  x: number
  y: number
  color: string
  opacity: number
}) {
  return (
    <G opacity={opacity}>
      <Path
        d={`M${x + 1.6} ${y - 1}V${y - 3}a2.4 2.4 0 0 1 4.8 0V${y - 1}`}
        stroke={color}
        strokeWidth={1.3}
        fill="none"
      />
      <Rect x={x} y={y - 1} width={8} height={6} rx={1.2} fill={color} />
    </G>
  )
}

/**
 * The season's tape: Build, Train and Sharpen, each phase a bracket that joins
 * its week ticks along one baseline, an upright wall between phases. An
 * unlocked phase is a solid bracket in its phase marker; a locked one a
 * hatched rail in the words, with a padlock by its word, and every mark in it
 * stays in the words. Static: it redraws only when the week changes.
 */
function TapeArt({
  scheme,
  ink,
  geo,
  phases,
  currentWeek,
  week,
  layer,
}: {
  scheme: Scheme
  ink: ReturnType<typeof rulerInks>
  geo: ReturnType<typeof rulerGeometry>
  phases: readonly SeasonPhase[]
  currentWeek: number
  week: number
  /** `marks` (rails, hatching, ticks) sit under the edge fade; `words` ride above it. */
  layer: 'marks' | 'words'
}) {
  const marks = layer === 'marks'
  const words = !marks
  const active = phases.find((p) => week >= p.from && week <= p.to)?.phase

  return (
    <Svg width={geo.tapeWidth} height={SEASON_STRIP_HEIGHT}>
      {phases.map((phase, index) => {
        const isActive = phase.phase === active
        const last = index === phases.length - 1
        const { xL, xR } = phaseSpan(geo, phase, index, phases.length)
        const color = phase.locked ? ink.words : ink.phase(phase.phase)
        const railOpacity = phase.locked
          ? isActive
            ? LOCKED_RAIL.active
            : LOCKED_RAIL.rest
          : isActive
            ? 1
            : RESTING_RAIL
        const labelOpacity = phase.locked ? LOCKED_TEXT : isActive ? 1 : MUTED_ALPHA
        const label = boardLettering(phase.word)
        const hatches = phase.locked
          ? Array.from(
              { length: Math.max(0, Math.floor((xR - xL - 9) / HATCH_GAP)) },
              (_, k) => xL + 5 + k * HATCH_GAP
            )
          : []
        return (
          <G key={phase.phase}>
            {/* The bracket: the rail, then the wall up into the next phase. */}
            {marks ? (
              <Path
                d={`M${xL} ${RAIL_Y}L${xR} ${RAIL_Y}${last ? '' : `L${xR} ${RAIL_Y - WALL}`}`}
                stroke={color}
                strokeOpacity={railOpacity}
                strokeWidth={!phase.locked && isActive ? 2.5 : 2}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ) : null}
            {marks &&
              hatches.map((hx) => (
                <Path
                  key={hx}
                  d={`M${hx - 2.1} ${RAIL_Y + 2.6}L${hx + 2.1} ${RAIL_Y - 2.6}`}
                  stroke={ink.words}
                  strokeOpacity={railOpacity * 0.9}
                  strokeWidth={scheme === 'chalkboard' ? 1.25 : 1.15}
                />
              ))}
            {words ? (
              <SvgText
                x={xL + 2}
                y={LABEL_Y}
                fontFamily="BarlowCondensedBold"
                fontSize={LABEL_SIZE}
                fontWeight="700"
                letterSpacing={1}
                fill={!phase.locked && isActive ? ink.phase(phase.phase) : ink.words}
                fillOpacity={labelOpacity}
              >
                {label}
              </SvgText>
            ) : null}
            {words && phase.locked ? (
              <Padlock
                x={xL + 2 + label.length * 6.9 + 4}
                y={LABEL_Y - 4}
                color={ink.words}
                opacity={labelOpacity}
              />
            ) : null}
          </G>
        )
      })}
      {/* A tick and a number for every week. */}
      {Array.from({ length: geo.totalWeeks }, (_, k) => geo.firstWeek + k).map((w) => {
        const phase = phases.find((p) => w >= p.from && w <= p.to)
        const locked = phase?.locked ?? false
        const x = geo.tapeX(w)
        const selected = w === week
        const here = w === currentWeek
        const h = phase && w === phase.from ? TICK_PHASE_START : TICK
        const pInk = phase ? ink.phase(phase.phase) : ink.words
        // The athlete's own week keeps its phase ink, unless that phase is locked.
        const tickInk = here && !locked ? pInk : ink.words
        const tickOpacity =
          here && !locked ? 1 : w < currentWeek ? 0.78 : locked ? LOCKED_TICK : 0.48
        const numberInk = !locked && (selected || here) ? pInk : ink.words
        const numberOpacity = locked ? LOCKED_TEXT : selected || here ? 1 : MUTED_ALPHA
        return (
          <G key={w}>
            {selected || words ? null : (
              <Path
                d={`M${x} ${RAIL_Y}L${x} ${RAIL_Y - h}`}
                stroke={tickInk}
                strokeOpacity={tickOpacity}
                strokeWidth={2}
                strokeLinecap="round"
              />
            )}
            {words ? (
              <SvgText
                x={x}
                y={NUMBER_Y}
                textAnchor="middle"
                fontFamily="PlusJakartaSans_600SemiBold"
                fontSize={selected ? NUMBER_SIZE + 2 : NUMBER_SIZE}
                fontWeight="600"
                fill={numberInk}
                fillOpacity={numberOpacity}
              >
                {String(w)}
              </SvgText>
            ) : null}
          </G>
        )
      })}
    </Svg>
  )
}

/**
 * One phase's piece of the drag trail, clipped to that phase's bracket, so a
 * trail that crosses a wall keeps each phase's own ink: the phase marker where
 * it is unlocked, the words at 0.52 where it is locked.
 */
function TrailSegment({
  xL,
  xR,
  color,
  opacity,
  scheme,
  head,
  tail,
  taper,
  tapeX0,
  testID,
}: {
  xL: number
  xR: number
  color: string
  opacity: number
  scheme: Scheme
  head: SharedValue<number>
  tail: SharedValue<number>
  /** The drag's taper: thicker slow, thinner fast. */
  taper: SharedValue<number>
  /** The tape x of week 0, so a week value maps to the tape in the worklet. */
  tapeX0: number
  testID: string
}) {
  const h = scheme === 'chalkboard' ? 3 : 5
  const style = useAnimatedStyle(() => {
    const a = tapeX0 + Math.min(head.get(), tail.get()) * WEEK_PITCH
    const b = tapeX0 + Math.max(head.get(), tail.get()) * WEEK_PITCH
    return { transform: [{ translateX: a - xL }, { scaleY: taper.get() }], width: b - a }
  })
  return (
    <RNView
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: xL,
        width: xR - xL,
        top: RAIL_Y - h / 2,
        height: h,
        overflow: 'hidden',
      }}
    >
      <Animated.View
        testID={testID}
        style={[
          {
            position: 'absolute',
            left: 0,
            top: 0,
            height: h,
            borderRadius: h / 2,
            backgroundColor: color,
            opacity,
          },
          style,
        ]}
      />
    </RNView>
  )
}

const AnimatedPath = Animated.createAnimatedComponent(Path)

/**
 * The landed week's tally mark: the base tick stays grounded, and a brisk,
 * slightly angled second pass traces over it in 210ms: dry-brush chalk on a
 * chalkboard, a translucent chisel stroke on a whiteboard. It is the one mark
 * that carries the phase marker inside a locked phase.
 */
function DoublePass({
  x,
  color,
  scheme,
  animate,
  testID,
}: {
  x: number
  color: string
  scheme: Scheme
  animate: boolean
  testID: string
}) {
  const progress = useSharedValue(animate ? 0 : 1)
  useEffect(() => {
    if (!animate) {
      progress.set(1)
      return
    }
    progress.set(0)
    progress.set(withTiming(1, { duration: DOUBLE_PASS_MS, easing: Easing.out(Easing.cubic) }))
    // A new week remounts this mark (keyed by week), so it runs once per landing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const len = TALLY + 2
  const passProps = useAnimatedProps(() => ({
    strokeDashoffset: len * (1 - progress.get()),
  }))
  const chalk = scheme === 'chalkboard'
  return (
    <Svg
      width={24}
      height={TALLY + 6}
      style={{ position: 'absolute', left: x - 12, top: RAIL_Y - TALLY - 3 }}
      pointerEvents="none"
      testID={testID}
    >
      {/* The grounded base tick. */}
      <Path
        d={`M12 ${TALLY + 3}L12 3`}
        stroke={color}
        strokeOpacity={0.68}
        strokeWidth={2}
        strokeLinecap="round"
      />
      {/* The coach's second pass, bottom to top, leaning a little. */}
      <AnimatedPath
        d={`M11.1 ${TALLY + 2}Q12.3 ${TALLY / 2 + 3} 13.1 3`}
        stroke={color}
        strokeOpacity={chalk ? 0.95 : 0.88}
        strokeWidth={chalk ? 2.6 : 3.4}
        strokeLinecap={chalk ? 'round' : 'butt'}
        strokeDasharray={[len, len]}
        fill="none"
        animatedProps={passProps}
      />
    </Svg>
  )
}

/** The soft fade where the tape runs under each edge, in the board's own colour. */
function EdgeFade({ side, board, id }: { side: 'left' | 'right'; board: string; id: string }) {
  const left = side === 'left'
  return (
    <Svg
      width={EDGE_FADE}
      height={SEASON_STRIP_HEIGHT}
      pointerEvents="none"
      style={{ position: 'absolute', top: 0, [side]: 0 }}
    >
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={board} stopOpacity={left ? 1 : 0} />
          <Stop offset="1" stopColor={board} stopOpacity={left ? 0 : 1} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={EDGE_FADE} height={SEASON_STRIP_HEIGHT} fill={`url(#${id})`} />
    </Svg>
  )
}

/** react-native-web forwards onKeyDown to the DOM; the native typings don't list it. */
type WebKeyEvent = { key: string; preventDefault: () => void }

export interface SeasonSliderProps {
  sport: Sport | string
  scheme: Scheme
  phases: readonly SeasonPhase[]
  /** The athlete's own plan week: the dot under its tick. */
  currentWeek: number
  /** The plan week under the caret. */
  week: number
  /** `step` is a keyboard or assistive step: what follows it shouldn't animate either. */
  onWeek: (week: number, via: 'gesture' | 'step') => void
  /** The last change to `week` came from the keyboard or a screen reader: move with no motion. */
  instant?: boolean
  /** Spoken value for the caret's week: "Week 7, Sharpen, locked". */
  spokenValue: string
  testID: string
}

/**
 * The season as a tape under a fixed caret. Weeks sit 34pt apart whatever the
 * season's length; drag the tape sideways (or tap a week) and it scrolls
 * under the caret, a short trail wiping up behind, each week it lands on
 * tracing its Double Pass tally. A release eases out to the nearest week, with
 * no bounce. The small dot stays under the athlete's own week.
 *
 * Gesture: a sideways drag only. The strip claims the touch (capture phase)
 * once the finger has moved DRAG_SLOP sideways and more sideways than up or
 * down; before that the touch belongs to the tap target inside it, which
 * gives way to the screen's scroll, so a vertical swipe that starts on the
 * strip still scrolls. A tap goes to the week under the finger.
 *
 * One stop for the keyboard and the screen reader: adjustable (swipe up or
 * down steps a week; arrows, Home and End on the web), the drawing hidden.
 * Keyboard and assistive steps, opening the screen, and Reduce Motion move
 * with no motion. Every motion is under 300ms, and nothing runs at rest.
 */
export function SeasonSlider({
  sport,
  scheme,
  phases,
  currentWeek,
  week,
  onWeek,
  instant = false,
  spokenValue,
  testID,
}: SeasonSliderProps) {
  const [width, setWidth] = useState(370)
  const ink = rulerInks(sport, scheme)
  const reduced = useReducedMotion()
  // Unknown (native, first tick) counts as reduced: never start moving before we know.
  const still = reduced !== false
  const geo = rulerGeometry(phases, width)
  const weekPhase = phases.find((p) => week >= p.from && week <= p.to)
  const weekLocked = weekPhase?.locked ?? false
  // The landed week's tally carries its phase ink even in a locked phase: the one spark there.
  const tallyInk = weekPhase ? ink.phase(weekPhase.phase) : ink.words
  // The caret: the phase ink when unlocked, the words when locked.
  const caretInk = weekLocked ? ink.words : tallyInk

  // Where the tape is, in weeks (fractional while it moves), and half the ruler's width.
  const pos = useSharedValue(week)
  const half = useSharedValue(width / 2)
  const tapeX0 = geo.tapeX(0)
  const tapeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: half.get() - (tapeX0 + pos.get() * WEEK_PITCH) }],
  }))
  // The drag trail, in weeks: from its tail to the caret, the tail catching up in 270ms.
  const trailHead = useSharedValue(week)
  const trailTail = useSharedValue(week)
  const trailTaperValue = useSharedValue(1)

  // Double Pass: a new week traces its tally, unless the change was a keyboard or reader step.
  const [pass, setPass] = useState({ week, animate: false })
  if (pass.week !== week) setPass({ week, animate: !instant && !still })

  const containerRef = useRef<React.ComponentRef<typeof RNView>>(null)
  /** The week the ruler last chose or was given; changed only by events and effects. */
  const selected = useRef(week)
  /** The week the tape last headed for, so a snap isn't started twice. */
  const target = useRef(week)
  // The responder is built once; it reads the latest values through this ref.
  const live = useRef({ geo, onWeek, still, startPos: week, dragging: false, suppressTapUntil: 0 })
  live.current.geo = geo
  live.current.onWeek = onWeek
  live.current.still = still

  const clearTrail = (at: number) => {
    cancelAnimation(trailTail)
    trailHead.set(at)
    trailTail.set(at)
  }

  const snapTo = (to: number, animate: boolean) => {
    target.current = to
    pos.set(
      animate && !live.current.still
        ? withTiming(to, { duration: SNAP_MS, easing: Easing.bezier(...SNAP_BEZIER) })
        : to
    )
  }

  /** Moves the chosen week, with one tick when it changes. */
  const select = (next: number, via: 'gesture' | 'step' = 'gesture') => {
    const clamped = live.current.geo.clampWeek(next)
    if (clamped !== selected.current) {
      selected.current = clamped
      tick()
      live.current.onWeek(clamped, via)
    }
    return clamped
  }

  // A week chosen from outside ("Back to this week", the card's swipe, the
  // scorebug) moves the tape: a snap, or no motion after a keyboard or reader
  // step. Opening the screen starts on the week: target already matches.
  useEffect(() => {
    selected.current = week
    if (live.current.dragging || target.current === week) return
    if (instant) clearTrail(week)
    snapTo(week, !instant)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week])

  const responder = useMemo(
    () =>
      PanResponder.create({
        // Taps belong to the Pressable inside; the strip takes only sideways drags.
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponderCapture: (_, g) =>
          Math.abs(g.dx) > DRAG_SLOP && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: () => {
          const now = pos.get()
          pos.set(now) // stops a snap still running
          live.current.startPos = now
          live.current.dragging = true
          trailTaperValue.set(1)
          trailHead.set(now)
          trailTail.set(now)
        },
        onPanResponderMove: (_, g) => {
          const { geo: gm, startPos } = live.current
          // The tape follows the finger 1:1: dragging left brings later weeks under the caret.
          const p = Math.max(gm.firstWeek, Math.min(gm.lastWeek, startPos - g.dx / WEEK_PITCH))
          pos.set(p)
          trailHead.set(p)
          trailTaperValue.set(trailTaper(g.vx))
          // The tail wipes up behind: gone 270ms after the finger stops.
          trailTail.set(live.current.still ? p : withTiming(p, { duration: TRAIL_MS }))
          select(Math.round(p))
        },
        // Once the drag is the strip's, the scroll can't take it back.
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_, g) => endDrag(g.vx),
        onPanResponderTerminate: () => endDrag(0),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  function endDrag(vx: number) {
    live.current.dragging = false
    // A mouse drag ends with a click on what is under it: that click is not a tap.
    live.current.suppressTapUntil = Date.now() + TAP_SUPPRESS_MS
    const { geo: g, still: s } = live.current
    // A flick carries on a little at its speed (vx is points per ms).
    const projected = pos.get() - (vx * MOMENTUM_MS) / WEEK_PITCH
    const to = select(g.clampWeek(Math.round(projected)))
    const head = trailHead.get()
    trailTail.set(s ? head : withTiming(head, { duration: TRAIL_MS }))
    snapTo(to, true)
  }

  const onTap = (e: GestureResponderEvent) => {
    if (live.current.dragging || Date.now() < live.current.suppressTapUntil) return
    const x = pressX(e, containerRef.current as unknown as Element | null)
    if (!Number.isFinite(x)) return
    const to = select(live.current.geo.weekAtTap(x, selected.current))
    snapTo(to, true)
  }

  // Keyboard and assistive steps: no motion.
  const step = (to: number) => {
    const w = select(to, 'step')
    // A keyboard step clears any trail at once.
    clearTrail(w)
    snapTo(w, false)
  }

  const onAccessibilityAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'increment') step(selected.current + 1)
    else if (e.nativeEvent.actionName === 'decrement') step(selected.current - 1)
  }

  const onKeyDown = (e: WebKeyEvent) => {
    const { geo: g } = live.current
    const w = selected.current
    const to =
      e.key === 'ArrowRight' || e.key === 'ArrowUp'
        ? w + 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowDown'
          ? w - 1
          : e.key === 'Home'
            ? g.firstWeek
            : e.key === 'End'
              ? g.lastWeek
              : null
    if (to === null) return
    e.preventDefault()
    step(to)
  }

  // A new width places the tape at once: no motion on open or on a resize.
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width)
    if (w > 0 && w !== width) {
      half.set(w / 2)
      setWidth(w)
    }
  }

  // The browser keeps vertical panning; the strip handles sideways drags.
  const webOnly =
    Platform.OS === 'web'
      ? ({
          cursor: 'pointer',
          touchAction: 'pan-y',
          userSelect: 'none',
        } as ViewStyle)
      : null

  return (
    <RNView
      ref={containerRef}
      testID={testID}
      onLayout={onLayout}
      accessible
      focusable
      accessibilityRole="adjustable"
      accessibilityLabel="Season"
      accessibilityHint="Steps through the weeks."
      accessibilityValue={{
        min: geo.firstWeek,
        max: geo.lastWeek,
        now: week,
        text: spokenValue,
      }}
      // react-native-web reads only the aria-* spellings.
      aria-valuemin={geo.firstWeek}
      aria-valuemax={geo.lastWeek}
      aria-valuenow={week}
      aria-valuetext={spokenValue}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={onAccessibilityAction}
      {...({ onKeyDown } as object)}
      {...responder.panHandlers}
      style={[
        {
          width: '100%',
          height: SEASON_STRIP_HEIGHT,
          borderRadius: RADIUS_ROLES.container,
          overflow: 'hidden',
          backgroundColor: ink.board,
        },
        webOnly,
      ]}
    >
      {/* Not a second tab stop: the strip itself is the one focusable control. */}
      <Pressable
        testID={`${testID}-tap`}
        onPress={onTap}
        accessible={false}
        focusable={false}
        tabIndex={-1}
        importantForAccessibility="no"
        style={{ flex: 1 }}
      >
        <RNView style={{ flex: 1 }} pointerEvents="none" aria-hidden>
          <Animated.View
            testID={`${testID}-tape`}
            style={[
              {
                position: 'absolute',
                left: 0,
                top: 0,
                width: geo.tapeWidth,
                height: SEASON_STRIP_HEIGHT,
              },
              tapeStyle,
            ]}
          >
            <TapeArt
              scheme={scheme}
              ink={ink}
              geo={geo}
              phases={phases}
              currentWeek={currentWeek}
              week={week}
              layer="marks"
            />
            {phases.map((phase, index) => {
              const { xL, xR } = phaseSpan(geo, phase, index, phases.length)
              return (
                <TrailSegment
                  key={phase.phase}
                  xL={xL}
                  xR={xR}
                  color={phase.locked ? ink.words : ink.phase(phase.phase)}
                  opacity={phase.locked ? LOCKED_TRAIL : scheme === 'chalkboard' ? 0.9 : 0.55}
                  scheme={scheme}
                  head={trailHead}
                  tail={trailTail}
                  taper={trailTaperValue}
                  tapeX0={tapeX0}
                  testID={`${testID}-trail-${phase.word.toLowerCase()}`}
                />
              )
            })}
            <DoublePass
              key={pass.week}
              x={geo.tapeX(pass.week)}
              color={tallyInk}
              scheme={scheme}
              animate={pass.animate}
              testID={`${testID}-tally`}
            />
            {/* The athlete's own week: a small solid dot under its tick, in its phase ink. */}
            <RNView
              testID={`${testID}-here`}
              style={{
                position: 'absolute',
                left: geo.tapeX(currentWeek) - HERE_R,
                top: RAIL_Y + 4,
                width: HERE_R * 2,
                height: HERE_R * 2,
                borderRadius: HERE_R,
                backgroundColor: ink.phase(
                  phases.find((p) => currentWeek >= p.from && currentWeek <= p.to)?.phase ?? 'SPP'
                ),
              }}
            />
          </Animated.View>
          <EdgeFade side="left" board={ink.board} id={`${testID}-fade-left`} />
          <EdgeFade side="right" board={ink.board} id={`${testID}-fade-right`} />
          {/* The words ride the same tape above the fade, so they stay readable to the edge. */}
          <Animated.View
            testID={`${testID}-tape-words`}
            style={[
              {
                position: 'absolute',
                left: 0,
                top: 0,
                width: geo.tapeWidth,
                height: SEASON_STRIP_HEIGHT,
              },
              tapeStyle,
            ]}
          >
            <TapeArt
              scheme={scheme}
              ink={ink}
              geo={geo}
              phases={phases}
              currentWeek={currentWeek}
              week={week}
              layer="words"
            />
          </Animated.View>
          {/* The caret: fixed over the middle, the playhead the tape runs under. */}
          <RNView
            testID={`${testID}-thumb`}
            style={{ position: 'absolute', left: width / 2 - CARET, top: LABEL_Y + 8 }}
          >
            <Svg width={CARET * 2} height={CARET}>
              <Path
                d={`M${CARET / 2} 0L${CARET * 1.5} 0L${CARET} ${CARET * 0.65}Z`}
                fill={caretInk}
                fillOpacity={weekLocked ? LOCKED_CARET : 0.95}
              />
            </Svg>
          </RNView>
        </RNView>
      </Pressable>
    </RNView>
  )
}
