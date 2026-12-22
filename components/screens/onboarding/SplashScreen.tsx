import React, { useCallback, useContext, useLayoutEffect, useRef } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Image, type HostInstance } from 'react-native'
import { WelcomeMarkContext } from '../../launch/LaunchContext'
import { XStack, YStack, type ColorTokens } from 'tamagui'
import { APP_NAME, APP_WORDMARK } from '../../../lib/appName'
import { DEFAULT_SPORT, LAUNCH_COPPER, type Scheme, type Sport } from '../../../lib/sportTokens'
import { SportBoard } from '../../board/SportBoard'
import {
  ActionButton,
  Display,
  hexWithAlpha,
  MUTED_OPACITY,
  Supporting,
  SystemThemeProvider,
  TextAction,
  useSystemRoles,
} from '../../system'

/** First Run uses the approved outline. Alternate compositions are for the design book. */
export type SplashDirection = 'mark' | 'word' | 'play'

const TAGLINE_LEAD = 'Earn your spot.'
const TAGLINE_CLOSE = 'Keep getting better.'
export const SPLASH_TAGLINE = `${TAGLINE_LEAD} ${TAGLINE_CLOSE}`

export interface SplashAction {
  label: string
  onPress: () => void
  testID?: string
}

export interface SplashScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  direction?: SplashDirection
  /** The line under the wordmark. */
  tagline?: string
  /**
   * The First Run's opening screen starts the intake from the splash: one
   * neutral button, and a text action for an athlete who has an account.
   */
  primaryAction?: SplashAction
  secondaryAction?: SplashAction
  testID?: string
}

function SplashScreenInner({
  testID,
  direction,
  sport,
  scheme,
  tagline,
  primaryAction,
  secondaryAction,
}: {
  testID: string
  direction: SplashDirection
  sport: Sport | string
  scheme: Scheme
  tagline: string
  primaryAction?: SplashAction
  secondaryAction?: SplashAction
}) {
  const insets = useSafeAreaInsets()
  const registerMark = useContext(WelcomeMarkContext)
  const mark = useRef<HostInstance>(null)
  const loaded = useRef(false)
  const measureMark = useCallback(() => {
    if (loaded.current && mark.current) registerMark?.(mark.current)
  }, [registerMark])
  useLayoutEffect(measureMark, [measureMark])
  const roles = useSystemRoles()
  // Match the landing page’s .brand lettering in the existing Barlow Condensed face.
  const wordmarkSize = direction === 'word' ? 64 : 34
  const ground = direction === 'play' ? roles.boardSurface : roles.instrumentBackground

  return (
    <YStack
      testID={testID}
      flex={1}
      bg={ground}
      pt={insets.top + 16}
      pb={insets.bottom + 16}
      px="$6"
      items="center"
      justify={direction === 'play' ? 'flex-end' : 'center'}
    >
      {direction === 'play' ? (
        <YStack position="absolute" t={0} l={0} r={0} b={0} justify="center">
          <SportBoard
            sport={sport}
            scheme={scheme}
            variant="stage1"
            testID={`${testID}-play`}
            style={{ width: '100%', height: 520 }}
          />
        </YStack>
      ) : null}

      <YStack items="center" gap="$2" maxW={320} width="100%" pb={direction === 'play' ? '$6' : 0}>
        {direction === 'mark' ? (
          <Image
            ref={mark}
            onLayout={measureMark}
            onLoadEnd={() => {
              loaded.current = true
              measureMark()
            }}
            fadeDuration={0}
            testID={`${testID}-mark`}
            source={
              scheme === 'chalkboard'
                ? require('../../../assets/images/splash-icon.png')
                : require('../../../assets/images/splash-whiteboard.png')
            }
            style={{ width: 112, height: 112, marginVertical: -15 }}
            accessible={false}
            aria-hidden
          />
        ) : null}

        <Display
          testID={`${testID}-wordmark`}
          text="center"
          accessibilityLabel={APP_NAME}
          fontSize={wordmarkSize}
          lineHeight={wordmarkSize + 4}
          letterSpacing={-0.03 * wordmarkSize}
          style={{ transform: [{ skewX: '-8deg' }] }}
        >
          {APP_WORDMARK}
        </Display>

        <Supporting
          testID={`${testID}-tagline`}
          text="center"
          opacity={1}
          color={hexWithAlpha(String(roles.words), MUTED_OPACITY)}
          accessibilityLabel={tagline}
        >
          {tagline === SPLASH_TAGLINE ? (
            <>
              <Supporting
                color={direction === 'mark' ? (LAUNCH_COPPER[scheme] as ColorTokens) : 'marker'}
                opacity={1}
              >
                {TAGLINE_LEAD}
              </Supporting>{' '}
              {TAGLINE_CLOSE}
            </>
          ) : (
            tagline
          )}
        </Supporting>
      </YStack>

      {primaryAction || secondaryAction ? (
        <YStack
          position="absolute"
          l="$6"
          r="$6"
          b={insets.bottom + 16}
          gap="$1"
          testID={`${testID}-actions`}
        >
          {primaryAction ? (
            <ActionButton
              label={primaryAction.label}
              onPress={primaryAction.onPress}
              testID={primaryAction.testID}
            />
          ) : null}
          {secondaryAction ? (
            <XStack justify="center">
              <TextAction
                label={secondaryAction.label}
                onPress={secondaryAction.onPress}
                testID={secondaryAction.testID}
              />
            </XStack>
          ) : null}
        </YStack>
      ) : null}
    </YStack>
  )
}

/**
 * The welcome mark is the landing point for the cold launch drawing.
 * Ground is `instrumentBackground`. Contains no `<SportBoard>`, no SVG court,
 * and no spinning or looping animation.
 */
export function SplashScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  direction = 'mark',
  tagline = SPLASH_TAGLINE,
  primaryAction,
  secondaryAction,
  testID = 'splash-screen',
}: SplashScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <SplashScreenInner
        testID={testID}
        direction={direction}
        sport={sport}
        scheme={scheme}
        tagline={tagline}
        primaryAction={primaryAction}
        secondaryAction={secondaryAction}
      />
    </SystemThemeProvider>
  )
}
