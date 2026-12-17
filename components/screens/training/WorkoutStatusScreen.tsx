import { BugAction } from '../../feedback/BugAction'
import React from 'react'
import { Spinner, YStack } from 'tamagui'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import { Body, SystemThemeProvider, TextAction, useSystemRoles } from '../../system'

export interface WorkoutStatusScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  /** What the athlete is waiting for, or what went wrong. */
  message: string
  /** Show a spinner above the message. */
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
  loading = false,
  reportable,
  actionLabel,
  onAction,
  testID,
}: Omit<WorkoutStatusScreenProps, 'sport' | 'scheme'>) {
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
      {loading ? <Spinner size="large" color={roles.words} /> : null}
      <Body text="center">{message}</Body>
      {actionLabel ? (
        <TextAction label={actionLabel} onPress={onAction} testID={`${testID}-action`} />
      ) : null}
      {reportable ? <BugAction /> : null}
    </YStack>
  )
}

/**
 * A workout route with nothing to show yet, or nothing to show at all:
 * loading, not found, or no exercises. Instrument ground, words, and at most
 * one text action.
 */
export function WorkoutStatusScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'workout-status',
  ...rest
}: WorkoutStatusScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <WorkoutStatusInner testID={testID} {...rest} />
    </SystemThemeProvider>
  )
}
