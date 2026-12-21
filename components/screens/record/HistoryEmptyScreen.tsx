import React from 'react'
import { NotebookPen } from '@tamagui/lucide-icons'
import Svg, { Line } from 'react-native-svg'
import { Text, XStack, YStack } from 'tamagui'
import type { HistoryJournal, JournalDay } from '../../../lib/historyJournal'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import {
  ActionButton,
  Body,
  DIVIDER_OPACITY,
  Display,
  Overline,
  SectionTitle,
  Supporting,
  hexWithAlpha,
  numeric,
  useSystemRoles,
  type SystemTabId,
} from '../../system'
import { TourTarget } from '../../tour/targets'
import { RecordShell } from './RecordShell'

export interface HistoryEmptyScreenProps {
  sport: Sport | string
  scheme: Scheme
  /** This week of the athlete's own plan (`historyJournalFrom`). */
  journal: HistoryJournal
  /** The one button: Today, or Program's week on a rest day (`journal.action.target`). */
  onAction?: () => void
  onSelectTab?: (tab: SystemTabId) => void
  /** The host navigator draws the tab bar under this screen, so the screen does not (until slice 3 swaps it). */
  hostTabBar?: boolean
  testID?: string
}

const JOURNAL_WIDTH = 560

const DAY_LABEL: Record<JournalDay['status'], string> = {
  rest: '–',
  planned: 'Plan',
  started: 'Open',
  saved: '✓',
}

/**
 * One day of the week strip. Planned days carry a dashed marker rule on the
 * ground; a saved day is filled with the marker, so the two never read alike.
 * Rest days have a thin rule and a dash. Today's date is in the marker.
 */
function JournalDayCell({ day, testID }: { day: JournalDay; testID: string }) {
  const roles = useSystemRoles()
  const saved = day.status === 'saved'
  const rest = day.status === 'rest'
  const ink = saved ? roles.buttonLabel : rest ? roles.words : roles.marker
  return (
    <YStack
      flex={1}
      items="center"
      gap="$1"
      pb="$2"
      bg={saved ? roles.marker : 'transparent'}
      borderBottomLeftRadius={8}
      borderBottomRightRadius={8}
      accessible
      accessibilityLabel={day.spoken}
      testID={testID}
    >
      <Svg width="100%" height={4} aria-hidden>
        <Line
          x1={0}
          x2="100%"
          y1={1}
          y2={1}
          stroke={rest ? hexWithAlpha(roles.words, DIVIDER_OPACITY) : roles.marker}
          strokeWidth={rest ? 1 : 2}
          strokeDasharray={rest || saved ? undefined : '5 3'}
        />
      </Svg>
      <Text
        fontSize={12}
        color={rest ? roles.words : ink}
        opacity={rest ? 0.7 : 1}
        fontWeight={day.isToday ? '700' : '500'}
        maxFontSizeMultiplier={1.3}
      >
        {day.weekday}
      </Text>
      <Text
        fontSize={21}
        fontWeight={day.isToday ? '700' : '500'}
        color={day.isToday && !saved ? roles.marker : saved ? roles.buttonLabel : roles.words}
        style={numeric}
        maxFontSizeMultiplier={1.3}
      >
        {day.date}
      </Text>
      <Text
        fontSize={12}
        color={ink}
        opacity={rest ? 0.7 : 1}
        maxFontSizeMultiplier={1.3}
        testID={`${testID}-status`}
      >
        {DAY_LABEL[day.status]}
      </Text>
    </YStack>
  )
}

/**
 * History empty: a weekly journal (approved 2026-12-21). This Monday-to-Sunday
 * week of the athlete's own plan, a note that the first saved workout goes
 * here, and today's workout (or the recovery day and the next workout). One
 * filled button. Once a workout is saved, History lists it instead.
 */
export function HistoryEmptyScreen({
  sport,
  scheme,
  journal,
  onAction,
  onSelectTab,
  hostTabBar = false,
  testID = 'history-empty',
}: HistoryEmptyScreenProps) {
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
        <YStack width="100%" self="center" maxW={JOURNAL_WIDTH}>
          <ActionButton
            label={journal.action.label}
            onPress={onAction}
            testID={`${testID}-start`}
          />
        </YStack>
      }
    >
      <JournalBody journal={journal} testID={testID} />
    </RecordShell>
  )
}

/** The journal itself, inside the shell's theme so it paints in the athlete's sport. */
function JournalBody({ journal, testID }: { journal: HistoryJournal; testID: string }) {
  const roles = useSystemRoles()
  const rule = hexWithAlpha(roles.words, DIVIDER_OPACITY)
  return (
    <YStack gap="$4" width="100%" self="center" maxW={JOURNAL_WIDTH} pt="$2">
      <YStack gap="$1.5">
        <Overline testID={`${testID}-range`}>{journal.rangeLabel}</Overline>
        <Display accessibilityRole="header" testID={`${testID}-heading`}>
          Your training week
        </Display>
      </YStack>

      {journal.days.length > 0 ? (
        <XStack gap="$1.5" accessibilityRole="list" testID={`${testID}-week`}>
          {journal.days.map((day) => (
            <JournalDayCell key={day.key} day={day} testID={`${testID}-day-${day.key}`} />
          ))}
        </XStack>
      ) : null}

      <TourTarget id="history" hint="Your sets and loads go here.">
        <XStack
          items="center"
          gap="$3"
          p="$3"
          rounded={12}
          borderWidth={1}
          borderColor={rule}
          accessible
          testID={`${testID}-note`}
        >
          <NotebookPen size={28} color={roles.marker} aria-hidden />
          <YStack flex={1} gap="$1">
            <Body fontWeight="600">Your first entry goes here</Body>
            <Supporting>Finish a workout to see your time, sets and reps.</Supporting>
          </YStack>
        </XStack>
      </TourTarget>

      <YStack
        gap="$1.5"
        pt="$3"
        style={{ borderTopWidth: 1, borderColor: rule }}
        testID={`${testID}-focus`}
      >
        <Overline>{journal.focus.eyebrow}</Overline>
        <SectionTitle testID={`${testID}-focus-title`}>{journal.focus.title}</SectionTitle>
        {journal.focus.body ? (
          <Supporting testID={`${testID}-focus-body`}>{journal.focus.body}</Supporting>
        ) : null}
      </YStack>
    </YStack>
  )
}
