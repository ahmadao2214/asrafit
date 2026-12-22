import React, { useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native'
import Animated, { useAnimatedStyle } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { YStack } from 'tamagui'
import { STAGE_MAX_WIDTH, stageLayout } from '../../../lib/firstRunStage'
import { tripTarget, type TripAnswers, type TripStep } from '../../../lib/sportBoards/trip'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import {
  ActionButton,
  Display,
  Divider,
  Supporting,
  SystemThemeProvider,
  useSystemRoles,
} from '../../system'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'
import {
  FirstRunStageView,
  StagePublisher,
  useFirstRunStage,
  useStageHeight,
  useStageWindow,
  type FirstRunStageState,
} from './FirstRunStage'

export interface FirstRunShellProps {
  sport: Sport | string
  scheme: Scheme
  /** Sport 1, season 2, days 3, equipment 4, about 5. The finish is 6 and reads FINAL. */
  step: TripStep
  /** Live draft answers shown in the Broadcast Scorebug. */
  scorebug?: FirstRunScorebugSummary
  /** Answers that move the play, where they differ from the scorebug's. */
  play?: Partial<Omit<TripAnswers, 'step'>>
  /** Extra rings around the athlete. */
  rings?: number
  /** Folds the court away while a field is being edited. */
  collapsed?: boolean
  title: string
  supporting?: string
  primaryLabel: string
  onPrimaryPress?: () => void
  primaryDisabled?: boolean
  primaryLoading?: boolean
  primaryTestID?: string
  onBack?: () => void
  backLabel?: string
  /** Stays in view over the button while the page scrolls. */
  footerTop?: React.ReactNode
  children: React.ReactNode
  testID?: string
}

function FirstRunShellInner({
  sport,
  scheme,
  step,
  scorebug,
  play,
  rings = 0,
  collapsed = false,
  title,
  supporting,
  primaryLabel,
  onPrimaryPress,
  primaryDisabled = false,
  primaryLoading = false,
  primaryTestID = 'first-run-primary-cta',
  onBack,
  backLabel = 'Back',
  footerTop,
  children,
  testID = 'first-run-shell',
}: FirstRunShellProps) {
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const window = useStageWindow()
  const store = useFirstRunStage()
  const state: FirstRunStageState = {
    sport,
    scheme,
    step,
    scorebug: scorebug ?? {},
    trip: tripTarget(sport, { step, seasonStart: scorebug?.seasonStart, ...play }),
    rings,
    collapsed,
    onBack,
    backLabel,
  }
  // The stage lies over the page, so the page keeps its height clear.
  const [before] = useState(() => store?.get())
  const height = useStageHeight(
    insets.top + stageLayout(window, step, collapsed).total,
    before ? insets.top + stageLayout(window, before.step, before.collapsed).total : undefined
  )
  const clear = useAnimatedStyle(() => ({ height: height.value }))

  return (
    <YStack flex={1} bg={roles.boardSurface} testID={testID}>
      {store ? (
        <>
          <StagePublisher store={store} state={state} />
          <Animated.View testID={`${testID}-stage-room`} style={clear} />
        </>
      ) : (
        <FirstRunStageView {...state} />
      )}

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
        enabled={Platform.OS === 'ios'}
      >
        <ScrollView
          testID="first-run-scroll"
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1 }}
          showsVerticalScrollIndicator={false}
        >
          <YStack
            px="$4"
            pt="$2"
            pb="$4"
            gap="$3"
            width="100%"
            maxW={STAGE_MAX_WIDTH}
            self="center"
          >
            <YStack gap="$1.5">
              <Display testID="first-run-title">{title}</Display>
              {supporting ? (
                <Supporting testID="first-run-supporting">{supporting}</Supporting>
              ) : null}
            </YStack>
            {children}
          </YStack>
        </ScrollView>

        <YStack bg={roles.boardSurface}>
          <Divider sport={sport} scheme={scheme} />
          <YStack
            px="$4"
            pt="$3"
            pb={insets.bottom + 16}
            width="100%"
            maxW={STAGE_MAX_WIDTH}
            self="center"
            testID="first-run-footer"
          >
            {footerTop ? <YStack pb="$3">{footerTop}</YStack> : null}
            <ActionButton
              label={primaryLabel}
              onPress={onPrimaryPress}
              disabled={primaryDisabled}
              loading={primaryLoading}
              sport={sport}
              scheme={scheme}
              testID={primaryTestID}
            />
          </YStack>
        </YStack>
      </KeyboardAvoidingView>
    </YStack>
  )
}

/**
 * Shared shell for every First Run step (DESIGN.md). Paints on `boardSurface`,
 * puts its answers on the shared stage (`FirstRunStage`), handles keyboard
 * avoidance and safe-area insets, and anchors the one neutral `ActionButton`.
 */
export function FirstRunShell(props: FirstRunShellProps) {
  return (
    <SystemThemeProvider sport={props.sport} scheme={props.scheme}>
      <FirstRunShellInner {...props} />
    </SystemThemeProvider>
  )
}
