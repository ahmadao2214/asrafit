import React from 'react'
import { XStack, YStack } from 'tamagui'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { ROW_MARK } from '../../calendar/CalendarMarks'
import { CALENDAR_SIDE, DATE_TOP, SCREEN_GUTTER, useGridSize } from '../../calendar/MonthCalendar'
import { Skeleton, SkeletonBlock, SkeletonText } from '../../loading'
import { useSystemRoles } from '../../system'
import { RecordShell } from './RecordShell'

const WEEKS = [0, 1, 2, 3, 4]
const DAYS = [0, 1, 2, 3, 4, 5, 6]

function CalendarShapes() {
  const roles = useSystemRoles()
  const { date, height, scale } = useGridSize()
  return (
    <YStack gap="$1">
      <XStack minH={44} items="center">
        <SkeletonText role="section" width={150} />
      </XStack>
      <YStack mx={-SCREEN_GUTTER} bg={roles.boardSurface} pb="$3">
        <XStack pt="$2" pb="$0.5" px={CALENDAR_SIDE}>
          {DAYS.map((day) => (
            <YStack key={day} flex={1} items="center">
              <SkeletonText role="caption" width={10} />
            </YStack>
          ))}
        </XStack>
        {WEEKS.map((week) => (
          <XStack key={week} height={height / WEEKS.length} pt={DATE_TOP} px={CALENDAR_SIDE}>
            {DAYS.map((day) => (
              <YStack key={day} flex={1} height={date} items="center" justify="center">
                <SkeletonBlock width={18 * scale} height={12 * scale} />
              </YStack>
            ))}
          </XStack>
        ))}
      </YStack>
    </YStack>
  )
}

function SessionRow({ width }: { width: number }) {
  return (
    <XStack minH={64} py="$2" items="center" gap="$3">
      <SkeletonBlock width={ROW_MARK} height={ROW_MARK} />
      <YStack flex={1} gap="$0.5">
        <SkeletonText width={width} />
        <SkeletonText role="supporting" width={190} />
      </YStack>
    </XStack>
  )
}

/**
 * History while its workouts load: the week and streak, the month, the list.
 * An athlete with no finished workout gets the empty board after it instead;
 * that isn't known until the first answer arrives.
 */
export function HistorySkeleton({
  sport,
  scheme,
  testID = 'history-loading',
}: {
  sport: Sport | string
  scheme: Scheme
  testID?: string
}) {
  return (
    <RecordShell sport={sport} scheme={scheme} testID={testID}>
      <Skeleton message="Loading your history…">
        <YStack gap="$0.5">
          <SkeletonText role="display" width="62%" />
          <SkeletonText role="section" width={140} />
          <SkeletonText role="supporting" width="80%" />
        </YStack>
        <CalendarShapes />
        <YStack pt="$2">
          <SkeletonText role="section" width={96} />
          <SessionRow width={130} />
          <SessionRow width={160} />
        </YStack>
      </Skeleton>
    </RecordShell>
  )
}
