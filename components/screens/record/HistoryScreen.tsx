import React from 'react'
import { Platform, Pressable } from 'react-native'
import { Check, ChevronRight } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import {
  Body,
  MUTED_OPACITY,
  Overline,
  Supporting,
  SurfaceCard,
  useSystemRoles,
  type SystemTabId,
} from '../../system'
import { useTourTarget } from '../../tour/targets'
import { RecordShell } from './RecordShell'

export interface HistorySession {
  id: string
  /** Descriptive template name, no day numbers (AGENTS.md). */
  name: string
  /** e.g. `Wed, Nov 25` */
  dateLabel: string
  /** Whole minutes. Null when the session has no duration; the row leaves it off. */
  minutes?: number | null
  /** Phase word: Build, Train, or Sharpen. Words only, no fill. */
  phase?: 'Build' | 'Train' | 'Sharpen' | null
  /** `done` (default) reads Done; `not-finished` reads Not finished. Both in the words colour. */
  status?: 'done' | 'not-finished'
}

export interface HistoryWeek {
  /** e.g. `This week` */
  label: string
  sessions: readonly HistorySession[]
}

/** The Figma sample: three sessions a week, the latest Wed, Nov 25 · 45 min · Build. */
export const SAMPLE_HISTORY_WEEKS: readonly HistoryWeek[] = [
  {
    label: 'This week',
    sessions: [
      {
        id: 's6',
        name: 'Lower Body Foundation',
        dateLabel: 'Wed, Nov 25',
        minutes: 45,
        phase: 'Build',
      },
      { id: 's5', name: 'Upper Push/Pull', dateLabel: 'Tue, Nov 24', minutes: 40, phase: 'Build' },
      {
        id: 's4',
        name: 'Power & Conditioning',
        dateLabel: 'Mon, Nov 23',
        minutes: 35,
        phase: 'Build',
      },
    ],
  },
  {
    label: 'Last week',
    sessions: [
      {
        id: 's3',
        name: 'Lower Body Foundation',
        dateLabel: 'Sat, Nov 21',
        minutes: 44,
        phase: 'Build',
      },
      {
        id: 's2',
        name: 'Power & Conditioning',
        dateLabel: 'Fri, Nov 20',
        minutes: 35,
        phase: 'Build',
      },
      { id: 's1', name: 'Upper Push/Pull', dateLabel: 'Wed, Nov 18', minutes: 41, phase: 'Build' },
    ],
  },
]

/**
 * What VoiceOver reads for a row that opens: a finished session opens its
 * review; a session not finished opens its workout, where Resume Workout or
 * Start Workout picks it back up.
 */
export function sessionAccessibilityLabel(session: HistorySession): string {
  const base = `${session.name}, ${session.dateLabel}.`
  return session.status === 'not-finished'
    ? `${base} Not finished. Open workout.`
    : `${base} Open review.`
}

export function sessionMeta(session: HistorySession): string {
  const parts = [session.dateLabel]
  if (session.minutes) parts.push(`${session.minutes} min`)
  if (session.phase) parts.push(session.phase)
  return parts.join(' · ')
}

/** Worst-case rows for the stories: a long name, no duration, a session not finished. */
export const SAMPLE_HISTORY_EDGE_WEEKS: readonly HistoryWeek[] = [
  {
    label: 'This week',
    sessions: [
      {
        id: 'e3',
        name: 'Lower Body Foundation with Single-Leg Strength and Landing Mechanics',
        dateLabel: 'Wed, Nov 25',
        minutes: 52,
        phase: 'Train',
      },
      {
        id: 'e2',
        name: 'Upper Push/Pull',
        dateLabel: 'Tue, Nov 24',
        minutes: null,
        phase: 'Train',
      },
      {
        id: 'e1',
        name: 'Power & Conditioning',
        dateLabel: 'Mon, Nov 23',
        minutes: 12,
        phase: 'Train',
        status: 'not-finished',
      },
    ],
  },
  {
    label: 'Week of Nov 8',
    sessions: [
      {
        id: 'e0',
        name: 'Lower Body Foundation',
        dateLabel: 'Wed, Nov 11',
        minutes: 44,
        phase: 'Build',
      },
    ],
  },
]

