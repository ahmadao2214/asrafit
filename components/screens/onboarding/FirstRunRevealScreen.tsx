import { BugAction } from '../../feedback/BugAction'
import React, { useMemo, useState } from 'react'
import { ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { XStack, YStack } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import {
  DEFAULT_TRAINING_DAYS,
  dayLabel,
  firstTrainingDate,
  formatSeasonDate,
  intakeRings,
  normalizeTrainingDays,
  type YearsChoice,
} from '../../../lib/firstRun'
import { DAY_SHORT, WEEK_ORDER } from '../../../lib/firstRunStory'
import { boardSpecFor } from '../../../lib/sportBoards'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { AgeGroup } from '../../../types'
import { SportBoard } from '../../board/SportBoard'
import {
  ActionButton,
  Body,
  Display,
  Divider,
  Title,
  FactRow,
  Overline,
  Supporting,
  SystemThemeProvider,
  TextAction,
  useSystemRoles,
} from '../../system'
import { FirstRunScorebug } from './FirstRunScorebug'

const PHASE_WORDS = ['Build', 'Train', 'Sharpen'] as const

export interface FirstRunRevealScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  /** Selected training days (0 = Sun .. 6 = Sat). Defaults to Mon/Wed/Fri. */
  trainingDays?: readonly number[]
  /** Local YYYY-MM-DD first game date, or null for open season. */
  seasonStart?: string | null
  /** Reference date used to derive the first session label when `firstSessionLabel` is omitted. */
  now?: Date
  /** Explicit override for the first session value (defaults to derived `dayLabel` or `"Tomorrow"`). */
  firstSessionLabel?: string
  /** Explicit override for the target readout (defaults to formatted `seasonStart` or `"Open season"`). */
  targetLabel?: string
  ageGroup?: AgeGroup | null
  years?: YearsChoice | null
  onBack?: () => void
  onSavePlan?: () => void
  onAdjustAnswers?: () => void
  testID?: string
}

