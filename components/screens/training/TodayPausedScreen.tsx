import React from 'react'
import { ArrowRight, Check, Circle } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { PausedLift, ScorebugData } from '../../../lib/trainingScreens'
import {
  ActionButton,
  Body,
  DIVIDER_OPACITY,
  Divider,
  Overline,
  SectionTitle,
  Supporting,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  useSystemRoles,
  type SystemTabId,
} from '../../system'
import { TodayHeader } from './TodayScreen'
import { ListCard, Scrim, TrainingScreen } from './TrainingParts'

const DISCARD_TITLE = 'Discard this workout?'

const STATUS_WORD: Record<PausedLift['status'], string> = {
  done: 'Done',
  next: 'Next',
  later: 'Up later',
}

export interface TodayPausedScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  /** "Wednesday, Nov 25" */
  dateLabel: string
  scorebug: ScorebugData | null
  workoutName: string
  /** Lifts logged before the pause. */
  doneCount: number
  /** Lifts in the session. */
  total: number
  elapsedMinutes: number
  /** The session's lifts in order. The first one not done is next. */
  lifts: readonly PausedLift[]
  /** True while Resume or Discard is in flight. */
  busy?: boolean
  /** Shows the dialog that asks before the session is thrown away. */
  confirmingDiscard?: boolean
  onResumeWorkout?: () => void
  /** The text action: asks first (see `confirmingDiscard`). */
  onDiscardWorkout?: () => void
  onConfirmDiscard?: () => void
  onKeepWorkout?: () => void
  onSelectTab?: (tab: SystemTabId) => void
  /** Dev builds only: long-press on the date opens the Today lab. */
  onLongPressDate?: () => void
  testID?: string
}

function DiscardDialog({
  busy,
  onConfirmDiscard,
  onKeepWorkout,
  testID,
}: {
  busy: boolean
  onConfirmDiscard?: () => void
  onKeepWorkout?: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  return (
    <YStack position="absolute" t={0} r={0} b={0} l={0} justify="center" px="$4">
      <YStack
        testID={`${testID}-discard-dialog`}
        role="alertdialog"
        aria-modal
        aria-label={DISCARD_TITLE}
        accessibilityViewIsModal
        bg={roles.instrumentBackground}
        rounded={RADIUS_ROLES.sheet}
        borderWidth={1}
        borderColor={hexWithAlpha(roles.words, DIVIDER_OPACITY)}
        p="$4"
        gap="$3"
      >
        <YStack gap="$1.5">
          <SectionTitle>{DISCARD_TITLE}</SectionTitle>
          <Body>{"The sets you logged won't count. You can start this workout fresh any time."}</Body>
        </YStack>
        <YStack gap="$1">
          <ActionButton
            label="Discard"
            onPress={onConfirmDiscard}
            loading={busy}
            testID={`${testID}-discard-confirm`}
          />
          <TextAction label="Keep it" onPress={onKeepWorkout} disabled={busy} testID={`${testID}-keep`} />
        </YStack>
      </YStack>
    </YStack>
  )
}

function TodayPausedInner({
  sport,
  scheme,
  dateLabel,
  scorebug,
  workoutName,
  doneCount,
  total,
  elapsedMinutes,
  lifts,
  busy = false,
  confirmingDiscard = false,
  onResumeWorkout,
  onDiscardWorkout,
  onConfirmDiscard,
  onKeepWorkout,
  onSelectTab,
  onLongPressDate,
  testID,
}: Required<Pick<TodayPausedScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<TodayPausedScreenProps, 'sport' | 'scheme' | 'testID'>) {
  const roles = useSystemRoles()
  const next = lifts.find((lift) => lift.status === 'next')
  const elapsed = `${elapsedMinutes} min elapsed`
  const progress =
    total > 0 ? `${doneCount} of ${total} ${total === 1 ? 'exercise' : 'exercises'} · ${elapsed}` : elapsed

  return (
    <TrainingScreen
      sport={sport}
      scheme={scheme}
      ground="instrument"
      activeTab="today"
      onSelectTab={onSelectTab}
      hiddenFromAccessibility={confirmingDiscard}
      overlay={
        confirmingDiscard ? (
          <>
            <Scrim testID={`${testID}-scrim`} />
            <DiscardDialog
              busy={busy}
              onConfirmDiscard={onConfirmDiscard}
              onKeepWorkout={onKeepWorkout}
              testID={testID}
            />
          </>
        ) : null
      }
      testID={testID}
    >
      <TodayHeader dateLabel={dateLabel} scorebug={scorebug} onLongPress={onLongPressDate} testID={testID} />

      <ListCard testID={`${testID}-paused-card`}>
        <YStack p="$4" gap="$3">
          <YStack gap="$1">
            <Overline testID={`${testID}-paused-label`}>In progress · Paused</Overline>
            <SectionTitle>{workoutName}</SectionTitle>
            <Supporting numeric testID={`${testID}-progress`}>
              {progress}
            </Supporting>
          </YStack>

          {next ? (
            <YStack gap="$0.5" testID={`${testID}-next`}>
              <Overline>Next</Overline>
              <Body fontWeight="600">{next.name}</Body>
              <Supporting numeric>{next.load ? `${next.prescription} · ${next.load}` : next.prescription}</Supporting>
            </YStack>
          ) : null}

          <YStack gap="$1">
            <ActionButton
              label="Resume Workout"
              onPress={onResumeWorkout}
              disabled={busy || confirmingDiscard}
              sport={sport}
              scheme={scheme}
              testID={`${testID}-primary`}
            />
            <TextAction
              label="Discard workout"
              onPress={onDiscardWorkout}
              disabled={busy || confirmingDiscard}
              sport={sport}
              scheme={scheme}
              testID={`${testID}-discard`}
            />
          </YStack>
        </YStack>
      </ListCard>

      {lifts.length > 0 ? (
        <YStack gap="$2">
          <Overline>{"Today's session"}</Overline>
          <ListCard testID={`${testID}-session-list`}>
            {lifts.map((lift, index) => {
              const isDone = lift.status === 'done'
              const isNext = lift.status === 'next'
              const Glyph = isDone ? Check : isNext ? ArrowRight : Circle
              return (
                <YStack key={lift.id}>
                  {index > 0 ? <Divider sport={sport} scheme={scheme} inset={16} /> : null}
                  <XStack
                    testID={`${testID}-session-${lift.id}`}
                    minH={44}
                    px="$4"
                    py="$2"
                    gap="$3"
                    items="center"
                    accessible
                    accessibilityLabel={`${lift.name}, ${lift.prescription}, ${STATUS_WORD[lift.status]}`}
                  >
                    <YStack aria-hidden width={18} items="center">
                      <Glyph size={isNext ? 18 : 16} color={isNext ? roles.marker : roles.words} />
                    </YStack>
                    <Body flex={1} fontWeight={isNext ? '700' : '400'}>
                      {lift.name}
                    </Body>
                    <Body numeric fontWeight={isNext ? '700' : '400'}>
                      {isDone ? `${lift.prescription} · Done` : lift.prescription}
                    </Body>
                  </XStack>
                </YStack>
              )
            })}
          </ListCard>
        </YStack>
      ) : null}
    </TrainingScreen>
  )
}

/**
 * Today with a paused session (Instrument). No play. The one filled button
 * resumes; discarding is a text action.
 */
export function TodayPausedScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'today-paused',
  ...rest
}: TodayPausedScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <TodayPausedInner sport={sport} scheme={scheme} testID={testID} {...rest} />
    </SystemThemeProvider>
  )
}
