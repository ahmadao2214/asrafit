import React, { type ReactNode } from 'react'
import { useWindowDimensions } from 'react-native'
import { XStack, YStack } from 'tamagui'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import {
  Skeleton,
  SkeletonBlock,
  SkeletonCard,
  SkeletonDivider,
  SkeletonText,
  useSkeletonLine,
} from '../../loading'
import { useFontScale } from '../../system'
import { SAMPLE_MAXES, maxTilesFit, maxesCardWidth } from './maxes'
import { RECORD_ROW_ICON_SIZE, RECORD_ROW_MIN_HEIGHT } from './RecordRow'
import { RecordShell } from './RecordShell'

function Row({ label, value, two }: { label: number; value?: number; two?: boolean }) {
  return (
    <XStack minH={RECORD_ROW_MIN_HEIGHT} items="center" gap="$3" px="$4" py="$2.5">
      <YStack width={24} items="center">
        <SkeletonBlock width={RECORD_ROW_ICON_SIZE} height={RECORD_ROW_ICON_SIZE} />
      </YStack>
      <YStack flex={1} gap="$0.5">
        <SkeletonText width={label} />
        {two ? <SkeletonText role="supporting" width={170} /> : null}
      </YStack>
      {value ? <SkeletonText width={value} /> : null}
    </XStack>
  )
}

function Group({ label, children }: { label: number; children: ReactNode }) {
  return (
    <YStack gap="$2">
      <SkeletonText role="caption" cap="overline" width={label} />
      <SkeletonCard>
        {React.Children.toArray(children).map((row, index) => (
          <React.Fragment key={index}>
            {index > 0 ? <SkeletonDivider /> : null}
            {row}
          </React.Fragment>
        ))}
      </SkeletonCard>
    </YStack>
  )
}

/** The three maxes: side by side, or one per row when the text is too large for that, as Profile lays them out. */
function Maxes() {
  const line = useSkeletonLine()
  const fontScale = useFontScale()
  const { width } = useWindowDimensions()
  if (!maxTilesFit(SAMPLE_MAXES, { innerWidth: maxesCardWidth(width), fontScale })) {
    return (
      <SkeletonCard>
        {SAMPLE_MAXES.map((max, index) => (
          <XStack
            key={max.slug}
            minH={52}
            px="$4"
            py="$2.5"
            items="center"
            justify="space-between"
            borderTopWidth={index > 0 ? 1 : 0}
            borderColor={line}
          >
            <SkeletonText width="45%" />
            <SkeletonText role="title" width={64} />
          </XStack>
        ))}
      </SkeletonCard>
    )
  }
  return (
    <SkeletonCard>
      <XStack>
        {[0, 1, 2].map((index) => (
          <YStack
            key={index}
            flex={1}
            minH={72}
            px="$3"
            py="$3"
            gap="$0.5"
            justify="center"
            borderLeftWidth={index > 0 ? 1 : 0}
            borderColor={line}
          >
            <SkeletonText role="title" width={52} />
            <SkeletonText role="caption" width="80%" />
          </YStack>
        ))}
      </XStack>
    </SkeletonCard>
  )
}

/** Profile while the athlete's facts load, down to the groups that fill a phone. */
export function ProfileSkeleton({
  sport,
  scheme,
  testID = 'profile-loading',
}: {
  sport: Sport | string
  scheme: Scheme
  testID?: string
}) {
  return (
    <RecordShell sport={sport} scheme={scheme} testID={testID}>
      <Skeleton message="Loading your profile…">
        <YStack gap="$1">
          <YStack minH={44} justify="center">
            <SkeletonText role="display" width="55%" />
          </YStack>
          <SkeletonText role="supporting" width={150} />
        </YStack>
        <XStack justify="space-between">
          <SkeletonText role="supporting" width={40} />
          <SkeletonText role="supporting" width={52} />
        </XStack>
        <Maxes />
        <Group label={92}>
          <Row label={70} value={56} />
          <Row label={100} value={64} />
          <Row label={84} value={76} />
          <Row label={120} value={52} />
          <Row label={42} value={130} />
          <Row label={56} value={60} />
        </Group>
        <Group label={44}>
          <Row label={120} two />
        </Group>
        <Group label={140}>
          <Row label={90} two />
          <Row label={100} two />
          <Row label={130} two />
        </Group>
      </Skeleton>
    </RecordShell>
  )
}
