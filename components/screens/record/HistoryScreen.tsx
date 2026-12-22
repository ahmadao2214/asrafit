import React from 'react'
import { Platform, Pressable, View } from 'react-native'
import { ChevronRight } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import {
  NOT_LOADED,
  historyDayLabel,
  type HistoryList,
  type HistorySession,
} from '../../../lib/historyScreen'
import { RowMark } from '../../calendar/CalendarMarks'
import { MonthCalendar, type CrossOff, type MonthCalendarProps } from '../../calendar/MonthCalendar'
import {
  Body,
  Display,
  MUTED_OPACITY,
  SectionTitle,
  Supporting,
  useSystemRoles,
  type SystemTabId,
} from '../../system'
import { useTourTarget } from '../../tour/targets'
import { RecordShell, type RecordShellProps } from './RecordShell'

export type { HistorySession } from '../../../lib/historyScreen'

/**
 * What VoiceOver reads for a row: a finished session opens its review; a
 * session not finished opens its workout, where Resume Workout or Start
 * Workout picks it back up.
 */
export function sessionAccessibilityLabel(session: HistorySession): string {
  const base = `${session.name}, ${session.dateLabel}.`
  return session.status === 'not-finished'
    ? `${base} Not finished. Open workout.`
    : `${base} Done. Open review.`
}

/** `Wed, Nov 25 · 45 min · Build`. The date is left off under a day's own title. */
export function sessionMeta(session: HistorySession, dated = true): string {
  return [
    session.status === 'not-finished' ? 'Not finished' : null,
    dated ? session.dateLabel : null,
    session.minutes ? `${session.minutes} min` : null,
    session.phase,
  ]
    .filter(Boolean)
    .join(' · ')
}

export interface HistoryScreenProps {
  sport: Sport | string
  scheme: Scheme
  /** `2 of 3 this week` */
  heading: string
  /** `3 weeks on plan`, or null when there is no streak to show. */
  streak: string | null
  /** `43 workouts, 2.5 a week over the last 4 full weeks`, or null when some workouts didn't load. */
  total: string | null
  /** Day numbers and months: lib/monthCalendar. */
  today: number
  firstDay: number
  month: number
  onChangeMonth: (month: number) => void
  onMoving?: (moving: boolean) => void
  /** Today's square, and the scroll it sits in: whether the athlete can see it. */
  todayRef?: MonthCalendarProps['todayRef']
  scrollRef?: RecordShellProps['scrollRef']
  onScroll?: RecordShellProps['onScroll']
  /** The list of months is open. */
  choosing: boolean
  onChoosing: (open: boolean) => void
  selectedDay: number | null
  onSelectDay: (day: number) => void
  onReturn: () => void
  /** The sessions in a month's grid. Undefined when they didn't load. */
  sessionsOf: (month: number) => readonly HistorySession[] | undefined
  /** Whether a day's workouts loaded. */
  isLoaded: (day: number) => boolean
  doneIn: (month: number) => number | null
  list: HistoryList
  crossOff?: CrossOff | null
  /**
   * A row was tapped: a finished session opens its review, one not finished
   * opens its workout to pick it back up.
   */
  onOpenSession: (session: HistorySession) => void
  onSelectTab?: (tab: SystemTabId) => void
  /** The host navigator draws the tab bar under this screen, so the screen does not (until slice 3 swaps it). */
  hostTabBar?: boolean
  testID?: string
}

