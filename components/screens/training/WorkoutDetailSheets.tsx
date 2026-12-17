import React from 'react'
import { XStack, YStack } from 'tamagui'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import type { ExerciseDetailData, LiftRow } from '../../../lib/workoutScreens'
import { Body, Divider, SectionTitle, Supporting, SystemSheet, TextAction } from '../../system'
import { ExerciseDetailCards } from './ExerciseDetailScreen'
import { ListCard } from './TrainingParts'

/** The warm-up as the sheet reads it. */
export interface WarmupSheetData {
  /** "~8 min · 3 phases · 9 exercises" */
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
 * One lift, opened from Workout detail as a sheet over it: the prescription and
 * the coaching cues. Reading only. Start Workout, under the sheet, is the one
 * control that starts.
 */
export function LiftSheet({
  sport,
  scheme,
  open,
  data,
  onClose,
  testID,
}: DetailSheetProps<ExerciseDetailData>) {
  return (
    <SystemSheet
      open={open && data !== null}
      onOpenChange={(next) => {
        if (!next) onClose?.()
      }}
      sport={sport}
      scheme={scheme}
      bugScreen="exercise"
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
          <ExerciseDetailCards data={data} testID={testID} />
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
  onClose,
  testID,
}: DetailSheetProps<WarmupSheetData>) {
  return (
    <SystemSheet
      open={open && data !== null}
      onOpenChange={(next) => {
        if (!next) onClose?.()
      }}
      sport={sport}
      scheme={scheme}
      bugScreen="warmup_preview"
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
                  <YStack flex={1} minW={0} gap="$0.5">
                    <Body fontWeight="600">{step.name}</Body>
                    {step.note ? <Supporting numeric>{step.note}</Supporting> : null}
                  </YStack>
                  <SectionTitle numeric accessibilityRole="text" fontWeight="700" shrink={0}>
                    {step.prescription}
                  </SectionTitle>
                </XStack>
              </YStack>
            ))}
          </ListCard>
        </YStack>
      ) : null}
    </SystemSheet>
  )
}
