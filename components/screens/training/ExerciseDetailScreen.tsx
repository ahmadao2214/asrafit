import React from 'react'
import { XStack, YStack } from 'tamagui'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { ExerciseDetailData } from '../../../lib/workoutScreens'
import {
  ActionButton,
  Body,
  Caption,
  Display,
  Divider,
  Overline,
  Supporting,
  SystemThemeProvider,
  TextAction,
  Title,
} from '../../system'
import { ExerciseDemoCard } from './ExerciseDemoCard'
import { DetailTopBar, ListCard, TrainingScreen } from './TrainingParts'

export interface ExerciseDetailScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  data: ExerciseDetailData
  /** The exercise's slug, for the live form demo (shown where the device can draw it). */
  demoSlug?: string | null
  /** Which athlete the live form demo draws (`athleteForGender`). Default `standard`. */
  athlete?: Athlete
  onDemoUnavailable?: () => void
  /**
   * The prescription card. Default true (Workout detail). Off when opened from
   * Execute's arrow: the set rows carry the reps and load, so it leads with
   * the cues.
   */
  showPrescription?: boolean
  /** The start request is in flight. */
  starting?: boolean
  onBack?: () => void
  onWatchDemo?: () => void
  onStartLift?: () => void
  testID?: string
}

/**
 * The prescription and the coaching cues: shared by Exercise detail and the
 * lift sheet. `showPrescription={false}` leaves the prescription out.
 */
export function ExerciseDetailCards({
  data,
  showPrescription = true,
  testID,
}: {
  data: ExerciseDetailData
  showPrescription?: boolean
  testID: string
}) {
  return (
    <>
      {showPrescription ? (
        <ListCard testID={`${testID}-prescription`}>
          <YStack p="$4" gap="$1">
            <Overline>Prescription</Overline>
            <Title
              numeric
              testID={`${testID}-prescription-value`}
              accessibilityLabel={data.prescriptionLabel}
            >
              {data.prescription}
            </Title>
            {data.detail ? <Supporting numeric>{data.detail}</Supporting> : null}
          </YStack>
        </ListCard>
      ) : null}

      {data.cues.length > 0 ? (
        <ListCard testID={`${testID}-cues`}>
          <YStack p="$4" gap="$1.5">
            <Overline>Coaching cues</Overline>
            {data.cues.map((cue, index) => (
              <XStack key={`${index}-${cue}`} gap="$2" items="flex-start">
                <Body aria-hidden>·</Body>
                <Body flex={1}>{cue}</Body>
              </XStack>
            ))}
          </YStack>
        </ListCard>
      ) : null}
    </>
  )
}

function ExerciseDetailInner({
  sport,
  scheme,
  data,
  demoSlug,
  athlete,
  onDemoUnavailable,
  showPrescription = true,
  starting = false,
  onBack,
  onWatchDemo,
  onStartLift,
  testID,
}: Required<Pick<ExerciseDetailScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<ExerciseDetailScreenProps, 'sport' | 'scheme' | 'testID'>) {
  return (
    <TrainingScreen
      sport={sport}
      scheme={scheme}
      ground="instrument"
      testID={testID}
      footer={
        data.primaryLabel ? (
          <ActionButton
            label={data.primaryLabel}
            onPress={onStartLift}
            loading={starting}
            sport={sport}
            scheme={scheme}
            testID={`${testID}-primary`}
          />
        ) : undefined
      }
    >
      <YStack gap="$2">
        <DetailTopBar context={data.context} onBack={onBack} testID={testID} />
        <Display testID={`${testID}-title`}>{data.name}</Display>
        {data.summary ? <Supporting>{data.summary}</Supporting> : null}
      </YStack>

      <ExerciseDemoCard
        slug={demoSlug}
        sport={sport}
        scheme={scheme}
        athlete={athlete}
        onUnavailable={onDemoUnavailable}
        testID={`${testID}-figure`}
      />

      {data.demo ? (
        <ListCard testID={`${testID}-demo`}>
          <YStack p="$4" gap="$2">
            <XStack justify="space-between" items="center">
              <Caption numeric>{data.demo.caption}</Caption>
              <Caption>{data.demo.view}</Caption>
            </XStack>
            <Divider sport={sport} scheme={scheme} />
            <TextAction label="Watch form demo" onPress={onWatchDemo} testID={`${testID}-watch`} />
          </YStack>
        </ListCard>
      ) : null}

      <ExerciseDetailCards data={data} showPrescription={showPrescription} testID={testID} />
    </TrainingScreen>
  )
}

/**
 * Exercise detail (Instrument). One lift: sets, reps, load. No play.
 */
export function ExerciseDetailScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'exercise-detail',
  ...rest
}: ExerciseDetailScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <ExerciseDetailInner sport={sport} scheme={scheme} testID={testID} {...rest} />
    </SystemThemeProvider>
  )
}
