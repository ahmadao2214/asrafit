import React, { useRef } from 'react'
import { APP_NAME } from '../../../lib/appName'
import Svg from 'react-native-svg'
import { useRadioNavigation } from '../../system/useRadioNavigation'
import { XStack, YStack } from 'tamagui'
import { DEFAULT_TRAINING_DAYS, YEARS_CHOICES, type YearsChoice } from '../../../lib/firstRun'
import { FIRST_RUN_QUESTION_STEP } from '../../../lib/firstRunScreens'
import { GENDER_CHOICES, type GenderAnswer } from '../../../lib/gender'
import { boardSpecFor } from '../../../lib/sportBoards'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { resolveSportSlug, type Scheme, type Sport, type SportSlug } from '../../../lib/sportTokens'
import type { AgeGroup } from '../../../types'
import { ReplayExcludedSurface } from '../../ReplayExcludedSurface'
import {
  Display,
  type SystemColorRoles,
  SectionTitle,
  Supporting,
  useSystemRoles,
} from '../../system'
import { BirthFields } from './BirthFields'
import { ChoicePressable, MarkerStroke } from './FirstRunChoice'
import { FirstRunShell, useHops } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'

export interface FirstRunAboutScreenProps {
  sport: Sport | string
  scheme: Scheme
  scorebug?: FirstRunScorebugSummary
  /** The age group a birth month check already produced, for the scorebug. */
  ageGroup?: AgeGroup
  years?: YearsChoice
  strengthTrainingExperience?: YearsChoice
  /** Days already chosen, for the scorebug. */
  trainingDays?: readonly number[]
  /** Birth month, '1'–'12', or '' before a pick. Held in memory only, never saved. */
  birthMonth: string
  /** Birth year, or '' before a pick. Held in memory only, never saved. */
  birthYear: string
  onChangeBirthMonth: (text: string) => void
  onChangeBirthYear: (text: string) => void
  /** A birth month or year that can't be real. */
  birthError?: string
  /** True once a checked age group exists and the fields are blank, so Continue can go on. */
  ageAnswered: boolean
  /** Set after an underage answer: the step stays closed until this time. */
  restrictedUntil?: number | null
  onSelectYears: (years: YearsChoice) => void
  onSelectStrengthTrainingExperience: (years: YearsChoice) => void
  /** The optional gender answer. Held in memory only, never saved with the draft. */
  gender?: GenderAnswer
  /** The gender question shows only when this is wired. */
  onSelectGender?: (gender: GenderAnswer) => void
  onContinue: () => void
  onContactSupport: () => void
  onBack?: () => void
  primaryLabel?: string
  testID?: string
}

const SHORT_YEARS: Record<YearsChoice, string> = {
  new: 'Under 1',
  '1-2': '1–2',
  '3+': '3+',
}
const YEARS_OPTIONS = YEARS_CHOICES.map(({ value, label }) => ({
  value,
  label: SHORT_YEARS[value],
  says: value === 'new' ? 'under 1 year' : label,
}))

function MarkerChoice({
  selected,
  label,
  words,
  small,
  roles,
  onPress,
  testID,
}: {
  selected: boolean
  /** For a screen reader. */
  label: string
  words: string
  small: boolean
  roles: SystemColorRoles
  onPress: () => void
  testID: string
}) {
  const { rowRef, webProps } = useRadioNavigation(selected, onPress)
  // An answer that was already there keeps its circle; only a new one is drawn.
  const rested = useRef(selected)
  if (!selected) rested.current = false
  const pen = String(roles.marker)
  return (
    <ChoicePressable
      ref={rowRef as never}
      testID={testID}
      role="radio"
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      aria-checked={selected}
      {...webProps}
      onPress={onPress}
      style={{
        flexGrow: 1,
        flexShrink: 1,
        // Longer words take the width they need.
        flexBasis: small ? 'auto' : 0,
        minHeight: 60,
        justifyContent: 'center',
      }}
    >
      {selected ? (
        <Svg
          testID={`${testID}-circle`}
          aria-hidden
          pointerEvents="none"
          style={{ position: 'absolute' }}
          width="100%"
          height="100%"
          viewBox="0 0 110 62"
          preserveAspectRatio="none"
        >
          <MarkerStroke
            d="M74 6C34 0 3 17 4 36S44 65 79 55C112 46 118 17 87 8Q65 1 39 8"
            color={pen}
            width={3}
            length={330}
            drawn={rested.current}
          />
          <MarkerStroke
            d="M82 12C62 3 28 8 13 27M34 56Q90 65 103 34"
            color={pen}
            width={1.3}
            length={100}
            drawn={rested.current}
          />
        </Svg>
      ) : null}
      <Display
        numeric
        accessibilityRole="text"
        text="center"
        px="$2"
        fontSize={small ? 18 : 22}
        lineHeight={small ? 22 : 28}
        color={selected ? roles.marker : roles.words}
      >
        {words}
      </Display>
    </ChoicePressable>
  )
}

