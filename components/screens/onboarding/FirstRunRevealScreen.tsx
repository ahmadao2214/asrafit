import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  AppState,
  Image,
  PanResponder,
  Platform,
  ScrollView,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Circle, Path } from 'react-native-svg'
import { useFocusEffect } from 'expo-router'
import { ChevronLeft, ChevronRight, RotateCcw } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { formatSeasonDate, intakeRings, type YearsChoice } from '../../../lib/firstRun'
import {
  buildPhaseSpecs,
  buildRunwaySummary,
  buildWeek1Sessions,
  CATEGORY_LABELS,
  DAY_CUES,
  DEFAULT_CATEGORY,
  EVERY_DAY_CUE,
  levelRung,
  type CategoryId,
  type PayoffSlug,
  type PhaseSpec,
  type RunwaySummary,
  type Week1Session,
  type WeekTemplate,
} from '../../../lib/firstRunPayoff'
import {
  EQUIPMENT_CHOICES,
  FIRST_RUN_TOTAL_STEPS,
  type EquipmentAnswer,
} from '../../../lib/firstRunScreens'
import { STAGE_ASPECT, STAGE_GUTTER, STAGE_MAX_WIDTH } from '../../../lib/firstRunStage'
import { daysSummary, WEEK_ORDER } from '../../../lib/firstRunStory'
import { boardSpecFor } from '../../../lib/sportBoards'
import { tripTarget } from '../../../lib/sportBoards/trip'
import { phaseMarker, resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import { TripBoard } from '../../board/TripBoard'
import { ExerciseDemoFigure } from '../../exercise-figure/ExerciseDemoFigure'
import { GEAR_LABELS } from '../../TrainingEquipment'
import {
  ActionButton,
  Body,
  Caption,
  Display,
  Divider,
  MUTED_OPACITY,
  SectionTitle,
  Supporting,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  useFontScale,
  useSystemRoles,
} from '../../system'
import { ChoicePressable } from './FirstRunChoice'
import { posterFor } from './firstRunPosters'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'
import { ClearFirstRunStage } from './FirstRunStage'

export interface FirstRunRevealScreenProps {
  sport: Sport | string
  scheme: Scheme
  scorebug?: FirstRunScorebugSummary
  /** Local ISO date of the first game, or null for no set season. */
  seasonStart: string | null
  /** Selected training days (0 = Sun … 6 = Sat). */
  trainingDays: readonly number[]
  equipment: EquipmentAnswer
  years?: YearsChoice
  /** The sport's training category. */
  categoryId?: CategoryId
  /** The plan's real first week, once loaded. The list stands on its own without it. */
  templates?: readonly WeekTemplate[] | null
  now?: Date
  /** The Save sheet is over the page, so the figure rests. */
  saveSheetOpen?: boolean
  onSavePlan: () => void
  onEditSport: () => void
  onEditSeason: () => void
  onEditDays: () => void
  onEditEquipment: () => void
  onBack?: () => void
  testID?: string
}

/** "Dumbbells, Bands", or the choice's own name. */
export function equipmentSummary({ preset, gear }: EquipmentAnswer): string {
  if (preset === 'home' && gear.length > 0) {
    return gear.map((item) => GEAR_LABELS[item as keyof typeof GEAR_LABELS] ?? item).join(', ')
  }
  return EQUIPMENT_CHOICES.find((choice) => choice.value === preset)?.label ?? ''
}

/** The count and the ticks run with the play: the same beat, then the same run. */
const PLAY_DELAY_MS = 260
const PLAY_RUN_MS = 1900
/** After the play, the stage shows each phase once and comes back to the first. */
const TOUR = [0, 1, 2, 0] as const
const TOUR_START_MS = 900
const TOUR_STEP_MS = 2800

const SWAP_MS = 220
const SWAP_SHIFT = 14
const OUT = Easing.out(Easing.quad)
/** A sideways drag is a swipe past this; anything steeper is left to the page. */
const SWIPE_START = 10
const SWIPE_DONE = 44

const TICKS_HEIGHT = 24
const CARD_RADIUS = 18
/** Larger text takes the count to two lines, and frees the stage from the top. */
const LARGE_TEXT = 1.3
const MIN_STICKY_HEIGHT = 560

const clamp = (low: number, value: number, high: number) =>
  Math.round(Math.min(high, Math.max(low, value)))

// ─── The court's bar ────────────────────────────────────────────────────────

/** "MON · WED · FRI". A chosen workout leaves its own day lit. */
function DayCue({
  trainingDays,
  activeDay,
  testID,
}: {
  trainingDays: readonly number[]
  activeDay: number | null
  testID: string
}) {
  const days = WEEK_ORDER.filter((day) => trainingDays.includes(day))
  const label = { fontSize: 16, lineHeight: 20, letterSpacing: 0.8 } as const
  return (
    <XStack
      testID={testID}
      flex={1}
      flexWrap="wrap"
      items="center"
      justify="center"
      accessible
      accessibilityLabel={`Training days: ${daysSummary(trainingDays).list.replaceAll(' / ', ', ')}`}
    >
      {days.length === 7 ? (
        <Display {...label} color="marker" accessibilityRole="text">
          {EVERY_DAY_CUE}
        </Display>
      ) : (
        days.map((day, i) => (
          <XStack key={day} items="center">
            {i > 0 ? (
              <Display {...label} opacity={MUTED_OPACITY} accessibilityRole="text">
                {' · '}
              </Display>
            ) : null}
            <Display
              {...label}
              testID={`${testID}-${day}`}
              color="marker"
              opacity={activeDay === null || activeDay === day ? 1 : 0.5}
              accessibilityRole="text"
            >
              {DAY_CUES[day]}
            </Display>
          </XStack>
        ))
      )}
    </XStack>
  )
}

// ─── The count ──────────────────────────────────────────────────────────────

/** Climbs to the total along with the play. Only this redraws on each frame. */
function RollingCount({ total, playKey }: { total: number; playKey: number }) {
  const reduced = useReducedMotion()
  const [value, setValue] = useState(() => (playKey > 0 && reduced !== true ? 0 : total))
  useEffect(() => {
    if (playKey > 0 && reduced === null) return
    if (playKey === 0 || reduced) {
      setValue(total)
      return
    }
    setValue(0)
    let frame = 0
    const start = Date.now() + PLAY_DELAY_MS
    const tick = () => {
      const t = Math.min(1, Math.max(0, (Date.now() - start) / PLAY_RUN_MS))
      setValue(Math.floor(total * (1 - (1 - t) ** 3) + 0.001))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [total, playKey, reduced])
  const type = { fontSize: 40, lineHeight: 42, fontWeight: '800', numeric: true } as const
  return (
    <View>
      {/* Holds the finished number's room, so the line never shifts as it climbs. */}
      <Display {...type} opacity={0} accessibilityRole="text" aria-hidden>
        {String(total)}
      </Display>
      <Display
        {...type}
        position="absolute"
        t={0}
        r={0}
        numberOfLines={1}
        accessibilityRole="text"
        testID="first-run-reveal-count-value"
      >
        {String(value)}
      </Display>
    </View>
  )
}

function Countdown({
  summary,
  playKey,
  large,
  testID,
}: {
  summary: RunwaySummary
  playKey: number
  large: boolean
  testID: string
}) {
  const spoken = `${summary.sessionCount} ${summary.countLead}, ${summary.countTail}`
    .replace(' · ', ', ')
    .replace(/ wks$/, ' weeks')
  const line = { fontSize: 18, lineHeight: 24, fontWeight: '600', numeric: true } as const
  return (
    <XStack
      testID={testID}
      accessible
      accessibilityLabel={spoken}
      flexWrap="wrap"
      items="center"
      justify="center"
      columnGap={6}
    >
      <RollingCount total={summary.sessionCount} playKey={playKey} />
      <Display {...line} accessibilityRole="text">
        {summary.countLead}
      </Display>
      <Display
        {...line}
        accessibilityRole="text"
        opacity={MUTED_OPACITY}
        width={large ? '100%' : undefined}
        text="center"
      >
        {large ? summary.countTail : `· ${summary.countTail}`}
      </Display>
    </XStack>
  )
}

/** The level as three rising steps. */
function Rungs({ level }: { level: 1 | 2 | 3 }) {
  const roles = useSystemRoles()
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}
    >
      {[1, 2, 3].map((rung) => (
        <View
          key={rung}
          style={{
            width: 5,
            height: 1 + rung * 4,
            borderRadius: 1,
            borderWidth: rung <= level ? 0 : 1,
            borderColor: String(hexWithAlpha(roles.words, 0.4)),
            backgroundColor: rung <= level ? String(roles.marker) : 'transparent',
          }}
        />
      ))}
    </View>
  )
}

// ─── The three phases ───────────────────────────────────────────────────────

/** One rising tick a session. `from` is how many come before this phase. */
function tickPaths(width: number, ticks: number, from: number, total: number) {
  const inner = width - 10
  const pitch = inner / Math.max(1, ticks)
  const stroke = Math.max(1, Math.min(5, pitch - 1))
  const at = (n: number) => {
    const x = 5 + pitch * (n + 0.5)
    const height = TICKS_HEIGHT * (0.22 + (0.78 * (from + n + 1)) / Math.max(1, total))
    return `M${x.toFixed(1)} ${TICKS_HEIGHT}V${(TICKS_HEIGHT - height).toFixed(1)}`
  }
  return { stroke, all: Array.from({ length: ticks }, (_, n) => at(n)).join(''), at }
}

function PhaseTicks({
  index,
  ticks,
  total,
  width,
  color,
  progress,
  now,
  testID,
}: {
  index: number
  ticks: number
  total: number
  width: number
  color: string
  /** The play, 0 to 1 over all three phases. */
  progress: SharedValue<number>
  /** The chosen workout's place in this phase. */
  now: number | null
  testID: string
}) {
  const roles = useSystemRoles()
  const { all, stroke, at } = useMemo(
    () => tickPaths(width, ticks, index * ticks, total),
    [width, ticks, index, total]
  )
  const lit = useAnimatedStyle(() => ({
    width: width * Math.min(1, Math.max(0, progress.value * 3 - index)),
  }))
  const draw = (d: string, ink: string, id?: string) => (
    <Svg width={width} height={TICKS_HEIGHT}>
      <Path testID={id} d={d} stroke={ink} strokeWidth={stroke} fill="none" />
    </Svg>
  )
  const layer = { position: 'absolute', left: 0, top: 0 } as const
  return (
    <View style={{ width, height: TICKS_HEIGHT }}>
      {draw(all, String(hexWithAlpha(roles.words, 0.18)))}
      <Animated.View style={[layer, { height: TICKS_HEIGHT, overflow: 'hidden' }, lit]}>
        {draw(all, color)}
      </Animated.View>
      {now === null ? null : (
        <View style={layer}>{draw(at(now), String(roles.words), `${testID}-tick-now`)}</View>
      )}
    </View>
  )
}

function PhaseButton({
  spec,
  index,
  total,
  width,
  color,
  progress,
  active,
  now,
  onPress,
  testID,
}: {
  spec: PhaseSpec
  index: number
  total: number
  width: number
  color: string
  progress: SharedValue<number>
  active: boolean
  now: number | null
  onPress: () => void
  testID: string
}) {
  return (
    <ChoicePressable
      testID={`${testID}-phase-${index}`}
      accessibilityRole="button"
      accessibilityLabel={`${spec.name}, ${spec.weeks.replace(/^Wk/, 'week').replace('–', ' to ')}, ${spec.ticks} ${spec.ticks === 1 ? 'session' : 'sessions'}`}
      accessibilityState={{ selected: active }}
      aria-pressed={active}
      onPress={onPress}
      style={{ width, minHeight: 44 }}
    >
      <View pointerEvents="none">
        <PhaseTicks
          index={index}
          ticks={spec.ticks}
          total={total}
          width={width}
          color={color}
          progress={progress}
          now={now}
          testID={testID}
        />
        <View
          style={{
            height: 8,
            marginTop: 3,
            borderColor: color,
            borderTopWidth: 3,
            borderLeftWidth: 2,
            borderRightWidth: index === 2 ? 2 : 0,
          }}
        />
        <Display
          fontSize={18}
          lineHeight={22}
          text="center"
          accessibilityRole="text"
          opacity={active ? 1 : MUTED_OPACITY}
        >
          {spec.name}
        </Display>
        <Caption numeric text="center">
          {spec.weeks}
        </Caption>
        <View
          testID={`${testID}-phase-${index}-underline`}
          style={{
            height: 3,
            marginTop: 3,
            marginHorizontal: 14,
            borderRadius: 2,
            backgroundColor: color,
            opacity: active ? 1 : 0,
          }}
        />
      </View>
    </ChoicePressable>
  )
}

// ─── The stage ──────────────────────────────────────────────────────────────

/** What the stage is showing: a phase's move, or a workout's. */
interface Showing {
  key: string
  source: string
  slug: PayoffSlug
  exerciseName: string
  color: string
}

/**
 * The one live figure. A sideways swipe steps it, and an up or down drag is
 * left to the page. A new exercise slides in from the side it came from.
 */
function StageFigure({
  showing,
  direction,
  sport,
  scheme,
  width,
  height,
  paused,
  onStep,
  onTouch,
}: {
  showing: Showing
  direction: 1 | -1
  sport: Sport | string
  scheme: Scheme
  width: number
  height: number
  paused: boolean
  onStep: (by: 1 | -1) => void
  onTouch: () => void
}) {
  const reduced = useReducedMotion()
  const moves = reduced === false
  const shift = useSharedValue(0)
  const shown = useSharedValue(1)
  const last = useRef(showing.key)
  useEffect(() => {
    if (last.current === showing.key) return
    last.current = showing.key
    cancelAnimation(shift)
    if (!moves) {
      shift.value = 0
      shown.value = 1
      return
    }
    shift.value = direction * SWAP_SHIFT
    shown.value = 0
    shift.value = withTiming(0, { duration: SWAP_MS, easing: OUT })
    shown.value = withTiming(1, { duration: SWAP_MS, easing: OUT })
  }, [showing.key, direction, moves, shift, shown])

  const latest = useRef({ onStep, onTouch, moves })
  latest.current = { onStep, onTouch, moves }
  const pan = useMemo(() => {
    const settle = () => {
      shift.set(latest.current.moves ? withTiming(0, { duration: SWAP_MS, easing: OUT }) : 0)
    }
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_event, { dx, dy }) =>
        Math.abs(dx) > SWIPE_START && Math.abs(dx) > Math.abs(dy) * 1.2,
      onPanResponderGrant: () => latest.current.onTouch(),
      onPanResponderMove: (_event, { dx }) => {
        if (latest.current.moves) shift.set(dx * 0.6)
      },
      onPanResponderRelease: (_event, { dx, vx }) => {
        settle()
        if (Math.abs(dx) > SWIPE_DONE || Math.abs(vx) > 0.5) latest.current.onStep(dx < 0 ? 1 : -1)
      },
      onPanResponderTerminate: settle,
      onPanResponderTerminationRequest: () => false,
    })
  }, [shift])
  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: shift.value }],
  }))
  return (
    <View
      {...pan.panHandlers}
      testID="first-run-reveal-stage-figure"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        { height, overflow: 'hidden', alignItems: 'center' },
        Platform.OS === 'web'
          ? ({ touchAction: 'pan-y', userSelect: 'none', cursor: 'grab' } as unknown as ViewStyle)
          : null,
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[{ width, height, alignItems: 'center', justifyContent: 'flex-end' }, style]}
      >
        <ExerciseDemoFigure
          slug={showing.slug}
          sport={sport}
          scheme={scheme}
          width={width}
          maxHeight={height}
          paused={paused}
          hideCanvasFromAccessibility
          fallback={
            <Image
              source={posterFor(showing.slug, scheme)}
              style={{ width, height }}
              resizeMode="contain"
              accessible={false}
              aria-hidden
            />
          }
        />
      </Animated.View>
    </View>
  )
}

