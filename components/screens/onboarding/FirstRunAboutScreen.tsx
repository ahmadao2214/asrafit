import React from 'react'
import { APP_NAME } from '../../../lib/appName'
import Svg, { Path } from 'react-native-svg'
import { useRadioNavigation } from '../../system/useRadioNavigation'
import { Platform, Pressable, useWindowDimensions } from 'react-native'
import { Input, XStack, YStack } from 'tamagui'
import {
  DEFAULT_TRAINING_DAYS,
  YEARS_CHOICES,
  intakeRings,
  type YearsChoice,
} from '../../../lib/firstRun'
import { FIRST_RUN_QUESTION_STEP } from '../../../lib/firstRunScreens'
import { boardSpecFor } from '../../../lib/sportBoards'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import { TYPE_SCALE } from '../../../lib/typeScale'
import type { AgeGroup } from '../../../types'
import {
  Display,
  type SystemColorRoles,
  MUTED_OPACITY,
  SectionTitle,
  Supporting,
  hexWithAlpha,
  useSystemRoles,
} from '../../system'
import { BirthMonthWheel, wheelRowHeight, wheelRowsAround } from './BirthMonthWheel'
import { FirstRunShell } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'

export interface FirstRunAboutScreenProps {
  sport: Sport | string
  scheme: Scheme
  scorebug?: FirstRunScorebugSummary
  /** The age group a birth month check already produced, for the scorebug. */
  ageGroup?: AgeGroup
  years?: YearsChoice
  strengthTrainingExperience?: YearsChoice
  /** Days already chosen, so their marks stay on the play. */
  trainingDays?: readonly number[]
  /** Birth month picked on the wheel, '1'–'12', or '' before a pick. Held in memory only, never saved. */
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
  onSelectStrengthTrainingExperience: (years: YearsChoice) => void
  onContinue: () => void
  onContactSupport: () => void
  onBack?: () => void
  testID?: string
}

const SHORT_YEARS: Record<YearsChoice, string> = { new: 'Under 1', '1-2': '1–2', '3+': '3+' }

function YearMark({ selected, label, value, roles, onPress, testID }: {
  selected: boolean
  label: string
  value: YearsChoice
  roles: SystemColorRoles
  onPress: () => void
  testID: string
}) {
  const { rowRef, webProps } = useRadioNavigation(selected, onPress)
  return (
    <Pressable
      ref={rowRef as never}
      testID={testID}
      role="radio"
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      aria-checked={selected}
      {...webProps}
      onPress={onPress}
      style={{ flex: 1, minHeight: 60, justifyContent: 'center', alignItems: 'center', paddingVertical: 10 }}
    >
      {selected && (
        <Svg
          aria-hidden
          pointerEvents="none"
          style={{position: 'absolute'}}
          width="100%" height="100%" viewBox="0 0 110 62" preserveAspectRatio="none"
          fill="none" stroke={roles.marker} strokeLinecap="round"
        >
          <Path d="M74 6C34 0 3 17 4 36S44 65 79 55C112 46 118 17 87 8Q65 1 39 8" strokeWidth={3}/>
          <Path d="M82 12C62 3 28 8 13 27M34 56Q90 65 103 34" strokeWidth={1.3}/>
        </Svg>
      )}
      <Display numeric accessibilityRole="text" text="center" fontSize={22} lineHeight={28} color={selected ? roles.marker : roles.words}>
        {SHORT_YEARS[value]}
      </Display>
    </Pressable>
  )
}

