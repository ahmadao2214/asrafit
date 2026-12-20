import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { AccessibilityInfo, Image, Platform, View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { YStack } from 'tamagui'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import {
  DEFAULT_LOADING_MARK,
  LOADING_MARK_DELAY_MS,
  LOADING_MARK_FADE_MS,
  loadingSport,
  rememberedAthleteSport,
  subscribeRememberedSport,
  type LoadingMarkVariant,
} from '../../lib/loadingMark'
import { DEFAULT_SPORT, sportTheme, type Scheme, type Sport } from '../../lib/sportTokens'
import { Body, SystemThemeProvider, useSystemRoles } from '../system'
import { SplashMark, splashSource, useSplashDraw } from '../launch/SplashMark'
import { hopHeight, SportLoadingMark } from './SportLoadingMark'

export interface LoadingScreenProps {
  /** What the athlete is waiting for. The one status a screen reader hears, once it shows. */
  message?: string
  scheme: Scheme
  /** The screen's theme sport, for its ground. Defaults to basketball, as the screens it replaces do. */
  sport?: Sport | string
  /**
   * The sport the mark draws. Leave it out to use the athlete's remembered
   * sport; null, or a sport the app does not know, draws the AsraFit logo.
   */
  markSport?: string | null
  /** For the comparison lab only; the app uses DEFAULT_LOADING_MARK. */
  variant?: LoadingMarkVariant
  /** The ground: instrument for an instrument screen, board for a board screen (Program). */
  ground?: 'instrument' | 'board'
  /** How long the wait runs before the mark and words show. */
  delayMs?: number
  testID?: string
  /** Something to keep beside the status, such as a way out. Rare. */
  children?: ReactNode
}

// The design system's strong ease-out (DESIGN.md, Program's Week Ruler)
const FADE_EASE = Easing.bezier(0.23, 1, 0.32, 1)

function AnimatedLogo({ scheme }: { scheme: Scheme }) {
  const { ms, inkReady } = useSplashDraw(true)
  return <SplashMark size={112} scheme={scheme} ms={ms} onLoad={inkReady} />
}

function LoadingLogo({ scheme, still }: { scheme: Scheme; still: boolean }) {
  // Match the height of Draw into Hop so a late sport never moves the status.
  return (
    <View
      testID="loading-mark"
      aria-hidden
      style={{ height: hopHeight(), justifyContent: 'center', pointerEvents: 'none' }}
    >
      {still ? (
        <Image source={splashSource(scheme)} fadeDuration={0} style={{ width: 112, height: 112 }} />
      ) : (
        <AnimatedLogo scheme={scheme} />
      )}
    </View>
  )
}

function LoadingInner({
  message,
  markSport,
  variant,
  delayMs,
  ground,
  testID,
  children,
}: Required<Pick<LoadingScreenProps, 'message' | 'variant' | 'delayMs' | 'ground' | 'testID'>> &
  Pick<LoadingScreenProps, 'markSport' | 'children'>) {
  const roles = useSystemRoles()
  const web = Platform.OS === 'web'
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(delayMs <= 0)
  useEffect(() => {
    if (delayMs <= 0) return
    const timer = setTimeout(() => setShown(true), delayMs)
    return () => clearTimeout(timer)
  }, [delayMs])

  const remembered = useSyncExternalStore(
    subscribeRememberedSport,
    rememberedAthleteSport,
    rememberedAthleteSport
  )
  const sport = markSport === undefined ? remembered : loadingSport(markSport)
  const groundColor = ground === 'board' ? roles.boardSurface : roles.instrumentBackground
  // Unknown Reduce Motion (native's first tick) counts as reduced: nothing starts moving.
  const still = reduced !== false
  const opacity = useSharedValue(shown ? 1 : 0)
  useEffect(() => {
    const to = shown ? 1 : 0
    opacity.value = still
      ? to
      : withTiming(to, { duration: LOADING_MARK_FADE_MS, easing: FADE_EASE })
  }, [shown, still, opacity])
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }))
  // Native screen readers skip a view at opacity 0 and iOS has no live
  // regions, so the status is announced once, when it shows.
  useEffect(() => {
    if (shown && !web) AccessibilityInfo.announceForAccessibility(message)
  }, [shown, message, web])

  return (
    <YStack
      testID={testID}
      flex={1}
      bg={groundColor}
      items="center"
      justify="center"
      gap="$4"
      px="$4"
      aria-live={web ? 'polite' : undefined}
      aria-busy={web ? undefined : true}
    >
      {/*
        The mark and words show together after the delay, so a fast load
        flashes neither. Until then the words are hidden from screen readers
        too: on web the live region is empty and gets them when they show; on
        native they are announced once (above).
      */}
      <Animated.View style={[{ alignItems: 'center', gap: 16 }, fade]} aria-hidden={!shown}>
        {shown &&
          (sport ? (
            <SportLoadingMark
              sport={sport}
              variant={variant}
              color={sportTheme(sport, roles.scheme).marker.hex}
              words={roles.words}
              ground={groundColor}
              still={still}
            />
          ) : (
            <LoadingLogo scheme={roles.scheme} still={still} />
          ))}
        <Body text="center">{web && !shown ? '' : message}</Body>
      </Animated.View>
      {children}
    </YStack>
  )
}

/**
 * Every full-screen wait on the athlete's screens (#238): the instrument
 * ground, then, after a short delay, the athlete's sport mark moving over one
 * line of words. Fast loads show only the ground. Under Reduce Motion the mark
 * is still. The mark stops the moment the content replaces this screen.
 */
export function LoadingScreen({
  message = 'Loading…',
  scheme,
  sport = DEFAULT_SPORT,
  markSport,
  variant = DEFAULT_LOADING_MARK,
  delayMs = LOADING_MARK_DELAY_MS,
  ground = 'instrument',
  testID = 'loading-screen',
  children,
}: LoadingScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <LoadingInner
        message={message}
        markSport={markSport}
        variant={variant}
        delayMs={delayMs}
        ground={ground}
        testID={testID}
      >
        {children}
      </LoadingInner>
    </SystemThemeProvider>
  )
}
