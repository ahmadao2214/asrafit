import { BugAction } from '../../feedback/BugAction'
import React from 'react'
import { Spinner, YStack } from 'tamagui'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import { Supporting, SystemThemeProvider, useSystemRoles } from '../../system'

export interface FirstRunLoadingProps {
  sport?: Sport | string
  scheme?: Scheme
  label?: string
  testID?: string
}

function FirstRunLoadingInner({ label, testID }: { label: string; testID: string }) {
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
      <Supporting>{label}</Supporting>
      <BugAction />
    </YStack>
  )
}

/** The First Run's wait while the draft and the sports list load. Instrument ground, no play. */
export function FirstRunLoading({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  label = 'Loading...',
  testID = 'first-run-loading',
}: FirstRunLoadingProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <FirstRunLoadingInner label={label} testID={testID} />
    </SystemThemeProvider>
  )
}
