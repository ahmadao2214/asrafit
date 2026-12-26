import React, { useState } from 'react'
import { AccessibilityInfo, Platform } from 'react-native'
import { XStack, YStack } from 'tamagui'
import { STILL_LINE, toyWords } from '../../../lib/historyToys/words'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { FeedbackFlag } from '../../feedback'
import { HistoryToy, type ToyState } from '../../history-toy/HistoryToy'
import { ActionButton, Display, Supporting, type SystemTabId } from '../../system'
import { TourTarget } from '../../tour/targets'
import { RecordShell } from './RecordShell'

/** The least height a scene can be played in. A shorter screen scrolls. */
const TOY_MIN_HEIGHT = 240
/** Room for the line to take two rows, so a longer one never moves the scene. */
const LINE_MIN_HEIGHT = 44

export interface HistoryEmptyScreenProps {
  sport: Sport | string
  /** The athlete's position, event or style. Without one they get the sport's own scene. */
  position?: string | null
  scheme: Scheme
  onStartWorkout?: () => void
  onSelectTab?: (tab: SystemTabId) => void
  /** The host navigator draws the tab bar under this screen, so the screen does not. */
  hostTabBar?: boolean
  testID?: string
}

/**
 * History before the first finished workout (DESIGN.md: History empty): a small
 * scene for the sport, or for the athlete's style of it, waiting. It can be
 * played with, and nothing on screen says so. One filled button to today's workout.
 */
export function HistoryEmptyScreen({
  sport,
  position,
  scheme,
  onStartWorkout,
  onSelectTab,
  hostTabBar = false,
  testID = 'history-empty',
}: HistoryEmptyScreenProps) {
  const [toy, setToy] = useState<ToyState>('waiting')
  const [held, setHeld] = useState(false)
  const words = toyWords(sport, position)
  const onState = (state: ToyState) => {
    setToy(state)
    // Android and web announce it through the live region below; iOS has none
    if (state === 'landed' && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(words.payoff)
    }
  }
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
          position={position}
          scheme={scheme}
          onState={onState}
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
          {toy === 'still' ? STILL_LINE : toy === 'landed' ? words.payoff : words.opening}
        </Supporting>
      </YStack>
    </RecordShell>
  )
}
