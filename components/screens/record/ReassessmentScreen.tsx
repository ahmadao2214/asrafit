import { BugAction } from '../../feedback/BugAction'
import React from 'react'
import { Spinner, YStack } from 'tamagui'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import {
  confirmLabel,
  legOf,
  nextStepLine,
  phaseAfter,
  reassessmentHeadline,
  reassessmentSummary,
  type NextStep,
} from '../../../lib/reassessmentFlow'
import type { PhaseName } from '../../../lib/todayScorebug'
import { SportBoard } from '../../board/SportBoard'
import {
  ActionButton,
  Body,
  Overline,
  Supporting,
  SurfaceCard,
  Title,
  systemRoles,
} from '../../system'
import { RecordShell } from './RecordShell'

export { reassessmentSummary }

export type NextStepChoice = NextStep

export interface ReassessmentScreenProps {
  sport: Sport | string
  scheme: Scheme
  /** The phase whose block just ended. Default Build. */
  phase?: PhaseName
  /** The phase moving on starts. Default Train. */
  nextPhase?: PhaseName
  /** The block was Sharpen, so moving on starts a new cycle. */
  isFullCycleComplete?: boolean
  /** Sessions trained in the phase just finished. */
  completedSessions?: number
  /** Sessions planned in that phase. */
  plannedSessions?: number
  /** The check-in answers, under the title. Default `Just right · Moderate energy`. */
  felt?: string
  /** A new max was saved on the step before. Default true. */
  maxesUpdated?: boolean
  /** The skill level moving on raises the athlete to, if it does. */
  skillLevelUp?: string | null
  /** The move is saving: the confirm button shows its spinner. */
  saving?: boolean
  /** Shown above the button when the save failed. */
  error?: string | null
  /**
   * The choice that was saved. The finished play stays still until then; once
   * set, its leg draws on (`SportBoard` variant `nextLeg`) and the one button
   * goes to Today.
   */
  confirmed?: NextStepChoice | null
  onConfirm?: () => void
  /** After the choice is saved: leave for Today. */
  onDone?: () => void
  onBack?: () => void
  testID?: string
}

/**
 * Reassessment, step 3 of 3 (DESIGN.md: Instrument). The result in words.
 * The finished play stays still while they choose. A saved choice draws its
 * leg on this same screen (`SportBoard` variant `nextLeg`). That moment is
 * not a second route.
 * Phases are words; no phase fill.
 */
export function ReassessmentScreen({
  sport,
  scheme,
  phase = 'Build',
  nextPhase = 'Train',
  isFullCycleComplete = false,
  completedSessions = 10,
  plannedSessions = 10,
  felt = 'Just right · Moderate energy',
  maxesUpdated = true,
  skillLevelUp = null,
  saving = false,
  error = null,
  confirmed = null,
  onConfirm,
  onDone,
  onBack,
  testID = 'reassessment',
}: ReassessmentScreenProps) {
  const headline = reassessmentHeadline(phase, completedSessions, plannedSessions)
  const next = nextStepLine({ phase, nextPhase, isFullCycleComplete, maxesUpdated, skillLevelUp })
  const locked = saving || confirmed !== null

  return (
    <RecordShell
      sport={sport}
      scheme={scheme}
      title={headline.title}
      supporting={felt}
      onBack={locked ? undefined : onBack}
      contextLabel={`${phase} · Step 3 of 3`}
      testID={testID}
      footer={
        <>
          {error ? (
            <Body accessibilityLiveRegion="polite" testID={`${testID}-error`}>
              {error}
            </Body>
          ) : null}
          {confirmed === null ? (
            <ActionButton
              label={confirmLabel(nextPhase)}
              onPress={onConfirm}
              loading={saving}
              loadingLabel="Saving…"
              testID={`${testID}-confirm`}
            />
          ) : (
            <ActionButton label="Go to Today" onPress={onDone} testID={`${testID}-done`} />
          )}
        </>
      }
    >
      <SurfaceCard sport={sport} scheme={scheme} testID={`${testID}-result`}>
        <YStack gap="$1">
          <Supporting testID={`${testID}-result-label`}>{headline.label}</Supporting>
          <Title numeric testID={`${testID}-count`}>
            {`${completedSessions} of ${plannedSessions}`}
          </Title>
          <Body testID={`${testID}-summary`}>
            {reassessmentSummary(completedSessions, plannedSessions)}
          </Body>
        </YStack>
      </SurfaceCard>

      <SportBoard
        sport={sport}
        scheme={scheme}
        variant={confirmed === null ? 'program' : 'nextLeg'}
        nextLeg={confirmed === null ? undefined : legOf(phaseAfter(confirmed, phase, nextPhase))}
        testID={`${testID}-board`}
        style={{ borderRadius: RADIUS_ROLES.container }}
      />

      <YStack gap="$2">
        <Overline>What’s next</Overline>
        <SurfaceCard sport={sport} scheme={scheme} testID={`${testID}-next`}>
          <YStack
            gap="$1"
            accessible
            accessibilityLabel={`What’s next: ${next.label}. ${next.supporting}`}
          >
            <Body fontWeight="700">{next.label}</Body>
            <Supporting>{next.supporting}</Supporting>
          </YStack>
        </SurfaceCard>
      </YStack>
    </RecordShell>
  )
}

/** The check-in steps while their data loads: the instrument ground and a spinner in the words. */
export function ReassessmentLoading({
  sport,
  scheme,
  testID = 'reassessment-loading',
}: {
  sport: Sport | string
  scheme: Scheme
  testID?: string
}) {
  const roles = systemRoles(sport, scheme)
  return (
    <YStack
      flex={1}
      bg={roles.instrumentBackground}
      items="center"
      justify="center"
      gap="$4"
      testID={testID}
    >
      <Spinner size="large" color={roles.words} />
      <Supporting sport={sport} scheme={scheme}>
        Loading...
      </Supporting>
      <BugAction />
    </YStack>
  )
}
