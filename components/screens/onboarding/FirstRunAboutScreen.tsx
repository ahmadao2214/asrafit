import React from 'react'
import { APP_NAME } from '../../../lib/appName'
import { Platform, Pressable } from 'react-native'
import { Input, Text, XStack, YStack } from 'tamagui'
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
  spaceActivates,
  useSystemRoles,
} from '../../system'
import { FirstRunShell } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'

export const BIRTH_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

export interface FirstRunAboutScreenProps {
  sport: Sport | string
  scheme: Scheme
  scorebug?: FirstRunScorebugSummary
  /** The age group a birth month check already produced, for the scorebug. */
  ageGroup?: AgeGroup
  years?: YearsChoice
  /** Days already chosen, so their marks stay on the play. */
  trainingDays?: readonly number[]
  /** Birth month, 1–12. Held in memory only, never saved. */
  birthMonth: number | null
  /** Birth year as typed. Held in memory only, never saved. */
  birthYear: string
  onSelectBirthMonth: (month: number) => void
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

/** A month in the birth question's grid: "Jan" on screen, "January" read aloud. */
function MonthChip({
  name,
  selected,
  onPress,
  testID,
}: {
  name: string
  selected: boolean
  onPress: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  return (
    <Pressable
      onPress={onPress}
      {...spaceActivates(onPress)}
      role="radio"
      accessibilityState={{ selected, checked: selected }}
      accessibilityLabel={name}
      testID={testID}
      style={({ pressed }) => ({
        flexGrow: 1,
        flexBasis: '22%',
        minHeight: 44,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? roles.marker : hexWithAlpha(roles.words, MUTED_OPACITY),
        backgroundColor: roles.instrumentBackground,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <Text fontFamily="$body" fontSize={TYPE_SCALE.body.size} color={roles.words}>
        {name.slice(0, 3)}
      </Text>
    </Pressable>
  )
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
  onSelectBirthMonth,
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
  const [editingYear, setEditingYear] = React.useState(false)
  const slug = resolveSportSlug(sport)
  const roles = useSystemRoles({ sport: slug, scheme })
  const hairlineColor = hexWithAlpha(roles.words, MUTED_OPACITY)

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

  const birthStarted = birthMonth !== null || birthYear.trim() !== ''
  const birthReady = birthMonth !== null && /^\d{4}$/.test(birthYear.trim())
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
      hideBoard={editingYear}
      title="Tell us about your training"
      supporting="Sets your starting intensity and volume."
      primaryLabel="See your play"
      onPrimaryPress={onContinue}
      primaryDisabled={!ageReady || !years}
      onBack={onBack}
      testID={testID}
    >
      <YStack gap="$5">
        <YStack gap="$2.5">
          <SectionTitle>Birth month</SectionTitle>
          <XStack
            flexWrap="wrap"
            gap="$2"
            role="radiogroup"
            accessibilityLabel="Birth month"
            testID="about-birth-month"
          >
            {BIRTH_MONTHS.map((name, i) => (
              <MonthChip
                key={name}
                name={name}
                selected={birthMonth === i + 1}
                onPress={() => onSelectBirthMonth(i + 1)}
                testID={`birth-month-${i + 1}`}
              />
            ))}
          </XStack>
          <YStack gap="$2">
            <Supporting fontWeight="500">Birth year</Supporting>
            <Input
              testID="birth-year-input"
              nativeID="birth-year-input"
              value={birthYear}
              onFocus={() => setEditingYear(Platform.OS !== 'web')}
              onBlur={() => setEditingYear(false)}
              onChangeText={onChangeBirthYear}
              keyboardType="number-pad"
              inputMode="numeric"
              maxLength={4}
              placeholder="YYYY"
              autoComplete="off"
              minH={48}
              px="$3"
              rounded={RADIUS_ROLES.control}
              borderWidth={1}
              borderColor={hairlineColor}
              bg={roles.instrumentBackground}
              color={roles.words}
              placeholderTextColor={hairlineColor}
              accessibilityLabel="Birth year"
              fontFamily="$body"
              fontSize={TYPE_SCALE.body.size}
              focusStyle={{ borderColor: roles.marker, borderWidth: 2 }}
            />
            {birthError ? (
              <Supporting testID="birth-error" opacity={1} color="words" role="alert">
                {birthError}
              </Supporting>
            ) : null}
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
