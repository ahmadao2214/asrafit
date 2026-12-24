import React from 'react'
import { Platform, Pressable } from 'react-native'
import { ChevronRight } from '@tamagui/lucide-icons'
import { XStack, YStack, type ColorTokens } from 'tamagui'
import type { HistorySession } from '../../../lib/historyScreen'
import { RowMark } from '../../calendar/CalendarMarks'
import { Body, MUTED_OPACITY, Supporting, useSystemRoles } from '../../system'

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

/** `Fri, Dec 11 · 49 min`, or `Not finished · Mon, Nov 23`. */
export function sessionMeta({ status, dateLabel, minutes }: HistorySession): string {
  if (status === 'not-finished') return `Not finished · ${dateLabel}`
  return minutes ? `${dateLabel} · ${minutes} min` : dateLabel
}

/** One workout on History: its mark, its name, its day and length. */
export function SessionRow({
  session,
  markColor,
  targetRef,
  onOpen,
  testID,
}: {
  session: HistorySession
  /** In place of the words, for the chosen week's marks. */
  markColor?: ColorTokens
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
      <XStack minH={60} py="$2" items="center" gap="$3" pointerEvents="none">
        <RowMark id={session.id} done={session.status === 'done'} color={markColor} />
        <YStack flex={1} shrink={1}>
          {/* Browsers center the text in a button */}
          <Body fontWeight="600" text="left" testID={`${testID}-name`}>
            {session.name}
          </Body>
          <Supporting numeric text="left" testID={`${testID}-meta`}>
            {sessionMeta(session)}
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
