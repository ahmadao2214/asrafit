/** The streak on Today (docs/streak/SPEC.md): small on the board, big once the day is done. */
import React from 'react'
import { useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import { sportTheme, type Scheme, type SportSlug } from '../../../lib/sportTokens'
import type { Streak } from '../../../lib/streak'
import { streakLabel, streakWords } from '../../../lib/streakPicture'
import { StreakPicture } from '../../streak/StreakPicture'
import { Display, MAX_FONT_SCALE, Supporting, useSystemRoles } from '../../system'

/** The strip's height, held while the streak loads so the board doesn't move. */
export const STREAK_STRIP_HEIGHT = 76
const SMALL = { width: 104, height: 68 }
/** The big picture takes what the header, the number, two rows and the tab bar leave. */
const REST_OF_TODAY = 440
const BIG_HEIGHT = [220, 340] as const
const BIG_WIDTH = 480
/** The one number on a finished day (DESIGN.md allowance: Today only). */
const COUNT_SIZE = 56

interface StreakOnToday {
  streak: Streak
  sport: SportSlug
  scheme: Scheme
  /** It goes to the figure and nowhere else. */
  athlete: Athlete
  testID: string
}

function Risk({ children }: { children: string }) {
  const roles = useSystemRoles()
  return (
    <Supporting color={roles.marker} opacity={1}>
      {children}
    </Supporting>
  )
}

/** On the board before a workout. Blank while the streak loads. */
export function StreakStrip({
  streak,
  sport,
  scheme,
  athlete,
  testID,
}: Omit<StreakOnToday, 'streak'> & { streak: Streak | undefined }) {
  if (!streak) return <YStack height={STREAK_STRIP_HEIGHT} />
  const { count, risk } = streakWords(streak)
  return (
    <XStack
      testID={testID}
      minH={STREAK_STRIP_HEIGHT}
      pl="$4"
      pr="$4"
      gap="$3.5"
      items="center"
      accessible
      accessibilityRole="text"
      accessibilityLabel={streakLabel(streak)}
    >
      <StreakPicture
        streak={streak}
        sport={sport}
        scheme={scheme}
        athlete={athlete}
        ground={sportTheme(sport, scheme).boardSurface.hex}
        {...SMALL}
        small
      />
      <YStack flex={1}>
        <Display numeric accessibilityRole="text" maxFontSizeMultiplier={MAX_FONT_SCALE.instrument}>
          {count}
        </Display>
        {risk ? <Risk>{risk}</Risk> : null}
      </YStack>
    </XStack>
  )
}

/** On a finished day or a rest day: the picture, then the number. */
export function StreakHero({
  streak,
  sport,
  scheme,
  athlete,
  grow = false,
  onGrow,
  testID,
}: StreakOnToday & { grow?: boolean; onGrow?: () => void }) {
  const roles = useSystemRoles()
  const window = useWindowDimensions()
  const [least, most] = BIG_HEIGHT
  const { count, risk } = streakWords(streak)
  return (
    <YStack
      testID={testID}
      gap="$2"
      accessible
      accessibilityRole="text"
      accessibilityLabel={streakLabel(streak)}
    >
      <YStack items="center">
        <StreakPicture
          streak={streak}
          sport={sport}
          scheme={scheme}
          athlete={athlete}
          ground={sportTheme(sport, scheme).instrumentBackground.hex}
          // Edge to edge on a phone: wider than the column, and centered on it
          width={Math.min(BIG_WIDTH, Math.round(window.width))}
          height={Math.round(Math.max(least, Math.min(most, window.height - REST_OF_TODAY)))}
          grow={grow}
          onGrow={onGrow}
        />
      </YStack>
      <YStack>
        {streak.weeks > 0 ? (
          <XStack items="baseline" gap="$2">
            <Text
              fontFamily="$display"
              fontWeight="800"
              fontSize={COUNT_SIZE}
              lineHeight={COUNT_SIZE}
              color={roles.words}
              maxFontSizeMultiplier={1}
              style={{ fontVariant: ['tabular-nums'] }}
            >
              {streak.weeks}
            </Text>
            <Display accessibilityRole="text">{streak.weeks === 1 ? 'week' : 'weeks'}</Display>
          </XStack>
        ) : (
          <Display accessibilityRole="text">{count}</Display>
        )}
        {risk ? <Risk>{risk}</Risk> : null}
      </YStack>
    </YStack>
  )
}
