import React from 'react'
import { YStack } from 'tamagui'
import { formatWorkoutClock } from '../../../hooks/useSessionClock'
import { DISCARD_FAILED } from '../../../lib/saveMessages'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { PausedLift, ScorebugData, SessionClockData } from '../../../lib/trainingScreens'
import {
  ActionButton,
  Body,
  DIVIDER_OPACITY,
  SectionTitle,
  StatusNote,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  useSystemRoles,
  type SystemTabId,
} from '../../system'
import { TodayHeader } from './TodayScreen'
import { Scoreboard, type ReadoutCell } from './TodayScoreboard'
import { Scrim, TrainingScreen } from './TrainingParts'

const DISCARD_TITLE = 'Discard this workout?'

export interface TodayPausedScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  /** "Wednesday, Nov 25" */
  dateLabel: string
  scorebug: ScorebugData | null
  workoutName: string
  /** Lifts logged so far. */
  doneCount: number
  /** Lifts in the session. */
  total: number
  elapsedMinutes: number
  /** The session's lifts in order. The first one not done is next. */
  lifts: readonly PausedLift[]
  /**
   * The session's clock. `pausedAt` set: the athlete paused it, the board
   * reads PAUSED and the clock stands still. Unset: it is running, LIVE.
   * Without it the board shows the elapsed minutes, still.
   */
  clock?: SessionClockData | null
  /** True while Resume or Discard is in flight. */
  busy?: boolean
  /** The last discard failed: said in the dialog, or under the buttons once it is closed. */
  discardFailed?: boolean
  /** What `busy` is waiting for, once that is slow. */
  note?: string | null
  /** Shows the dialog that asks before the session is thrown away. */
  confirmingDiscard?: boolean
  onResumeWorkout?: () => void
  /** The text action: asks first (see `confirmingDiscard`). */
  onDiscardWorkout?: () => void
  onConfirmDiscard?: () => void
  onKeepWorkout?: () => void
  onSelectTab?: (tab: SystemTabId) => void
  testID?: string
}

function DiscardDialog({
  busy,
  failed,
  onConfirmDiscard,
  onKeepWorkout,
  testID,
}: {
  busy: boolean
  failed: boolean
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
          <Body>The sets you logged won’t count. You can start this workout fresh any time.</Body>
          {failed ? (
            <StatusNote testID={`${testID}-discard-failed`}>{DISCARD_FAILED}</StatusNote>
          ) : null}
        </YStack>
        <YStack gap="$1">
          <ActionButton
            label="Discard"
            onPress={onConfirmDiscard}
            loading={busy}
            testID={`${testID}-discard-confirm`}
          />
          <TextAction
            label="Keep it"
            onPress={onKeepWorkout}
            disabled={busy}
            testID={`${testID}-keep`}
          />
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
  clock,
  busy = false,
  discardFailed = false,
  note = null,
  confirmingDiscard = false,
  onResumeWorkout,
  onDiscardWorkout,
  onConfirmDiscard,
  onKeepWorkout,
  onSelectTab,
  testID,
}: Required<Pick<TodayPausedScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<TodayPausedScreenProps, 'sport' | 'scheme' | 'testID'>) {
  const below = note ?? (discardFailed && !confirmingDiscard ? DISCARD_FAILED : null)
  const next = lifts.find((lift) => lift.status === 'next')
  // Told from the session itself: paused only when the athlete paused it.
  const running = Boolean(clock && clock.pausedAt === undefined)
  const status = running ? 'live' : 'paused'
  const on = total > 0 ? Math.min(total, doneCount + 1) : 0
  const cells: ReadoutCell[] = [
    clock
      ? { title: 'Clock', value: { clock }, label: 'Clock', testID: `${testID}-clock` }
      : {
          title: 'Clock',
          value: formatWorkoutClock(elapsedMinutes * 60),
          label: `Clock, ${elapsedMinutes} minutes`,
          testID: `${testID}-clock`,
        },
    ...(total > 0
      ? [
          {
            title: 'Exercise',
            value: `${on}/${total}`,
            label: `Exercise ${on} of ${total}`,
            testID: `${testID}-exercise`,
          },
        ]
      : []),
  ]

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
              failed={discardFailed}
              onConfirmDiscard={onConfirmDiscard}
              onKeepWorkout={onKeepWorkout}
              testID={testID}
            />
          </>
        ) : null
      }
      testID={testID}
    >
      <TodayHeader dateLabel={dateLabel} scorebug={scorebug} testID={testID} />

      <Scoreboard
        status={status}
        title={workoutName}
        cells={cells}
        ticker={
          next
            ? {
                key: running ? 'Now' : 'Next',
                text: next.name,
                // The real model carries the prescription; a load joins it when there is one
                sub: next.load ? `${next.prescription} · ${next.load}` : next.prescription,
                testID: `${testID}-next`,
              }
            : null
        }
        cue={status}
        testID={`${testID}-scoreboard`}
        idPrefix={testID}
      />

      {/* The one action is there from the first frame: only the board makes an entrance. */}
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
        {below ? <StatusNote testID={`${testID}-note`}>{below}</StatusNote> : null}
      </YStack>
    </TrainingScreen>
  )
}

/**
 * Today with a session under way (Instrument): the scoreboard reads LIVE with
 * the active-time clock ticking while the session runs, PAUSED with the clock
 * still once the athlete paused it, and which exercise is next. The one filled
 * button resumes; discarding is a text action that asks first.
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
