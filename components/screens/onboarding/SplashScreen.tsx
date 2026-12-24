import React, { useCallback, useContext, useLayoutEffect, useRef } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Image, type HostInstance } from 'react-native'
import { WelcomeMarkContext } from '../../launch/LaunchContext'
import { XStack, YStack, type ColorTokens } from 'tamagui'
import { APP_NAME, APP_WORDMARK } from '../../../lib/appName'
import { DEFAULT_SPORT, sportTheme, type Scheme, type Sport } from '../../../lib/sportTokens'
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

// Match the landing page’s .brand lettering in the existing Barlow Condensed face.
const WORDMARK_SIZE = 34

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
  scheme,
  tagline,
  primaryAction,
  secondaryAction,
}: {
  testID: string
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

  return (
    <YStack
      testID={testID}
      flex={1}
      bg={roles.instrumentBackground}
      pt={insets.top + 16}
      pb={insets.bottom + 16}
      px="$6"
      items="center"
      justify="center"
    >
      <YStack items="center" gap="$2" maxW={320} width="100%">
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

        <Display
          testID={`${testID}-wordmark`}
          text="center"
          accessibilityLabel={APP_NAME}
          fontSize={WORDMARK_SIZE}
          lineHeight={WORDMARK_SIZE + 4}
          letterSpacing={-0.03 * WORDMARK_SIZE}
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
                color={sportTheme(DEFAULT_SPORT, scheme).marker.hex as ColorTokens}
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
  tagline = SPLASH_TAGLINE,
  primaryAction,
  secondaryAction,
  testID = 'splash-screen',
}: SplashScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <SplashScreenInner
        testID={testID}
        scheme={scheme}
        tagline={tagline}
        primaryAction={primaryAction}
        secondaryAction={secondaryAction}
      />
    </SystemThemeProvider>
  )
}
