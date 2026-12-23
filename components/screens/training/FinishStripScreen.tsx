import React, { useState } from 'react'
import { Check } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import { useOfflineLine } from '../../../hooks/useOffline'
import { FINISH_FAILED, STILL_FINISHING, STILL_FINISHING_OFFLINE } from '../../../lib/saveMessages'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import { CoachSealBoard } from '../../board/CoachSealBoard'
import {
  ActionButton,
  Body,
  DIVIDER_OPACITY,
  Display,
  Divider,
  Overline,
  StatusNote,
  Supporting,
  SystemThemeProvider,
  TextAction,
  Title,
  hexWithAlpha,
  useSystemRoles,
} from '../../system'
import { ListCard, TrainingScreen } from './TrainingParts'
import {
  finishClapDeckOf,
  type FinishData,
  type FinishSaveState,
} from '../../../lib/workoutScreens'
import { ExecuteDialog, type ExecuteDialogProps } from './ExecutePauseScreen'

export interface FinishStripScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  data: FinishData
  onDone?: () => void
  saveState?: FinishSaveState
  /** Done is waiting for the save. */
  finishing?: boolean
  /** The save is slow: Done no longer waits for it, and a line says so. */
  slow?: boolean
  /** The save failed: leave the workout paused, for Today to resume. */
  onFinishLater?: () => void
  /** That pause is on its way. */
  leaving?: boolean
  /** A dialog over the summary, such as the check-in a finished block calls for. */
  prompt?: Omit<ExecuteDialogProps, 'testID'> | null
  testID?: string
}

function FinishStripInner({
  sport,
  scheme,
  data,
  onDone,
  saveState = 'saved',
  finishing = false,
  slow = false,
  onFinishLater,
  leaving = false,
  prompt,
  testID,
}: Required<Pick<FinishStripScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<FinishStripScreenProps, 'sport' | 'scheme' | 'testID'>) {
  const roles = useSystemRoles()
  const deck = finishClapDeckOf(data)
  // A finger on the board turns the seal: the summary doesn't scroll under it
  const [boardHeld, setBoardHeld] = useState(false)
  const failed = saveState === 'failed'
  // In the pinned footer, beside what they explain: the summary scrolls
  const offline = useOfflineLine()
  const stillFinishing = offline ? STILL_FINISHING_OFFLINE : STILL_FINISHING
  const note = failed ? FINISH_FAILED : slow && saveState === 'saving' ? stillFinishing : null
  const footer = (
    <YStack gap="$2">
      {note ? <StatusNote testID={`${testID}-note`}>{note}</StatusNote> : null}
      <YStack gap="$1">
        <ActionButton
          label={failed ? 'Try again' : 'Done'}
          onPress={onDone}
          loading={finishing}
          disabled={leaving}
          sport={sport}
          scheme={scheme}
          testID={`${testID}-primary`}
        />
        {failed && onFinishLater ? (
          <TextAction
            label="Finish later"
            onPress={onFinishLater}
            disabled={finishing || leaving}
            sport={sport}
            scheme={scheme}
            testID={`${testID}-later`}
          />
        ) : null}
      </YStack>
    </YStack>
  )
  // The frozen sets belong to this device. Only History can show which
  // edits made it into a session that was already complete when we saved.
  if (saveState === 'alreadyCompleted') {
    return (
      <TrainingScreen
        sport={sport}
        scheme={scheme}
        ground="instrument"
        testID={testID}
        footer={footer}
      >
        <Display testID={`${testID}-title`}>Workout already complete</Display>
        <Body>This device couldn’t save your changes. Check History to see the saved sets.</Body>
      </TrainingScreen>
    )
  }
  return (
    <TrainingScreen
      sport={sport}
      scheme={scheme}
      ground="instrument"
      scroll={{ scrollEnabled: !boardHeld }}
      testID={testID}
      hiddenFromAccessibility={Boolean(prompt)}
      overlay={prompt ? <ExecuteDialog {...prompt} testID={`${testID}-prompt`} /> : undefined}
      footer={footer}
    >
      <YStack gap="$0.5">
        <Display testID={`${testID}-title`}>
          {saveState === 'saving'
            ? 'Saving session…'
            : saveState === 'failed'
              ? 'Session not saved'
              : 'Session complete'}
        </Display>
        <Supporting>{data.subtitle}</Supporting>
      </YStack>

      <ListCard testID={`${testID}-stats`}>
        <XStack px="$2" py="$3">
          {data.stats.map((stat, index) => (
            <XStack key={stat.label} flex={1}>
              {index > 0 ? (
                <YStack
                  width={1}
                  self="stretch"
                  bg={hexWithAlpha(roles.words, DIVIDER_OPACITY)}
                  aria-hidden
                />
              ) : null}
              <YStack
                flex={1}
                px="$3"
                gap="$0.5"
                accessible
                accessibilityLabel={`${stat.value} ${stat.label}`}
              >
                <Title numeric>{stat.value}</Title>
                <Supporting>{stat.label}</Supporting>
              </YStack>
            </XStack>
          ))}
        </XStack>
      </ListCard>

      {/* The strip: a Pure Board on boardSurface. A hand-drawn Coach Seal closes around the day's best number. */}
      <YStack rounded={RADIUS_ROLES.container} overflow="hidden" testID={`${testID}-strip-frame`}>
        <CoachSealBoard
          sport={sport}
          scheme={scheme}
          deck={deck}
          onTouchingChange={setBoardHeld}
          testID={`${testID}-strip`}
        />
      </YStack>

      <Body testID={`${testID}-message`}>{data.message}</Body>

      <YStack gap="$2">
        <Overline>Logged</Overline>
        <ListCard testID={`${testID}-logged`}>
          {data.logged.map((lift, index) => (
            <YStack key={lift.id}>
              {index > 0 ? <Divider sport={sport} scheme={scheme} inset={16} /> : null}
              <XStack
                minH={44}
                px="$4"
                gap="$3"
                items="center"
                accessible
                accessibilityLabel={`${lift.name}, ${lift.detail}${lift.done ? ', Done' : ''}`}
              >
                {/* The tick marks a logged lift; an unlogged one says so in words */}
                <YStack aria-hidden width={16} opacity={lift.done ? 1 : 0}>
                  <Check size={16} color={roles.words} />
                </YStack>
                <Body flex={1} py="$2">
                  {lift.name}
                </Body>
                <Supporting numeric shrink={1} maxW="50%" text="right" py="$2">
                  {lift.detail}
                </Supporting>
              </XStack>
            </YStack>
          ))}
        </ListCard>
      </YStack>
    </TrainingScreen>
  )
}

/**
 * Finish strip (Instrument summary, with a strip). The summary ground is
 * `instrumentBackground`; the strip is a Pure Board on `boardSurface` where a
 * hand-drawn Coach Seal closes around the day's best number, and a tap or a
 * flick flips it to the next card of the deck. No confetti, not its own route.
 */
export function FinishStripScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'finish-strip',
  ...rest
}: FinishStripScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <FinishStripInner sport={sport} scheme={scheme} testID={testID} {...rest} />
    </SystemThemeProvider>
  )
}
