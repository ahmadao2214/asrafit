import React from 'react'
import { XStack, YStack } from 'tamagui'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import type { ExerciseDetailData, LiftRow } from '../../../lib/workoutScreens'
import { Body, Divider, SectionTitle, Supporting, SystemSheet, TextAction } from '../../system'
import { ExerciseDemoCard } from './ExerciseDemoCard'
import { ExerciseDetailCards } from './ExerciseDetailScreen'
import { ExercisePicture } from './ExercisePicture'
import { ListCard, useWordsWidth } from './TrainingParts'

/** The warm-up as the sheet reads it. */
export interface WarmupSheetData {
  /** "~8 min · 9 exercises" */
  summary: string
  steps: readonly LiftRow[]
}

export interface DetailSheetProps<T> {
  sport: Sport | string
  scheme: Scheme
  open: boolean
  /** Kept while the sheet closes, so it doesn't empty as it slides away. */
  data: T | null
  onClose?: () => void
  testID: string
}

/**
 * One lift, opened from Workout detail as a sheet over it: the prescription
 * with its tempo, the form demo and the coaching cues. Reading only. Start Workout, under the
 * sheet, is the one control that starts. The sheet drops its content when it
 * closes, so the live figure and its GPU work go with it.
 */
export function LiftSheet({
  sport,
  scheme,
  open,
  data,
  demoSlug,
  athlete,
  onAddMax,
  onClose,
  testID,
}: DetailSheetProps<ExerciseDetailData> & {
  /** The lift's slug, for the live form demo (shown where the device can draw it). */
  demoSlug?: string | null
  /** Which athlete the form demo draws (`athleteForGender`). Default `standard`. */
  athlete?: Athlete
  /** "Add your bench press max", on a lift with no weight that a max would give one. */
  onAddMax?: () => void
}) {
  return (
    <SystemSheet
      open={open && data !== null}
      onOpenChange={(next) => {
        if (!next) onClose?.()
      }}
      sport={sport}
      scheme={scheme}
      title={data?.name}
      snapPoints={[72]}
      headerAction={
        <TextAction
          label="Close"
          accessibilityLabel={data ? `Close ${data.name}` : 'Close'}
          onPress={onClose}
          testID={`${testID}-close`}
        />
      }
      testID={`${testID}-sheet`}
    >
      {data ? (
        <YStack gap="$3" testID={testID}>
          {data.summary ? <Supporting>{data.summary}</Supporting> : null}
          {/* The figure is taller than what is left of the sheet: the numbers go first */}
          <ExerciseDetailCards data={data} prescriptionInWords onAddMax={onAddMax} testID={testID}>
            <ExerciseDemoCard
              slug={demoSlug}
              sport={sport}
              scheme={scheme}
              athlete={athlete}
              turnLabel={data.name}
              testID={`${testID}-figure`}
            />
          </ExerciseDetailCards>
        </YStack>
      ) : null}
    </SystemSheet>
  )
}

/** The warm-up, opened from Workout detail as a sheet over it: each step and its prescription. */
export function WarmupSheet({
  sport,
  scheme,
  open,
  data,
  athlete,
  onClose,
  testID,
}: DetailSheetProps<WarmupSheetData> & {
  /** Which athlete the pictures draw (`athleteForGender`). Default `standard`. */
  athlete?: Athlete
}) {
  const wordsWidth = useWordsWidth()
  return (
    <SystemSheet
      open={open && data !== null}
      onOpenChange={(next) => {
        if (!next) onClose?.()
      }}
      sport={sport}
      scheme={scheme}
      title="Warm-up"
      snapPoints={[72]}
      headerAction={
        <TextAction
          label="Close"
          accessibilityLabel="Close warm-up"
          onPress={onClose}
          testID={`${testID}-close`}
        />
      }
      testID={`${testID}-sheet`}
    >
      {data ? (
        <YStack gap="$3" testID={testID}>
          <Supporting numeric>{data.summary}</Supporting>
          <ListCard>
            {data.steps.map((step, index) => (
              <YStack key={step.id}>
                {index > 0 ? <Divider sport={sport} scheme={scheme} inset={16} /> : null}
                <XStack
                  px="$4"
                  py="$2.5"
                  gap="$3"
                  items="center"
                  accessible
                  accessibilityLabel={[step.name, step.prescription, step.note]
                    .filter(Boolean)
                    .join(', ')}
                  testID={`${testID}-step-${step.id}`}
                >
                  <ExercisePicture
                    slug={step.slug}
                    athlete={athlete}
                    scheme={scheme}
                    testID={`${testID}-step-${step.id}-picture`}
                  />
                  <XStack
                    flex={1}
                    minW={0}
                    flexWrap="wrap"
                    items="center"
                    columnGap="$3"
                    rowGap="$1"
                    testID={`${testID}-step-${step.id}-words`}
                  >
                    {/* With less room, the amount goes under the name, as on a workout's rows */}
                    <YStack
                      grow={1}
                      shrink={1}
                      minW={0}
                      gap="$0.5"
                      style={{ flexBasis: wordsWidth }}
                    >
                      <Body fontWeight="600">{step.name}</Body>
                      {step.note ? <Supporting numeric>{step.note}</Supporting> : null}
                    </YStack>
                    <SectionTitle numeric accessibilityRole="text" fontWeight="700" shrink={1}>
                      {step.prescription}
                    </SectionTitle>
                  </XStack>
                </XStack>
              </YStack>
            ))}
          </ListCard>
        </YStack>
      ) : null}
    </SystemSheet>
  )
}
