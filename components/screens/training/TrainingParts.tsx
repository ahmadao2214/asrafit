import React, { useEffect, useRef, type ReactNode } from 'react'
import {
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Check, Bug } from '@tamagui/lucide-icons'
import { View, XStack, YStack, type ColorTokens } from 'tamagui'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import {
  Body,
  DIVIDER_OPACITY,
  MUTED_OPACITY,
  SCRIM_OPACITY,
  Supporting,
  TabBar,
  TextAction,
  hexWithAlpha,
  spaceActivates,
  useSystemRoles,
  type SystemTabId,
} from '../../system'

/** Minimum touch target, in points (DESIGN.md: a control is at least 44pt tall). */
export const MIN_TOUCH = 44

/**
 * Style for a pressable row. On web a `button` role renders a <button>, whose
 * user-agent `text-align: center` would centre every line in the row.
 */
export const ROW_PRESS: ViewStyle =
  Platform.OS === 'web' ? ({ textAlign: 'left', width: '100%' } as ViewStyle) : {}

export interface TrainingScreenProps {
  sport: Sport | string
  scheme: Scheme
  /** `instrument` paints `instrumentBackground`; `board` paints `boardSurface`. */
  ground: 'instrument' | 'board'
  /** The four-tab bar, on Today and Program only. */
  activeTab?: SystemTabId
  onSelectTab?: (tab: SystemTabId) => void
  /** Pinned under the scroll: the one filled button. */
  footer?: ReactNode
  /** Layers drawn over the screen (a scrim, a drawer, a dialog). */
  overlay?: ReactNode
  /** Hide the screen beneath an overlay from assistive tech. */
  hiddenFromAccessibility?: boolean
  /**
   * The body's scroll, for a screen that drags rows: its ref (auto-scroll
   * near the edges), whether it scrolls (not while a row is held), and its
   * offset, layout and content size.
   */
  scroll?: Pick<
    ScrollViewProps,
    'scrollEnabled' | 'onScroll' | 'onLayout' | 'onContentSizeChange' | 'scrollEventThrottle'
  > & { ref?: React.Ref<React.ComponentRef<typeof ScrollView>> }
  testID: string
  children: ReactNode
}

/**
 * The frame every Page 02 screen sits in: the ground, safe-area padding,
 * a scrolling body, then either a pinned footer or the tab bar.
 */
export function TrainingScreen({
  sport,
  scheme,
  ground,
  activeTab,
  onSelectTab,
  footer,
  overlay,
  hiddenFromAccessibility = false,
  scroll,
  testID,
  children,
}: TrainingScreenProps) {
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const bg = ground === 'board' ? roles.boardSurface : roles.instrumentBackground
  const contentRef = useRef<unknown>(null)

  // Block keyboard Tab focus from reaching background controls while a modal overlay is open on web.
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const node = contentRef.current as HTMLElement | null
    if (!node || typeof node.setAttribute !== 'function') return
    if (hiddenFromAccessibility) {
      node.setAttribute('inert', '')
    } else {
      node.removeAttribute('inert')
    }
  }, [hiddenFromAccessibility])

  return (
    <YStack testID={testID} flex={1} bg={bg} position="relative">
      <YStack
        ref={contentRef as never}
        // Always a native view. Otherwise hiding it adds one, native moves everything inside to
        // it, and on Android a canvas (the exercise figure) loses its picture (#466).
        collapsable={false}
        flex={1}
        aria-hidden={hiddenFromAccessibility || undefined}
        importantForAccessibility={hiddenFromAccessibility ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={hiddenFromAccessibility}
        pointerEvents={hiddenFromAccessibility ? 'none' : 'auto'}
      >
        <ScrollView
          {...scroll}
          testID={`${testID}-scroll`}
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <YStack pt={insets.top + 12} px="$4" pb="$4" gap="$4">
            {children}
          </YStack>
        </ScrollView>

        {footer ? (
          <YStack
            px="$4"
            {...(activeTab
              ? {
                  py: '$1.5',
                  borderTopWidth: 1,
                  borderColor: hexWithAlpha(roles.words, DIVIDER_OPACITY),
                }
              : { pt: '$3', pb: insets.bottom + 16 })}
            testID={`${testID}-footer`}
          >
            {footer}
          </YStack>
        ) : null}

        {activeTab ? (
          <TabBar
            activeTab={activeTab}
            onSelect={onSelectTab ?? (() => {})}
            sport={sport}
            scheme={scheme}
            testID={`${testID}-tab-bar`}
          />
        ) : null}
      </YStack>
      {overlay ?? null}
    </YStack>
  )
}

/** Scrim behind a drawer or dialog: `instrumentBackground` (chalkboard) or `ink` (whiteboard) at 0.72. */
export function Scrim({ testID }: { testID?: string }) {
  const roles = useSystemRoles()
  return (
    <View
      testID={testID}
      position="absolute"
      t={0}
      r={0}
      b={0}
      l={0}
      bg={hexWithAlpha(roles.scrimColor, SCRIM_OPACITY)}
      aria-hidden
      accessible={false}
      importantForAccessibility="no"
    />
  )
}

/** A flat container with the 12pt radius and a 1px hairline in the words colour at 0.72. */
export function ListCard({
  children,
  surface = 'instrument',
  selected = false,
  testID,
}: {
  children: ReactNode
  surface?: 'instrument' | 'board'
  /** The chosen item: a `marker` stroke, never a fill. */
  selected?: boolean
  testID?: string
}) {
  const roles = useSystemRoles()
  return (
    <YStack
      testID={testID}
      rounded={RADIUS_ROLES.container}
      borderWidth={selected ? 2 : 1}
      borderColor={selected ? roles.marker : hexWithAlpha(roles.words, DIVIDER_OPACITY)}
      bg={surface === 'board' ? roles.boardSurface : roles.instrumentBackground}
      overflow="hidden"
    >
      {children}
    </YStack>
  )
}

