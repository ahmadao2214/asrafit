import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Platform,
  StyleSheet,
  View,
  type HostInstance,
  type ScrollViewInstance,
} from 'react-native'
import { useSharedValue } from 'react-native-reanimated'
import { XStack, YStack } from 'tamagui'
import type { CrossOff } from '../../../hooks/useCrossOff'
import {
  historyHeading,
  weekTitle,
  workoutsIn,
  type HistoryLift,
  type HistoryPhase,
  type HistoryProgress,
  type HistoryWeek,
} from '../../../lib/historyProgress'
import type { HistorySession } from '../../../lib/historyScreen'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import {
  Display,
  SectionTitle,
  Supporting,
  SystemThemeProvider,
  TextAction,
  useSystemRoles,
  type SystemTabId,
} from '../../system'
import { FeedbackFlag } from '../../feedback'
import { useTourTarget } from '../../tour/targets'
import { focusOn } from '../training/ScheduleMoveBar'
import { ChooseLiftsSheet } from './ChooseLiftsSheet'
import { HistoryLiftScreen } from './HistoryLiftScreen'
import { HistoryLifts } from './HistoryLifts'
import { HistoryTape, useTapeSize, type TapeJump } from './HistoryTape'
import { RecordShell, type RecordShellProps } from './RecordShell'
import { SessionRow } from './SessionRow'

export interface HistoryScreenProps {
  sport: Sport | string
  scheme: Scheme
  progress: HistoryProgress
  /** The phase the athlete picked. */
  phase: HistoryPhase | null
  onPhase: (id: number | null) => void
  /** The week whose workouts are listed. Null when the picked phase has none. */
  week: HistoryWeek | null
  onWeek: (week: number) => void
  jump: TapeJump
  /** The lifts shown, in the athlete's order. */
  lifts: readonly HistoryLift[]
  /** The Choose lifts sheet. */
  choosing: boolean
  onChoosing: (open: boolean) => void
  chosenLifts: readonly string[]
  freshChoice: boolean
  onToggleLift: (exerciseId: string) => void
  choiceNote: string | null
  /** The lift shown large, over this screen. */
  lift: HistoryLift | null
  onLift: (exerciseId: string | null) => void
  /** Asks again for the workouts that didn't load. */
  onRetry: () => void
  scrollRef?: RecordShellProps['scrollRef']
  /** This week's column, for its cross to wait until it is in view. */
  nowRef?: React.Ref<HostInstance>
  crossOff?: CrossOff | null
  /**
   * A row was tapped: a finished session opens its review, one not finished
   * opens its workout to pick it back up.
   */
  onOpenSession: (session: HistorySession) => void
  onSelectTab?: (tab: SystemTabId) => void
  /** The host navigator draws the tab bar under this screen, so the screen does not. */
  hostTabBar?: boolean
  testID?: string
}

/**
 * History (DESIGN.md: Instrument): the athlete's progress on one screen. One
 * line on top, a cross for each finished workout by week over the phases, the
 * chosen week's workouts, and the lifts the athlete follows on the same weeks.
 */
export function HistoryScreen(props: HistoryScreenProps) {
  return (
    <SystemThemeProvider sport={props.sport} scheme={props.scheme}>
      <Progress {...props} />
    </SystemThemeProvider>
  )
}

