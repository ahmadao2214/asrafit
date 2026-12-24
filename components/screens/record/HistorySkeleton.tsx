import React from 'react'
import { View } from 'react-native'
import { XStack, YStack } from 'tamagui'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { ROW_MARK } from '../../calendar/CalendarMarks'
import { Skeleton, SkeletonBlock, SkeletonText } from '../../loading'
import { RULER_HEIGHT, useTapeSize } from './HistoryTape'
import { RecordShell } from './RecordShell'

/** One plan: twelve weeks, three workouts in each, and its three phases. */
const WEEKS = Array.from({ length: 12 }, (_, i) => i)
const WORKOUTS = [0, 1, 2]
const PHASES = [44, 40, 64]

function SessionShape({ width }: { width: number }) {
  return (
    <XStack minH={60} py="$2" items="center" gap="$3">
      <SkeletonBlock width={ROW_MARK} height={ROW_MARK} />
      <YStack flex={1}>
        <SkeletonText width={width} />
        <SkeletonText role="supporting" width={140} />
      </YStack>
    </XStack>
  )
}

function LiftShape({ width }: { width: number }) {
  return (
    <YStack height={78}>
      <XStack justify="space-between">
        <SkeletonText width={width} />
        <SkeletonText width={64} />
      </XStack>
      <View style={{ height: 54, justifyContent: 'center' }}>
        <SkeletonBlock width="80%" height={4} />
      </View>
    </YStack>
  )
}

function Shapes() {
  const { pitch } = useTapeSize(WEEKS.length)
  return (
    <>
      <XStack minH={44} items="center">
        <SkeletonText role="display" width="56%" />
      </XStack>
      <YStack>
        <SkeletonText role="caption" width={30} />
        <XStack height={84} pt="$2">
          {WEEKS.map((week) => (
            <YStack key={week} width={pitch} items="center" gap="$2">
              {WORKOUTS.map((workout) => (
                <SkeletonBlock key={workout} width={14} height={14} />
              ))}
            </YStack>
          ))}
        </XStack>
        <XStack height={RULER_HEIGHT}>
          {PHASES.map((width) => (
            <YStack key={width} width={pitch * 4} gap="$1" pr="$1">
              <SkeletonBlock width="100%" height={6} />
              <SkeletonText role="supporting" width={width} />
            </YStack>
          ))}
        </XStack>
      </YStack>
      <YStack>
        <SkeletonText role="section" width={96} />
        <SessionShape width={150} />
        <SessionShape width={170} />
      </YStack>
      <YStack>
        <XStack minH={44} items="center">
          <SkeletonText role="section" width={48} />
        </XStack>
        <LiftShape width={96} />
        <LiftShape width={110} />
      </YStack>
    </>
  )
}

/**
 * History while its workouts load: the line on top, the weeks over their
 * phases, the week's workouts and the lifts. An athlete with no finished
 * workout gets the empty board after it instead; that isn't known until the
 * first answer arrives.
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
        <Shapes />
      </Skeleton>
    </RecordShell>
  )
}