function FirstRunRevealInner({
  sport,
  scheme,
  trainingDays,
  seasonStart,
  now,
  firstSessionLabel,
  targetLabel,
  ageGroup,
  years,
  onBack,
  onSavePlan,
  onAdjustAnswers,
  testID,
}: Required<Pick<FirstRunRevealScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<FirstRunRevealScreenProps, 'sport' | 'scheme' | 'testID'>) {
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const reducedMotion = useReducedMotion()
  const [replayKey, setReplayKey] = useState(0)

  const normalizedDays = useMemo(
    () => normalizeTrainingDays(trainingDays ?? DEFAULT_TRAINING_DAYS),
    [trainingDays]
  )

  const resolvedFirstSession = useMemo(() => {
    if (firstSessionLabel) return firstSessionLabel
    if (now) return dayLabel(firstTrainingDate(normalizedDays, now), now)
    return 'Tomorrow'
  }, [firstSessionLabel, now, normalizedDays])

  const resolvedRhythm = useMemo(() => {
    const count = normalizedDays.length
    return `${count} ${count === 1 ? 'day' : 'days'} / week`
  }, [normalizedDays])

  const resolvedTarget = useMemo(() => {
    if (targetLabel) return targetLabel
    if (seasonStart) return formatSeasonDate(seasonStart)
    return 'Open season'
  }, [targetLabel, seasonStart])

  const sportName = boardSpecFor(sport).name
  const rings = intakeRings(ageGroup, years)
  const hasDate = Boolean(seasonStart)

  const handleReplay = () => {
    if (reducedMotion === false) {
      setReplayKey((prev) => prev + 1)
    }
  }

  return (
    <YStack testID={testID} flex={1} bg={roles.boardSurface}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
        <YStack
          flex={1}
          pt={insets.top + 12}
          pb={insets.bottom + 16}
          px="$4"
          gap="$3"
          justify="space-between"
        >
          <YStack gap="$3">
            {/* Persistent 44pt Broadcast Scorebug (FINAL) + Back action */}
            <YStack gap="$2">
              <FirstRunScorebug
                sport={sport}
                scheme={scheme}
                step={5}
                seasonStart={seasonStart ?? null}
                trainingDays={normalizedDays}
                ageGroup={ageGroup ?? null}
                now={now}
                testID={`${testID}-progress`}
                stepTestID={`${testID}-step`}
              />
              <XStack items="center" justify="space-between">
                {onBack ? (
                  <TextAction
                    testID={`${testID}-back`}
                    label="Back"
                    onPress={onBack}
                    accessibilityLabel="Back to previous step"
                  />
                ) : (
                  <YStack />
                )}
                <BugAction />
              </XStack>
            </YStack>

            <YStack gap="$1">
              <Overline testID={`${testID}-sport`}>{sportName}</Overline>
              <Title testID={`${testID}-title`}>{`${sportName} plan`}</Title>
              <Display testID={`${testID}-payoff`} color="marker" numeric>
                {resolvedTarget}
              </Display>
            </YStack>

            <YStack gap="$1" items="center" width="100%">
              <SportBoard
                key={`${replayKey}-${rings}-${hasDate ? 1 : 0}`}
                sport={sport}
                scheme={scheme}
                variant="reveal"
                dayMarks={normalizedDays}
                rings={rings}
                shot={hasDate}
                testID={`${testID}-board`}
                style={{ width: '100%', maxHeight: 280 }}
              />
              <XStack width="100%" justify="flex-start">
                <TextAction
                  testID={`${testID}-replay`}
                  label="Replay play"
                  onPress={handleReplay}
                  accessibilityLabel="Replay training play animation"
                />
              </XStack>
            </YStack>

            <XStack testID={`${testID}-days`} gap="$2" flexWrap="wrap">
              {WEEK_ORDER.map((dow) => {
                const on = normalizedDays.includes(dow)
                return (
                  <Body key={dow} color={on ? 'marker' : 'words'} opacity={on ? 1 : 0.72}>
                    {DAY_SHORT[dow]}
                  </Body>
                )
              })}
            </XStack>

            <YStack gap="$2" testID={`${testID}-summary`}>
              <XStack testID={`${testID}-phases`} items="center" gap="$2" flexWrap="wrap">
                {PHASE_WORDS.map((phase, index) => (
                  <React.Fragment key={phase}>
                    {index > 0 ? (
                      <Supporting accessible={false} importantForAccessibility="no" aria-hidden>
                        ·
                      </Supporting>
                    ) : null}
                    <Body testID={`${testID}-phase-${phase.toLowerCase()}`} fontWeight="600">
                      {phase}
                    </Body>
                  </React.Fragment>
                ))}
              </XStack>

              <Divider sport={sport} scheme={scheme} />

              <YStack>
                <FactRow
                  sport={sport}
                  scheme={scheme}
                  label="First session"
                  value={resolvedFirstSession}
                  testID={`${testID}-first-session`}
                />
                <Divider sport={sport} scheme={scheme} />
                <FactRow
                  sport={sport}
                  scheme={scheme}
                  label="Training rhythm"
                  value={resolvedRhythm}
                  numericValue
                  testID={`${testID}-rhythm`}
                />
              </YStack>
            </YStack>
          </YStack>

          {/* Primary neutral CTA + flush-left secondary text action */}
          <YStack gap="$1" pt="$2">
            <ActionButton
              testID={`${testID}-save-plan`}
              label="Save my plan"
              onPress={onSavePlan}
            />
            <TextAction
              testID={`${testID}-adjust-answers`}
              label="Adjust answers"
              onPress={onAdjustAnswers}
            />
          </YStack>
        </YStack>
      </ScrollView>
    </YStack>
  )
}

/**
 * First Run Step 5/5 Reveal screen (Board class — ground is `boardSurface`).
 * Shows the full `<SportBoard variant="reveal" />`, plain-word phases
 * (`Build`, `Train`, `Sharpen`), schedule facts, and the neutral save CTA.
 */
export function FirstRunRevealScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'first-run-reveal',
  ...rest
}: FirstRunRevealScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <FirstRunRevealInner sport={sport} scheme={scheme} testID={testID} {...rest} />
    </SystemThemeProvider>
  )
}
