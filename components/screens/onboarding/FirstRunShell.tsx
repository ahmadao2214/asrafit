import React, { useReducer } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native'
import Animated, { useAnimatedStyle } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useKeyboardOffset } from '../../../hooks/useWindowInsets'
import { YStack } from 'tamagui'
import type { FirstRunQuestionStep } from '../../../lib/firstRunScreens'
import { STAGE_MAX_WIDTH, stageHeight } from '../../../lib/firstRunStage'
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

/** Counts the answers given on a page, for its mark to hop to. */
export function useHops(): [hops: number, hop: () => void] {
  return useReducer((count: number) => count + 1, 0)
}

export interface FirstRunShellProps {
  sport: Sport | string
  scheme: Scheme
  step: FirstRunQuestionStep
  /** Live draft answers shown in the Broadcast Scorebug. */
  scorebug?: FirstRunScorebugSummary
  /** Goes up each time the page's answer is given or changed (`useHops`). */
  hops?: number
  /** Folds the band away while a field is being edited. */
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
  children: React.ReactNode
  /** For a page that scrolls itself. */
  scrollRef?: React.Ref<React.ComponentRef<typeof ScrollView>>
  testID?: string
}

function FirstRunShellInner({
  sport,
  scheme,
  step,
  scorebug,
  hops = 0,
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
  children,
  scrollRef,
  testID = 'first-run-shell',
}: FirstRunShellProps) {
  const insets = useSafeAreaInsets()
  const keyboardOffset = useKeyboardOffset()
  const roles = useSystemRoles()
  const window = useStageWindow()
  const store = useFirstRunStage()
  const state: FirstRunStageState = {
    sport,
    scheme,
    step,
    scorebug: scorebug ?? {},
    hops,
    collapsed,
    onBack,
    backLabel,
  }
  // The stage lies over the page, so the page keeps its height clear.
  const height = useStageHeight(insets.top + stageHeight(window, collapsed))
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
        keyboardVerticalOffset={keyboardOffset}
        style={{ flex: 1 }}
        enabled={Platform.OS === 'ios'}
      >
        <ScrollView
          ref={scrollRef}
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
