/** The streak on Today (docs/streak/SPEC.md): small on the board, big once the day is done. */
import React, { useContext, useMemo, useRef } from 'react'
import { useWindowDimensions, type HostInstance } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated'
import { Text, XStack, YStack } from 'tamagui'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import { STILL_SAVING_HOLD } from '../../../lib/saveMessages'
import { sportTheme, type Scheme, type SportSlug } from '../../../lib/sportTokens'
import type { Streak } from '../../../lib/streak'
import { moveOf, streakLabel, streakWords, type Nudge } from '../../../lib/streakPicture'
import { StreakPicture } from '../../streak/StreakPicture'
import {
  Body,
  Display,
  MAX_FONT_SCALE,
  StatusNote,
  Supporting,
  TextAction,
  useSystemRoles,
} from '../../system'
import { TrainingFrame } from './TrainingParts'

/** The strip's height, which Today's loading shapes hold too. */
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

/** On the board before a workout. */
export function StreakStrip({ streak, sport, scheme, athlete, testID }: StreakOnToday) {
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
      {count ? (
        <YStack flex={1}>
          <Display
            numeric
            accessibilityRole="text"
            maxFontSizeMultiplier={MAX_FONT_SCALE.instrument}
          >
            {count}
          </Display>
          {risk ? <Risk>{risk}</Risk> : null}
        </YStack>
      ) : null}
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
  const { count, risk, side } = streakWords(streak)
  // A thrown ball flies over the words and the rows; an athlete's fire goes behind them
  const over = moveOf(sport) ? 0 : 1
  const { frame, hold } = useContext(TrainingFrame)
  const number = useRef<HostInstance>(null)
  const nudge = useSharedValue<Nudge>({ x: 0, y: 0, turn: 0 })
  const room = useMemo(() => ({ frame, hold, number, nudge }), [frame, hold, nudge])
  const nudged = useAnimatedStyle(() => {
    const { x, y, turn } = nudge.get()
    return { transform: [{ translateX: x }, { translateY: y }, { rotate: `${turn}deg` }] }
  })
  return (
    <YStack
      testID={testID}
      gap="$2"
      z={over}
      accessible
      accessibilityRole="text"
      accessibilityLabel={streakLabel(streak)}
    >
      <YStack items="center" z={over}>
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
          room={room}
        />
      </YStack>
      <YStack>
        {streak.weeks > 0 ? (
          <Animated.View ref={number} style={[{ alignSelf: 'flex-start' }, nudged]}>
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
          </Animated.View>
        ) : count ? (
          <Display accessibilityRole="text">{count}</Display>
        ) : null}
        {risk ? <Risk>{risk}</Risk> : null}
        {side ? <Supporting>{side}</Supporting> : null}
      </YStack>
    </YStack>
  )
}

/** Asked once, when the fire went out. Yes gives the number back. */
export function AwayQuestion({
  onAnswer,
  saving,
  slow,
  testID,
}: {
  onAnswer?: (away: boolean) => void
  /** The answer being saved: the other one can't be pressed meanwhile. */
  saving: boolean
  slow: boolean
  testID: string
}) {
  return (
    <YStack testID={testID}>
      <XStack items="center" flexWrap="wrap" columnGap="$5">
        <Body fontWeight="600" grow={1}>
          Were you hurt or away?
        </Body>
        <XStack gap="$5">
          <TextAction
            label="Yes"
            accessibilityLabel="Yes, I was hurt or away"
            onPress={() => onAnswer?.(true)}
            disabled={saving}
            testID={`${testID}-yes`}
          />
          <TextAction
            label="No"
            accessibilityLabel="No, I wasn’t hurt or away"
            onPress={() => onAnswer?.(false)}
            disabled={saving}
            testID={`${testID}-no`}
          />
        </XStack>
      </XStack>
      {slow ? <StatusNote testID={`${testID}-slow`}>{STILL_SAVING_HOLD}</StatusNote> : null}
    </YStack>
  )
}