function Progress({
  sport,
  scheme,
  progress,
  phase,
  onPhase,
  week,
  onWeek,
  jump,
  lifts,
  choosing,
  onChoosing,
  chosenLifts,
  freshChoice,
  onToggleLift,
  choiceNote,
  lift,
  onLift,
  onRetry,
  scrollRef,
  nowRef,
  crossOff = null,
  onOpenSession,
  onSelectTab,
  hostTabBar = false,
  testID = 'history',
}: HistoryScreenProps) {
  const roles = useSystemRoles()
  const size = useTapeSize(progress.weeks.length)
  const tapeRef = useRef<ScrollViewInstance>(null)
  /** How far the weeks are scrolled. The lifts' lines follow it. */
  const offset = useSharedValue(0)

  const workouts = week ? workoutsIn(week) : []
  const finished = workouts.find(({ status }) => status === 'done')
  const tourRef = useTourTarget(
    'history',
    finished ? undefined : 'History keeps unfinished workouts too.'
  )

  // The large lift covers this screen, which keeps its place underneath
  const [liftFrom, setLiftFrom] = useState(0)
  const opener = useRef<unknown>(null)
  const openLift = useCallback(
    (exerciseId: string, from: unknown) => {
      opener.current = from
      setLiftFrom(offset.get())
      onLift(exerciseId)
    },
    [offset, onLift]
  )
  const large = lift !== null
  useEffect(() => {
    if (large || !opener.current) return
    focusOn(opener.current)
    opener.current = null
  }, [large])

  return (
    <View style={styles.fill}>
      <View
        style={[styles.fill, large ? styles.covered : null]}
        pointerEvents={large ? 'none' : 'auto'}
        accessibilityElementsHidden={large}
        importantForAccessibility={large ? 'no-hide-descendants' : 'auto'}
        aria-hidden={large}
      >
        <RecordShell
          sport={sport}
          scheme={scheme}
          activeTab="history"
          hostTabBar={hostTabBar}
          scrollRef={scrollRef}
          onSelectTab={onSelectTab}
          testID={testID}
          overlay={
            <ChooseLiftsSheet
              open={choosing}
              onOpenChange={onChoosing}
              sport={sport}
              scheme={scheme}
              lifts={progress.lifts}
              chosen={chosenLifts}
              fresh={freshChoice}
              counted={!progress.missing}
              onToggle={onToggleLift}
              note={choiceNote}
            />
          }
        >
          <XStack minH={44} items="center" gap="$2">
            <Display numeric flex={1} accessibilityLiveRegion="polite" testID={`${testID}-heading`}>
              {historyHeading(progress, phase)}
            </Display>
            {phase ? (
              <TextAction
                label="Show all"
                color={roles.marker}
                onPress={() => onPhase(null)}
                testID={`${testID}-show-all`}
              />
            ) : null}
            <FeedbackFlag screen="history" />
          </XStack>

          <HistoryTape
            progress={progress}
            size={size}
            phase={phase}
            onPhase={onPhase}
            chosen={week?.week ?? null}
            onWeek={onWeek}
            jump={jump}
            offset={offset}
            tapeRef={tapeRef}
            nowRef={nowRef}
            crossOff={crossOff}
            testID={testID}
          />

          {progress.missing ? (
            <XStack items="center" justify="space-between" gap="$3" testID={`${testID}-missing`}>
              <Supporting shrink={1}>Some older workouts didn’t load.</Supporting>
              <TextAction label="Try again" onPress={onRetry} testID={`${testID}-retry`} />
            </XStack>
          ) : null}

          {/* A row carries its own space, so the lifts need none above them */}
          <YStack>
            {week ? (
              <YStack mt="$-2" testID={`${testID}-list`}>
                <View
                  ref={finished ? undefined : tourRef}
                  collapsable={false}
                  style={{ marginBottom: 4 }}
                >
                  <SectionTitle
                    numeric
                    accessibilityLiveRegion="polite"
                    testID={`${testID}-list-title`}
                  >
                    {weekTitle(week.week, progress.thisWeek)}
                  </SectionTitle>
                </View>
                {workouts.map((session) => (
                  <SessionRow
                    key={session.id}
                    session={session}
                    markColor={roles.marker}
                    targetRef={session === finished ? tourRef : undefined}
                    onOpen={onOpenSession}
                    testID={`${testID}-session-${session.id}`}
                  />
                ))}
              </YStack>
            ) : null}

            <HistoryLifts
              progress={progress}
              lifts={lifts}
              phase={phase}
              size={size}
              offset={offset}
              tapeRef={tapeRef}
              onOpen={openLift}
              onChoose={() => onChoosing(true)}
              testID={`${testID}-lifts`}
            />
          </YStack>
        </RecordShell>
      </View>

      {lift ? (
        <View style={StyleSheet.absoluteFill}>
          <HistoryLiftScreen
            key={lift.exerciseId}
            sport={sport}
            scheme={scheme}
            progress={progress}
            lift={lift}
            phase={phase}
            onPhase={onPhase}
            startAt={liftFrom}
            sessionOf={(id) =>
              progress.weeks.flatMap(({ done }) => done).find((session) => session.id === id)
            }
            onOpenSession={onOpenSession}
            onBack={() => onLift(null)}
          />
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // Out of sight and out of reach, with its scroll kept. The browser only leaves
  // out of the tab order what is hidden this way.
  covered: Platform.OS === 'web' ? ({ visibility: 'hidden' } as object) : { opacity: 0 },
})
