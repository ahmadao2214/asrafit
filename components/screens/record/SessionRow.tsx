import React from 'react'
import { Platform, Pressable } from 'react-native'
import { ChevronRight } from '@tamagui/lucide-icons'
import { XStack, YStack, type ColorTokens } from 'tamagui'
import type { HistorySession } from '../../../lib/historyScreen'
import { RowMark } from '../../calendar/CalendarMarks'
import { Body, MUTED_OPACITY, Supporting, useSystemRoles } from '../../system'

/** What a row needs of a session. */
export type RowSession = Pick<HistorySession, 'id' | 'name' | 'dateLabel' | 'minutes' | 'status'>

/**
 * What VoiceOver reads for a row: a finished session opens its review; a
 * session not finished opens its workout, where Resume Workout or Start
 * Workout picks it back up.
 */
export function sessionAccessibilityLabel(session: RowSession, dated = true): string {
  const { name, dateLabel, minutes } = session
  const detail = dated ? dateLabel : minutes ? `${minutes} min` : null
  const base = detail ? `${name}, ${detail}.` : `${name}.`
  return session.status === 'not-finished'
    ? `${base} Not finished. Open workout.`
    : `${base} Done. Open review.`
}

/** `Fri, Dec 11 · 49 min`, or `Not finished · Mon, Nov 23`. Under its own date: `49 min`, or `Not finished`. */
export function sessionMeta({ status, dateLabel, minutes }: RowSession, dated = true): string {
  const day = dated ? [dateLabel] : []
  if (status === 'not-finished') return ['Not finished', ...day].join(' · ')
  return [...day, ...(minutes ? [`${minutes} min`] : [])].join(' · ')
}

/** One workout done or not finished, on History and under Program's month: its mark, name, day and length. */
export function SessionRow<S extends RowSession>({
  session,
  dated = true,
  markColor,
  targetRef,
  onOpen,
  action,
  testID,
}: {
  session: S
  /** False under a heading that already says the day. */
  dated?: boolean
  /** In place of the words, for the chosen week's marks. */
  markColor?: ColorTokens
  targetRef?: React.Ref<React.ComponentRef<typeof Pressable>>
  onOpen: (session: S) => void
  /** Another button at the end of the row, in the arrow's place. */
  action?: React.ReactNode
  testID: string
}) {
  const roles = useSystemRoles()
  const meta = sessionMeta(session, dated)
  const row = (
    <Pressable
      ref={targetRef}
      testID={testID}
      onPress={() => onOpen(session)}
      accessibilityRole="button"
      accessibilityLabel={sessionAccessibilityLabel(session, dated)}
      style={({ pressed }) => ({
        flexGrow: action ? 1 : undefined,
        flexShrink: action ? 1 : undefined,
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
          {meta ? (
            <Supporting numeric text="left" testID={`${testID}-meta`}>
              {meta}
            </Supporting>
          ) : null}
        </YStack>
        {/* The same trailing mark as every row that opens something (RecordRow). */}
        {action ? null : (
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
        )}
      </XStack>
    </Pressable>
  )
  if (!action) return row
  return (
    <XStack items="center" gap="$3">
      {row}
      {action}
    </XStack>
  )
}