/** Status as the word Done in the words colour, with a check glyph. Never a green chip. */
export function DoneWord({ testID }: { testID?: string }) {
  const roles = useSystemRoles()
  return (
    <XStack testID={testID} items="center" gap="$1.5">
      <YStack aria-hidden accessible={false} importantForAccessibility="no-hide-descendants">
        <Check size={16} color={roles.words} />
      </YStack>
      <Body>Done</Body>
    </XStack>
  )
}

/** A 44pt icon-only control with no fill and no stroke. */
export function IconControl({
  label,
  onPress,
  children,
  testID,
}: {
  label: string
  onPress?: () => void
  children: ReactNode
  testID?: string
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }): ViewStyle => ({
        minWidth: MIN_TOUCH,
        minHeight: MIN_TOUCH,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'transparent',
        opacity: pressed ? MUTED_OPACITY : 1,
        cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
      })}
    >
      <YStack pointerEvents="none" aria-hidden>
        {children}
      </YStack>
    </Pressable>
  )
}

export interface SegmentedProps<T extends string> {
  options: readonly { value: T; label: string }[]
  value: T
  onChange?: (value: T) => void
  label: string
  /**
   * Size each segment to its label instead of sharing the width equally, for
   * segments beside other controls (Week | Month). Labels never wrap.
   */
  fitContent?: boolean
  disabled?: boolean
  testID: string
}

/** A segment label stays on one line: "Month", never "Mont / h". */
const NO_WRAP = Platform.OS === 'web' ? ({ whiteSpace: 'nowrap' } as TextStyle) : undefined

/**
 * Two or more segments. The chosen segment takes a `marker` stroke and a
 * `marker` label; no segment has a fill. Choosing never moves a label: every
 * label keeps one weight, and the stroke is drawn over the segment, not
 * around it.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  fitContent = false,
  disabled = false,
  testID,
}: SegmentedProps<T>) {
  const pick = disabled || !onChange ? undefined : onChange
  const roles = useSystemRoles()
  const hairline = hexWithAlpha(roles.words, DIVIDER_OPACITY)
  return (
    <XStack
      testID={testID}
      role="radiogroup"
      aria-label={label}
      accessibilityLabel={label}
      p="$1"
      gap="$1"
      rounded={RADIUS_ROLES.container}
      borderWidth={1}
      borderColor={hairline}
    >
      {options.map((option) => {
        const selected = option.value === value
        const color: ColorTokens = selected ? roles.marker : roles.words
        return (
          <Pressable
            key={option.value}
            testID={`${testID}-${option.value}`}
            role="radio"
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled }}
            aria-checked={selected}
            disabled={disabled}
            onPress={() => pick?.(option.value)}
            {...spaceActivates(pick ? () => pick(option.value) : undefined)}
            style={({ pressed }): ViewStyle => ({
              ...(fitContent ? { flexGrow: 1, flexShrink: 0 } : { flex: 1 }),
              minHeight: MIN_TOUCH,
              // Equal segments centre their label, so padding only guards the edges:
              // "Bodyweight" fits a third of a 360-point phone
              paddingHorizontal: fitContent ? 14 : 4,
              borderRadius: RADIUS_ROLES.container - 4,
              backgroundColor: 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed || disabled ? MUTED_OPACITY : 1,
              cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
            })}
          >
            {selected ? (
              <View
                testID={`${testID}-${option.value}-stroke`}
                pointerEvents="none"
                position="absolute"
                t={0}
                r={0}
                b={0}
                l={0}
                rounded={RADIUS_ROLES.container - 4}
                borderWidth={2}
                borderColor={roles.marker}
              />
            ) : null}
            <Body
              color={color}
              fontWeight="600"
              selectable={false}
              numberOfLines={1}
              style={NO_WRAP}
              testID={`${testID}-${option.value}-label`}
            >
              {option.label}
            </Body>
          </Pressable>
        )
      })}
    </XStack>
  )
}

/**
 * Report a problem with what is on screen: a quiet bug icon, the screen's only
 * way to report. The label names what the report is about.
 */
export function ReportControl({
  label,
  onPress,
  testID,
}: {
  label: string
  onPress: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  return (
    <IconControl label={label} onPress={onPress} testID={testID}>
      <YStack opacity={MUTED_OPACITY}>
        <Bug size={18} color={roles.words} />
      </YStack>
    </IconControl>
  )
}

/**
 * Back, then the context line on the right. Shared by the detail screens.
 * With `onReport`, a bug icon closes the row.
 */
export function DetailTopBar({
  context,
  onBack,
  backLabel = 'Back',
  onReport,
  reportLabel = 'Report a problem',
  testID,
}: {
  context: string
  onBack?: () => void
  backLabel?: string
  onReport?: () => void
  reportLabel?: string
  testID: string
}) {
  return (
    <XStack items="center" justify="space-between" gap="$3">
      <TextAction label={backLabel} onPress={onBack} testID={`${testID}-back`} />
      <Supporting numeric text="right" flex={1} testID={`${testID}-context`}>
        {context}
      </Supporting>
      {onReport ? (
        <XStack mr={-12}>
          <ReportControl label={reportLabel} onPress={onReport} testID={`${testID}-report`} />
        </XStack>
      ) : null}
    </XStack>
  )
}