function SessionRow({
  session,
  dated,
  targetRef,
  onOpen,
  testID,
}: {
  session: HistorySession
  dated: boolean
  targetRef?: React.Ref<React.ComponentRef<typeof Pressable>>
  onOpen: (session: HistorySession) => void
  testID: string
}) {
  const roles = useSystemRoles()
  return (
    <Pressable
      ref={targetRef}
      testID={testID}
      onPress={() => onOpen(session)}
      accessibilityRole="button"
      accessibilityLabel={sessionAccessibilityLabel(session)}
      style={({ pressed }) => ({
        opacity: pressed ? MUTED_OPACITY : 1,
        cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
      })}
    >
      <XStack minH={64} py="$2" items="center" gap="$3" pointerEvents="none">
        <RowMark id={session.id} done={session.status === 'done'} />
        <YStack flex={1} shrink={1} gap="$0.5">
          {/* Browsers center the text in a button */}
          <Body fontWeight="600" text="left" testID={`${testID}-name`}>
            {session.name}
          </Body>
          <Supporting numeric text="left" testID={`${testID}-meta`}>
            {sessionMeta(session, dated)}
          </Supporting>
        </YStack>
        {/* The same trailing mark as every row that opens something (RecordRow). */}
        <YStack
          testID={`${testID}-trail`}
          opacity={MUTED_OPACITY}
          shrink={0}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          aria-hidden
        >
          <ChevronRight size={16} color={roles.words} />
        </YStack>
      </XStack>
    </Pressable>
  )
}

/**
 * History (DESIGN.md: Instrument). A month calendar the athlete crosses off,
 * the week and the streak above it, and the workouts of the week, day or
 * month under it. Each row opens its review, or its workout when it isn't
 * finished.
 */
export function HistoryScreen({
  sport,
  scheme,
  heading,
  streak,
  total,
  today,
  firstDay,
  month,
  onChangeMonth,
  onMoving,
  todayRef,
  scrollRef,
  onScroll,
  choosing,
  onChoosing,
  selectedDay,
  onSelectDay,
  onReturn,
  sessionsOf,
  isLoaded,
  doneIn,
  list,
  crossOff = null,
  onOpenSession,
  onSelectTab,
  hostTabBar = false,
  testID = 'history',
}: HistoryScreenProps) {
  const completed = list.sessions?.find((session) => session.status === 'done')
  const historyRef = useTourTarget(
    'history',
    completed ? undefined : 'History keeps unfinished workouts too.'
  )

  return (
    <RecordShell
      sport={sport}
      scheme={scheme}
      activeTab="history"
      hostTabBar={hostTabBar}
      scrollRef={scrollRef}
      onScroll={onScroll}
      onSelectTab={onSelectTab}
      testID={testID}
    >
      <YStack gap="$0.5">
        <Display numeric testID={`${testID}-heading`}>
          {heading}
        </Display>
        {streak ? (
          <SectionTitle numeric color="marker" accessibilityRole="text" testID={`${testID}-streak`}>
            {streak}
          </SectionTitle>
        ) : null}
        <View ref={completed ? undefined : historyRef} collapsable={false}>
          {total ? (
            <Supporting numeric testID={`${testID}-supporting`}>
              {total}
            </Supporting>
          ) : null}
        </View>
      </YStack>

      <MonthCalendar
        today={today}
        firstDay={firstDay}
        month={month}
        onChangeMonth={onChangeMonth}
        onMoving={onMoving}
        todayRef={todayRef}
        choosing={choosing}
        onChoosing={onChoosing}
        selectedDay={selectedDay}
        onSelectDay={onSelectDay}
        onReturn={onReturn}
        returnLabel="This week"
        marksOf={sessionsOf}
        doneIn={doneIn}
        labelOf={(day, marks) => historyDayLabel(day, today, isLoaded(day) ? marks : undefined)}
        crossOff={crossOff}
        testID={`${testID}-calendar`}
      />

      <YStack pt="$2" testID={`${testID}-list`}>
        <SectionTitle numeric accessibilityLiveRegion="polite" testID={`${testID}-list-title`}>
          {list.title}
        </SectionTitle>
        {list.sessions === undefined ? (
          <Supporting pt="$2">{NOT_LOADED}</Supporting>
        ) : list.sessions.length === 0 ? (
          <Supporting pt="$2">{list.empty}</Supporting>
        ) : (
          list.sessions.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              dated={list.dated}
              targetRef={session === completed ? historyRef : undefined}
              onOpen={onOpenSession}
              testID={`${testID}-session-${session.id}`}
            />
          ))
        )}
      </YStack>
    </RecordShell>
  )
}
