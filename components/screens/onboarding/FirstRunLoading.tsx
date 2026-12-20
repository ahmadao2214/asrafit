import React from 'react'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import { LoadingScreen } from '../../loading'

export interface FirstRunLoadingProps {
  sport?: Sport | string
  scheme?: Scheme
  label?: string
  testID?: string
}

/**
 * The First Run's wait while the draft and the sports list load: the shared
 * sport loading mark (#238) on the instrument ground, no play. There is no
 * saved program here, so the mark is the sport given, or the AsraFit logo;
 * never a sport remembered from an account that signed out.
 */
export function FirstRunLoading({
  sport,
  scheme = 'chalkboard',
  label = 'Loading…',
  testID = 'first-run-loading',
}: FirstRunLoadingProps) {
  return (
    <LoadingScreen
      sport={sport ?? DEFAULT_SPORT}
      markSport={sport ?? null}
      scheme={scheme}
      message={label}
      testID={testID}
    />
  )
}