export interface HistoryScreenProps {
  sport: Sport | string
  scheme: Scheme
  weeks?: readonly HistoryWeek[]
  /** The line under the title. Defaults to a count of the rows. The app passes progress and weeks on plan. */
  summary?: string
  /**
   * A row was tapped: a finished session opens its review, one not finished
   * opens its workout to pick it back up. Left out, the rows are plain text with no chevron.
   */
  onOpenSession?: (session: HistorySession) => void
  onSelectTab?: (tab: SystemTabId) => void
  /** The host navigator draws the tab bar under this screen, so the screen does not (until slice 3 swaps it). */
  hostTabBar?: boolean
  testID?: string
}

function SessionRow({
  sport,
  scheme,
  session,
  targetRef,
  onOpen,
  testID,
}: {
  sport: Sport | string
  scheme: Scheme
  session: HistorySession
  targetRef?: React.Ref<React.ComponentRef<typeof Pressable>>
  onOpen?: (session: HistorySession) => void
  testID: string
}) {
  const roles = useSystemRoles()
  const done = session.status !== 'not-finished'
  const card = (
    <SurfaceCard sport={sport} scheme={scheme} testID={onOpen ? `${testID}-card` : testID}>
      <XStack items="center" gap="$3" pointerEvents={onOpen ? 'none' : 'auto'}>
        <YStack flex={1} shrink={1} gap="$1">
          <Body fontWeight="600" testID={`${testID}-name`}>
            {session.name}
          </Body>
          <Supporting numeric testID={`${testID}-meta`}>
            {sessionMeta(session)}
          </Supporting>
        </YStack>
        {/* Status is not a colour role: done is the word Done in the words colour. */}
        <XStack items="center" gap="$1.5" shrink={0}>
          {done ? (
            <YStack accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden>
              <Check size={16} color={roles.words} />
            </YStack>
          ) : null}
          <Body fontWeight="600" testID={`${testID}-status`}>
            {done ? 'Done' : 'Not finished'}
          </Body>
        </XStack>
        {/* The same trailing mark as every row that opens something (RecordRow). */}
        {onOpen ? (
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
        ) : null}
      </XStack>
    </SurfaceCard>
  )

  if (!onOpen) return card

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
      {card}
    </Pressable>
  )
}

/**
 * History (DESIGN.md: Instrument). Completed sessions grouped by week.
 * No play. Done is the word in the words colour, not a green chip. With
 * `onOpenSession`, each row is a button with a trailing chevron.
 */
export function HistoryScreen({
  sport,
  scheme,
  weeks = SAMPLE_HISTORY_WEEKS,
  summary,
  onOpenSession,
  onSelectTab,
  hostTabBar = false,
  testID = 'history',
}: HistoryScreenProps) {
  const completed =
    onOpenSession &&
    weeks
      .find((week) => week.sessions.some((session) => session.status !== 'not-finished'))
      ?.sessions.find((session) => session.status !== 'not-finished')
  const historyRef = useTourTarget(
    'history',
    completed
      ? undefined
      : 'History keeps unfinished workouts too. Finish a workout to review your sets and weights here.'
  )
  const total = weeks.reduce((sum, week) => sum + week.sessions.length, 0)

  return (
    <RecordShell
      sport={sport}
      scheme={scheme}
      supporting={summary ?? `${total} ${total === 1 ? 'workout' : 'workouts'} logged`}
      summaryRef={completed ? undefined : historyRef}
      activeTab="history"
      hostTabBar={hostTabBar}
      onSelectTab={onSelectTab}
      testID={testID}
    >
      {weeks.map((week, weekIndex) => (
        <YStack key={week.label} gap="$2" testID={`${testID}-week-${weekIndex}`}>
          <Overline>{week.label}</Overline>
          <YStack gap="$2.5">
            {week.sessions.map((session) => (
              <SessionRow
                key={session.id}
                sport={sport}
                scheme={scheme}
                session={session}
                targetRef={session === completed ? historyRef : undefined}
                onOpen={onOpenSession}
                testID={`${testID}-session-${session.id}`}
              />
            ))}
          </YStack>
        </YStack>
      ))}
    </RecordShell>
  )
}
