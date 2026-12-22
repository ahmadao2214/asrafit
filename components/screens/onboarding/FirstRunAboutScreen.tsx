import React, { useRef, useState } from 'react'
import { APP_NAME } from '../../../lib/appName'
import Svg from 'react-native-svg'
import { useRadioNavigation } from '../../system/useRadioNavigation'
import { useWindowDimensions } from 'react-native'
import { XStack, YStack } from 'tamagui'
import {
  DEFAULT_TRAINING_DAYS,
  YEARS_CHOICES,
  intakeRings,
  type YearsChoice,
} from '../../../lib/firstRun'
import { FIRST_RUN_QUESTION_STEP } from '../../../lib/firstRunScreens'
import { GENDER_CHOICES, GENDER_REASON, type GenderAnswer } from '../../../lib/gender'
import { boardSpecFor } from '../../../lib/sportBoards'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { resolveSportSlug, type Scheme, type Sport, type SportSlug } from '../../../lib/sportTokens'
import type { AgeGroup } from '../../../types'
import { FeedbackChoices } from '../../feedback/FeedbackParts'
import { ReplayExcludedSurface } from '../../ReplayExcludedSurface'
import {
  Display,
  type SystemColorRoles,
  SectionTitle,
  Supporting,
  useSystemRoles,
} from '../../system'
import { BirthMonthWheel, BirthYearWheel } from './BirthMonthWheel'
import { ChoicePressable, MarkerStroke } from './FirstRunChoice'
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
  /** Birth year picked on the wheel, or ''. Held in memory only, never saved. */
  birthYear: string
  onChangeBirthMonth: (text: string) => void
  onChangeBirthYear: (text: string) => void
  /** A birth month or year that can't be real. */
  birthError?: string
  /** True once a checked age group exists and the wheels are blank, so Continue can go on. */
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

const SHORT_YEARS: Record<YearsChoice, string> = { new: 'Under 1', '1-2': '1–2', '3+': '3+' }

function YearMark({
  selected,
  label,
  value,
  roles,
  onPress,
  testID,
}: {
  selected: boolean
  label: string
  value: YearsChoice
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
      style={{ flex: 1, minHeight: 60, justifyContent: 'center', alignItems: 'center' }}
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
        fontSize={22}
        lineHeight={28}
        color={selected ? roles.marker : roles.words}
      >
        {SHORT_YEARS[value]}
      </Display>
    </ChoicePressable>
  )
}

function YearsRow({
  title,
  answer,
  onSelect,
  roles,
  idPrefix = '',
}: {
  title: string
  answer?: YearsChoice
  onSelect: (years: YearsChoice) => void
  roles: SystemColorRoles
  idPrefix?: 'strength-' | ''
}) {
  return (
    <YStack gap="$1">
      <SectionTitle>{title}</SectionTitle>
      <XStack
        role="radiogroup"
        accessibilityLabel={title}
        testID={`about-${idPrefix}years-group`}
        bg={roles.instrumentBackground}
        rounded={RADIUS_ROLES.control}
        p="$1"
        items="stretch"
      >
        {YEARS_CHOICES.map((choice) => (
          <YearMark
            key={choice.value}
            roles={roles}
            value={choice.value}
            selected={answer === choice.value}
            label={`${title}, ${choice.value === 'new' ? 'under 1 year' : choice.label}`}
            onPress={() => onSelect(choice.value)}
            testID={`${idPrefix}years-choice-${choice.value}`}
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

/** Optional, so it comes last and nothing waits for it. It stays out of session replays. */
function GenderQuestion({
  value,
  onSelect,
}: {
  value?: GenderAnswer
  onSelect: (gender: GenderAnswer) => void
}) {
  return (
    <ReplayExcludedSurface style={{ width: '100%' }}>
      <YStack gap="$2" testID="about-gender">
        <SectionTitle>Gender (optional)</SectionTitle>
        <Supporting>{GENDER_REASON}</Supporting>
        <FeedbackChoices
          label="Gender (optional)"
          hideLabel
          options={GENDER_CHOICES}
          value={value}
          onChange={onSelect}
          testIDPrefix="about-gender"
        />
      </YStack>
    </ReplayExcludedSurface>
  )
}

/** Below this height the wheels show one row each side of the slot. */
const ROOMY_HEIGHT = 860

function formatDay(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

/**
 * First Run About step: birth month and year on two wheels, then years in the
 * sport and years of strength training, then an optional gender. The sport
 * answer moves the athlete.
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
  const [monthUnsettled, setMonthUnsettled] = useState(false)
  const [yearUnsettled, setYearUnsettled] = useState(false)
  const { height: windowHeight, fontScale } = useWindowDimensions()
  const compact = (windowHeight > 0 && windowHeight < ROOMY_HEIGHT) || fontScale >= 1.3
  const slug = resolveSportSlug(sport)
  const roles = useSystemRoles({ sport: slug, scheme })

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
      play={{ years }}
      rings={intakeRings(ageAnswered ? ageGroup : null, years)}
      title="Tell us about your training"
      primaryLabel={primaryLabel}
      onPrimaryPress={onContinue}
      primaryDisabled={
        monthUnsettled || yearUnsettled || !ageReady || !years || !strengthTrainingExperience
      }
      onBack={onBack}
      testID={testID}
    >
      <YStack gap="$4">
        <YStack gap="$2" testID="about-birth">
          <SectionTitle>Birth month and year</SectionTitle>
          <XStack gap="$3">
            <YStack flex={3}>
              <BirthMonthWheel
                sport={slug}
                scheme={scheme}
                value={birthMonth}
                onChange={onChangeBirthMonth}
                compact={compact}
                onUnsettledChange={setMonthUnsettled}
              />
            </YStack>
            <YStack flex={2}>
              <BirthYearWheel
                sport={slug}
                scheme={scheme}
                value={birthYear}
                onChange={onChangeBirthYear}
                compact={compact}
                onUnsettledChange={setYearUnsettled}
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
          title={sportYearsTitle(slug)}
          answer={years}
          roles={roles}
          onSelect={onSelectYears}
        />
        <YearsRow
          idPrefix="strength-"
          title="Years of strength training"
          answer={strengthTrainingExperience}
          roles={roles}
          onSelect={onSelectStrengthTrainingExperience}
        />
        {onSelectGender ? <GenderQuestion value={gender} onSelect={onSelectGender} /> : null}
      </YStack>
    </FirstRunShell>
  )
}
