import React from 'react'
import { Pressable, View, type HostInstance } from 'react-native'
import { ChevronRight, Lock } from '@tamagui/lucide-icons'
import { Text, XStack, YStack } from 'tamagui'
import { formatWorkoutClock } from '../../../hooks/useSessionClock'
import {
  STILL_SAVING_CHECK_IN_TODAY,
  STILL_SAVING_HOLD,
  STILL_STARTING,
} from '../../../lib/saveMessages'
import { DEFAULT_SPORT, resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { HoldSave } from '../../../hooks/useStreakHold'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import type { Streak } from '../../../lib/streak'
import { streakIsEmpty } from '../../../lib/streakPicture'
import { pregameTicker } from '../../../lib/today'
import type { WorkoutSlot } from '../../../lib/workoutSlot'
import type {
  CheckInData,
  PhasePreviewRow,
  ScorebugData,
  TodayWorkoutData,
  UpNextData,
} from '../../../lib/trainingScreens'
import {
  ActionButton,
  Body,
  Overline,
  StatusNote,
  Supporting,
  SystemThemeProvider,
  TextAction,
  DIVIDER_OPACITY,
  MUTED_OPACITY,
  hexWithAlpha,
  useSystemRoles,
  type SystemTabId,
} from '../../system'
import { TourTarget, useTourTarget } from '../../tour/targets'
import { ListCard, MIN_TOUCH, ROW_PRESS, TrainingScreen } from './TrainingParts'
import { DoneRow, ScheduleRows, Scoreboard, spokenDay, type ReadoutCell } from './TodayScoreboard'
import { AwayQuestion, StreakHero, StreakStrip } from './TodayStreak'
import { WarmupSheet, type WarmupSheetData } from './WorkoutDetailSheets'

export interface TodayScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  /** "Wednesday, Nov 25" */
  dateLabel: string
  /** Null when there is no program yet. */
  scorebug: ScorebugData | null
  /** Null on a rest day. */
  workout: TodayWorkoutData | null
  upNext: UpNextData | null
  /** The next two sessions (the first is `upNext`): the schedule under the board. */
  upcoming?: readonly UpNextData[]
  /** A finished phase waiting on the check-in. */
  checkIn?: CheckInData | null
  /** Null when there is none to show, and Today is the boards alone. */
  streak?: Streak | null
  /** `athleteForGender` of the athlete's gender: it goes to the figure, the pictures and nowhere else. */
  athlete?: Athlete
  /** The big picture plays its move once (hooks/useStreakGrowth). */
  growStreak?: boolean
  onStreakGrown?: () => void
  /** The fire went out: ask whether the athlete was hurt or away. */
  askAway?: boolean
  onAnswerAway?: (away: boolean) => void
  /** On hold Today is the campfire and "I'm back", and nothing else. */
  onBack?: () => void
  /** What `useStreakHold` is saving, and whether it is slow. */
  holdSaving?: HoldSave | null
  holdSlow?: boolean
  /** Start Workout is starting the session: the button shows it and takes no second press. */
  starting?: boolean
  /** Starting is slow: a line under the button says it is still going. */
  startSlow?: boolean
  /** The check-in was sent and hasn't landed: a line says so in place of its card. */
  checkInSaving?: boolean
  /**
   * The workout's session, which may hold the athlete's exercise order, is
   * still loading: Start Workout waits (disabled).
   */
  startPending?: boolean
  /**
   * Today's workout is in a locked phase: the board reads PREVIEW, this reason
   * (the workout detail's notice) takes the ticker, and the one button opens
   * the workout to preview it.
   */
  locked?: { text: string; actionLabel?: string } | null
  /** The warm-up, opened over Today from the board's warm-up row. Reading only. */
  warmupSheet?: { open: boolean; data: WarmupSheetData | null; onClose?: () => void } | null
  /** Start Workout: starts the session and opens it. */
  onStartWorkout?: () => void
  startButtonRef?: React.Ref<HostInstance>
  /** The board's title row, and View Workout once done: the workout detail. */
  onOpenWorkout?: () => void
  /** The warm-up row on the board: opens the warm-up sheet. */
  onOpenWarmup?: () => void
  /** A row of the schedule under the board; Up next is the first. */
  onOpenUpNext?: (templateId?: string, slot?: WorkoutSlot) => void
  onOpenCheckIn?: () => void
  /** No program yet: start the setup. */
  onGetStarted?: () => void
  onSelectTab?: (tab: SystemTabId) => void
  testID?: string
}

