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
 * sport loading mark (#238) on the instrument ground, no play. No program is
 * saved yet, so the mark is usually the neutral ball.
 */
export function FirstRunLoading({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  label = 'Loading…',
  testID = 'first-run-loading',
}: FirstRunLoadingProps) {
  return <LoadingScreen sport={sport} scheme={scheme} message={label} testID={testID} />
}
