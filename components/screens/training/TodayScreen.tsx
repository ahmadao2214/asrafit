import React from 'react'
import { Pressable } from 'react-native'
import { ChevronRight } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import type {
  CheckInData,
  ScorebugData,
  TodayWorkoutData,
  UpNextData,
} from '../../../lib/trainingScreens'
import {
  ActionButton,
  Body,
  Caption,
  Divider,
  Overline,
  SectionTitle,
  Supporting,
  SystemThemeProvider,
  TextAction,
  Title,
  useSystemRoles,
  type SystemTabId,
} from '../../system'
import { DoneWord, ListCard, MIN_TOUCH, TrainingScreen, ROW_PRESS } from './TrainingParts'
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
  /** A finished phase waiting on the check-in. */
  checkIn?: CheckInData | null
  /** Start Workout is starting the session: the button shows it and takes no second press. */
  starting?: boolean
  /**
   * Whether today's workout is already done, or its phase open, is still
   * loading: Start Workout waits (disabled) so it can't start a redo or a
   * locked workout.
   */
  startPending?: boolean
  /**
   * Today's workout is in a locked phase: the card reads only. This reason
   * (the workout detail's notice) takes Start Workout's place, and the one
   * button opens the workout to preview it.
   */
  locked?: { text: string; actionLabel?: string } | null
  /** The warm-up, opened over Today from the card's warm-up row. Reading only. */
  warmupSheet?: { open: boolean; data: WarmupSheetData | null; onClose?: () => void } | null
  /** Start Workout: starts the session and opens it. */
  onStartWorkout?: () => void
  /** The card's title row, and View Workout once done: the workout detail. */
  onOpenWorkout?: () => void
  /** The warm-up row on the card: opens the warm-up sheet. */
  onOpenWarmup?: () => void
  onOpenUpNext?: () => void
  onOpenCheckIn?: () => void
  /** No program yet: start the setup. */
  onGetStarted?: () => void
  onSelectTab?: (tab: SystemTabId) => void
  /** Dev builds only: long-press on the date opens the Today lab. */
  onLongPressDate?: () => void
  testID?: string
}

/**
 * Header shared by Today and Today paused: one row, the date on the left and
 * the plan week on the right, both Overline (the week tabular). It reads as
 * one heading, "Wednesday, Nov 25, week 4". With no program yet the week is
 * absent and the date stays where it is. No screen title; the tab bar
 * already says Today, and the tab bar opens Program.
 */
export function TodayHeader({
  dateLabel,
  scorebug,
  onLongPress,
  testID,
}: {
  dateLabel: string
  scorebug: ScorebugData | null
  /** Dev builds only: the way into the Today lab. Production passes nothing. */
  onLongPress?: () => void
  testID: string
}) {
  const week = scorebug ? `Week ${scorebug.week}` : null
  const heading = (
    // One id on both Today screens: the Maestro flows wait for it, paused or not.
    <XStack
      testID="today-heading"
      accessible
      accessibilityRole="header"
      accessibilityLabel={week ? `${dateLabel}, ${week.toLowerCase()}` : dateLabel}
      items="center"
      justify="space-between"
      gap="$3"
    >
      <Overline testID={`${testID}-date`} shrink={1}>
        {dateLabel}
      </Overline>
      {week ? (
        <Overline numeric testID={`${testID}-week`} shrink={0}>
          {week}
        </Overline>
      ) : null}
    </XStack>
  )
  if (!onLongPress) return heading
  return (
    <Pressable onLongPress={onLongPress} delayLongPress={600} accessible={false} testID={`${testID}-heading-press`}>
      {heading}
    </Pressable>
  )
}