/**
 * Header shared by Today and Today in progress: the date, the screen's only
 * heading. No week (Program has it) and no screen title; the tab bar already
 * says Today.
 */
export function TodayHeader({ dateLabel, testID }: { dateLabel: string; testID: string }) {
  return (
    // One id on both Today screens: the Maestro flows wait for it, in progress or not.
    <XStack
      testID="today-heading"
      // The streak's fire rises behind the date
      z={1}
      accessible
      accessibilityRole="header"
      accessibilityLabel={dateLabel}
    >
      <Overline testID={`${testID}-date`}>{dateLabel}</Overline>
    </XStack>
  )
}

function exercisesWord(n: number): string {
  return n === 1 ? 'exercise' : 'exercises'
}

/** The workout's readouts: PRE-GAME and PREVIEW count it; once done, they say what it took. */
function workoutCells(workout: TodayWorkoutData, testID: string): ReadoutCell[] {
  const final = workout.done ? workout.final : null
  if (final) {
    return [
      ...(final.durationSeconds
        ? [
            {
              title: 'Time',
              value: formatWorkoutClock(final.durationSeconds),
              label: `Time, ${Math.round(final.durationSeconds / 60)} minutes`,
              testID: `${testID}-final-time`,
            },
          ]
        : []),
      {
        title: final.exercisesTotal === 1 ? 'Exercise' : 'Exercises',
        value: `${final.exercisesDone}/${final.exercisesTotal}`,
        label: `${final.exercisesDone} of ${final.exercisesTotal} ${exercisesWord(final.exercisesTotal)} done`,
        testID: `${testID}-exercises`,
      },
    ]
  }
  return [
    {
      title: workout.exerciseCount === 1 ? 'Exercise' : 'Exercises',
      value: String(workout.exerciseCount),
      label: `${workout.exerciseCount} ${exercisesWord(workout.exerciseCount)}`,
      testID: `${testID}-exercises`,
    },
    ...(workout.minutes !== null
      ? [
          {
            title: 'Minutes',
            value: String(workout.minutes),
            label: `About ${workout.minutes} minutes`,
            testID: `${testID}-minutes`,
          },
        ]
      : []),
  ]
}

/** OFF DAY's readouts: the next session's date and its size. */
function offDayCells(next: UpNextData | undefined, testID: string): ReadoutCell[] {
  if (!next) return []
  return [
    {
      title: `Next · ${next.month ?? next.dayShort}`,
      value: String(next.date),
      label: `Next session ${spokenDay(next)}`,
      testID: `${testID}-next-date`,
    },
    ...(next.exerciseCount
      ? [
          {
            title: next.exerciseCount === 1 ? 'Exercise' : 'Exercises',
            value: String(next.exerciseCount),
            label: `${next.exerciseCount} ${exercisesWord(next.exerciseCount)}`,
            testID: `${testID}-next-exercises`,
          },
        ]
      : []),
  ]
}

