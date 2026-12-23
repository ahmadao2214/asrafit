import React, { useMemo } from 'react'
import { XStack, YStack } from 'tamagui'
import { BOARD_VIEWBOX, boardGeometry } from '../../../lib/sportBoards'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { SportBoard } from '../../board/SportBoard'
import { FeedbackFlag } from '../../feedback'
import { ActionButton, SectionTitle, Supporting, type SystemTabId } from '../../system'
import { TourTarget } from '../../tour/targets'
import { RecordShell } from './RecordShell'

/** Height of the already-drawn program board on History empty, in points. */
export const HISTORY_EMPTY_BOARD_HEIGHT = 360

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
 * History empty (DESIGN.md: Board). The play already drawn, before the first
 * session, on `boardSurface`. The only empty state that gets the board.
 * One filled button to start. No calendar.
 */
export function HistoryEmptyScreen({
  sport,
  scheme,
  onStartWorkout,
  onSelectTab,
  hostTabBar = false,
  testID = 'history-empty',
}: HistoryEmptyScreenProps) {
  const boardWidth = useMemo(() => {
    const frame = boardGeometry(sport, 'program').frame ?? BOARD_VIEWBOX
    return Math.round((HISTORY_EMPTY_BOARD_HEIGHT * frame.w) / frame.h)
  }, [sport])

  return (
    <RecordShell
      sport={sport}
      scheme={scheme}
      ground="board"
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
      <YStack items="center">
        <SportBoard
          sport={sport}
          scheme={scheme}
          variant="program"
          testID={`${testID}-board`}
          style={{ width: boardWidth, height: HISTORY_EMPTY_BOARD_HEIGHT }}
        />
      </YStack>
      <YStack gap="$1.5">
        <TourTarget id="history" hint="Your sets and loads go here.">
          <SectionTitle testID={`${testID}-heading`}>No workouts logged yet</SectionTitle>
        </TourTarget>
        <Supporting testID={`${testID}-body`}>
          Finish today’s session to strike your first mark on the board.
        </Supporting>
      </YStack>
    </RecordShell>
  )
}
