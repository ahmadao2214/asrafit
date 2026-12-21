import React from 'react'
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { XStack, YStack } from 'tamagui'
import { FIRST_RUN_TOTAL_STEPS } from '../../../lib/firstRunScreens'
import type { BoardVariant } from '../../../lib/sportBoards'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { SportBoard } from '../../board/SportBoard'
import {
  ActionButton,
  Display,
  Divider,
  Supporting,
  SystemThemeProvider,
  TextAction,
  useSystemRoles,
} from '../../system'
import { FirstRunScorebug, type FirstRunScorebugSummary } from './FirstRunScorebug'

export interface FirstRunShellProps {
  sport: Sport | string
  scheme: Scheme
  /** Sport 1, season 2, days 3, equipment 4, about 5. The reveal is 6 and reads FINAL. */
  step: 1 | 2 | 3 | 4 | 5 | 6
  totalSteps?: number
  /** Live draft answers shown in the Broadcast Scorebug. */
  scorebug?: FirstRunScorebugSummary
  hideBoard?: boolean
  boardVariant: BoardVariant
  /** Weekday indexes drawn as marker crosses on the route. */
  dayMarks?: readonly number[]
  /** Extra rings around the athlete. */
  rings?: number
  title: string
  supporting?: string
  primaryLabel: string
  onPrimaryPress?: () => void
  primaryDisabled?: boolean
  primaryLoading?: boolean
  primaryTestID?: string
  onBack?: () => void
  backLabel?: string
  children: React.ReactNode
  testID?: string
}

function FirstRunShellInner({
  sport,
  scheme,
  step,
  totalSteps = FIRST_RUN_TOTAL_STEPS,
  scorebug,
  boardVariant,
  hideBoard = false,
  dayMarks,
  rings,
  title,
  supporting,
  primaryLabel,
  onPrimaryPress,
  primaryDisabled = false,
  primaryLoading = false,
  primaryTestID = 'first-run-primary-cta',
  onBack,
  backLabel = 'Back',
  children,
  testID = 'first-run-shell',
}: FirstRunShellProps) {
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()

  return (
    <YStack flex={1} bg={roles.boardSurface} testID={testID}>
      <YStack pt={insets.top + 12} px="$4" pb="$2" gap="$2" testID="first-run-header">
        <FirstRunScorebug
          sport={sport}
          scheme={scheme}
          step={step}
          totalSteps={totalSteps}
          seasonStart={scorebug?.seasonStart}
          trainingDays={scorebug?.trainingDays ?? dayMarks}
          equipmentPreset={scorebug?.equipmentPreset}
          ageGroup={scorebug?.ageGroup}
          now={scorebug?.now}
          testID="first-run-progress"
          stepTestID="first-run-step"
        />
        {onBack ? (
          <XStack items="center" justify="flex-start">
            <TextAction
              label={backLabel}
              onPress={onBack}
              sport={sport}
              scheme={scheme}
              testID="first-run-back"
            />
          </XStack>
        ) : null}
      </YStack>

      {!hideBoard && (
        <YStack px="$4" pb="$2" items="center">
          <SportBoard
            sport={sport}
            scheme={scheme}
            variant={boardVariant}
            dayMarks={dayMarks}
            rings={rings}
            style={{ width: '100%', maxHeight: 248 }}
            testID="first-run-board"
          />
        </YStack>
      )}

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
        enabled={Platform.OS === 'ios'}
      >
        <ScrollView
          testID="first-run-scroll"
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1 }}
          showsVerticalScrollIndicator={false}
        >
          <YStack px="$4" pt="$2" pb="$4" gap="$3">
            <YStack gap="$1.5">
              <Display testID="first-run-title">{title}</Display>
              {supporting ? (
                <Supporting testID="first-run-supporting">{supporting}</Supporting>
              ) : null}
            </YStack>
            {children}
          </YStack>
        </ScrollView>

        <YStack bg={roles.boardSurface}>
          <Divider sport={sport} scheme={scheme} />
          <YStack px="$4" pt="$3" pb={insets.bottom + 16} testID="first-run-footer">
            <ActionButton
              label={primaryLabel}
              onPress={onPrimaryPress}
              disabled={primaryDisabled}
              loading={primaryLoading}
              sport={sport}
              scheme={scheme}
              testID={primaryTestID}
            />
          </YStack>
        </YStack>
      </KeyboardAvoidingView>
    </YStack>
  )
}

/**
 * Shared board-screen shell for the First Run questions, steps 1–5 (DESIGN.md).
 * Paints on `boardSurface`, frames the live `SportBoard`, handles keyboard
 * avoidance and safe-area insets, and anchors the one neutral `ActionButton`.
 */
export function FirstRunShell(props: FirstRunShellProps) {
  return (
    <SystemThemeProvider sport={props.sport} scheme={props.scheme}>
      <FirstRunShellInner {...props} />
    </SystemThemeProvider>
  )
}
