import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ScrollView, useWindowDimensions, View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFocusEffect } from 'expo-router'
import { ChevronLeft, ChevronRight, RotateCcw } from '@tamagui/lucide-icons'
import { XStack, YStack, type GetProps } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import {
  PAYOFF_PHASES,
  type PayoffCue,
  type PayoffPhase,
  type PayoffPhaseInfo,
} from '../../../lib/exerciseFigure/chalk/payoffSequence'
import {
  AGE_GROUP_CHOICES,
  formatSeasonDate,
  YEARS_CHOICES,
  type YearsChoice,
} from '../../../lib/firstRun'
import {
  buildPhaseSpecs,
  buildRunwaySummary,
  buildWeek1Sessions,
  DEFAULT_CATEGORY,
  identityLine,
  payoffCueLine,
  type CategoryId,
  type PhaseSpec,
  type Week1Session,
  type WeekTemplate,
} from '../../../lib/firstRunPayoff'
import { EQUIPMENT_CHOICES, type EquipmentAnswer } from '../../../lib/firstRunScreens'
import { STAGE_GUTTER, STAGE_MAX_WIDTH } from '../../../lib/firstRunStage'
import { daysSummary } from '../../../lib/firstRunStory'
import { genderLabel, type GenderAnswer } from '../../../lib/gender'
import { positionChoice, positionQuestion } from '../../../lib/positions'
import { boardSpecFor } from '../../../lib/sportBoards'
import { phaseMarker, resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import {
  FirstRunPayoffFigure,
  isPayoffFigureSupported,
  type FirstRunPayoffFigureHandle,
} from '../../exercise-figure/FirstRunPayoffFigure'
import type { AgeGroup } from '../../../types'
import { GEAR_LABELS } from '../../TrainingEquipment'
import {
  ActionButton,
  Body,
  Caption,
  Display,
  DIVIDER_OPACITY,
  MAX_FONT_SCALE,
  MUTED_OPACITY,
  SectionTitle,
  Supporting,
  SystemSheet,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  useFontScale,
  useSystemRoles,
} from '../../system'
import { ACTION_BUTTON_HEIGHT, TEXT_ACTION_MIN_HEIGHT } from '../../system/Button'
import { ChoicePressable } from './FirstRunChoice'
import { ClearFirstRunStage } from './FirstRunStage'

export interface FirstRunRevealScreenProps {
  sport: Sport | string
  scheme: Scheme
  /** Local ISO date the athlete trains for, or null for "No date yet". */
  seasonStart: string | null
  /** Selected training days (0 = Sun … 6 = Sat). */
  trainingDays: readonly number[]
  equipment: EquipmentAnswer
  years?: YearsChoice
  /** The strength answer, which decides the phases of a plan too short for all three. */
  strengthTrainingExperience?: YearsChoice
  ageGroup?: AgeGroup
  /** The optional answer, for the About you row. Held in memory only. */
  gender?: GenderAnswer
  /** Who performs the plan: `athleteForGender` of the answer. */
  athlete?: Athlete
  /** The sport's training category. */
  categoryId?: CategoryId
  /** The position answer, for a sport that asks. `null` is "Not sure yet". */
  position?: string | null
  /** The plan's real first week, once loaded. The list stands on its own without it. */
  templates?: readonly WeekTemplate[] | null
  now?: Date
  /** The Save sheet is over the page, so the figure rests. */
  saveSheetOpen?: boolean
  onSavePlan: () => void
  onEditSport: () => void
  /** Only for a sport that asks for a position. */
  onEditPosition?: () => void
  onEditSeason: () => void
  onEditDays: () => void
  onEditEquipment: () => void
  onEditAbout: () => void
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

/** "18–35 · 1–2 years · Female", with only what was answered. */
function aboutSummary({
  ageGroup,
  years,
  gender,
}: Pick<FirstRunRevealScreenProps, 'ageGroup' | 'years' | 'gender'>): string {
  return [
    AGE_GROUP_CHOICES.find((choice) => choice.value === ageGroup)?.range,
    YEARS_CHOICES.find((choice) => choice.value === years)?.label,
    gender && genderLabel(gender),
  ]
    .filter(Boolean)
    .join(' · ')
}

/** For a date under two weeks away, in place of the words about the moves. */
const LIGHT_ONLY_LINE = 'Light workouts until your date. Your full plan starts after.'
/** For a date so close that no workout fits before it. */
const REST_LINE = 'Rest until your date. Your full plan starts after.'

const OUT = Easing.out(Easing.quad)
const CUE_FADE_MS = 140
const BAR_FADE_MS = 240
const LINE = 2
const TOUCH = 44
const PHASE_PAD = 4
const PHASE_GAP = 6
/** A phase's line over its name, no shorter than a finger needs. */
const PHASE_HEIGHT = TOUCH
const BAR_TOP = 8
/** Back's row, with the same gap under it as over it. */
const BAR_ROOM = BAR_TOP + TEXT_ACTION_MIN_HEIGHT + BAR_TOP

/** The athlete's share of the safe screen: as much as the words leave, inside these. */
const STAGE_MIN = 0.5
const STAGE_MAX = 0.56
const HEADLINE = { fontSize: 36, lineHeight: 38 } as const
/** The words under the athlete at standard text, with a headline on two lines. */
const WORDS_HEIGHT = 16 + 4 + HEADLINE.lineHeight * 2 + 4 + 20 + 8 + PHASE_HEIGHT + 16

// ─── The three phases ───────────────────────────────────────────────────────

/** How much of a phase's line is drawn, and how strongly. */
interface PhaseBar {
  fill: SharedValue<number>
  ink: SharedValue<number>
}

function usePhaseBar(): PhaseBar {
  return { fill: useSharedValue(0), ink: useSharedValue(1) }
}

function PhaseSegment({
  phase,
  bar,
  color,
  selected,
  onPress,
  testID,
}: {
  phase: PhaseSpec
  bar: PhaseBar
  color: string
  selected: boolean
  onPress: () => void
  testID: string
}) {
  const drawn = useAnimatedStyle(() => ({
    width: `${bar.fill.value * 100}%`,
    opacity: bar.ink.value,
  }))
  const weeks = phase.weeks.replace(/^Wks /, 'weeks ').replace(/^Wk /, 'week ').replace('–', ' to ')
  return (
    <ChoicePressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${phase.name}, ${weeks}`}
      accessibilityState={{ selected }}
      aria-pressed={selected}
      onPress={onPress}
      style={{ flex: 1, minHeight: TOUCH, paddingVertical: PHASE_PAD }}
    >
      <YStack gap={PHASE_GAP} pointerEvents="none">
        <View style={{ height: LINE }}>
          <View
            style={{
              position: 'absolute',
              width: '100%',
              height: LINE,
              borderRadius: LINE / 2,
              backgroundColor: color,
              opacity: 0.3,
            }}
          />
          <Animated.View
            testID={`${testID}-fill`}
            style={[{ height: LINE, borderRadius: LINE / 2, backgroundColor: color }, drawn]}
          />
        </View>
        <Caption
          text="center"
          // One weight: the words must not move as the phases take turns.
          fontWeight="600"
          opacity={selected ? 1 : MUTED_OPACITY}
          numberOfLines={1}
        >
          {phase.name}
        </Caption>
      </YStack>
    </ChoicePressable>
  )
}

/** The words for what the athlete is doing. New ones fade in, on the same line. */
function CueLine({ children, testID }: { children: string; testID: string }) {
  const reduced = useReducedMotion()
  const shown = useSharedValue(1)
  const last = useRef(children)
  useEffect(() => {
    if (last.current === children) return
    last.current = children
    if (reduced !== false) {
      shown.value = 1
      return
    }
    shown.value = 0
    shown.value = withTiming(1, { duration: CUE_FADE_MS, easing: OUT })
  }, [children, reduced, shown])
  const style = useAnimatedStyle(() => ({ opacity: shown.value }))
  return (
    <Animated.View style={style}>
      <Supporting testID={testID} text="center">
        {children}
      </Supporting>
    </Animated.View>
  )
}

// ─── The sheets ─────────────────────────────────────────────────────────────

const ROW_HEIGHT = 56
/** The handle, the title row and the padding under the last row. */
const SHEET_CHROME = 96

/** A sheet as tall as its rows, so the athlete stays in sight behind it. */
function useSheetSnap(content: number): number[] {
  const { height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const scale = Math.min(Math.max(useFontScale(), 1), MAX_FONT_SCALE.running)
  const wanted = SHEET_CHROME + insets.bottom + content * scale
  return [Math.round(Math.min(90, Math.max(35, (wanted / height) * 100)))]
}

/** A row under a hairline, except the first. */
function RuledRow({ first, ...rest }: { first: boolean } & GetProps<typeof YStack>) {
  const roles = useSystemRoles()
  return (
    <YStack
      borderTopWidth={first ? 0 : 1}
      borderTopColor={hexWithAlpha(roles.words, DIVIDER_OPACITY)}
      {...rest}
    />
  )
}

function PreviewRow({
  title,
  detail,
  dot,
  first,
  testID,
}: {
  title: string
  detail: string
  dot?: string
  first: boolean
  testID: string
}) {
  return (
    <RuledRow first={first} testID={testID} accessible>
      <XStack items="center" gap="$3" py="$2" minH={ROW_HEIGHT}>
        {dot ? (
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} />
        ) : null}
        <YStack flex={1}>
          <Body fontWeight="600">{title}</Body>
          <Supporting numeric>{detail}</Supporting>
        </YStack>
      </XStack>
    </RuledRow>
  )
}

/** The first week's workouts, and the phases they open. */
function WeekPreview({
  sessions,
  phases,
  colors,
  testID,
}: {
  sessions: readonly Week1Session[]
  phases: readonly PhaseSpec[]
  colors: readonly string[]
  testID: string
}) {
  return (
    <>
      <YStack testID={`${testID}-week`}>
        {sessions.map(({ slotIndex, name, isSoon, whenWord, dateLabel }, i) => (
          <PreviewRow
            key={slotIndex}
            testID={`${testID}-workout-${i}`}
            first={i === 0}
            title={name}
            detail={isSoon ? `${whenWord} · ${dateLabel}` : dateLabel}
          />
        ))}
      </YStack>
      <YStack>
        <SectionTitle>Your phases</SectionTitle>
        {phases.map((phase, i) => (
          <PreviewRow
            key={phase.name}
            testID={`${testID}-phase-row-${i}`}
            first={i === 0}
            dot={colors[i]}
            title={phase.name}
            detail={[phase.weeks, phase.dateRange].filter(Boolean).join(' · ')}
          />
        ))}
      </YStack>
    </>
  )
}

/** One answer. It opens its question and comes straight back. */
function AnswerRow({
  label,
  value,
  first,
  onPress,
  testID,
}: {
  label: string
  value: string
  first: boolean
  onPress: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  return (
    <RuledRow first={first}>
      <ChoicePressable
        testID={testID}
        role="button"
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}. Edit`}
        onPress={onPress}
        style={{ minHeight: ROW_HEIGHT, justifyContent: 'center' }}
      >
        <XStack items="center" gap="$3" py="$2" pointerEvents="none">
          <YStack flex={1}>
            <Supporting>{label}</Supporting>
            <Body numeric fontWeight="600" testID={`${testID}-value`}>
              {value}
            </Body>
          </YStack>
          <ChevronRight size={20} color={roles.words} opacity={MUTED_OPACITY} />
        </XStack>
      </ChoicePressable>
    </RuledRow>
  )
}

// ─── The screen ─────────────────────────────────────────────────────────────

function FirstRunReveal({
  sport,
  scheme,
  seasonStart,
  trainingDays,
  equipment,
  years,
  strengthTrainingExperience,
  ageGroup,
  gender,
  athlete = 'standard',
  categoryId = DEFAULT_CATEGORY,
  position,
  templates,
  now,
  saveSheetOpen = false,
  onSavePlan,
  onEditSport,
  onEditPosition,
  onEditSeason,
  onEditDays,
  onEditEquipment,
  onEditAbout,
  onBack,
  testID = 'first-run-reveal',
}: FirstRunRevealScreenProps) {
  const slug = resolveSportSlug(sport)
  const { name } = boardSpecFor(slug)
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const reduced = useReducedMotion()
  const window = useWindowDimensions()
  const fontScale = useFontScale()
  const [mountedAt] = useState(() => new Date())
  const today = now ?? mountedAt

  // ── The plan ──
  const plan = buildRunwaySummary({
    seasonStart,
    trainingDays,
    years,
    strengthTrainingExperience,
    ageGroup,
    now: today,
  })
  const { skillLevel, sessionCount, headline } = plan
  const hasNoWorkouts = plan.isLightOnly && sessionCount === 0
  const phases = buildPhaseSpecs({ ...plan, trainingDays, now: today })
  const sessions = buildWeek1Sessions({ trainingDays, templates, now: today, sessionCount })
  const phaseColors = phases.map((phase) => phaseMarker(slug, scheme, phase.name).hex)

  // ── The performance ──
  const figure = useRef<FirstRunPayoffFigureHandle>(null)
  // Without a GPU the figure draws nothing and takes no room, and the words stand alone.
  const [figureUnavailable, setFigureUnavailable] = useState(() => !isPayoffFigureSupported())
  const [phase, setPhase] = useState<PayoffPhase>('build')
  const [cue, setCue] = useState<PayoffCue>('build')
  const [sheet, setSheet] = useState<'week' | 'answers' | null>(null)
  const paused = saveSheetOpen || sheet !== null

  const build = usePhaseBar()
  const train = usePhaseBar()
  const sharpen = usePhaseBar()
  const bars = { build, train, sharpen }
  // The athlete performs all three moves, and a short plan has fewer phases. The
  // move of one it leaves out belongs to the plan's nearest.
  const moves = phases.map(({ name }) => name.toLowerCase() as PayoffPhase)
  const inPlan = (move: PayoffPhase) =>
    moves.includes(move) ? move : move === 'sharpen' ? moves[moves.length - 1] : moves[0]
  const drawn = useRef([0, 0, 0])
  const draw = ({ progress, cue }: PayoffPhaseInfo) => {
    // The landing stands for week 1, so it fills the plan's first phase
    const landed = cue === 'ready' && PAYOFF_PHASES.map((move) => (move === moves[0] ? 1 : 0))
    ;(landed || progress).forEach((next, i) => {
      if (next === drawn.current[i]) return
      drawn.current[i] = next
      const { fill, ink } = bars[PAYOFF_PHASES[i]]
      cancelAnimation(ink)
      if (next > 0) {
        fill.value = next
        ink.value = 1
      } else {
        // A line going out keeps its length and fades.
        ink.value = reduced === false ? withTiming(0, { duration: BAR_FADE_MS, easing: OUT }) : 0
      }
    })
  }
  const drawLatest = useRef(draw)
  useEffect(() => {
    drawLatest.current = draw
  })

  const [focused, setFocused] = useState(false)
  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      return () => setFocused(false)
    }, [])
  )
  // The lines follow the athlete's own clock, frame by frame, while it runs.
  const running = focused && !paused && !figureUnavailable && reduced === false
  useEffect(() => {
    if (!running) return
    let frame = 0
    const tick = () => {
      const info = figure.current?.getPhaseInfo()
      if (info) drawLatest.current(info)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [running])

  // A figure that holds still holds a phase the plan has.
  const still = figureUnavailable || reduced !== false
  const held = inPlan(phase)
  useEffect(() => {
    if (still && held !== phase) figure.current?.selectPhase(held)
  }, [still, held, phase])

  // Coming back from an edit with a different plan plays it again.
  const firstMove = moves[0]
  const planKey = [
    slug,
    seasonStart,
    trainingDays.join('.'),
    years,
    categoryId,
    moves.join('.'),
  ].join('|')
  const playedPlan = useRef(planKey)
  useFocusEffect(
    useCallback(() => {
      if (playedPlan.current === planKey) return
      playedPlan.current = planKey
      figure.current?.replay()
      // Nothing plays while the figure holds still, so it opens on the first phase
      if (still) figure.current?.selectPhase(firstMove)
    }, [planKey, still, firstMove])
  )

  const edit = (then: () => void) => () => {
    setSheet(null)
    then()
  }
  const question = positionQuestion(slug)
  const playing = positionChoice(slug, position)
  const answers = [
    { id: 'sport', label: 'Sport', value: name, onPress: onEditSport },
    ...(question && onEditPosition
      ? [
          {
            id: 'position',
            label: question.label,
            value: playing?.name ?? question.unsure,
            onPress: onEditPosition,
          },
        ]
      : []),
    {
      id: 'season',
      label: 'Target date',
      value: seasonStart === null ? 'No date yet' : formatSeasonDate(seasonStart),
      onPress: onEditSeason,
    },
    {
      id: 'days',
      label: 'Training days',
      value: daysSummary(trainingDays).list,
      onPress: onEditDays,
    },
    {
      id: 'equipment',
      label: 'Equipment',
      value: equipmentSummary(equipment),
      onPress: onEditEquipment,
    },
    {
      id: 'about',
      label: 'About you',
      value: aboutSummary({ ageGroup, years, gender }),
      onPress: onEditAbout,
    },
  ]

  // ── Sizes ──
  const page = { width: '100%', maxW: STAGE_MAX_WIDTH, self: 'center', px: STAGE_GUTTER } as const
  const safeHeight = window.height - insets.top - insets.bottom
  const footerHeight = ACTION_BUTTON_HEIGHT + TEXT_ACTION_MIN_HEIGHT + 24
  const wordsHeight = WORDS_HEIGHT * Math.min(Math.max(fontScale, 1), MAX_FONT_SCALE.running)
  const stageHeight = Math.round(
    Math.min(
      safeHeight * STAGE_MAX,
      Math.max(safeHeight * STAGE_MIN, safeHeight - footerHeight - wordsHeight)
    )
  )
  const weekSnap = useSheetSnap((sessions.length + phases.length) * ROW_HEIGHT + 40)
  const answersSnap = useSheetSnap(answers.length * (ROW_HEIGHT + 4))
  const sheetProps = (which: 'week' | 'answers') => ({
    open: sheet === which,
    onOpenChange: (open: boolean) => setSheet(open ? which : null),
    sport: slug,
    scheme,
    testID: `${testID}-${which}-sheet`,
    headerAction: (
      <TextAction
        label="Done"
        onPress={() => setSheet(null)}
        sport={slug}
        scheme={scheme}
        testID={`${testID}-${which}-done`}
      />
    ),
  })

  return (
    <YStack flex={1} bg={roles.instrumentBackground} testID={testID}>
      <ClearFirstRunStage />
      <ScrollView
        testID="first-run-reveal-scroll"
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          flexGrow: 1,
          // With no athlete, the words start under the bar instead of the stage.
          paddingTop: insets.top + (figureUnavailable ? BAR_ROOM : 0),
          justifyContent: 'center',
        }}
      >
        {/* Over the stage, at the corners the athlete leaves empty. It scrolls with the page, so
            large text never runs under it. */}
        <XStack
          testID={`${testID}-bar`}
          position="absolute"
          t={insets.top + BAR_TOP}
          l={0}
          r={0}
          z={1}
          justify="center"
          pointerEvents="box-none"
        >
          <XStack {...page} justify="space-between" pointerEvents="box-none">
            {onBack ? (
              <TextAction
                label="Back"
                icon={ChevronLeft}
                onPress={onBack}
                testID="first-run-back"
              />
            ) : (
              <View />
            )}
            {reduced || figureUnavailable ? null : (
              <TextAction
                label="Replay"
                icon={RotateCcw}
                onPress={() => figure.current?.replay()}
                accessibilityLabel="Replay the moves"
                testID={`${testID}-replay`}
              />
            )}
          </XStack>
        </XStack>

        <YStack items="center">
          <FirstRunPayoffFigure
            ref={figure}
            sport={slug}
            categoryId={categoryId}
            scheme={scheme}
            athlete={athlete}
            paused={paused}
            onPhaseChange={(next, info) => {
              setPhase(next)
              draw(info)
            }}
            onBeatChange={(_beat, info) => {
              setCue(info.cue)
              draw(info)
            }}
            width={Math.min(window.width, STAGE_MAX_WIDTH)}
            height={stageHeight}
            onUnavailable={() => setFigureUnavailable(true)}
          />
        </YStack>

        <YStack {...page} gap="$1" pb="$2" testID={`${testID}-identity`}>
          <Caption
            testID={`${testID}-category`}
            text="center"
            fontWeight="700"
            letterSpacing={0.96}
            opacity={1}
          >
            {identityLine(categoryId, skillLevel, playing?.name)}
          </Caption>
          <Display {...HEADLINE} numeric text="center" testID={`${testID}-headline`}>
            {headline}
          </Display>
          <CueLine testID={`${testID}-cue`}>
            {hasNoWorkouts
              ? REST_LINE
              : plan.isLightOnly
                ? LIGHT_ONLY_LINE
                : payoffCueLine(slug, cue, plan.endsInTime)}
          </CueLine>
          <XStack gap="$2" pt="$1" testID={`${testID}-phases`}>
            {phases.map((spec, i) => {
              const move = moves[i]
              return (
                <PhaseSegment
                  key={spec.name}
                  testID={`${testID}-phase-${i}`}
                  phase={spec}
                  bar={bars[move]}
                  color={phaseColors[i]}
                  selected={move === held}
                  onPress={() => {
                    setPhase(move)
                    figure.current?.selectPhase(move)
                  }}
                />
              )
            })}
          </XStack>
        </YStack>
      </ScrollView>

      <YStack {...page} pt="$2" pb={insets.bottom + 16} testID="first-run-footer">
        <ActionButton
          label="Save my plan"
          onPress={onSavePlan}
          sport={slug}
          scheme={scheme}
          testID={`${testID}-save-plan`}
        />
        <XStack justify="center" items="center" flexWrap="wrap" columnGap="$3">
          {hasNoWorkouts ? null : (
            <>
              <TextAction
                label="Preview Week 1"
                onPress={() => setSheet('week')}
                testID={`${testID}-preview-week`}
              />
              <Supporting aria-hidden accessible={false}>
                ·
              </Supporting>
            </>
          )}
          <TextAction
            label="Edit answers"
            onPress={() => setSheet('answers')}
            testID={`${testID}-edit-answers`}
          />
        </XStack>
      </YStack>

      <SystemSheet {...sheetProps('week')} title="Week 1" snapPoints={weekSnap}>
        <WeekPreview sessions={sessions} phases={phases} colors={phaseColors} testID={testID} />
      </SystemSheet>
      <SystemSheet {...sheetProps('answers')} title="Your answers" snapPoints={answersSnap}>
        <YStack testID={`${testID}-answers`}>
          {answers.map(({ id, label, value, onPress }, i) => (
            <AnswerRow
              key={id}
              testID={`${testID}-${id}`}
              first={i === 0}
              label={label}
              value={value}
              onPress={edit(onPress)}
            />
          ))}
        </YStack>
      </SystemSheet>
    </YStack>
  )
}

/**
 * The First Run's finish: one athlete performs the three phases as one move, over
 * the plan's size, a line for each phase it has that fills with it, and Save my
 * plan. A tap on a phase shows it. The first week and the answers wait in
 * sheets, and each answer opens its question and comes straight back.
 */
export function FirstRunRevealScreen(props: FirstRunRevealScreenProps) {
  return (
    <SystemThemeProvider sport={resolveSportSlug(props.sport)} scheme={props.scheme}>
      <FirstRunReveal {...props} />
    </SystemThemeProvider>
  )
}