function TodayInner({
  sport,
  scheme,
  dateLabel,
  scorebug,
  workout,
  upNext,
  upcoming,
  checkIn,
  streak,
  athlete = 'standard',
  growStreak = false,
  onStreakGrown,
  askAway = false,
  onAnswerAway,
  onBack,
  holdSaving = null,
  holdSlow = false,
  starting = false,
  startSlow = false,
  checkInSaving = false,
  startPending = false,
  locked = null,
  onStartWorkout,
  startButtonRef,
  onOpenWorkout,
  onOpenWarmup,
  onOpenUpNext,
  onOpenCheckIn,
  onGetStarted,
  onSelectTab,
  hiddenFromAccessibility = false,
  testID,
}: Required<Pick<TodayScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<TodayScreenProps, 'sport' | 'scheme' | 'testID' | 'warmupSheet'> & {
    hiddenFromAccessibility?: boolean
  }) {
  const schedule = upcoming ?? (upNext ? [upNext] : [])
  const isLocked = Boolean(workout && !workout.done && locked)
  const status = !scorebug
    ? 'setup'
    : !workout
      ? 'off'
      : workout.done
        ? 'final'
        : isLocked
          ? 'preview'
          : 'pregame'

  const held = Boolean(scorebug && streak?.fire === 'held')
  const canOpenNext = Boolean(schedule[0] && onOpenUpNext)
  const workoutRef = useTourTarget(
    !held && !starting && !startPending && status !== 'pregame' ? 'workout' : undefined,
    status === 'off'
      ? canOpenNext
        ? 'Preview your next scheduled workout here.'
        : 'Check Program for your next workout.'
      : 'Tap the workout title to review the exercises.'
  )
  // No streak and no day trained this week: nothing to draw, so Today is the boards alone
  const shown = streak && !streakIsEmpty(streak) ? streak : null
  // A finished day and a rest day are the streak's: no board, only what comes next under it
  const hero = !held && (status === 'final' || status === 'off') ? shown : null
  const look = { sport: resolveSportSlug(sport), scheme, athlete, testID: `${testID}-streak` }
  let board: React.ReactNode = null
  let action: React.ReactNode = null
  if (!scorebug) {
    board = (
      <Scoreboard
        status="setup"
        title="Complete your setup"
        note="Answer a few questions and your plan shows up here."
        cells={[]}
        cue={status}
        testID={`${testID}-setup`}
        idPrefix={testID}
      />
    )
    action = (
      <ActionButton
        label="Get Started"
        onPress={onGetStarted}
        sport={sport}
        scheme={scheme}
        testID={`${testID}-primary`}
      />
    )
  } else if (held && streak) {
    board = <StreakHero streak={streak} {...look} />
    action = (
      <YStack gap="$2">
        <ActionButton
          label="I’m back"
          onPress={onBack}
          loading={holdSaving === 'back'}
          loadingLabel="Saving…"
          sport={sport}
          scheme={scheme}
          testID={`${testID}-back`}
        />
        {holdSlow ? (
          <StatusNote center testID={`${testID}-back-slow`}>
            {STILL_SAVING_HOLD}
          </StatusNote>
        ) : null}
      </YStack>
    )
  } else if (hero) {
    board = <StreakHero streak={hero} grow={growStreak} onGrow={onStreakGrown} {...look} />
  } else if (workout) {
    const ticker =
      status === 'preview' && locked
        ? { key: 'Locked', text: locked.text, testID: `${testID}-locked-text` }
        : status === 'pregame'
          ? (() => {
              const t = pregameTicker(resolveSportSlug(sport), workout.firstLift)
              return t ? { ...t, testID: `${testID}-ticker` } : null
            })()
          : null
    board = (
      <Scoreboard
        status={status}
        strip={status === 'pregame' && shown ? <StreakStrip streak={shown} {...look} /> : undefined}
        title={workout.name}
        onOpenTitle={onOpenWorkout}
        titleRef={workoutRef}
        titleDisabled={starting}
        titleLabel={`${workout.name}${workout.done ? ', Done' : ''}. Open workout.`}
        cells={workoutCells(workout, testID)}
        ticker={ticker}
        warmup={
          status === 'pregame' && workout.warmup && onOpenWarmup
            ? { summary: workout.warmup, onPress: starting ? undefined : onOpenWarmup }
            : null
        }
        cue={status}
        testID={`${testID}-workout-card`}
        idPrefix={testID}
      />
    )
    action =
      workout.done || isLocked ? (
        <YStack gap="$1" testID={isLocked ? `${testID}-locked` : undefined}>
          <ActionButton
            label="View Workout"
            onPress={onOpenWorkout}
            sport={sport}
            scheme={scheme}
            testID={`${testID}-primary`}
          />
          {isLocked && locked?.actionLabel && onOpenCheckIn ? (
            <TextAction
              label={locked.actionLabel}
              onPress={onOpenCheckIn}
              testID={`${testID}-locked-action`}
            />
          ) : null}
        </YStack>
      ) : (
        <YStack gap="$2">
          <TourTarget id={!starting && !startPending && onStartWorkout ? 'workout' : undefined}>
            <ActionButton
              ref={!starting && !startPending && onStartWorkout ? startButtonRef : undefined}
              label="Start Workout"
              onPress={onStartWorkout}
              loading={starting}
              loadingLabel="Starting…"
              disabled={startPending}
              sport={sport}
              scheme={scheme}
              testID={`${testID}-primary`}
            />
          </TourTarget>
          {startSlow ? (
            <StatusNote center testID={`${testID}-start-slow`}>
              {STILL_STARTING}
            </StatusNote>
          ) : null}
        </YStack>
      )
  } else {
    board = (
      <Scoreboard
        status="off"
        titleRef={canOpenNext ? undefined : workoutRef}
        title="Rest day"
        cells={offDayCells(schedule[0], testID)}
        // The next session sits on the board and opens its workout; the list
        // under the board then starts at the session after it.
        ticker={
          schedule[0]
            ? {
                key: 'Next',
                text: schedule[0].name,
                sub: schedule[0].meta.split(' · ').find((part) => /\bmin\b/.test(part)) ?? null,
                testID: `${testID}-up-next`,
                ref: onOpenUpNext ? workoutRef : undefined,
                onPress: () => onOpenUpNext?.(schedule[0].templateId, schedule[0].slot),
                accessibilityLabel: `Up next: ${spokenDay(schedule[0])}, ${schedule[0].name}, ${schedule[0].meta}`,
              }
            : null
        }
        cue={status}
        testID={`${testID}-rest`}
        idPrefix={testID}
      />
    )
  }

  return (
    <TrainingScreen
      sport={sport}
      scheme={scheme}
      ground="instrument"
      activeTab="today"
      onSelectTab={onSelectTab}
      hiddenFromAccessibility={hiddenFromAccessibility}
      testID={testID}
    >
      <TodayHeader dateLabel={dateLabel} testID={testID} />

      {checkInSaving ? (
        <StatusNote testID={`${testID}-check-in-saving`}>{STILL_SAVING_CHECK_IN_TODAY}</StatusNote>
      ) : null}
      {scorebug && checkIn && !held ? (
        <CheckInCard
          phase={checkIn.phase}
          next={checkIn.next}
          onPress={onOpenCheckIn}
          testID={testID}
        />
      ) : null}

      {scorebug && askAway && !held ? (
        <AwayQuestion
          onAnswer={onAnswerAway}
          saving={holdSaving !== null}
          slow={holdSlow}
          testID={`${testID}-away`}
        />
      ) : null}

      {board}

      {/* The one action is there from the first frame: only the board makes an entrance. */}
      {action}

      {hero && workout ? (
        <YStack testID={`${testID}-workout-card`}>
          <DoneRow
            name={workout.name}
            onOpen={onOpenWorkout}
            openRef={workoutRef}
            idPrefix={testID}
          />
          <ScheduleRows
            upcoming={schedule}
            onOpen={onOpenUpNext}
            idPrefix={testID}
            heading={null}
            limit={1}
          />
        </YStack>
      ) : null}
      {hero && !workout ? (
        <YStack testID={`${testID}-rest`}>
          {schedule.length > 0 ? (
            <ScheduleRows
              upcoming={schedule}
              onOpen={onOpenUpNext}
              idPrefix={testID}
              heading="Rest day · Up next"
              limit={1}
              firstRef={workoutRef}
            />
          ) : (
            <View ref={workoutRef} collapsable={false}>
              <Overline>Rest day</Overline>
            </View>
          )}
        </YStack>
      ) : null}

      {scorebug && !held && checkIn && checkIn.next && checkIn.preview.length > 0 ? (
        <NextPhasePreview next={checkIn.next} rows={checkIn.preview} testID={testID} />
      ) : null}

      {scorebug && !hero && !held ? (
        <ScheduleRows
          upcoming={schedule}
          onOpen={onOpenUpNext}
          idPrefix={testID}
          shownOnBoard={status === 'off' ? 1 : 0}
        />
      ) : null}
    </TrainingScreen>
  )
}

