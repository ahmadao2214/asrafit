import React, { type ReactNode } from 'react'
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useKeyboardOffset } from '../../../hooks/useWindowInsets'
import { XStack, YStack } from 'tamagui'
import { Pencil } from '@tamagui/lucide-icons'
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
  /**
   * Makes the title one button (44pt minimum each way, even for a short name), e.g. Profile's name opens its
   * sheet. The label is what a screen reader hears for it.
   */
  titleAction?: { onPress: () => void; accessibilityLabel: string }
  /** One muted line under the title. */
  supporting?: string
  /** The scroll view, for a screen that brings a linked part into view. */
  scrollRef?: React.Ref<React.ComponentRef<typeof ScrollView>>
  /** Keep navigation visible when opening the page at a linked section. */
  pinTopRow?: boolean
  /** The content is at least as tall as the room it has, so a short screen can centre in it. */
  fill?: boolean
  /** A finger is dragging something on the page, so the page stays where it is. */
  scrollHeld?: boolean
  /** Renders a flush-left Back text action above the title. */
  onBack?: () => void
  backLabel?: string
  /** A muted line at the right of the back row, e.g. `Build · Step 1 of 3`. */
  contextLabel?: string
  /** Shows the four-tab bar with this tab active (Today, Program, History, Profile only). */
  activeTab?: SystemTabId
  onSelectTab?: (tab: SystemTabId) => void
  /**
   * The host navigator already draws a tab bar under this screen. The screen
   * then draws none of its own, and its foot sits on that bar rather than
   * the home indicator or Android's navigation bar.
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
  titleAction,
  supporting,
  scrollRef,
  pinTopRow = false,
  fill = false,
  scrollHeld = false,
  onBack,
  backLabel = 'Back',
  contextLabel,
  activeTab,
  onSelectTab,
  hostTabBar = false,
  footer,
  overlay,
  children,
  testID,
}: RecordShellProps) {
  const insets = useSafeAreaInsets()
  const keyboardOffset = useKeyboardOffset()
  const roles = useSystemRoles()
  const groundColor = ground === 'board' ? roles.boardSurface : roles.instrumentBackground
  const hasTopRow = Boolean(onBack || contextLabel)
  const pinned = pinTopRow && hasTopRow
  const topRow = hasTopRow ? (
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
    </XStack>
  ) : null
  const summary = supporting ? (
    <Supporting numeric testID={`${testID}-supporting`}>
      {supporting}
    </Supporting>
  ) : null
  const ownTabBar = activeTab !== undefined && !hostTabBar
  // A footer or a tab bar clears the system bar itself. With neither, the page does.
  const pageMeetsSystemBar = !footer && !ownTabBar && !hostTabBar

  return (
    <YStack flex={1} bg={groundColor} testID={testID}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={keyboardOffset}
        style={{ flex: 1 }}
        enabled={Platform.OS === 'ios'}
      >
        {pinned ? (
          <YStack px="$4" pt={insets.top}>
            {topRow}
          </YStack>
        ) : null}
        <ScrollView
          ref={scrollRef}
          testID={`${testID}-scroll`}
          style={{ flex: 1 }}
          // A browser is told by the thing's own touch-action
          scrollEnabled={!scrollHeld || Platform.OS === 'web'}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1 }}
          showsVerticalScrollIndicator={false}
        >
          <YStack
            grow={fill ? 1 : 0}
            px="$4"
            pt={pinned ? '$4' : insets.top + (hasTopRow ? 0 : 8)}
            pb={pageMeetsSystemBar ? insets.bottom + 16 : 16}
            gap="$4"
            testID={`${testID}-page`}
          >
            {pinned ? null : topRow}

            {title || supporting ? (
              <YStack gap="$1">
                {title && titleAction ? (
                  <Pressable
                    onPress={titleAction.onPress}
                    accessibilityRole="button"
                    accessibilityLabel={titleAction.accessibilityLabel}
                    testID={`${testID}-title-action`}
                    style={({ pressed }) => ({
                      alignSelf: 'flex-start',
                      minHeight: 44,
                      minWidth: 44,
                      maxWidth: '100%',
                      justifyContent: 'center',
                      opacity: pressed ? 0.72 : 1,
                      cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
                    })}
                  >
                    <XStack items="center" gap="$2">
                      <Display minW={0} shrink={1} testID={`${testID}-title`}>
                        {title}
                      </Display>
                      <View style={{ width: 16, flexShrink: 0 }}>
                        <Pencil size={16} color={roles.marker} accessible={false} />
                      </View>
                    </XStack>
                  </Pressable>
                ) : title ? (
                  <Display testID={`${testID}-title`}>{title}</Display>
                ) : null}
                {summary}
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