function YearsRow({ title, answer, onSelect, roles, strength = false }: {
  title: string
  answer?: YearsChoice
  onSelect: (years: YearsChoice) => void
  roles: SystemColorRoles
  strength?: boolean
}) {
  return (
    <YStack gap="$1">
      <SectionTitle>{title}</SectionTitle>
      <XStack role="radiogroup" accessibilityLabel={title} testID={strength ? 'about-strength-years-group' : 'about-years-group'}
        bg={roles.instrumentBackground} rounded={RADIUS_ROLES.control} p="$1" items="stretch">
        {YEARS_CHOICES.map((choice) => (
          <YearMark key={choice.value} roles={roles} value={choice.value} selected={answer === choice.value}
            label={`${title}, ${choice.value === 'new' ? 'under 1 year' : choice.label}`}
            onPress={() => onSelect(choice.value)}
            testID={strength ? `strength-years-choice-${choice.value}` : `years-choice-${choice.value}`}
          />
        ))}
      </XStack>
    </YStack>
  )
}

/** Below this height the play board gives way so the question stays on screen. */
const SHORT_SCREEN_HEIGHT = 700

function formatDay(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

/**
 * First Run About step: birth month (a wheel) and year (a number field), then
 * training experience. The step number is set here; the shell draws the total.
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
  strengthTrainingExperience,
  trainingDays = DEFAULT_TRAINING_DAYS,
  birthMonth,
  birthYear,
  onChangeBirthMonth,
  onChangeBirthYear,
  birthError,
  ageAnswered,
  restrictedUntil,
  onSelectYears,
  onSelectStrengthTrainingExperience,
  onContinue,
  onContactSupport,
  onBack,
  testID = 'first-run-about-screen',
}: FirstRunAboutScreenProps) {
  const [scrollingMonth, setScrollingMonth] = React.useState(false)
  const [editingBirth, setEditingBirth] = React.useState(false)
  const { height: windowHeight, fontScale } = useWindowDimensions()
  const shortScreen = windowHeight > 0 && windowHeight < SHORT_SCREEN_HEIGHT
  const compactWheel = shortScreen || fontScale >= 1.3
  // Sit the year field level with the wheel's slot.
  const wheelRow = wheelRowHeight(fontScale)
  const yearOffset = Math.max(0, wheelRow * wheelRowsAround(compactWheel) + (wheelRow - 48) / 2)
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
        step={FIRST_RUN_QUESTION_STEP.about}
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
      step={FIRST_RUN_QUESTION_STEP.about}
      scorebug={{ ...scorebug, trainingDays, ageGroup: ageGroup ?? null }}
      boardVariant="stage4"
      dayMarks={trainingDays}
      rings={intakeRings(ageAnswered ? ageGroup : null, years)}
      hideBoard={editingBirth || shortScreen}
      title="Tell us about your training"
      primaryLabel="See your play"
      onPrimaryPress={onContinue}
      primaryDisabled={scrollingMonth || !ageReady || !years || !strengthTrainingExperience}
      onBack={onBack}
      testID={testID}
    >
      <YStack gap="$5">
        {/* Month on a wheel that snaps; the year, a number people know by heart, typed. */}
        <YStack gap="$2.5" testID="about-birth">
          <SectionTitle>Birth month and year</SectionTitle>
          <XStack gap="$3" items="flex-start">
            <YStack flex={3} gap="$1">
              <Supporting fontWeight="500" aria-hidden importantForAccessibility="no">
                Month
              </Supporting>
              <BirthMonthWheel
                sport={slug}
                scheme={scheme}
                value={birthMonth}
                onChange={onChangeBirthMonth}
                compact={compactWheel}
                onScrollingChange={setScrollingMonth}
              />
            </YStack>
            <YStack flex={2} gap="$1">
              <Supporting fontWeight="500">Year</Supporting>
              <Input
                mt={yearOffset}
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
                text="center"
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

        <YearsRow
          title={slug === 'general-fitness' ? 'Years of regular exercise' : slug === 'weightlifting' ? 'Years in the sport of weightlifting' : `Years of ${boardSpecFor(slug).name.toLowerCase()} training`}
          answer={years}
          roles={roles}
          onSelect={onSelectYears}
        />
        <YearsRow
          strength
          title="Years of strength training"
          answer={strengthTrainingExperience}
          roles={roles}
          onSelect={onSelectStrengthTrainingExperience}
        />
      </YStack>
    </FirstRunShell>
  )
}
