import React, { useState } from 'react'
import { AccessibilityInfo, Platform, Pressable } from 'react-native'
import { XStack, YStack } from 'tamagui'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { ExerciseDetailData, PrescriptionTerm } from '../../../lib/workoutScreens'
import {
  ActionButton,
  Body,
  Display,
  Overline,
  Supporting,
  SystemThemeProvider,
  TextAction,
  Title,
} from '../../system'
import { ExerciseDemoCard } from './ExerciseDemoCard'
import { DetailTopBar, ListCard, MIN_TOUCH, TrainingScreen } from './TrainingParts'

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
  onStartLift?: () => void
  testID?: string
}

/** What opening a term tells you, read aloud after it. */
const TERM_HINTS: Record<PrescriptionTerm['id'], string> = {
  load: 'Where this weight comes from',
  rpe: 'What RPE means',
  tempo: 'What tempo means',
  rest: 'What rest means',
}

/**
 * How to do the sets, under the prescription: an estimated load on a line of
 * its own ("About 55 lb each hand"), then "RPE 7", "Tempo 2-1-2", "Rest 2:00".
 * A term with an explanation is a button: one tap, or one screen reader
 * activation, opens the line under its row; another closes it. One is open at a time.
 */
function PrescriptionTerms({
  terms,
  testID,
}: {
  terms: readonly PrescriptionTerm[]
  testID: string
}) {
  const [openId, setOpenId] = useState<PrescriptionTerm['id'] | null>(null)
  const toggle = (term: PrescriptionTerm) => {
    const opening = openId !== term.id
    setOpenId(opening ? term.id : null)
    // Android and web announce it through the live region below; iOS has none
    if (opening && term.explanation && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(term.explanation)
    }
  }
  const load = terms.filter((term) => term.id === 'load')
  const method = terms.filter((term) => term.id !== 'load')
  return (
    <YStack>
      {load.length > 0 ? (
        <TermRow terms={load} openId={openId} onToggle={toggle} testID={testID} leading />
      ) : null}
      {method.length > 0 ? (
        <TermRow terms={method} openId={openId} onToggle={toggle} testID={testID} />
      ) : null}
    </YStack>
  )
}

/** One line of terms, with the open one's explanation under it. */
function TermRow({
  terms,
  openId,
  onToggle,
  testID,
  leading = false,
}: {
  terms: readonly PrescriptionTerm[]
  openId: PrescriptionTerm['id'] | null
  onToggle: (term: PrescriptionTerm) => void
  testID: string
  /** The weight to pick up: read before how to lift it, so it is a step larger. */
  leading?: boolean
}) {
  const Term = leading ? Body : Supporting
  const explanation = terms.find((term) => term.id === openId)?.explanation
  return (
    <YStack>
      <XStack columnGap="$4" items="center" flexWrap="wrap">
        {terms.map((term) =>
          term.explanation ? (
            <Pressable
              key={term.id}
              onPress={() => onToggle(term)}
              accessibilityRole="button"
              accessibilityLabel={`${term.label ?? term.text}. ${TERM_HINTS[term.id]}`}
              accessibilityState={{ expanded: openId === term.id }}
              aria-expanded={openId === term.id}
              style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, justifyContent: 'center' }}
              testID={`${testID}-${term.id}-term`}
            >
              <Term numeric textDecorationLine="underline" textDecorationStyle="dotted">
                {term.text}
              </Term>
            </Pressable>
          ) : (
            <Term key={term.id} numeric testID={`${testID}-${term.id}-term`}>
              {term.text}
            </Term>
          )
        )}
      </XStack>
      <YStack
        accessibilityLiveRegion="polite"
        pt={explanation ? '$1' : 0}
        testID={`${testID}-${leading ? 'load-region' : 'explanation'}`}
      >
        {explanation ? (
          <Supporting testID={`${testID}-${openId}-explanation`}>{explanation}</Supporting>
        ) : null}
      </YStack>
    </YStack>
  )
}

/**
 * The prescription and the coaching cues: shared by Exercise detail and the
 * lift sheet. `showPrescription={false}` leaves the prescription out.
 * `children` sit between the two: the form demo.
 */
export function ExerciseDetailCards({
  data,
  showPrescription = true,
  prescriptionInWords = false,
  onAddMax,
  testID,
  children,
}: {
  data: ExerciseDetailData
  showPrescription?: boolean
  /** Show "4 sets of 6 reps at 135 lb" in place of "4 × 6 @ 135 lb" (the lift sheet, #343). */
  prescriptionInWords?: boolean
  /** "Add your bench press max", where one would give the lift a weight. Left out, no action. */
  onAddMax?: () => void
  testID: string
  children?: React.ReactNode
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
              {prescriptionInWords ? data.prescriptionLabel : data.prescription}
            </Title>
            {data.terms.length > 0 ? (
              <PrescriptionTerms terms={data.terms} testID={testID} />
            ) : null}
            {data.addMax && onAddMax ? (
              <XStack>
                <TextAction
                  label={data.addMax.label}
                  onPress={onAddMax}
                  testID={`${testID}-add-max`}
                />
              </XStack>
            ) : null}
          </YStack>
        </ListCard>
      ) : null}

      {children}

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