/**
 * Today (Instrument): the date, then one of three days (DESIGN.md, "The Today
 * scoreboard" and "The streak on Today"). A workout to do is the scoreboard,
 * with the streak small at its top, and the one filled button; its title row
 * opens the workout and its warm-up row a sheet over Today. A finished workout
 * and a rest day are the streak, big, with what comes next under it. A locked
 * phase reads PREVIEW, and before there is a program there is the setup board.
 */
export function TodayScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'today',
  warmupSheet,
  ...rest
}: TodayScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <YStack flex={1}>
        <TodayInner
          sport={sport}
          scheme={scheme}
          testID={testID}
          hiddenFromAccessibility={Boolean(warmupSheet?.open)}
          {...rest}
        />
        {warmupSheet ? (
          <WarmupSheet
            sport={sport}
            scheme={scheme}
            open={warmupSheet.open}
            data={warmupSheet.data}
            athlete={rest.athlete}
            onClose={warmupSheet.onClose}
            testID={`${testID}-warmup-sheet`}
          />
        ) : null}
      </YStack>
    </SystemThemeProvider>
  )
}

/**
 * The pending check-in: one bordered card, pressable end to end, with
 * "Check in ›" in the marker so it reads as the way in. Not a filled button:
 * Start Workout stays the screen's one filled button.
 */
