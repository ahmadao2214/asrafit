import React from 'react'
import { Check } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import { STILL_STARTING } from '../../../lib/saveMessages'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import { TYPE_SCALE } from '../../../lib/typeScale'
import type { ReviewLift, WorkoutReviewData } from '../../../lib/workoutScreens'
import type { FeedbackOrigin } from '../../feedback'
import {
  Body,
  Display,
  MAX_FONT_SCALE,
  StatusNote,
  Supporting,
  SystemThemeProvider,
  TextAction,
  useFontScale,
  useSystemRoles,
} from '../../system'
import { ExercisePicture } from './ExercisePicture'
import { DetailTopBar, ListCard, TrainingScreen, WordsAndValue } from './TrainingParts'

export interface WorkoutReviewScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  data: WorkoutReviewData
  /** Which athlete the pictures draw (`athleteForGender`). Default `standard`. */
  athlete?: Athlete
  onBack?: () => void
  /** Left out when the workout can't be done again (a locked phase). */
  onDoAgain?: () => void
  /** That start is on its way, and once it is slow a line says so. */
  starting?: boolean
  startSlow?: boolean
  /** The flag at the end of the top bar, and the workout its feedback names. */
  feedback?: FeedbackOrigin
  testID?: string
}

/** One lift, read aloud as one line: what was done, then how it went against the plan. */
function liftLabel(lift: ReviewLift): string {
  return [lift.name, lift.logged, lift.status, lift.shortfall, lift.plan].filter(Boolean).join(', ')
}

/**
 * One lift: the name, what the athlete logged, for a Partial lift what fell
 * short, and the plan under them to compare. How it went is on the right. The
 * name and the status lead; the rest supports.
 */
function ReviewRow({
  lift,
  athlete,
  scheme,
  testID,
}: {
  lift: ReviewLift
  athlete?: Athlete
  scheme: Scheme
  testID: string
}) {
  const roles = useSystemRoles()
  const done = lift.status === 'Done'
  // The check is centred on the name's first line, which grows with the text
  const nameLine = TYPE_SCALE.body.lineHeight * Math.min(useFontScale(), MAX_FONT_SCALE.running)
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
        <ExercisePicture
          slug={lift.slug}
          athlete={athlete}
          scheme={scheme}
          testID={`${testID}-lift-${lift.id}-picture`}
        />
        <WordsAndValue
          align="flex-start"
          testID={`${testID}-lift-${lift.id}-words`}
          value={
            done ? null : (
              <Body fontWeight="600" testID={`${testID}-lift-${lift.id}-status`}>
                {lift.status}
              </Body>
            )
          }
        >
          <Body fontWeight="600">{lift.name}</Body>
          <Supporting numeric testID={`${testID}-lift-${lift.id}-logged`}>
            {lift.logged}
          </Supporting>
          {lift.shortfall ? (
            <Supporting numeric testID={`${testID}-lift-${lift.id}-shortfall`}>
              {lift.shortfall}
            </Supporting>
          ) : null}
          {lift.plan ? (
            <Supporting numeric testID={`${testID}-lift-${lift.id}-plan`}>
              {lift.plan}
            </Supporting>
          ) : null}
        </WordsAndValue>
        {/* The check is small enough to keep its place on the right in any text size */}
        {done ? (
          <YStack
            aria-hidden
            height={nameLine}
            justify="center"
            testID={`${testID}-lift-${lift.id}-done`}
          >
            <Check size={18} color={roles.words} />
          </YStack>
        ) : null}
      </XStack>
    </ListCard>
  )
}

function WorkoutReviewInner({
  sport,
  scheme,
  data,
  athlete,
  onBack,
  onDoAgain,
  starting = false,
  startSlow = false,
  feedback,
  testID,
}: Required<Pick<WorkoutReviewScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<WorkoutReviewScreenProps, 'sport' | 'scheme' | 'testID'>) {
  return (
    <TrainingScreen sport={sport} scheme={scheme} ground="instrument" testID={testID}>
      <YStack gap="$2">
        <DetailTopBar context={data.context} onBack={onBack} feedback={feedback} testID={testID} />
        <Display testID={`${testID}-title`}>{data.name}</Display>
        <Body numeric>{data.meta}</Body>
      </YStack>

      {/* One list: each lift over its plan. No plan line when the workout is gone. */}
      <YStack gap="$2" testID={`${testID}-lifts`}>
        {data.lifts.map((lift) => (
          <ReviewRow key={lift.id} lift={lift} athlete={athlete} scheme={scheme} testID={testID} />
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
