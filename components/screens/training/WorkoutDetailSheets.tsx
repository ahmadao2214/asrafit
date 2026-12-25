import React from 'react'
import { XStack, YStack } from 'tamagui'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import type { ExerciseDetailData, LiftRow } from '../../../lib/workoutScreens'
import { SmallLoadingMark } from '../../loading'
import { Body, Divider, SectionTitle, Supporting, SystemSheet, TextAction } from '../../system'
import { ExerciseDemoCard } from './ExerciseDemoCard'
import { ExerciseDetailCards } from './ExerciseDetailScreen'
import { ExercisePicture } from './ExercisePicture'
import { ListCard, WordsAndValue } from './TrainingParts'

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
 * One lift, opened from the workout screen as a sheet over it: the prescription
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
  loadingName,
  onClose,
  testID,
}: DetailSheetProps<ExerciseDetailData> & {
  /** Opens at once, with this name, while `data` loads. */
  loadingName?: string
  /** The lift's slug, for the live form demo (shown where the device can draw it). */
  demoSlug?: string | null
  /** Which athlete the form demo draws (`athleteForGender`). Default `standard`. */
  athlete?: Athlete
  /** "Add your bench press max", on a lift with no weight that a max would give one. */
  onAddMax?: () => void
}) {
  return (
    <SystemSheet
      open={open && (data !== null || loadingName !== undefined)}
      onOpenChange={(next) => {
        if (!next) onClose?.()
      }}
      sport={sport}
      scheme={scheme}
      title={data?.name ?? loadingName}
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
      ) : loadingName ? (
        <YStack items="center" gap="$2" py="$6" testID={`${testID}-loading`}>
          <SmallLoadingMark sport={sport} scheme={scheme} />
          <Supporting>Loading exercise…</Supporting>
        </YStack>
      ) : null}
    </SystemSheet>
  )
}

/** The warm-up, opened from the workout screen as a sheet over it: each step and its prescription. */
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
                  <WordsAndValue
                    testID={`${testID}-step-${step.id}-words`}
                    value={
                      <SectionTitle numeric accessibilityRole="text" fontWeight="700" shrink={1}>
                        {step.prescription}
                      </SectionTitle>
                    }
                  >
                    <Body fontWeight="600">{step.name}</Body>
                    {step.note ? <Supporting numeric>{step.note}</Supporting> : null}
                  </WordsAndValue>
                </XStack>
              </YStack>
            ))}
          </ListCard>
        </YStack>
      ) : null}
    </SystemSheet>
  )
}
