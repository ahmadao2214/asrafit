import React from 'react'
import { YStack } from 'tamagui'
import {
  AGE_GROUP_CHOICES,
  DEFAULT_TRAINING_DAYS,
  YEARS_CHOICES,
  intakeRings,
  type YearsChoice,
} from '../../../lib/firstRun'
import { resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { AgeGroup } from '../../../types'
import { ChoiceRow, SectionTitle } from '../../system'
import { FirstRunShell } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'

export interface FirstRunAboutScreenProps {
  sport: Sport | string
  scheme: Scheme
  scorebug?: FirstRunScorebugSummary
  ageGroup?: AgeGroup
  years?: YearsChoice
  /** Days already chosen, so their marks stay on the play. */
  trainingDays?: readonly number[]
  onSelectAgeGroup: (ageGroup: AgeGroup) => void
  onSelectYears: (years: YearsChoice) => void
  onContinue: () => void
  onBack?: () => void
  testID?: string
}

/**
 * First Run Step 4 of 5: athlete age group and training experience.
 * Uses `AGE_GROUP_CHOICES` and `YEARS_CHOICES` from `lib/firstRun.ts` inside
 * two separate `[role="radiogroup"]` containers.
 */
export function FirstRunAboutScreen({
  sport,
  scheme,
  scorebug,
  ageGroup,
  years,
  trainingDays = DEFAULT_TRAINING_DAYS,
  onSelectAgeGroup,
  onSelectYears,
  onContinue,
  onBack,
  testID = 'first-run-about-screen',
}: FirstRunAboutScreenProps) {
  const slug = resolveSportSlug(sport)

  return (
    <FirstRunShell
      sport={slug}
      scheme={scheme}
      step={4}
      scorebug={{ ...scorebug, trainingDays, ageGroup: ageGroup ?? null }}
      boardVariant="stage4"
      dayMarks={trainingDays}
      rings={intakeRings(ageGroup, years)}
      title="Tell us about your training"
      supporting="Sets your starting intensity and volume."
      primaryLabel="See your play"
      onPrimaryPress={onContinue}
      primaryDisabled={!ageGroup || !years}
      onBack={onBack}
      testID={testID}
    >
      <YStack gap="$5">
        <YStack gap="$2.5">
          <SectionTitle>Age group</SectionTitle>
          <YStack
            gap="$2"
            role="radiogroup"
            accessibilityLabel="Age group"
            testID="about-age-group"
          >
            {AGE_GROUP_CHOICES.map((choice) => (
              <ChoiceRow
                key={choice.value}
                sport={slug}
                scheme={scheme}
                label={choice.label}
                supporting={choice.range}
                selected={ageGroup === choice.value}
                onPress={() => onSelectAgeGroup(choice.value)}
                testID={`age-choice-${choice.value}`}
              />
            ))}
          </YStack>
        </YStack>

        <YStack gap="$2.5">
          <SectionTitle>Training experience</SectionTitle>
          <YStack
            gap="$2"
            role="radiogroup"
            accessibilityLabel="Training experience"
            testID="about-years-group"
          >
            {YEARS_CHOICES.map((choice) => (
              <ChoiceRow
                key={choice.value}
                sport={slug}
                scheme={scheme}
                label={choice.label}
                selected={years === choice.value}
                onPress={() => onSelectYears(choice.value)}
                testID={`years-choice-${choice.value}`}
              />
            ))}
          </YStack>
        </YStack>
      </YStack>
    </FirstRunShell>
  )
}
