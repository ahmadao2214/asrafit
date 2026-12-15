import React from 'react'
import { ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { View, XStack, YStack } from 'tamagui'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { SportBoard } from '../../board/SportBoard'
import {
  ActionButton,
  Caption,
  DIVIDER_OPACITY,
  Display,
  Divider,
  FactRow,
  hexWithAlpha,
  Supporting,
  SurfaceCard,
  SystemThemeProvider,
  TextAction,
  useSystemRoles,
} from '../../system'

export interface PaywallScreenProps {
  sport: Sport | string
  scheme: Scheme
  onStartTraining?: () => void
  onRestorePurchase?: () => void
  onDismiss?: () => void
  loading?: boolean
  testID?: string
}

function PaywallScreenInner({
  sport,
  scheme,
  onStartTraining,
  onRestorePurchase,
  onDismiss,
  loading = false,
  testID = 'paywall-screen',
}: PaywallScreenProps) {
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const dividerColor = hexWithAlpha(roles.words, DIVIDER_OPACITY)

  return (
    <YStack testID={testID} flex={1} bg={roles.instrumentBackground}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
      >
        <YStack
          flex={1}
          width="100%"
          maxW={520}
          self="center"
          px="$4"
          pt={insets.top + 16}
          pb={insets.bottom + 16}
          justify="space-between"
          gap="$5"
        >
          <YStack gap="$4">
            <YStack items="center">
              <View
                testID="paywall-still-container"
                rounded={12}
                overflow="hidden"
                bg={roles.boardSurface}
                borderWidth={1}
                borderColor={dividerColor}
              >
                <SportBoard
                  sport={sport}
                  scheme={scheme}
                  variant="paywallStill"
                  style={{ width: 192, height: 187 }}
                  testID="paywall-board-still"
                />
              </View>
            </YStack>

            <YStack gap="$1.5">
              <Display testID="paywall-headline">Your play is ready</Display>
              <Supporting testID="paywall-subline">
                Structured strength and conditioning built around your sport and schedule.
              </Supporting>
            </YStack>

            <YStack gap="$2.5">
              <SurfaceCard
                sport={sport}
                scheme={scheme}
                surface="instrument"
                padded={false}
                testID="paywall-unlocks-card"
              >
                <YStack px="$4" py="$1.5">
                  <FactRow
                    label="Phases"
                    value="Build, Train, Sharpen"
                    sport={sport}
                    scheme={scheme}
                    testID="paywall-fact-phases"
                  />
                  <Divider sport={sport} scheme={scheme} />
                  <FactRow
                    label="Weekly rhythm"
                    value="Adapts to your training days"
                    sport={sport}
                    scheme={scheme}
                    testID="paywall-fact-rhythm"
                  />
                  <Divider sport={sport} scheme={scheme} />
                  <FactRow
                    label="Reassessment"
                    value="Recalibrates each phase"
                    sport={sport}
                    scheme={scheme}
                    testID="paywall-fact-reassessment"
                  />
                </YStack>
              </SurfaceCard>

              <Caption testID="paywall-checkout-note">
                Membership details confirm at checkout
              </Caption>
            </YStack>
          </YStack>

          <YStack gap="$2">
            <ActionButton
              testID="paywall-start-button"
              label="Start training"
              onPress={onStartTraining}
              loading={loading}
            />
            <XStack items="center" gap="$4" flexWrap="wrap">
              <TextAction
                testID="paywall-restore-action"
                label="Restore purchase"
                onPress={onRestorePurchase}
              />
              <TextAction testID="paywall-dismiss-action" label="Not now" onPress={onDismiss} />
            </XStack>
          </YStack>
        </YStack>
      </ScrollView>
    </YStack>
  )
}

/**
 * Paywall screen (DESIGN.md §Which screen):
 * Instrument ground with a centered still of the athlete's play on `boardSurface`.
 */
export function PaywallScreen(props: PaywallScreenProps) {
  return (
    <SystemThemeProvider sport={props.sport} scheme={props.scheme}>
      <PaywallScreenInner {...props} />
    </SystemThemeProvider>
  )
}