/** One answer in a row, circled with the coach's marker. */
function MarkerRow<T extends string>({
  title,
  label = title,
  options,
  answer,
  onSelect,
  roles,
  small = false,
  groupID,
  choiceID,
}: {
  title: string
  /** The title for a screen reader, when it says more. */
  label?: string
  options: readonly { value: T; label: string; says?: string }[]
  answer?: T
  onSelect: (value: T) => void
  roles: SystemColorRoles
  /** Longer words get smaller type, so they fit side by side. */
  small?: boolean
  groupID: string
  choiceID: string
}) {
  return (
    <YStack gap="$1">
      <SectionTitle accessibilityLabel={label}>{title}</SectionTitle>
      <XStack
        role="radiogroup"
        accessibilityLabel={label}
        testID={groupID}
        bg={roles.instrumentBackground}
        rounded={RADIUS_ROLES.control}
        p="$1"
        items="stretch"
      >
        {options.map((option) => (
          <MarkerChoice
            key={option.value}
            roles={roles}
            words={option.label}
            small={small}
            selected={answer === option.value}
            label={`${title}, ${option.says ?? option.label}`}
            onPress={() => onSelect(option.value)}
            testID={`${choiceID}-${option.value}`}
          />
        ))}
      </XStack>
    </YStack>
  )
}

/** The sport question in the sport's own words. */
export function sportYearsTitle(slug: SportSlug): string {
  if (slug === 'general-fitness') return 'Years of regular exercise'
  if (slug === 'weightlifting') return 'Years in the sport of weightlifting'
  return `Years of ${boardSpecFor(slug).name.toLowerCase()} training`
}

function formatDay(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

/**
 * First Run About step: years in the sport and years of strength training,
 * then birth month and year, each from its own sheet, then gender, which can be
 * skipped.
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
  gender,
  onSelectGender,
  onContinue,
  onContactSupport,
  onBack,
  primaryLabel = 'Continue',
  testID = 'first-run-about-screen',
}: FirstRunAboutScreenProps) {
  const slug = resolveSportSlug(sport)
  const roles = useSystemRoles({ sport: slug, scheme })
  const [hops, hop] = useHops()
  /** Answers, and hops the mark when the answer is a new one. */
  const answers =
    <T,>(was: T, onAnswer: (next: T & string) => void) =>
    (next: T & string) => {
      if (next !== was) hop()
      onAnswer(next)
    }

  if (restrictedUntil) {
    return (
      <FirstRunShell
        sport={slug}
        scheme={scheme}
        step={FIRST_RUN_QUESTION_STEP.about}
        scorebug={{ ...scorebug, trainingDays, ageGroup: null }}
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
      hops={hops}
      title="Tell us about your training"
      primaryLabel={primaryLabel}
      onPrimaryPress={onContinue}
      primaryDisabled={!ageReady || !years || !strengthTrainingExperience}
      onBack={onBack}
      testID={testID}
    >
      <YStack gap="$4">
        <MarkerRow
          title={sportYearsTitle(slug)}
          options={YEARS_OPTIONS}
          answer={years}
          roles={roles}
          onSelect={answers(years, onSelectYears)}
          groupID="about-years-group"
          choiceID="years-choice"
        />
        <MarkerRow
          title="Years of strength training"
          options={YEARS_OPTIONS}
          answer={strengthTrainingExperience}
          roles={roles}
          onSelect={answers(strengthTrainingExperience, onSelectStrengthTrainingExperience)}
          groupID="about-strength-years-group"
          choiceID="strength-years-choice"
        />
        <YStack gap="$2" testID="about-birth">
          <SectionTitle>Birth month and year</SectionTitle>
          <BirthFields
            sport={slug}
            scheme={scheme}
            month={birthMonth}
            year={birthYear}
            onChangeMonth={answers(birthMonth, onChangeBirthMonth)}
            onChangeYear={answers(birthYear, onChangeBirthYear)}
          />
          {birthError ? (
            <Supporting testID="birth-error" opacity={1} color="words" role="alert">
              {birthError}
            </Supporting>
          ) : null}
        </YStack>
        {onSelectGender ? (
          // Out of session replays with the rest of the First Run, and by itself.
          <ReplayExcludedSurface style={{ width: '100%' }}>
            <MarkerRow
              title="Gender"
              label="Gender. You can skip this."
              options={GENDER_CHOICES}
              answer={gender}
              roles={roles}
              small
              onSelect={answers(gender, onSelectGender)}
              groupID="about-gender"
              choiceID="about-gender"
            />
          </ReplayExcludedSurface>
        ) : null}
      </YStack>
    </FirstRunShell>
  )
}
