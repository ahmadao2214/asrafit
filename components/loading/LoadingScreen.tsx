import { useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { AccessibilityInfo, Image, Platform, View } from 'react-native'
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { YStack } from 'tamagui'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { useRememberedSport } from '../../hooks/useRememberAthleteSport'
import { useScreenFocused } from '../../hooks/useScreenFocused'
import {
  DEFAULT_LOADING_MARK,
  LOADING_MARK_DELAY_MS,
  LOADING_MARK_FADE_MS,
  continuesLoadingMark,
  loadingMarkShows,
  loadingSport,
  type LoadingMarkVariant,
} from '../../lib/loadingMark'
import { DEFAULT_SPORT, sportTheme, type Scheme, type Sport } from '../../lib/sportTokens'
import { Body, SystemThemeProvider, useSystemRoles } from '../system'
import { LaunchContext } from '../launch/LaunchContext'
import { LAUNCH_DRAW_MS, SplashMark, splashSource, useSplashDraw } from '../launch/SplashMark'
import {
  ASRAFIT_FOOTROOM,
  DEFAULT_MARK_SIZE,
  HopFrame,
  SportLoadingMark,
  hopHeight,
  hopLoop,
} from './SportLoadingMark'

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

const LOGO_SIZE = 112

/** The logo in the sport marks' hop: the same height, beats and ground line. */
function HoppingLogo({
  t,
  intro,
  words,
  children,
}: {
  t: SharedValue<number>
  intro?: Readonly<SharedValue<number>>
  words: string
  children: ReactNode
}) {
  return (
    <HopFrame
      t={t}
      intro={intro}
      family="tilt"
      size={LOGO_SIZE}
      footroom={ASRAFIT_FOOTROOM}
      hop={DEFAULT_MARK_SIZE}
      line={words}
    >
      {children}
    </HopFrame>
  )
}

interface LogoProps {
  scheme: Scheme
  words: string
}

/** Draws once, then hops until the wait ends. */
function AnimatedLogo({ scheme, words }: LogoProps) {
  const t = useSharedValue(0)
  const startHop = useCallback(
    (finished?: boolean) => {
      'worklet'
      if (finished) t.set(hopLoop())
    },
    [t]
  )
  const { ms, inkReady } = useSplashDraw(true, startHop)
  useEffect(() => () => cancelAnimation(t), [t])
  const intro = useDerivedValue(() => ms.value / LAUNCH_DRAW_MS)
  return (
    <HoppingLogo t={t} intro={intro} words={words}>
      <SplashMark size={LOGO_SIZE} scheme={scheme} ms={ms} onLoad={inkReady} />
    </HoppingLogo>
  )
}

/** Hops at once, already drawn, on the same artwork: an Image would load again and blink. */
function DrawnLogo({ scheme, words, still }: LogoProps & { still: boolean }) {
  const ms = useSharedValue(LAUNCH_DRAW_MS)
  const t = useSharedValue(0)
  useEffect(() => {
    t.value = still ? 0 : hopLoop()
    return () => cancelAnimation(t)
  }, [still, t])
  return (
    <HoppingLogo t={t} words={words}>
      <SplashMark size={LOGO_SIZE} scheme={scheme} ms={ms} />
    </HoppingLogo>
  )
}

function StillLogo({ scheme, words }: LogoProps) {
  const t = useSharedValue(0)
  return (
    <HoppingLogo t={t} words={words}>
      <Image
        source={splashSource(scheme)}
        fadeDuration={0}
        style={{ width: LOGO_SIZE, height: LOGO_SIZE }}
      />
    </HoppingLogo>
  )
}

function LoadingLogo({
  still,
  carried,
  ...logo
}: LogoProps & {
  still: boolean
  carried: boolean
}) {
  // Match the height of Draw into Hop so a late sport never moves the status.
  return (
    <View
      testID="loading-mark"
      aria-hidden
      style={{ height: hopHeight(), justifyContent: 'flex-end', pointerEvents: 'none' }}
    >
      {carried ? (
        <DrawnLogo {...logo} still={still} />
      ) : still ? (
        <StillLogo {...logo} />
      ) : (
        <AnimatedLogo {...logo} />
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
  // Tabs and earlier stack screens stay mounted behind the focused one. A wait
  // back there neither counts down, moves nor speaks until its screen is focused.
  const focused = useScreenFocused()
  // A wait carried over from the last screen's mark: no blank, no second drawing.
  const [carried] = useState(() => focused && continuesLoadingMark())
  const [shown, setShown] = useState(carried || delayMs <= 0)
  useEffect(() => {
    if (!focused || delayMs <= 0) return
    const timer = setTimeout(() => setShown(true), delayMs)
    return () => clearTimeout(timer)
  }, [delayMs, focused])

  const remembered = useRememberedSport()
  const sport = markSport === undefined ? remembered : loadingSport(markSport)
  const groundColor = ground === 'board' ? roles.boardSurface : roles.instrumentBackground
  // Unknown Reduce Motion (native's first tick) counts as reduced: nothing starts moving.
  const still = !focused || reduced !== false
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
  // Native screen readers skip a view at opacity 0 and iOS has no live
  // regions, so the status is announced when it shows on the focused screen,
  // and again if the athlete comes back to a wait that is still going.
  // Under the launch art it is ready to take over but says nothing: a normal launch never shows it.
  const covered = useContext(LaunchContext) !== null
  const heard = shown && focused && !covered
  useEffect(() => (heard ? loadingMarkShows() : undefined), [heard])
  useEffect(() => {
    if (heard && !web) AccessibilityInfo.announceForAccessibility(message)
  }, [heard, message, web])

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
        native they are announced (above).
      */}
      <Animated.View style={[{ alignItems: 'center', gap: 16 }, fade]} aria-hidden={!shown}>
        {shown &&
          (sport ? (
            <SportLoadingMark
              sport={sport}
              variant={carried && variant === 'draw-hop' ? 'hop' : variant}
              color={sportTheme(sport, roles.scheme).marker.hex}
              words={roles.words}
              ground={groundColor}
              still={still}
            />
          ) : (
            <LoadingLogo
              scheme={roles.scheme}
              words={roles.words}
              still={still}
              carried={carried}
            />
          ))}
        <Body text="center">{web && !heard ? '' : message}</Body>
      </Animated.View>
      {children}
    </YStack>
  )
}

/**
 * Every full-screen wait on the athlete's screens (#238): the instrument
 * ground, then, after a short delay, the athlete's sport mark moving over one
 * line of words. With no sport known, the AsraFit logo draws and hops the same
 * way. Fast loads show only the ground. Under Reduce Motion the mark
 * is still. The mark stops the moment the content replaces this screen; when
 * another loading screen replaces it, the mark carries on there.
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
