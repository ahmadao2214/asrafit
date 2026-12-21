import React, { useEffect, useMemo, useState } from 'react'
import { Platform, Pressable, ScrollView, type StyleProp, type ViewStyle } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { contrastRatio } from '../../../lib/contrast'
import {
  DEFAULT_TRAINING_DAYS,
  firstWeek,
  firstWeekSummary,
  formatSeasonDate,
  intakeRings,
  longDayLabel,
  normalizeTrainingDays,
  type YearsChoice,
} from '../../../lib/firstRun'
import { EQUIPMENT_CHOICES } from '../../../lib/firstRunScreens'
import { DAY_SHORT } from '../../../lib/firstRunStory'
import { boardSpecFor } from '../../../lib/sportBoards'
import {
  DEFAULT_SPORT,
  resolveSportSlug,
  sportTheme,
  type Scheme,
  type Sport,
} from '../../../lib/sportTokens'
import {
  GYM_SETUP,
  presetOf,
  type EquipmentPreset,
  type EquipmentSetup,
} from '../../../lib/trainingEquipment'
import { TYPE_SCALE } from '../../../lib/typeScale'
import type { AgeGroup } from '../../../types'
import { SportBoard } from '../../board/SportBoard'
import { GEAR_LABELS } from '../../TrainingEquipment'
import {
  ActionButton,
  DIVIDER_OPACITY,
  Display,
  Divider,
  FactRow,
  MUTED_OPACITY,
  Overline,
  Supporting,
  SystemThemeProvider,
  TextAction,
  Title,
  hexWithAlpha,
  spaceActivates,
  useSystemRoles,
} from '../../system'
import { FirstRunScorebug } from './FirstRunScorebug'

/** The first phase in plain words. The reveal shows week 1, which is always in it. */
const FIRST_PHASE = 'Build'

/** The week's training days arrive one after another while the play draws. */
const DAY_STAGGER_MS = 194
const DAY_LEAD_MS = 130
const DAY_ENTER_MS = 180
const TABULAR_NUMS = { fontVariant: ['tabular-nums' as const] }

/** A week 1 workout: its place in the week (1 = the first) and its name. */
export interface FirstRunRevealWorkout {
  day: number
  name: string
}

export interface FirstRunRevealScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  /** Selected training days (0 = Sun .. 6 = Sat). Defaults to Mon/Wed/Fri. */
  trainingDays?: readonly number[]
  /** Local YYYY-MM-DD first game date, or null for no set season. */
  seasonStart?: string | null
  /** Today. The week shown is the seven days from it. */
  now?: Date
  /**
   * Week 1's workouts from the athlete's program. Undefined while they load.
   * A day without one shows its date and no name: nothing is made up.
   */
  workouts?: readonly FirstRunRevealWorkout[]
  /** The usual setup from the equipment step. Defaults to the gym, as the program does. */
  equipmentSetup?: EquipmentSetup
  /** The choice on the equipment step, when Some equipment has nothing ticked. */
  equipmentPreset?: EquipmentPreset
  ageGroup?: AgeGroup | null
  years?: YearsChoice | null
  onBack?: () => void
  onSavePlan?: () => void
  /** Back to the first question, with every answer kept. */
  onAdjustAnswers?: () => void
  /** Straight to the equipment step. */
  onEditSetup?: () => void
  testID?: string
}

/** "Dumbbells · Bands", or the choice's name at the gym or with no gear. */
export function setupSummary(setup: EquipmentSetup): string {
  const preset = presetOf(setup)
  if (preset === 'home') {
    return setup.gear
      .map((item) => GEAR_LABELS[item as keyof typeof GEAR_LABELS] ?? item)
      .join(' · ')
  }
  return EQUIPMENT_CHOICES.find((choice) => choice.value === preset)?.label ?? ''
}

