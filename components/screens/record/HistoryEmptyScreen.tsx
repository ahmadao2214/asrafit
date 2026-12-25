import React, { useState } from 'react'
import { XStack, YStack } from 'tamagui'
import { toyWords } from '../../../lib/historyToys/words'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { FeedbackFlag } from '../../feedback'
import { HistoryToy } from '../../history-toy/HistoryToy'
import { ActionButton, Display, Supporting, type SystemTabId } from '../../system'
import { TourTarget } from '../../tour/targets'
import { RecordShell } from './RecordShell'

/** The least height a scene can be played in. A shorter screen scrolls. */
const TOY_MIN_HEIGHT = 240
/** Room for the line to take two rows, so a longer one never moves the scene. */
const LINE_MIN_HEIGHT = 44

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
 * sport's gear, up to something else while it waits. It can be played with,
 * and nothing on screen says so. One filled button to today's workout.
 */
export function HistoryEmptyScreen({
  sport,
  scheme,
  onStartWorkout,
  onSelectTab,
  hostTabBar = false,
  testID = 'history-empty',
}: HistoryEmptyScreenProps) {
  const [landed, setLanded] = useState(false)
  const [held, setHeld] = useState(false)
  const words = toyWords(sport)
  return (
    <RecordShell
      sport={sport}
      scheme={scheme}
      ground="board"
      fill
      scrollHeld={held}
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
      <YStack grow={1} minH={TOY_MIN_HEIGHT}>
        <HistoryToy
          sport={sport}
          scheme={scheme}
          onLanded={setLanded}
          onHeld={setHeld}
          testID={`${testID}-toy`}
        />
      </YStack>
      <YStack items="center" gap="$2">
        <TourTarget id="history" hint="Your sets and loads go here.">
          <Display text="center" testID={`${testID}-heading`}>
            No workouts yet
          </Display>
        </TourTarget>
        <Supporting
          text="center"
          minH={LINE_MIN_HEIGHT}
          accessibilityLiveRegion="polite"
          testID={`${testID}-body`}
        >
          {landed ? words.payoff : words.opening}
        </Supporting>
      </YStack>
    </RecordShell>
  )
}
