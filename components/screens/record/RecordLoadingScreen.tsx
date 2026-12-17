import { BugAction } from '../../feedback/BugAction'
import React from 'react'
import { Spinner, YStack } from 'tamagui'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { Body, SystemThemeProvider, useSystemRoles } from '../../system'

export interface RecordLoadingScreenProps {
  sport: Sport | string
  scheme: Scheme
  testID?: string
}

function RecordLoadingInner({ testID }: { testID: string }) {
  const roles = useSystemRoles()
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
      <Body>Loading...</Body>
      <BugAction />
    </YStack>
  )
}

/**
 * The record routes while their queries load (AGENTS.md loading pattern), on
 * the instrument ground so the screen does not flash a second colour.
 */
export function RecordLoadingScreen({
  sport,
  scheme,
  testID = 'record-loading',
}: RecordLoadingScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <RecordLoadingInner testID={testID} />
    </SystemThemeProvider>
  )
}
