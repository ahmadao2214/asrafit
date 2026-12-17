import type { BugScreen } from '../../../lib/bugScreens'
import { useBugAction } from '../../feedback/BugAction'
import React, { type ReactNode } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { XStack, YStack } from 'tamagui'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import {
  Display,
  Supporting,
  SystemThemeProvider,
  TabBar,
  TextAction,
  useSystemRoles,
  type SystemTabId,
} from '../../system'

export interface RecordShellProps {
  sport: Sport | string
  scheme: Scheme
  /** `instrument` (default) paints `instrumentBackground`; `board` paints `boardSurface`. */
  ground?: 'instrument' | 'board'
  /**
   * The one Display title on the screen, in sentence case. A tab's own screen
   * (History) leaves it off: the tab bar already names it.
   */
  title?: string
  /** One muted line under the title. */
  supporting?: string
  summaryRef?: React.Ref<React.ComponentRef<typeof View>>
  /** Renders a flush-left Back text action above the title. */
  onBack?: () => void
  backLabel?: string
  /** A muted line at the right of the back row, e.g. `Build · Step 1 of 3`. */
  contextLabel?: string
  /** A subview that shares its parent route. */
  bugScreen?: BugScreen
  /** Shows the four-tab bar with this tab active (Today, Program, History, Profile only). */
  activeTab?: SystemTabId
  onSelectTab?: (tab: SystemTabId) => void
  /**
   * The host navigator already draws a tab bar under this screen (the live app
   * until slice 3 swaps the tab bar). The screen then draws none of its own,
   * and the footer sits on that bar rather than the home indicator.
   */
  hostTabBar?: boolean
  /** Pinned under the scroll content: the one filled button and an optional text action. */
  footer?: ReactNode
  /** Rendered after the screen (e.g. a SystemSheet). */
  overlay?: ReactNode
  children: ReactNode
  testID: string
}

function RecordShellInner({
  sport,
  scheme,
  ground = 'instrument',
  title,
  supporting,
  summaryRef,
  onBack,
  backLabel = 'Back',
  contextLabel,
  bugScreen,
  activeTab,
  onSelectTab,
  hostTabBar = false,
  footer,
  overlay,
  children,
  testID,
}: RecordShellProps) {
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const groundColor = ground === 'board' ? roles.boardSurface : roles.instrumentBackground
  const hasTopRow = Boolean(onBack || contextLabel)
  const report = useBugAction({
    screen: bugScreen,
  })
  const ownTabBar = activeTab !== undefined && !hostTabBar

  return (
    <YStack flex={1} bg={groundColor} testID={testID}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
        enabled={Platform.OS === 'ios'}
      >
        <ScrollView
          testID={`${testID}-scroll`}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1 }}
          showsVerticalScrollIndicator={false}
        >
          <YStack px="$4" pt={insets.top + (hasTopRow ? 0 : 8)} pb="$4" gap="$4">
            {hasTopRow ? (
              <XStack minH={48} items="center" justify="space-between" gap="$3">
                {onBack ? (
                  <TextAction label={backLabel} onPress={onBack} testID={`${testID}-back`} />
                ) : (
                  <YStack />
                )}
                {contextLabel ? (
                  <Supporting numeric testID={`${testID}-context`} text="right" shrink={1}>
                    {contextLabel}
                  </Supporting>
                ) : null}
                {report}
              </XStack>
            ) : null}

            {activeTab === 'history' ? (
              <XStack items="center" gap="$2">
                <View ref={summaryRef} collapsable={false} style={{ flex: 1 }}>
                  {supporting ? (
                    <Supporting numeric testID={`${testID}-supporting`}>
                      {supporting}
                    </Supporting>
                  ) : null}
                </View>
                {report}
              </XStack>
            ) : title || supporting ? (
              <YStack gap="$1">
                {title ? <Display testID={`${testID}-title`}>{title}</Display> : null}
                {supporting ? (
                  <Supporting numeric testID={`${testID}-supporting`}>
                    {supporting}
                  </Supporting>
                ) : null}
              </YStack>
            ) : null}

            {children}
          </YStack>
        </ScrollView>

        {footer ? (
          <YStack
            px="$4"
            pt="$3"
            pb={activeTab ? 12 : insets.bottom + 16}
            gap="$1"
            testID={`${testID}-footer`}
          >
            {footer}
          </YStack>
        ) : null}
      </KeyboardAvoidingView>

      {ownTabBar && activeTab ? (
        <TabBar
          activeTab={activeTab}
          onSelect={onSelectTab ?? (() => {})}
          sport={sport}
          scheme={scheme}
          testID={`${testID}-tab-bar`}
        />
      ) : null}

      {overlay}
    </YStack>
  )
}

/**
 * Shared frame for the Page 03 record screens (DESIGN.md "Which screen"):
 * instrument or board ground, safe-area insets, a keyboard-aware scroll body,
 * a pinned footer for the one filled button, and the tab bar on the four tab
 * screens only.
 */
export function RecordShell(props: RecordShellProps) {
  return (
    <SystemThemeProvider sport={props.sport} scheme={props.scheme}>
      <RecordShellInner {...props} />
    </SystemThemeProvider>
  )
}