function WorkoutCard({
  sport,
  scheme,
  workout,
  starting,
  startPending,
  locked,
  onStartWorkout,
  onOpenWorkout,
  onOpenWarmup,
  onOpenCheckIn,
  testID,
}: {
  sport: Sport | string
  scheme: Scheme
  workout: TodayWorkoutData
  starting: boolean
  startPending: boolean
  locked: { text: string; actionLabel?: string } | null
  onStartWorkout?: () => void
  onOpenWorkout?: () => void
  onOpenWarmup?: () => void
  onOpenCheckIn?: () => void
  testID: string
}) {
  const roles = useSystemRoles()

  return (
    <ListCard testID={`${testID}-workout-card`}>
      <YStack p="$4" gap="$3">
        {/* The name and its numbers read as one group; the action keeps its own space. */}
        <YStack gap="$1">
          <Pressable
            onPress={starting ? undefined : onOpenWorkout}
            testID={`${testID}-open-workout`}
            accessibilityRole="button"
            accessibilityLabel={`${workout.name}${workout.done ? ', Done' : ''}. Open workout.`}
            style={{ ...ROW_PRESS, minHeight: MIN_TOUCH, justifyContent: 'center' }}
          >
            <XStack items="center" justify="space-between" gap="$3" pointerEvents="none">
              <YStack flex={1}>
                <SectionTitle testID={`${testID}-workout-name`}>{workout.name}</SectionTitle>
              </YStack>
              {workout.done ? <DoneWord testID={`${testID}-workout-done`} /> : null}
              <YStack aria-hidden>
                <ChevronRight size={20} color={roles.words} />
              </YStack>
            </XStack>
          </Pressable>
          <XStack gap="$6" testID={`${testID}-workout-stats`}>
            {workout.minutes !== null ? (
              <YStack>
                <Title numeric testID={`${testID}-minutes`}>
                  {String(workout.minutes)}
                </Title>
                <Supporting>min</Supporting>
              </YStack>
            ) : null}
            <YStack>
              <Title numeric testID={`${testID}-exercises`}>
                {String(workout.exerciseCount)}
              </Title>
              <Supporting>{workout.exerciseCount === 1 ? 'exercise' : 'exercises'}</Supporting>
            </YStack>
          </XStack>
        </YStack>

        {workout.warmup && onOpenWarmup ? (
          <>
            <Divider sport={sport} scheme={scheme} />
            <Pressable
              onPress={starting ? undefined : onOpenWarmup}
              testID={`${testID}-warmup`}
              accessibilityRole="button"
              accessibilityLabel={`Warm-up, ${workout.warmup.replace(/ · /g, ', ')}. Open warm-up.`}
              style={{ ...ROW_PRESS, minHeight: MIN_TOUCH, justifyContent: 'center' }}
            >
              <XStack items="center" gap="$3" pointerEvents="none">
                <Body flex={1} fontWeight="600">
                  Warm-up
                </Body>
                <Supporting numeric>{workout.warmup}</Supporting>
                <YStack aria-hidden>
                  <ChevronRight size={18} color={roles.words} />
                </YStack>
              </XStack>
            </Pressable>
          </>
        ) : null}

        {!workout.done && locked ? (
          <YStack gap="$1" testID={`${testID}-locked`}>
            <Body testID={`${testID}-locked-text`}>{locked.text}</Body>
            {locked.actionLabel && onOpenCheckIn ? (
              <XStack>
                <TextAction
                  label={locked.actionLabel}
                  onPress={onOpenCheckIn}
                  testID={`${testID}-locked-action`}
                />
              </XStack>
            ) : null}
          </YStack>
        ) : null}

        {workout.done || locked ? (
          <ActionButton
            label="View Workout"
            onPress={onOpenWorkout}
            sport={sport}
            scheme={scheme}
            testID={`${testID}-primary`}
          />
        ) : (
          <ActionButton
            label="Start Workout"
            onPress={onStartWorkout}
            loading={starting}
            loadingLabel="Starting…"
            disabled={startPending}
            sport={sport}
            scheme={scheme}
            testID={`${testID}-primary`}
          />
        )}
      </YStack>
    </ListCard>
  )
}

