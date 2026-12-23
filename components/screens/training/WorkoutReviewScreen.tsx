import React from 'react'
import { Check } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import { STILL_STARTING } from '../../../lib/saveMessages'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { ReviewLift, WorkoutReviewData } from '../../../lib/workoutScreens'
import {
  Body,
  Display,
  StatusNote,
  Supporting,
  SystemThemeProvider,
  TextAction,
  useSystemRoles,
} from '../../system'
import { DetailTopBar, ListCard, TrainingScreen } from './TrainingParts'

export interface WorkoutReviewScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  data: WorkoutReviewData
  onBack?: () => void
  /** Left out when the workout can't be done again (a locked phase). */
  onDoAgain?: () => void
  /** That start is on its way, and once it is slow a line says so. */
  starting?: boolean
  startSlow?: boolean
  /** The bug button at the end of the top bar: report a problem with this workout. */
  onReport?: () => void
  testID?: string
}

/** One lift, read aloud as one line: what was done, then how it went against the plan. */
function liftLabel(lift: ReviewLift): string {
  return [lift.name, lift.logged, lift.status, lift.shortfall, lift.plan].filter(Boolean).join(', ')
}

/**
 * One lift: what the athlete did on the left (the name, the logged line, and
 * for a Partial lift what fell short), how it went on the right (the status,
 * the plan under it). The name and the status lead; the rest supports.
 */
function ReviewRow({ lift, testID }: { lift: ReviewLift; testID: string }) {
  const roles = useSystemRoles()
  const done = lift.status === 'Done'
  return (
    <ListCard testID={`${testID}-lift-${lift.id}`}>
      <XStack
        minH={68}
        px="$4"
        py="$2.5"
        gap="$3"
        items="flex-start"
        accessible
        accessibilityLabel={liftLabel(lift)}
      >
        <YStack flex={1} minW={0} gap="$0.5">
          <Body fontWeight="600">{lift.name}</Body>
          <Supporting numeric testID={`${testID}-lift-${lift.id}-logged`}>
            {lift.logged}
          </Supporting>
          {lift.shortfall ? (
            <Supporting numeric testID={`${testID}-lift-${lift.id}-shortfall`}>
              {lift.shortfall}
            </Supporting>
          ) : null}
        </YStack>
        <YStack items="flex-end" gap="$0.5" shrink={0} maxW="45%">
          {done ? (
            <YStack aria-hidden testID={`${testID}-lift-${lift.id}-done`}>
              <Check size={18} color={roles.words} />
            </YStack>
          ) : (
            <Body fontWeight="600" testID={`${testID}-lift-${lift.id}-status`}>
              {lift.status}
            </Body>
          )}
          {lift.plan ? (
            <Supporting numeric text="right" testID={`${testID}-lift-${lift.id}-plan`}>
              {lift.plan}
            </Supporting>
          ) : null}
        </YStack>
      </XStack>
    </ListCard>
  )
}

function WorkoutReviewInner({
  sport,
  scheme,
  data,
  onBack,
  onDoAgain,
  starting = false,
  startSlow = false,
  onReport,
  testID,
}: Required<Pick<WorkoutReviewScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<WorkoutReviewScreenProps, 'sport' | 'scheme' | 'testID'>) {
  return (
    <TrainingScreen sport={sport} scheme={scheme} ground="instrument" testID={testID}>
      <YStack gap="$2">
        <DetailTopBar
          context={data.context}
          onBack={onBack}
          onReport={onReport}
          reportLabel="Report a problem with this workout"
          testID={testID}
        />
        <Display testID={`${testID}-title`}>{data.name}</Display>
        <Body numeric>{data.meta}</Body>
      </YStack>

      {/* One list: each lift beside its plan. No plan line when the workout is gone. */}
      <YStack gap="$2" testID={`${testID}-lifts`}>
        {data.lifts.map((lift) => (
          <ReviewRow key={lift.id} lift={lift} testID={testID} />
        ))}
      </YStack>

      {onDoAgain ? (
        <YStack>
          <TextAction
            label="Do workout again"
            onPress={onDoAgain}
            disabled={starting}
            testID={`${testID}-again`}
          />
          {startSlow ? (
            <StatusNote testID={`${testID}-start-slow`}>{STILL_STARTING}</StatusNote>
          ) : null}
        </YStack>
      ) : null}
    </TrainingScreen>
  )
}

/**
 * Workout detail, completed review (Instrument). No play. Each lift reads
 * Done in the words colour; the only action is text.
 */
export function WorkoutReviewScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'workout-review',
  ...rest
}: WorkoutReviewScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <WorkoutReviewInner sport={sport} scheme={scheme} testID={testID} {...rest} />
    </SystemThemeProvider>
  )
}
