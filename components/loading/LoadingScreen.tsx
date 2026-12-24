import { useEffect, useState, type ReactNode } from 'react'
import { Platform, useWindowDimensions } from 'react-native'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { YStack } from 'tamagui'
import { useRememberedSport } from '../../hooks/useRememberAthleteSport'
import {
  LOADING_MARK_DELAY_MS,
  LOADING_MARK_FADE_MS,
  loadingMarkShows,
  loadingSport,
} from '../../lib/loadingMark'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../lib/sportTokens'
import { Body, SystemThemeProvider, useSystemRoles } from '../system'
import { LanesMark } from './LanesMark'
import { useLoadingWait } from './useLoadingWait'

export interface LoadingScreenProps {
  /** What the athlete is waiting for. The one status a screen reader hears, once it shows. */
  message?: string
  scheme: Scheme
  /** The screen's theme sport, for its ground. Defaults to basketball, as the screens it replaces do. */
  sport?: Sport | string
  /**
   * The sport the mark draws. Leave it out to use the athlete's remembered
   * sport; null, or a sport the app does not know, draws AsraFit's AF.
   */
  markSport?: string | null
  /** How long the wait runs before the mark and words show. */
  delayMs?: number
  testID?: string
  /** Something to keep under the status, such as a way out. Rare. */
  children?: ReactNode
}

// The design system's strong ease-out (the same curve as Program's Week Ruler)
const FADE_EASE = Easing.bezier(0.23, 1, 0.32, 1)

/** The mark takes most of the width, a little above the middle; the words stand clear of its chalk. */
const MARK_WIDTH = 0.72
const MARK_HEIGHT = 0.5
const MARK_CENTER = 0.43
const WORDS_FROM_BOTTOM = 34

function LoadingInner({
  message,
  markSport,
  delayMs,
  testID,
  children,
}: Required<Pick<LoadingScreenProps, 'message' | 'delayMs' | 'testID'>> &
  Pick<LoadingScreenProps, 'markSport' | 'children'>) {
  const roles = useSystemRoles()
  const insets = useSafeAreaInsets()
  const web = Platform.OS === 'web'
  const { shown, heard, still, startMs } = useLoadingWait(message, delayMs)
  const remembered = useRememberedSport()
  const sport = markSport === undefined ? remembered : loadingSport(markSport)
  // The window until this screen is measured, which is before the mark shows
  const window = useWindowDimensions()
  const [board, setBoard] = useState({ width: window.width, height: window.height })
  const opacity = useSharedValue(shown ? 1 : 0)
  useEffect(() => {
    const to = shown ? 1 : 0
    opacity.value = still
      ? to
      : withTiming(to, {
          duration: LOADING_MARK_FADE_MS,
          easing: FADE_EASE,
          // Reanimated keeps the setting it read at startup; `still` is the current one.
          reduceMotion: ReduceMotion.Never,
        })
  }, [shown, still, opacity])
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }))
  useEffect(() => (heard ? loadingMarkShows() : undefined), [heard])

  return (
    <YStack
      testID={testID}
      flex={1}
      bg={roles.instrumentBackground}
      justify="flex-end"
      items="center"
      gap="$4"
      px="$4"
      pb={insets.bottom + WORDS_FROM_BOTTOM}
      overflow="hidden"
      aria-live={web ? 'polite' : undefined}
      aria-busy={web ? undefined : true}
      onLayout={({ nativeEvent: { layout } }) => {
        const width = Math.round(layout.width)
        const height = Math.round(layout.height)
        // Nothing can be drawn on a screen with no size, such as one that is just going
        if (width <= 0 || height <= 0) return
        if (width !== board.width || height !== board.height) setBoard({ width, height })
      }}
    >
      {shown ? (
        <YStack
          testID="loading-mark"
          position="absolute"
          t={0}
          l={0}
          width={board.width}
          height={board.height}
          pointerEvents="none"
          aria-hidden
        >
          <LanesMark
            sport={sport}
            scheme={roles.scheme}
            width={board.width}
            height={board.height}
            size={Math.min(board.width * MARK_WIDTH, board.height * MARK_HEIGHT)}
            centerY={board.height * MARK_CENTER}
            startMs={startMs}
            still={still}
          />
        </YStack>
      ) : null}
      {/*
        The words come with the mark, after the delay, so a fast load flashes
        neither. Until then they are hidden from screen readers too: on web the
        live region is empty and gets them when they show; on native they are
        announced (useLoadingWait).
      */}
      <Animated.View style={fade} aria-hidden={!shown}>
        <Body text="center">{web && !heard ? '' : message}</Body>
      </Animated.View>
      {children}
    </YStack>
  )
}

/**
 * A full-screen wait on the athlete's screens (#238), except the four tabs,
 * which show a skeleton of themselves (Skeleton.tsx): the instrument ground,
 * then, after a short delay, a pen that draws the athlete's sport over and over,
 * above one line of words. With no sport known it draws AsraFit's AF. Fast loads
 * show only the ground. Under Reduce Motion the finished mark stands still. When
 * another loading screen takes over, the pen carries on there.
 */
export function LoadingScreen({
  message = 'Loading…',
  scheme,
  sport = DEFAULT_SPORT,
  markSport,
  delayMs = LOADING_MARK_DELAY_MS,
  testID = 'loading-screen',
  children,
}: LoadingScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <LoadingInner message={message} markSport={markSport} delayMs={delayMs} testID={testID}>
        {children}
      </LoadingInner>
    </SystemThemeProvider>
  )
}
