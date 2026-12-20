import React from 'react'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { LoadingScreen } from '../../loading'

export interface RecordLoadingScreenProps {
  sport: Sport | string
  scheme: Scheme
  testID?: string
}

/**
 * The record routes while their queries load: the shared sport loading mark
 * (#238) on the instrument ground, so the screen does not flash a second colour.
 */
export function RecordLoadingScreen({
  sport,
  scheme,
  testID = 'record-loading',
}: RecordLoadingScreenProps) {
  return <LoadingScreen sport={sport} scheme={scheme} testID={testID} />
}
