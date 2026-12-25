import React from 'react'
import { XStack, YStack } from 'tamagui'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { FeedbackFlag } from '../../feedback'
import {
  ActionButton,
  Display,
  MAX_FONT_SCALE,
  Supporting,
  useFontScale,
  type SystemTabId,
} from '../../system'
import { TourTarget } from '../../tour/targets'
import { HistoryEmptyArt } from './HistoryEmptyArt'
import { RecordShell } from './RecordShell'

/** Breaks the line under the heading into two of about the same length. */
const BODY_WIDTH = 208

export interface HistoryEmptyScreenProps {
  sport: Sport | string
  scheme: Scheme
  onStartWorkout?: () => void
  onSelectTab?: (tab: SystemTabId) => void
  /** The host navigator draws the tab bar under this screen, so the screen does not. */
  hostTabBar?: boolean
  testID?: string
}

/**
 * History before the first finished workout (DESIGN.md: History empty): the
 * sport's ball or gear, what will be here, and one filled button to today's
 * workout. No calendar and no court.
 */
export function HistoryEmptyScreen({
  sport,
  scheme,
  onStartWorkout,
  onSelectTab,
  hostTabBar = false,
  testID = 'history-empty',
}: HistoryEmptyScreenProps) {
  const textScale = Math.min(Math.max(1, useFontScale()), MAX_FONT_SCALE.running)
  return (
    <RecordShell
      sport={sport}
      scheme={scheme}
      ground="board"
      fill
      activeTab="history"
      hostTabBar={hostTabBar}
      onSelectTab={onSelectTab}
      testID={testID}
      footer={
        <ActionButton
          label="Go to today’s workout"
          onPress={onStartWorkout}
          testID={`${testID}-start`}
        />
      }
    >
      <XStack justify="flex-end">
        <FeedbackFlag screen="history" />
      </XStack>
      <YStack grow={1} items="center" justify="center" gap="$5">
        <HistoryEmptyArt sport={sport} scheme={scheme} testID={`${testID}-art`} />
        <YStack items="center" gap="$2">
          <TourTarget id="history" hint="Your sets and loads go here.">
            <Display text="center" testID={`${testID}-heading`}>
              No workouts yet
            </Display>
          </TourTarget>
          <Supporting text="center" maxW={BODY_WIDTH * textScale} testID={`${testID}-body`}>
            Finish a workout to see your sets, reps and time here.
          </Supporting>
        </YStack>
      </YStack>
    </RecordShell>
  )
}