function CheckInCard({
  phase,
  next,
  onPress,
  testID,
}: {
  phase: string
  next: string | null
  onPress?: () => void
  testID: string
}) {
  // After the last phase the check-in starts Build again, on its own
  const line = next ? `A 3-step check-in unlocks ${next}` : 'Check in to start a new Build cycle'
  const roles = useSystemRoles()
  return (
    <YStack testID={`${testID}-check-in`}>
      <ListCard>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel="Start check-in"
          accessibilityHint={`Your ${phase} phase is over. ${line}.`}
          testID={`${testID}-check-in-action`}
          style={({ pressed }) => ({
            ...ROW_PRESS,
            minHeight: MIN_TOUCH + 20,
            opacity: pressed ? 0.72 : 1,
          })}
        >
          <YStack px="$4" py="$3" gap="$2" pointerEvents="none">
            <YStack gap="$0.5">
              <Body fontWeight="600">{`Your ${phase} phase is over`}</Body>
              <Supporting>{line}</Supporting>
            </YStack>
            <XStack items="center" gap="$1">
              <Text fontFamily="$body" fontSize={16} fontWeight="700" color={roles.marker}>
                Start check-in
              </Text>
              <ChevronRight aria-hidden size={18} color={roles.marker} />
            </XStack>
          </YStack>
        </Pressable>
      </ListCard>
    </YStack>
  )
}

/**
 * The next phase's first week while the check-in waits: what the check-in
 * opens, dimmed and locked. Not pressable; the check-in card is the way in.
 */
function NextPhasePreview({
  next,
  rows,
  testID,
}: {
  next: string
  rows: readonly PhasePreviewRow[]
  testID: string
}) {
  const roles = useSystemRoles()
  return (
    <YStack gap="$2" testID={`${testID}-next-phase`}>
      <XStack items="center" justify="space-between" gap="$3">
        <Overline>{`Next · ${next}`}</Overline>
        <XStack items="center" gap="$1.5" aria-hidden>
          <Lock size={12} color={roles.words} opacity={0.62} />
          <Supporting>Unlocks after your check-in</Supporting>
        </XStack>
      </XStack>
      <ListCard>
        <YStack
          accessible
          accessibilityLabel={`Next, ${next}, locked until your check-in: ${rows.map((r) => r.name).join(', ')}.`}
        >
          {rows.map((row, index) => (
            <XStack
              key={row.templateId}
              px="$4"
              minH={MIN_TOUCH + 8}
              items="center"
              gap="$3"
              borderTopWidth={index > 0 ? 1 : 0}
              borderColor={hexWithAlpha(roles.words, DIVIDER_OPACITY)}
              testID={`${testID}-next-phase-${index}`}
            >
              {/* Dimmed in the text, not the row: a faded row stacks on Supporting's own
                  muted opacity and drops the meta under 4.5:1. */}
              <Body flex={1} fontWeight="600" opacity={MUTED_OPACITY} numberOfLines={1}>
                {row.name}
              </Body>
              <Supporting numeric>{row.meta.split(' · ')[0]}</Supporting>
            </XStack>
          ))}
        </YStack>
      </ListCard>
    </YStack>
  )
}