function TodayInner({
  sport,
  scheme,
  dateLabel,
  scorebug,
  workout,
  upNext,
  checkIn,
  starting = false,
  startPending = false,
  locked = null,
  onStartWorkout,
  onOpenWorkout,
  onOpenWarmup,
  onOpenUpNext,
  onOpenCheckIn,
  onGetStarted,
  onSelectTab,
  onLongPressDate,
  hiddenFromAccessibility = false,
  testID,
}: Required<Pick<TodayScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<TodayScreenProps, 'sport' | 'scheme' | 'testID' | 'warmupSheet'> & {
    hiddenFromAccessibility?: boolean
  }) {
  const roles = useSystemRoles()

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
      <TodayHeader dateLabel={dateLabel} scorebug={scorebug} onLongPress={onLongPressDate} testID={testID} />

      {!scorebug ? (
        <ListCard testID={`${testID}-setup`}>
          <YStack p="$4" gap="$3">
            <YStack gap="$1">
              <SectionTitle>Complete your setup</SectionTitle>
              <Supporting>Answer a few questions and your plan shows up here.</Supporting>
            </YStack>
            <ActionButton
              label="Get Started"
              onPress={onGetStarted}
              sport={sport}
              scheme={scheme}
              testID={`${testID}-primary`}
            />
          </YStack>
        </ListCard>
      ) : null}

      {scorebug && checkIn ? (
        <ListCard testID={`${testID}-check-in`}>
          <YStack px="$4" pt="$3" pb="$1" gap="$0.5">
            <Body fontWeight="600">{`Your ${checkIn.phase} block is over`}</Body>
            <Supporting>{"Check in to choose what's next"}</Supporting>
            <TextAction
              label="Check in"
              onPress={onOpenCheckIn}
              testID={`${testID}-check-in-action`}
            />
          </YStack>
        </ListCard>
      ) : null}

      {scorebug && workout ? (
        <WorkoutCard
          sport={sport}
          scheme={scheme}
          workout={workout}
          starting={starting}
          startPending={startPending}
          locked={locked}
          onStartWorkout={onStartWorkout}
          onOpenWorkout={onOpenWorkout}
          onOpenWarmup={onOpenWarmup}
          onOpenCheckIn={onOpenCheckIn}
          testID={testID}
        />
      ) : null}

      {scorebug && !workout ? (
        <ListCard testID={`${testID}-rest`}>
          <YStack p="$4" gap="$0.5">
            <SectionTitle>Rest day</SectionTitle>
            <Supporting>No session today. Recover and come back for the next one.</Supporting>
          </YStack>
        </ListCard>
      ) : null}

      {upNext ? (
        <YStack gap="$2">
          <Overline>Up next</Overline>
          <ListCard testID={`${testID}-up-next`}>
            <Pressable
              onPress={onOpenUpNext}
              accessibilityRole="button"
              accessibilityLabel={`Up next: ${upNext.dayName} ${upNext.date}, ${upNext.name}${
                upNext.meta ? `, ${upNext.meta}` : ''
              }`}
              style={{ ...ROW_PRESS, minHeight: 64, justifyContent: 'center' }}
            >
              <XStack px="$4" py="$2.5" gap="$4" items="center" pointerEvents="none">
                <YStack items="center" minW={32}>
                  <Caption>{upNext.dayShort}</Caption>
                  <SectionTitle numeric accessibilityRole="text">
                    {String(upNext.date)}
                  </SectionTitle>
                </YStack>
                <YStack flex={1} gap="$0.5">
                  <Body fontWeight="600">{upNext.name}</Body>
                  {upNext.meta ? <Supporting numeric>{upNext.meta}</Supporting> : null}
                </YStack>
                <YStack aria-hidden>
                  <ChevronRight size={20} color={roles.words} />
                </YStack>
              </XStack>
            </Pressable>
          </ListCard>
        </YStack>
      ) : null}
    </TrainingScreen>
  )
}

/**
 * Today (Instrument). No play. The scorebug, today's session, and the one
 * filled button: Start Workout. The card names the workout and how long it
 * runs; its lifts are one tap away on the title row. The warm-up row opens
 * the warm-up in a sheet over Today.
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
            onClose={warmupSheet.onClose}
            testID={`${testID}-warmup-sheet`}
          />
        ) : null}
      </YStack>
    </SystemThemeProvider>
  )
}
