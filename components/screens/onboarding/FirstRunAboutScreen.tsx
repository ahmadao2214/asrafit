import React from 'react'
import { APP_NAME } from '../../../lib/appName'
import { Platform } from 'react-native'
import { Input, XStack, YStack } from 'tamagui'
import {
  DEFAULT_TRAINING_DAYS,
  YEARS_CHOICES,
  intakeRings,
  type YearsChoice,
} from '../../../lib/firstRun'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import { TYPE_SCALE } from '../../../lib/typeScale'
import type { AgeGroup } from '../../../types'
import {
  ChoiceRow,
  MUTED_OPACITY,
  SectionTitle,
  Supporting,
  hexWithAlpha,
  useSystemRoles,
} from '../../system'
import { FirstRunShell } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'

export interface FirstRunAboutScreenProps {
  sport: Sport | string
  scheme: Scheme
  scorebug?: FirstRunScorebugSummary
  /** The age group a birth month check already produced, for the scorebug. */
  ageGroup?: AgeGroup
  years?: YearsChoice
  /** Days already chosen, so their marks stay on the play. */
  trainingDays?: readonly number[]
  /** Birth month as typed, 1–12. Held in memory only, never saved. */
  birthMonth: string
  /** Birth year as typed. Held in memory only, never saved. */
  birthYear: string
  onChangeBirthMonth: (text: string) => void
  onChangeBirthYear: (text: string) => void
  /** A birth month or year that can't be real. */
  birthError?: string
  /** True once a checked age group exists and the fields are empty, so Continue can go on. */
  ageAnswered: boolean
  /** Set after an underage answer: the step stays closed until this time. */
  restrictedUntil?: number | null
  onSelectYears: (years: YearsChoice) => void
  onContinue: () => void
  onContactSupport: () => void
  onBack?: () => void
  testID?: string
}

function formatDay(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

/**
 * First Run Step 4 of 5: birth month and year, then training experience.
 * The birth month becomes an age group on Continue, on the device; only the
 * group is saved. The question is neutral: nothing on it hints at a minimum
 * age. An underage answer closes the step for a while (see
 * `lib/ageCheckRestriction.ts`) and offers support.
 */
export function FirstRunAboutScreen({
  sport,
  scheme,
  scorebug,
  ageGroup,
  years,
  trainingDays = DEFAULT_TRAINING_DAYS,
  birthMonth,
  birthYear,
  onChangeBirthMonth,
  onChangeBirthYear,
  birthError,
  ageAnswered,
  restrictedUntil,
  onSelectYears,
  onContinue,
  onContactSupport,
  onBack,
  testID = 'first-run-about-screen',
}: FirstRunAboutScreenProps) {
  const [editingBirth, setEditingBirth] = React.useState(false)
  const slug = resolveSportSlug(sport)
  const roles = useSystemRoles({ sport: slug, scheme })
  const hairlineColor = hexWithAlpha(roles.words, MUTED_OPACITY)
  const fieldStyle = {
    minH: 48,
    px: '$3',
    rounded: RADIUS_ROLES.control,
    borderWidth: 1,
    borderColor: hairlineColor,
    bg: roles.instrumentBackground,
    color: roles.words,
    placeholderTextColor: hairlineColor,
    fontFamily: '$body',
    fontSize: TYPE_SCALE.body.size,
    focusStyle: { borderColor: roles.marker, borderWidth: 2 },
  } as const

  if (restrictedUntil) {
    return (
      <FirstRunShell
        sport={slug}
        scheme={scheme}
        step={4}
        scorebug={{ ...scorebug, trainingDays, ageGroup: null }}
        boardVariant="stage4"
        dayMarks={trainingDays}
        rings={0}
        title={`We can't set up ${APP_NAME} for you right now`}
        supporting={`You can check again on ${formatDay(restrictedUntil)}. If you made a mistake, contact support.`}
        primaryLabel="Contact support"
        onPrimaryPress={onContactSupport}
        primaryTestID="about-contact-support"
        onBack={onBack}
        testID={`${testID}-restricted`}
      >
        <YStack />
      </FirstRunShell>
    )
  }

  const birthStarted = birthMonth.trim() !== '' || birthYear.trim() !== ''
  const birthReady = /^\d{1,2}$/.test(birthMonth.trim()) && /^\d{4}$/.test(birthYear.trim())
  const ageReady = birthStarted ? birthReady : ageAnswered

  return (
    <FirstRunShell
      sport={slug}
      scheme={scheme}
      step={4}
      scorebug={{ ...scorebug, trainingDays, ageGroup: ageGroup ?? null }}
      boardVariant="stage4"
      dayMarks={trainingDays}
      rings={intakeRings(ageAnswered ? ageGroup : null, years)}
      hideBoard={editingBirth}
      title="Tell us about your training"
      supporting="Sets your starting intensity and volume."
      primaryLabel="See your play"
      onPrimaryPress={onContinue}
      primaryDisabled={!ageReady || !years}
      onBack={onBack}
      testID={testID}
    >
      <YStack gap="$5">
        {/* A date people know by heart: two short number fields, no picker (GOV.UK date input) */}
        <YStack gap="$2.5" testID="about-birth">
          <SectionTitle>Birth month and year</SectionTitle>
          <XStack gap="$2">
            <YStack flex={2} gap="$1">
              <Supporting fontWeight="500">Month</Supporting>
              <Input
                testID="birth-month-input"
                nativeID="birth-month-input"
                value={birthMonth}
                onFocus={() => setEditingBirth(Platform.OS !== 'web')}
                onBlur={() => setEditingBirth(false)}
                onChangeText={onChangeBirthMonth}
                keyboardType="number-pad"
                inputMode="numeric"
                maxLength={2}
                placeholder="MM"
                autoComplete="off"
                accessibilityLabel="Birth month"
                {...fieldStyle}
              />
            </YStack>
            <YStack flex={3} gap="$1">
              <Supporting fontWeight="500">Year</Supporting>
              <Input
                testID="birth-year-input"
                nativeID="birth-year-input"
                value={birthYear}
                onFocus={() => setEditingBirth(Platform.OS !== 'web')}
                onBlur={() => setEditingBirth(false)}
                onChangeText={onChangeBirthYear}
                keyboardType="number-pad"
                inputMode="numeric"
                maxLength={4}
                placeholder="YYYY"
                autoComplete="off"
                accessibilityLabel="Birth year"
                {...fieldStyle}
              />
            </YStack>
          </XStack>
          {birthError ? (
            <Supporting testID="birth-error" opacity={1} color="words" role="alert">
              {birthError}
            </Supporting>
          ) : null}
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
