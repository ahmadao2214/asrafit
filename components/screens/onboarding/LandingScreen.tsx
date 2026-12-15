import React, { useState } from 'react'
import { ScrollView, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { XStack, YStack } from 'tamagui'
import { APP_NAME } from '../../../lib/appName'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { SportBoard } from '../../board/SportBoard'
import {
  ActionButton,
  Display,
  SectionTitle,
  Supporting,
  SystemThemeProvider,
  TextAction,
  useSystemRoles,
} from '../../system'

export interface LandingScreenProps {
  sport: Sport | string
  scheme: Scheme
  onBuildPlay?: () => void
  onSignIn?: () => void
  onReplay?: () => void
  testID?: string
}

const WIDE_BREAKPOINT = 768

function LandingScreenInner({
  sport,
  scheme,
  onBuildPlay,
  onSignIn,
  onReplay,
  testID = 'landing-screen',
}: LandingScreenProps) {
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const { width: windowWidth } = useWindowDimensions()
  const [replayKey, setReplayKey] = useState(0)

  const isWide = windowWidth >= WIDE_BREAKPOINT

  const handleReplay = () => {
    setReplayKey((count) => count + 1)
    onReplay?.()
  }

  const playHero = (
    <YStack width="100%" items="center" justify="center" flex={isWide ? 1 : 0}>
      <SportBoard
        key={`landing-play-${replayKey}`}
        sport={sport}
        scheme={scheme}
        variant="reveal"
        style={{ width: '100%', maxWidth: 320, aspectRatio: 370 / 360 }}
        testID="landing-play-board"
      />
    </YStack>
  )

  const editorialBlock = (
    <YStack width="100%" maxW={isWide ? 420 : undefined} flex={isWide ? 1 : 0} gap="$4">
      <YStack gap="$2">
        <Display testID="landing-headline">Train for your season</Display>
        <Supporting testID="landing-subline">
          A strength and conditioning play drawn for your sport, your training days, and your first
          game.
        </Supporting>
      </YStack>

      <YStack gap="$1.5">
        <ActionButton testID="landing-build-button" label="Build your play" onPress={onBuildPlay} />
        <TextAction testID="landing-replay-action" label="Replay the play" onPress={handleReplay} />
      </YStack>
    </YStack>
  )

  return (
    <YStack testID={testID} flex={1} bg={roles.boardSurface}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
      >
        <YStack
          flex={1}
          width="100%"
          maxW={960}
          self="center"
          px={isWide ? '$6' : '$4'}
          pt={insets.top + 16}
          pb={insets.bottom + 16}
          justify="space-between"
          gap="$4"
        >
          <XStack items="center" justify="space-between" gap="$3">
            <SectionTitle testID="landing-wordmark">{APP_NAME}</SectionTitle>
            <TextAction testID="landing-sign-in-action" label="Sign in" onPress={onSignIn} />
          </XStack>

          {isWide ? (
            <XStack flex={1} items="center" justify="center" gap="$7">
              {playHero}
              {editorialBlock}
            </XStack>
          ) : (
            <YStack flex={1} justify="space-between" gap="$4">
              {playHero}
              {editorialBlock}
            </YStack>
          )}
        </YStack>
      </ScrollView>
    </YStack>
  )
}

/**
 * Landing screen (DESIGN.md §Which screen):
 * Board ground (`boardSurface`) where the scene is the play.
 */
export function LandingScreen(props: LandingScreenProps) {
  return (
    <SystemThemeProvider sport={props.sport} scheme={props.scheme}>
      <LandingScreenInner {...props} />
    </SystemThemeProvider>
  )
}
