import React from 'react'
import { useRouter } from 'expo-router'
import { XStack, YStack } from 'tamagui'
import { ATHLETE_TAB_ROUTES } from '../../../lib/athleteTabs'
import { DEFAULT_SPORT, type Scheme } from '../../../lib/sportTokens'
import { Skeleton, SkeletonBlock, SkeletonCard, SkeletonDivider, SkeletonText } from '../../loading'
import { SEASON_STRIP_HEIGHT } from '../../board/SeasonSlider'
import { SystemThemeProvider } from '../../system'
import { MIN_TOUCH, TrainingScreen } from './TrainingParts'

function SessionRow({ width }: { width: number }) {
  return (
    <XStack px="$4" py="$3" gap="$3" items="center">
      <YStack width={36}>
        <SkeletonText role="caption" cap="overline" width={28} />
        <SkeletonText width={20} />
      </YStack>
      <YStack flex={1} gap="$0.5">
        <SkeletonText width={width} />
        <SkeletonText role="supporting" width={140} />
      </YStack>
    </XStack>
  )
}

/**
 * Program while the plan loads: the week, the season's ruler and a week of
 * three sessions. The tab bar is real: it stays put, and works.
 */
export function ProgramSkeleton({
  scheme,
  testID = 'program-loading',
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
        ground="board"
        activeTab="program"
        onSelectTab={(tab) => router.navigate(ATHLETE_TAB_ROUTES[tab] as never)}
        testID={testID}
      >
        <Skeleton message="Loading your program…">
          <XStack minH={MIN_TOUCH} items="center" gap="$2">
            <SkeletonText role="caption" cap="overline" width={36} />
            <SkeletonText role="display" width={18} />
          </XStack>

          <YStack height={SEASON_STRIP_HEIGHT} justify="center">
            <SkeletonBlock height={4} radius={2} />
          </YStack>

          <YStack gap="$1">
            <YStack minH={MIN_TOUCH} justify="center">
              <SkeletonText role="caption" cap="overline" width={164} />
            </YStack>
            <SkeletonCard>
              <SessionRow width={120} />
              <SkeletonDivider />
              <SessionRow width={150} />
              <SkeletonDivider />
              <SessionRow width={130} />
            </SkeletonCard>
            <YStack minH={MIN_TOUCH} justify="center">
              <SkeletonText width={160} cap="control" />
            </YStack>
          </YStack>
        </Skeleton>
      </TrainingScreen>
    </SystemThemeProvider>
  )
}
