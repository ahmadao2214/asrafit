import React from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useWebKeyboardInset } from '../../../hooks/useWebKeyboardInset'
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
  useStageWindow,
  type FirstRunStageState,
} from './FirstRunStage'

export interface FirstRunShellProps {
  sport: Sport | string
  scheme: Scheme
  step: FirstRunQuestionStep
  /** Live draft answers shown in the Broadcast Scorebug. */
  scorebug?: FirstRunScorebugSummary
  title: string
  supporting?: string
  primaryLabel: string
  onPrimaryPress?: () => void
  primaryDisabled?: boolean
  primaryLoading?: boolean
  primaryTestID?: string
  onBack?: () => void
  children: React.ReactNode
  /** For a page that scrolls itself. */
  scrollRef?: React.Ref<React.ComponentRef<typeof ScrollView>>
  /** The page's room changed, as when the keyboard takes some. */
  onScrollLayout?: () => void
  /** The athlete's own finger moved the page. */
  onScrollDrag?: () => void
  testID?: string
}

function FirstRunShellInner({
  sport,
  scheme,
  step,
  scorebug,
  title,
  supporting,
  primaryLabel,
  onPrimaryPress,
  primaryDisabled = false,
  primaryLoading = false,
  primaryTestID = 'first-run-primary-cta',
  onBack,
  children,
  scrollRef,
  onScrollLayout,
  onScrollDrag,
  testID = 'first-run-shell',
}: FirstRunShellProps) {
  const insets = useSafeAreaInsets()
  const keyboardOffset = useKeyboardOffset()
  const webKeyboard = useWebKeyboardInset()
  const roles = useSystemRoles()
  const window = useStageWindow()
  const store = useFirstRunStage()
  const state: FirstRunStageState = {
    sport,
    scheme,
    step,
    scorebug: scorebug ?? {},
    onBack,
  }
  // The stage lies over the page, so the page keeps its height clear.
  const clear = { height: insets.top + stageHeight(window) }

  return (
    <YStack flex={1} bg={roles.boardSurface} testID={testID}>
      {store ? (
        <>
          <StagePublisher store={store} state={state} />
          <View testID={`${testID}-stage-room`} style={clear} />
        </>
      ) : (
        <FirstRunStageView {...state} />
      )}

      <KeyboardAvoidingView
        // Android too: drawn edge to edge, its window keeps its height under the
        // keyboard. Where a window does shrink, there is no overlap left to pad.
        behavior="padding"
        keyboardVerticalOffset={keyboardOffset}
        style={{ flex: 1, paddingBottom: webKeyboard }}
        enabled={Platform.OS !== 'web'}
      >
        <ScrollView
          ref={scrollRef}
          testID="first-run-scroll"
          onLayout={onScrollLayout}
          onScrollBeginDrag={onScrollDrag}
          // React Native Web reports no drag of its own.
          onTouchMove={Platform.OS === 'web' ? onScrollDrag : undefined}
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
