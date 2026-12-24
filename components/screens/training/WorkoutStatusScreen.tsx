import { ReportBugAction } from '../../feedback'
import React from 'react'
import { YStack } from 'tamagui'
import { LoadingScreen } from '../../loading'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import { Body, SystemThemeProvider, TextAction, useSystemRoles } from '../../system'

export interface WorkoutStatusScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  /** What the athlete is waiting for, or what went wrong. */
  message: string
  /** A wait: the shared sport loading mark over the message (#238). */
  loading?: boolean
  /** Only for a missing workout or an empty exercise list. */
  reportable?: boolean
  /** A text action under the message, such as Back. */
  actionLabel?: string
  onAction?: () => void
  testID?: string
}

function WorkoutStatusInner({
  message,
  reportable,
  actionLabel,
  onAction,
  testID,
}: Omit<WorkoutStatusScreenProps, 'sport' | 'scheme' | 'loading'>) {
  const roles = useSystemRoles()
  return (
    <YStack
      testID={testID}
      flex={1}
      bg={roles.instrumentBackground}
      items="center"
      justify="center"
      gap="$3"
      px="$4"
    >
      <Body text="center">{message}</Body>
      {actionLabel ? (
        <TextAction label={actionLabel} onPress={onAction} testID={`${testID}-action`} />
      ) : null}
      {reportable ? <ReportBugAction /> : null}
    </YStack>
  )
}

/**
 * A workout route with nothing to show yet, or nothing to show at all:
 * loading (the shared sport loading mark), not found, or no exercises.
 * Instrument ground, words, and at most one text action.
 */
export function WorkoutStatusScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'workout-status',
  loading = false,
  ...rest
}: WorkoutStatusScreenProps) {
  if (loading) {
    return <LoadingScreen sport={sport} scheme={scheme} message={rest.message} testID={testID} />
  }
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <WorkoutStatusInner testID={testID} {...rest} />
    </SystemThemeProvider>
  )
}
