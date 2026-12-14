import React from 'react'
import { Check } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { ReviewLift, WorkoutReviewData } from '../../../lib/workoutScreens'
import {
  Body,
  Display,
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
  /** The flag at the end of the top bar: report a problem with this workout. */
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
        {/* The tick marks a finished lift; the word carries the status either way */}
        <YStack aria-hidden width={18} pt="$0.5" opacity={done ? 1 : 0}>
          <Check size={18} color={roles.words} />
        </YStack>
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
          <Body fontWeight="600" testID={`${testID}-lift-${lift.id}-status`}>
            {lift.status}
          </Body>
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
        <TextAction label="Do workout again" onPress={onDoAgain} testID={`${testID}-again`} />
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
