import React from 'react'
import { useRouter } from 'expo-router'
import { XStack, YStack } from 'tamagui'
import { ATHLETE_TAB_ROUTES } from '../../../lib/athleteTabs'
import { DEFAULT_SPORT, type Scheme } from '../../../lib/sportTokens'
import { Skeleton, SkeletonBlock, SkeletonCard, SkeletonText } from '../../loading'
import { SystemThemeProvider } from '../../system'
import { MIN_TOUCH, TrainingScreen } from './TrainingParts'

/** Sunday to Saturday, with the workouts of a three-day week. */
const WEEK = [null, 170, null, 130, null, 190, null]

/**
 * Program while the plan loads: the segments, the week's dates and its days.
 * The tab bar is real: it stays put, and works.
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
        ground="instrument"
        activeTab="program"
        onSelectTab={(tab) => router.navigate(ATHLETE_TAB_ROUTES[tab] as never)}
        testID={testID}
      >
        <Skeleton message="Loading your program…">
          <YStack>
            <SkeletonBlock width={168} height={54} radius={12} />
            <YStack items="center" pt="$3" pb={MIN_TOUCH}>
              <SkeletonText role="display" width={140} />
              <SkeletonText role="supporting" width={150} />
            </YStack>
            <YStack gap="$2">
              {WEEK.map((workout, day) => (
                <XStack key={day} gap="$2">
                  <YStack width={40} items="center" pt="$2">
                    <SkeletonText role="caption" width={28} />
                    <SkeletonText role="title" width={20} />
                  </YStack>
                  {workout ? (
                    <YStack flex={1}>
                      <SkeletonCard>
                        <YStack minH={64} px="$3" justify="center" gap="$0.5">
                          <SkeletonText width={workout} />
                          <SkeletonText role="supporting" width={56} />
                        </YStack>
                      </SkeletonCard>
                    </YStack>
                  ) : (
                    <YStack flex={1} minH={MIN_TOUCH} justify="center">
                      <SkeletonText role="supporting" width={36} />
                    </YStack>
                  )}
                </XStack>
              ))}
            </YStack>
          </YStack>
        </Skeleton>
      </TrainingScreen>
    </SystemThemeProvider>
  )
}