/** Fades and lifts a training day into place. Reduce Motion shows it in place. */
function DayEnter({
  order,
  reduced,
  style,
  children,
}: {
  order: number
  reduced: boolean | null
  style?: StyleProp<ViewStyle>
  children: React.ReactNode
}) {
  const progress = useSharedValue(reduced === true ? 1 : 0)
  useEffect(() => {
    if (reduced === true) {
      progress.value = 1
      return
    }
    // Unknown yet: hold, so the day never starts in and then jumps.
    if (reduced === null) return
    progress.value = withDelay(
      DAY_LEAD_MS + order * DAY_STAGGER_MS,
      withTiming(1, { duration: DAY_ENTER_MS, easing: Easing.out(Easing.cubic) })
    )
  }, [order, reduced, progress])
  const animated = useAnimatedStyle(() => ({
    opacity: 0.5 + 0.5 * progress.value,
    transform: [{ translateY: (1 - progress.value) * 4 }],
  }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

function FirstRunRevealInner({
  sport,
  scheme,
  trainingDays,
  seasonStart,
  now,
  workouts,
  equipmentSetup = GYM_SETUP,
  equipmentPreset,
  ageGroup,
  years,
  onBack,
  onSavePlan,
  onAdjustAnswers,
  onEditSetup,
  testID,
}: Required<Pick<FirstRunRevealScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<FirstRunRevealScreenProps, 'sport' | 'scheme' | 'testID'>) {
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const reducedMotion = useReducedMotion()
  const [replayKey, setReplayKey] = useState(0)
  const today = useMemo(() => now ?? new Date(), [now])

  const normalizedDays = useMemo(
    () => normalizeTrainingDays(trainingDays ?? DEFAULT_TRAINING_DAYS),
    [trainingDays]
  )
  const week = useMemo(() => firstWeek(normalizedDays, today), [normalizedDays, today])
  // The first workout starts selected. A day keeps its place if the answers change under it.
  const [picked, setPicked] = useState<number | null>(null)
  const selected =
    week.find((day) => day.workoutDay !== null && day.weekday === picked) ??
    week.find((day) => day.workoutDay === 1)!
  const selectedName = workouts?.find((workout) => workout.day === selected.workoutDay)?.name

  const slug = resolveSportSlug(sport)
  const theme = sportTheme(slug, scheme)
  // Chalk or ink on the selected day, whichever reads better on this sport's marker.
  const onMarker = (
    contrastRatio(theme.marker.hex, theme.chalk.hex) >=
    contrastRatio(theme.marker.hex, theme.ink.hex)
      ? theme.chalk.hex
      : theme.ink.hex
  ) as ColorTokens
  const marker = String(roles.marker)
  const muted = hexWithAlpha(roles.words, MUTED_OPACITY)
  const hairline = hexWithAlpha(roles.words, DIVIDER_OPACITY)

  const spec = boardSpecFor(sport)
  const rings = intakeRings(ageGroup, years)
  const hasDate = Boolean(seasonStart)
  const setup = setupSummary(equipmentSetup)
  const setupText = equipmentPreset === 'home' && setup === 'Bodyweight' ? 'Some equipment' : setup

  const handleReplay = () => {
    if (reducedMotion === false) setReplayKey((prev) => prev + 1)
  }

  return (
    <YStack testID={testID} flex={1} bg={roles.boardSurface}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
        <YStack
          flex={1}
          pt={insets.top + 12}
          pb={insets.bottom + 16}
          px="$4"
          gap="$3"
          justify="space-between"
        >
          <YStack gap="$3">
            <YStack gap="$2">
              <FirstRunScorebug
                sport={sport}
                scheme={scheme}
                step={6}
                seasonStart={seasonStart ?? null}
                trainingDays={normalizedDays}
                equipmentPreset={equipmentPreset ?? presetOf(equipmentSetup)}
                ageGroup={ageGroup ?? null}
                now={today}
                testID={`${testID}-progress`}
                stepTestID={`${testID}-step`}
              />
              {onBack ? (
                <XStack items="center" justify="flex-start">
                  <TextAction
                    testID={`${testID}-back`}
                    label="Back"
                    onPress={onBack}
                    accessibilityLabel="Back to previous step"
                  />
                </XStack>
              ) : null}
            </YStack>

            {/* The week leads; the play draws once beside it, in place. */}
            <XStack gap="$3" items="center">
              <YStack flex={1.25} gap="$1">
                <Overline testID={`${testID}-sport`} color="marker">
                  {`${spec.name} · ${FIRST_PHASE}`}
                </Overline>
                <Display testID={`${testID}-title`}>Your first week</Display>
                <Supporting testID={`${testID}-summary`}>
                  {firstWeekSummary(normalizedDays)}
                </Supporting>
              </YStack>
              <YStack flex={1} items="center">
                <SportBoard
                  key={`${replayKey}-${rings}-${hasDate ? 1 : 0}`}
                  sport={sport}
                  scheme={scheme}
                  variant="reveal"
                  dayMarks={normalizedDays}
                  rings={rings}
                  shot={hasDate}
                  testID={`${testID}-board`}
                  style={{ width: '100%', maxHeight: 190 }}
                />
              </YStack>
            </XStack>

            <XStack
              key={replayKey}
              testID={`${testID}-days`}
              role="group"
              accessibilityLabel="Your first week"
              gap="$1"
            >
              {week.map((day) => {
                const short = DAY_SHORT[day.weekday]
                const dateNumber = day.date.getDate()
                if (day.workoutDay === null) {
                  return (
                    <YStack
                      key={day.weekday}
                      testID={`${testID}-rest-${day.weekday}`}
                      accessible
                      accessibilityLabel={`${longDayLabel(day.date)}, no workout`}
                      flex={1}
                      minH={64}
                      items="center"
                      justify="center"
                      borderTopWidth={1}
                      borderColor={hairline}
                    >
                      <Text fontFamily="$body" fontSize={12} lineHeight={16} color={muted}>
                        {short}
                      </Text>
                      <Text
                        fontFamily="$body"
                        fontSize={TYPE_SCALE.section.size}
                        lineHeight={TYPE_SCALE.section.lineHeight}
                        color={muted}
                        style={TABULAR_NUMS}
                      >
                        {dateNumber}
                      </Text>
                    </YStack>
                  )
                }
                const isSelected = day.weekday === selected.weekday
                const name = workouts?.find((workout) => workout.day === day.workoutDay)?.name
                const ink: ColorTokens = isSelected ? onMarker : roles.marker
                const select = () => setPicked(day.weekday)
                return (
                  <DayEnter
                    key={day.weekday}
                    order={day.workoutDay - 1}
                    reduced={reducedMotion}
                    style={{ flex: 1 }}
                  >
                    <Pressable
                      testID={`${testID}-day-${day.weekday}`}
                      accessibilityRole="button"
                      accessibilityLabel={[
                        longDayLabel(day.date),
                        `workout ${day.workoutDay} of ${normalizedDays.length}`,
                        name,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                      accessibilityState={{ selected: isSelected }}
                      aria-pressed={isSelected}
                      onPress={select}
                      {...spaceActivates(select)}
                      style={({ pressed }) => ({
                        minHeight: 64,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderTopWidth: 2,
                        borderTopColor: marker,
                        borderBottomLeftRadius: 8,
                        borderBottomRightRadius: 8,
                        backgroundColor: isSelected
                          ? marker
                          : String(hexWithAlpha(roles.marker, 0.06)),
                        opacity: pressed ? 0.78 : 1,
                        cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
                      })}
                    >
                      <Text
                        fontFamily="$body"
                        fontSize={12}
                        lineHeight={16}
                        fontWeight={isSelected ? '700' : '500'}
                        color={ink}
                      >
                        {short}
                      </Text>
                      <Text
                        fontFamily="$body"
                        fontSize={TYPE_SCALE.section.size}
                        lineHeight={TYPE_SCALE.section.lineHeight}
                        fontWeight="700"
                        color={ink}
                        style={TABULAR_NUMS}
                      >
                        {dateNumber}
                      </Text>
                    </Pressable>
                  </DayEnter>
                )
              })}
            </XStack>

            {/* The name's line is held while it loads, so nothing below it moves. */}
            <YStack testID={`${testID}-detail`} aria-live="polite" gap="$1">
              <Overline testID={`${testID}-detail-day`} color="marker">
                {selected.workoutDay === 1
                  ? `First workout · ${longDayLabel(selected.date)}`
                  : longDayLabel(selected.date)}
              </Overline>
              <YStack minH={TYPE_SCALE.title.lineHeight}>
                {selectedName ? <Title testID={`${testID}-workout`}>{selectedName}</Title> : null}
              </YStack>
            </YStack>

            <YStack>
              <Divider sport={sport} scheme={scheme} />
              <FactRow
                sport={sport}
                scheme={scheme}
                label={slug === 'general-fitness' ? 'Finish' : spec.firstEvent}
                value={seasonStart ? formatSeasonDate(seasonStart) : 'No set date'}
                numericValue={hasDate}
                testID={`${testID}-season`}
              />
              <Divider sport={sport} scheme={scheme} />
              <XStack items="center" justify="space-between" gap="$3" minH={44}>
                <Supporting testID={`${testID}-setup`} flex={1} color="words" opacity={1}>
                  {setupText}
                </Supporting>
                {onEditSetup ? (
                  <TextAction
                    testID={`${testID}-edit-setup`}
                    label="Edit setup"
                    onPress={onEditSetup}
                  />
                ) : null}
              </XStack>
            </YStack>
          </YStack>

          <YStack gap="$1" pt="$2">
            <ActionButton
              testID={`${testID}-save-plan`}
              label="Save my plan"
              onPress={onSavePlan}
            />
            <XStack items="center" justify="space-between" gap="$3" flexWrap="wrap">
              <TextAction
                testID={`${testID}-adjust-answers`}
                label="Change answers"
                onPress={onAdjustAnswers}
              />
              {reducedMotion === false ? (
                <TextAction
                  testID={`${testID}-replay`}
                  label="Replay play"
                  onPress={handleReplay}
                  accessibilityLabel="Replay training play animation"
                />
              ) : null}
            </XStack>
          </YStack>
        </YStack>
      </ScrollView>
    </YStack>
  )
}

/**
 * The First Run reveal (Board class: the ground is `boardSurface`). The first
 * week leads: real days from today, the first workout selected, each named
 * from the athlete's program. The sport's play draws once beside it. The
 * season date is one quiet row, then the setup and the neutral save CTA.
 */
export function FirstRunRevealScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'first-run-reveal',
  ...rest
}: FirstRunRevealScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <FirstRunRevealInner sport={sport} scheme={scheme} testID={testID} {...rest} />
    </SystemThemeProvider>
  )
}