function Stepper({
  side,
  label,
  disabled,
  onPress,
  testID,
}: {
  side: 'prev' | 'next'
  label: string
  disabled: boolean
  onPress: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  const Icon = side === 'prev' ? ChevronLeft : ChevronRight
  return (
    <ChoicePressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon size={22} color={roles.words} opacity={disabled ? 0.3 : MUTED_OPACITY} />
    </ChoicePressable>
  )
}

/** The outlined pill that sends the stage back to the phases, and each answer to its question. */
function Pill({ children }: { children: React.ReactNode }) {
  const roles = useSystemRoles()
  return (
    <XStack
      pointerEvents="none"
      items="center"
      px="$3"
      py="$1.5"
      rounded={999}
      borderWidth={1}
      borderColor={hexWithAlpha(roles.words, 0.4)}
    >
      {children}
    </XStack>
  )
}

// ─── Week 1 ─────────────────────────────────────────────────────────────────

function WorkoutRow({
  session,
  scheme,
  active,
  onPress,
  testID,
}: {
  session: Week1Session
  scheme: Scheme
  active: boolean
  onPress: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  const { name, whenWord, isSoon, dateLabel, exerciseName, minutes } = session
  const soon = isSoon ? `${whenWord} · ` : ''
  return (
    <ChoicePressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${name}. ${isSoon ? `${whenWord}, ` : ''}${dateLabel}. ${exerciseName}. ${minutes} minutes`}
      accessibilityState={{ selected: active }}
      aria-pressed={active}
      onPress={onPress}
      style={{
        minHeight: 60,
        justifyContent: 'center',
        backgroundColor: active ? String(hexWithAlpha(roles.marker, 0.13)) : 'transparent',
      }}
    >
      <XStack pointerEvents="none" items="center" gap="$3" p="$2" pr="$3">
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: String(active ? roles.marker : hexWithAlpha(roles.words, 0.18)),
            overflow: 'hidden',
          }}
        >
          <Image
            source={posterFor(session.slug, scheme)}
            style={{ width: '100%', height: '100%' }}
            resizeMode="contain"
            accessible={false}
            aria-hidden
          />
        </View>
        <YStack flex={1}>
          <XStack items="baseline" justify="space-between" gap="$2">
            <Body flex={1} fontWeight="600" testID={`${testID}-name`}>
              {name}
            </Body>
            <Supporting numeric opacity={1} testID={`${testID}-minutes`}>
              {`${minutes} min`}
            </Supporting>
          </XStack>
          <Supporting numeric testID={`${testID}-when`}>
            {`${soon}${dateLabel} · ${exerciseName}`}
          </Supporting>
        </YStack>
      </XStack>
    </ChoicePressable>
  )
}

/** One answer. It opens its question and comes straight back. */
function EditPill({
  label,
  value,
  onPress,
  testID,
}: {
  label: string
  value: string
  onPress: () => void
  testID: string
}) {
  return (
    <ChoicePressable
      testID={testID}
      role="button"
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}. Edit`}
      onPress={onPress}
      style={{ minWidth: 44, minHeight: 44, maxWidth: '100%', justifyContent: 'center' }}
    >
      <Pill>
        <Supporting numeric opacity={1} shrink={1} fontWeight="500" testID={`${testID}-value`}>
          {value}
        </Supporting>
      </Pill>
    </ChoicePressable>
  )
}

// ─── The screen ─────────────────────────────────────────────────────────────

type Selection = { mode: 'phase' | 'week'; index: number }
const OPENING: Selection = { mode: 'phase', index: 0 }

function FirstRunReveal({
  sport,
  scheme,
  scorebug,
  seasonStart,
  trainingDays,
  equipment,
  years,
  categoryId = DEFAULT_CATEGORY,
  templates,
  now,
  saveSheetOpen = false,
  onSavePlan,
  onEditSport,
  onEditSeason,
  onEditDays,
  onEditEquipment,
  onBack,
  testID = 'first-run-reveal',
}: FirstRunRevealScreenProps) {
  const slug = resolveSportSlug(sport)
  const { name, firstEvent } = boardSpecFor(slug)
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const reduced = useReducedMotion()
  const window = useWindowDimensions()
  const fontScale = useFontScale()
  const large = fontScale >= LARGE_TEXT
  const canStick = !large && window.height >= MIN_STICKY_HEIGHT
  const [mountedAt] = useState(() => new Date())
  const today = now ?? mountedAt

  // ── The plan ──
  const summary = buildRunwaySummary({ sport: slug, seasonStart, trainingDays, years, now: today })
  const { skillLevel, sessionCount, weeksPerPhase } = summary
  const moves = { categoryId, equipmentPreset: equipment.preset, gear: equipment.gear, skillLevel }
  const phases = buildPhaseSpecs({ ...moves, weeksPerPhase, sessionCount })
  const sessions = buildWeek1Sessions({ ...moves, trainingDays, templates, now: today })
  const phaseColors = phases.map((phase) => phaseMarker(slug, scheme, phase.name).hex)
  const trip = useMemo(
    () => tripTarget(slug, { step: FIRST_RUN_TOTAL_STEPS, seasonStart, years }),
    [slug, seasonStart, years]
  )

  // ── What is chosen ──
  const [picked, setPicked] = useState<Selection>(OPENING)
  const [direction, setDirection] = useState<1 | -1>(1)
  /** The court picks out the phase only once the tour or the athlete has. */
  const [lit, setLit] = useState(false)
  const lastPhase = useRef(0)
  // Fewer days can leave a workout that is no longer there.
  const selection = picked.mode === 'week' && !sessions[picked.index] ? OPENING : picked
  const session = selection.mode === 'week' ? sessions[selection.index] : null
  const phase = selection.mode === 'phase' ? selection.index : null

  const showing: Showing = session
    ? {
        key: `week-${session.slotIndex}-${session.slug}`,
        source: `${session.dateLabel} · ${session.name}`,
        slug: session.slug,
        exerciseName: session.exerciseName,
        color: String(roles.marker),
      }
    : {
        key: `phase-${phase}-${phases[phase ?? 0].slug}`,
        source: `${phases[phase ?? 0].name} · ${phases[phase ?? 0].weeks}`,
        slug: phases[phase ?? 0].slug,
        exerciseName: phases[phase ?? 0].exerciseName,
        color: phaseColors[phase ?? 0],
      }

  // ── The play, then one tour of the phases ──
  const plays = useRef(1)
  const [playKey, setPlayKey] = useState(1)
  const [played, setPlayed] = useState(false)
  const [tour, setTour] = useState<number | null>(null)
  const canTour = useRef(true)

  const play = useCallback(() => {
    setPicked(OPENING)
    setLit(false)
    setTour(null)
    setPlayed(false)
    lastPhase.current = 0
    plays.current += 1
    setPlayKey(plays.current)
  }, [])
  const stopTour = useCallback(() => {
    canTour.current = false
    setTour(null)
  }, [])
  /** The athlete's own tap: the play finishes at once and the tour is off. */
  const takeOver = () => {
    stopTour()
    if (!played) {
      setPlayed(true)
      setPlayKey(0)
    }
  }
  const onFinaleComplete = () => {
    setPlayed(true)
    if (canTour.current && reduced === false) {
      canTour.current = false
      setTour(0)
    }
  }
  useEffect(() => {
    if (tour === null) return
    // Reduce Motion came on during the tour: rest where it would have ended.
    if (reduced) {
      setTour(null)
      setLit(false)
      setPicked(OPENING)
      return
    }
    const timer = setTimeout(
      () => {
        if (tour === TOUR.length) {
          setTour(null)
          setLit(false)
          return
        }
        setDirection(1)
        setPicked({ mode: 'phase', index: TOUR[tour] })
        setLit(true)
        setTour(tour + 1)
      },
      tour === 0 ? TOUR_START_MS : TOUR_STEP_MS
    )
    return () => clearTimeout(timer)
  }, [tour, reduced])
  useEffect(() => {
    if (saveSheetOpen) stopTour()
  }, [saveSheetOpen, stopTour])

  // Coming back from an edit with a different plan plays it again.
  const planKey = [slug, seasonStart, trainingDays.join('.'), years].join('|')
  const playedPlan = useRef(planKey)
  useFocusEffect(
    useCallback(() => {
      if (playedPlan.current === planKey) return
      playedPlan.current = planKey
      play()
    }, [planKey, play])
  )

  const progress = useSharedValue(reduced === true ? 1 : 0)
  useEffect(() => {
    if (playKey > 0 && reduced === null) return
    if (playKey === 0 || reduced) {
      progress.value = 1
      return
    }
    progress.value = 0
    progress.value = withDelay(
      PLAY_DELAY_MS,
      withTiming(1, { duration: PLAY_RUN_MS, easing: Easing.out(Easing.cubic) })
    )
  }, [playKey, reduced, progress])

  const [backgrounded, setBackgrounded] = useState(false)
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setBackgrounded(state !== 'active')
    )
    return () => subscription.remove()
  }, [])

  // ── Scrolling ──
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const scrollY = useRef(0)
  const [stageTop, setStageTop] = useState<number | null>(null)
  const [stuck, setStuck] = useState(false)
  const onScroll = (y: number) => {
    scrollY.current = y
    const next = canStick && stageTop !== null && stageTop > 0 && y >= stageTop
    if (next === stuck) return
    setStuck(next)
    if (next) stopTour()
  }

  // ── Choosing ──
  const [spoken, setSpoken] = useState('')
  const choose = (next: Selection, by: 1 | -1) => {
    takeOver()
    setDirection(by)
    setLit(true)
    setPicked(next)
    if (next.mode === 'phase') lastPhase.current = next.index
    const spec = next.mode === 'phase' ? phases[next.index] : sessions[next.index]
    const words = `${spec.name}. ${spec.exerciseName}`
    if (Platform.OS === 'web') setSpoken(words)
    else AccessibilityInfo.announceForAccessibility(words)
  }
  const choosePhase = (index: number) =>
    choose({ mode: 'phase', index }, index < (phase ?? 0) ? -1 : 1)
  const chooseWorkout = (index: number) => {
    choose({ mode: 'week', index }, session && index < selection.index ? -1 : 1)
    // A pinned stage is already in view. One that isn't may be off the top.
    if (!canStick && stageTop !== null && scrollY.current > stageTop)
      scroll.current?.scrollTo({ y: stageTop, animated: reduced === false })
  }
  const count = selection.mode === 'week' ? sessions.length : phases.length
  const step = (by: 1 | -1) =>
    count > 1 && choose({ ...selection, index: (selection.index + by + count) % count }, by)
  const thing = selection.mode === 'week' ? 'workout' : 'phase'
  const leave = (then: () => void) => () => {
    takeOver()
    then()
  }

  // ── Sizes ──
  const column = Math.min(window.width, STAGE_MAX_WIDTH) - STAGE_GUTTER * 2
  const safeHeight = Math.max(480, window.height - insets.top - insets.bottom)
  const courtHeight = clamp(148, safeHeight * 0.21, 188)
  const figureHeight = clamp(134, safeHeight * 0.19, 168)
  const page = { width: '100%', maxW: STAGE_MAX_WIDTH, self: 'center', px: STAGE_GUTTER } as const
  const first = sessions[0]

  return (
    <YStack flex={1} bg={roles.boardSurface} pt={insets.top} testID={testID}>
      <ClearFirstRunStage />
      <ScrollView
        ref={scroll}
        testID="first-run-reveal-scroll"
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={canStick ? [1] : undefined}
        onScroll={(event) => onScroll(event.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
      >
        <View
          testID={`${testID}-hero`}
          onLayout={(event) => setStageTop(event.nativeEvent.layout.height)}
        >
          <YStack {...page} pt={4}>
            <XStack items="center" justify="space-between" gap="$2" minH={44}>
              {onBack ? (
                <TextAction label="Back" onPress={onBack} testID="first-run-back" />
              ) : (
                <View style={{ width: 44 }} />
              )}
              <DayCue
                trainingDays={trainingDays}
                activeDay={session?.day ?? null}
                testID={`${testID}-daycue`}
              />
              {reduced === false ? (
                <ChoicePressable
                  testID={`${testID}-replay`}
                  accessibilityRole="button"
                  accessibilityLabel="Replay"
                  onPress={() => {
                    stopTour()
                    play()
                  }}
                  style={{ minWidth: 44, minHeight: 44, justifyContent: 'center' }}
                >
                  <XStack pointerEvents="none" items="center" gap="$1.5">
                    <RotateCcw size={16} color={roles.words} />
                    <Supporting opacity={1} fontWeight="600">
                      Replay
                    </Supporting>
                  </XStack>
                </ChoicePressable>
              ) : (
                <View style={{ width: 44 }} />
              )}
            </XStack>

            <YStack items="center">
              <TripBoard
                sport={slug}
                scheme={scheme}
                trip={trip}
                dayMarks={trainingDays}
                rings={intakeRings(scorebug?.ageGroup, years)}
                highlightedLeg={lit ? phase : null}
                highlightedDay={session?.day ?? null}
                replayKey={playKey}
                onFinaleComplete={onFinaleComplete}
                width={Math.min(column, courtHeight * STAGE_ASPECT)}
                height={courtHeight}
              />
            </YStack>

            <YStack items="center" pt="$1">
              <Display
                testID={`${testID}-category`}
                fontSize={46}
                lineHeight={46}
                fontWeight="800"
                maxFontSizeMultiplier={1.18}
                text="center"
              >
                {CATEGORY_LABELS[categoryId]}
              </Display>
              <XStack items="center" justify="center" gap="$2">
                <Supporting testID={`${testID}-level`} text="center">
                  {`${skillLevel} · starting level`}
                </Supporting>
                <Rungs level={levelRung(skillLevel)} />
              </XStack>
              <Countdown
                summary={summary}
                playKey={playKey}
                large={large}
                testID={`${testID}-countdown`}
              />
            </YStack>

            <XStack pt="$2" pb="$1">
              {phases.map((spec, i) => (
                <PhaseButton
                  key={spec.name}
                  spec={spec}
                  index={i}
                  total={sessionCount}
                  width={column / 3}
                  color={phaseColors[i]}
                  progress={progress}
                  active={phase === i}
                  now={i === 0 && session ? session.slotIndex : null}
                  onPress={() => choosePhase(i)}
                  testID={testID}
                />
              ))}
            </XStack>
          </YStack>
        </View>

        {/* The sticky child gets its style from the ScrollView, so it carries none of its own. */}
        <View>
          <YStack
            testID={`${testID}-stage-pin`}
            bg={roles.boardSurface}
            borderBottomWidth={1}
            borderBottomColor={stuck ? hexWithAlpha(roles.words, 0.4) : 'transparent'}
          >
            <YStack {...page} py={8}>
              <YStack
                testID={`${testID}-stage`}
                bg={roles.instrumentBackground}
                borderWidth={1}
                borderColor={hexWithAlpha(roles.words, 0.18)}
                rounded={CARD_RADIUS}
                overflow="hidden"
              >
                <XStack items="center" justify="space-between" minH={44}>
                  <Stepper
                    side="prev"
                    label={`Previous ${thing}`}
                    disabled={count < 2}
                    onPress={() => step(-1)}
                    testID={`${testID}-stage-prev`}
                  />
                  <XStack
                    shrink={1}
                    items="center"
                    gap="$1.5"
                    px="$2.5"
                    py="$1"
                    rounded={12}
                    bg={hexWithAlpha(showing.color, 0.17)}
                  >
                    <Svg width={9} height={9} viewBox="0 0 9 9">
                      {session ? (
                        <Path
                          d="M1.5 1.5l6 6M7.5 1.5l-6 6"
                          stroke={showing.color}
                          strokeWidth={2}
                          strokeLinecap="round"
                        />
                      ) : (
                        <Circle cx={4.5} cy={4.5} r={3.5} fill={showing.color} />
                      )}
                    </Svg>
                    <Caption
                      testID={`${testID}-stage-source`}
                      numeric
                      opacity={1}
                      shrink={1}
                      fontWeight="600"
                      numberOfLines={1}
                    >
                      {showing.source}
                    </Caption>
                  </XStack>
                  <Stepper
                    side="next"
                    label={`Next ${thing}`}
                    disabled={count < 2}
                    onPress={() => step(1)}
                    testID={`${testID}-stage-next`}
                  />
                </XStack>

                <StageFigure
                  showing={showing}
                  direction={direction}
                  sport={slug}
                  scheme={scheme}
                  width={column - 2}
                  height={figureHeight}
                  paused={saveSheetOpen || backgrounded}
                  onStep={step}
                  onTouch={takeOver}
                />

                <XStack items="center" justify="space-between" gap="$2" minH={44} px="$3">
                  <Display
                    testID={`${testID}-stage-exercise`}
                    flex={1}
                    fontSize={22}
                    lineHeight={26}
                    accessibilityRole="text"
                  >
                    {showing.exerciseName}
                  </Display>
                  {session ? (
                    <ChoicePressable
                      testID={`${testID}-back-to-phases`}
                      accessibilityRole="button"
                      accessibilityLabel="Back to phases"
                      hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }}
                      onPress={() => choose({ mode: 'phase', index: lastPhase.current }, -1)}
                      style={{ minWidth: 44, minHeight: 32, justifyContent: 'center' }}
                    >
                      <Pill>
                        <Caption opacity={1} fontWeight="600">
                          Phases
                        </Caption>
                      </Pill>
                    </ChoicePressable>
                  ) : null}
                </XStack>
              </YStack>
            </YStack>
          </YStack>
        </View>

        <YStack {...page} pt="$1" pb="$4" gap="$3">
          <SectionTitle testID={`${testID}-week-title`}>
            {`Week 1 · Starts ${first.isSoon ? first.whenWord.toLowerCase() : first.dateLabel}`}
          </SectionTitle>
          <YStack
            testID={`${testID}-week`}
            bg={roles.instrumentBackground}
            borderWidth={1}
            borderColor={hexWithAlpha(roles.words, 0.18)}
            rounded={CARD_RADIUS}
            overflow="hidden"
          >
            {sessions.map((item, i) => (
              <YStack
                key={item.slotIndex}
                borderTopWidth={i === 0 ? 0 : 1}
                borderTopColor={hexWithAlpha(roles.words, 0.18)}
              >
                <WorkoutRow
                  session={item}
                  scheme={scheme}
                  active={session?.slotIndex === item.slotIndex}
                  onPress={() => chooseWorkout(i)}
                  testID={`${testID}-workout-${i}`}
                />
              </YStack>
            ))}
          </YStack>

          <XStack testID={`${testID}-answers`} flexWrap="wrap" gap="$2" justify="center">
            <EditPill
              label="Sport"
              value={name}
              onPress={leave(onEditSport)}
              testID={`${testID}-sport`}
            />
            <EditPill
              label={firstEvent}
              value={seasonStart === null ? 'No set season' : formatSeasonDate(seasonStart)}
              onPress={leave(onEditSeason)}
              testID={`${testID}-season`}
            />
            <EditPill
              label="Days"
              value={daysSummary(trainingDays).list}
              onPress={leave(onEditDays)}
              testID={`${testID}-days`}
            />
            <EditPill
              label="Equipment"
              value={equipmentSummary(equipment)}
              onPress={leave(onEditEquipment)}
              testID={`${testID}-equipment`}
            />
          </XStack>
        </YStack>
      </ScrollView>

      <YStack bg={roles.boardSurface}>
        <Divider sport={slug} scheme={scheme} />
        <YStack {...page} pt="$3" pb={insets.bottom + 16} testID="first-run-footer">
          <ActionButton
            label="Save my plan"
            onPress={leave(onSavePlan)}
            sport={slug}
            scheme={scheme}
            testID={`${testID}-save-plan`}
          />
        </YStack>
      </YStack>

      {Platform.OS === 'web' ? (
        <View
          testID={`${testID}-live-region`}
          aria-live="polite"
          style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 }}
        >
          <Caption>{spoken}</Caption>
        </View>
      ) : null}
    </YStack>
  )
}

/**
 * The First Run's finish. The play runs to the first game while the sessions
 * count up, then one athlete on a stage shows each phase's move. The stage
 * stays pinned as Week 1 scrolls under it, so choosing a workout changes the
 * athlete, the court and the ticks without moving the page. Each answer opens
 * its question and comes straight back.
 */
export function FirstRunRevealScreen(props: FirstRunRevealScreenProps) {
  return (
    <SystemThemeProvider sport={resolveSportSlug(props.sport)} scheme={props.scheme}>
      <FirstRunReveal {...props} />
    </SystemThemeProvider>
  )
}
