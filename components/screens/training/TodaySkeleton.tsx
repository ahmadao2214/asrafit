import React from 'react'
import { useRouter } from 'expo-router'
import { XStack, YStack } from 'tamagui'
import { ATHLETE_TAB_ROUTES } from '../../../lib/athleteTabs'
import { DEFAULT_SPORT, type Scheme } from '../../../lib/sportTokens'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { Skeleton, SkeletonBlock, SkeletonCard, SkeletonText, useSkeletonLine } from '../../loading'
import { SystemThemeProvider } from '../../system'
import { ACTION_BUTTON_HEIGHT, ACTION_BUTTON_RADIUS } from '../../system/Button'
import { READOUT_MAX } from './TodayScoreboard'
import { STREAK_STRIP_HEIGHT } from './TodayStreak'
import { MIN_TOUCH, TrainingScreen } from './TrainingParts'

/** A readout's line (TodayScoreboard's Digits). */
const READOUT_LINE = Math.round(READOUT_MAX * 0.95)

function Readout() {
  return (
    <YStack flex={1} px="$4" pt="$2" pb="$3" gap="$1">
      <SkeletonText role="caption" cap="overline" width={64} />
      <YStack height={READOUT_LINE} justify="center">
        <SkeletonBlock width={72} height={60} />
      </YStack>
    </YStack>
  )
}

function BoardRow({ width }: { width: number }) {
  return (
    <XStack
      px="$4"
      py="$2.5"
      minH={48}
      gap="$3"
      items="center"
      borderTopWidth={1}
      borderColor={useSkeletonLine()}
    >
      <SkeletonText role="caption" cap="overline" width={64} />
      <SkeletonText width={width} />
    </XStack>
  )
}

function UpNextRow({ width }: { width: number }) {
  return (
    <YStack minH={64} justify="center">
      <XStack py="$2.5" gap="$4" items="center" borderTopWidth={1} borderColor={useSkeletonLine()}>
        <YStack items="center" width={36}>
          <SkeletonText role="caption" width={28} />
          <SkeletonText role="section" width={22} />
        </YStack>
        <YStack flex={1} gap="$0.5">
          <SkeletonText width={width} />
          <SkeletonText role="supporting" width={130} />
        </YStack>
      </XStack>
    </YStack>
  )
}

/** Training day, the most common Today: the board before the game, Start Workout, what's next. */
function TodayShapes() {
  const line = useSkeletonLine()
  return (
    <Skeleton message="Loading your workout…">
      <SkeletonText role="caption" cap="overline" width={132} />

      <SkeletonCard radius={RADIUS_ROLES.sheet}>
        {/* Where the streak goes */}
        <XStack
          px="$4"
          height={STREAK_STRIP_HEIGHT}
          gap="$4"
          items="center"
          borderBottomWidth={1}
          borderColor={line}
        >
          <SkeletonBlock width={88} height={44} />
          <SkeletonText role="display" cap="instrument" width={96} />
        </XStack>
        <YStack px="$4" pt="$3" pb="$1">
          <YStack minH={MIN_TOUCH} justify="center">
            <SkeletonText role="display" cap="instrument" width="60%" />
          </YStack>
        </YStack>
        <XStack>
          <Readout />
          <YStack width={1} bg={line} />
          <Readout />
        </XStack>
        <BoardRow width={130} />
        <BoardRow width={150} />
      </SkeletonCard>

      <SkeletonBlock height={ACTION_BUTTON_HEIGHT} radius={ACTION_BUTTON_RADIUS} />

      <YStack>
        <YStack pb="$1">
          <SkeletonText role="caption" cap="overline" width={56} />
        </YStack>
        <UpNextRow width={120} />
        <UpNextRow width={170} />
      </YStack>
    </Skeleton>
  )
}

/** Today while its workout loads. The tab bar is real: it stays put, and works. */
export function TodaySkeleton({
  scheme,
  testID = 'today-loading',
}: {
  scheme: Scheme
  testID?: string
}) {
  const router = useRouter()
  return (
    <SystemThemeProvider sport={DEFAULT_SPORT} scheme={scheme}>
      <TrainingScreen
        sport={DEFAULT_SPORT}
        scheme={scheme}
        ground="instrument"
        activeTab="today"
        onSelectTab={(tab) => router.navigate(ATHLETE_TAB_ROUTES[tab] as never)}
        testID={testID}
      >
        <TodayShapes />
      </TrainingScreen>
    </SystemThemeProvider>
  )
}
