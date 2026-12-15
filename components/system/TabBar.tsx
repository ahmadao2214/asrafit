import React, { useEffect, useRef } from 'react'
import { Animated, Easing, Platform, Pressable, View, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ClipboardList, Dumbbell, History as HistoryIcon, User } from '@tamagui/lucide-icons'
import { Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { selectionFeedback } from '../../lib/haptics'
import { SPACE } from '../../lib/spaceScale'
import {
  MUTED_ALPHA,
  resolveSportSlug,
  sportTheme,
  type Scheme,
  type Sport,
} from '../../lib/sportTokens'
import { MAX_FONT_SCALE, TYPE_SCALE } from '../../lib/typeScale'
import { useScaledType } from './textScale'

export const SYSTEM_TABS = ['today', 'program', 'history', 'profile'] as const
export type SystemTabId = (typeof SYSTEM_TABS)[number]

type IconProps = React.ComponentProps<typeof User>
type TabIcon = React.ComponentType<IconProps>

const TAB_CONFIG: readonly { id: SystemTabId; label: string; Icon: TabIcon }[] = [
  { id: 'today', label: 'Today', Icon: Dumbbell },
  { id: 'program', label: 'Program', Icon: ClipboardList },
  { id: 'history', label: 'History', Icon: HistoryIcon },
  { id: 'profile', label: 'Profile', Icon: User },
]

/**
 * A tab becoming active: its icon settles in from a little smaller and from
 * the muted opacity, with a strong ease-out and no overshoot.
 */
export const TAB_ACTIVATE = { ms: 200, fromScale: 0.84 } as const
const TAB_EASE = Easing.bezier(0.23, 1, 0.32, 1)
/** A bar that mounts this soon after a tab was chosen (a tab's first visit) still plays it. */
const LATE_MOUNT_MS = 300

/**
 * Today and Program draw their own bar, so the bar that shows the new tab
 * is often not the one that was tapped. A tap tells every mounted bar, and a
 * bar that mounts just after still hears it. Each icon runs its own animated
 * value on the native driver: nothing re-renders, and the screens never do.
 * (React Native's Animated, not Reanimated: every screen imports the system
 * barrel, and Reanimated's worklets runtime doesn't load under Jest.)
 */
type ActivationListener = (tab: SystemTabId) => void
const activationListeners = new Set<ActivationListener>()
let lastActivation: { tab: SystemTabId; at: number } | null = null

export function announceTabActivation(tab: SystemTabId): void {
  lastActivation = { tab, at: Date.now() }
  activationListeners.forEach((listener) => listener(tab))
}

/** Tests only: forget the last tap. */
export function resetTabActivation(): void {
  lastActivation = null
}

/**
 * The tab's icon. When its tab becomes active the icon settles in; an
 * inactive icon just sits muted. A newer tap restarts it from the start,
 * so it never queues. Under Reduce Motion (or before the setting is known)
 * the state just changes.
 */
function TabIconMotion({
  id,
  active,
  children,
}: {
  id: SystemTabId
  active: boolean
  children: React.ReactNode
}) {
  const reduced = useReducedMotion()
  const progress = useRef(new Animated.Value(1)).current
  const live = useRef({ reduced })
  live.current.reduced = reduced

  useEffect(() => {
    const play = (tab: SystemTabId) => {
      if (tab !== id) return
      progress.stopAnimation()
      if (live.current.reduced !== false) {
        progress.setValue(1)
        return
      }
      progress.setValue(0)
      Animated.timing(progress, {
        toValue: 1,
        duration: TAB_ACTIVATE.ms,
        easing: TAB_EASE,
        useNativeDriver: Platform.OS !== 'web',
      }).start()
    }
    // A screen seen for the first time mounts its bar after the tap.
    if (lastActivation && Date.now() - lastActivation.at < LATE_MOUNT_MS) play(lastActivation.tab)
    activationListeners.add(play)
    return () => {
      activationListeners.delete(play)
      progress.stopAnimation()
    }
  }, [id, progress])

  // The muted state is a plain style on the outer view; the motion lives on an
  // inner view whose animated nodes never change. Swapping an animated style
  // for a plain one on the same view can leave it stuck at the native driver's
  // last value (full opacity) after the tab goes inactive.
  return (
    <View
      testID={`tab-${id}-icon`}
      style={{ opacity: active ? 1 : MUTED_ALPHA }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View
        testID={`tab-${id}-icon-motion`}
        style={{
          opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [MUTED_ALPHA, 1] }),
          transform: [
            {
              scale: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [TAB_ACTIVATE.fromScale, 1],
              }),
            },
          ],
        }}
      >
        {children}
      </Animated.View>
    </View>
  )
}

function hexToRgba(hex: string, alpha: number): ColorTokens {
  const clean = hex.replace(/^#/, '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})` as ColorTokens
}

export interface TabBarProps {
  activeTab: SystemTabId
  onSelect: (tab: SystemTabId) => void
  sport: Sport | string
  scheme: Scheme
  testID?: string
}

/**
 * Ground-flush 4-tab bar (DESIGN.md).
 * Carries no fill of its own (`bg="transparent"`) and sits directly on the
 * screen's ground (`instrumentBackground` or `boardSurface`) beneath a 1px
 * hairline divider in the words colour at 0.72 opacity.
 */
export function TabBar({ activeTab, onSelect, sport, scheme, testID }: TabBarProps) {
  const insets = useSafeAreaInsets()
  const tabRefs = useRef<Partial<Record<SystemTabId, unknown>>>({})
  const theme = sportTheme(resolveSportSlug(sport), scheme)
  const wordsHex = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
  const words = wordsHex as ColorTokens
  const marker = theme.marker.hex as ColorTokens
  const dividerColor = hexToRgba(wordsHex, MUTED_ALPHA)
  const labelType = useScaledType(TYPE_SCALE.caption, MAX_FONT_SCALE.tab)

  /** A different tab: a selection tap, the icon settles in, then the switch. */
  const select = (id: SystemTabId) => {
    if (id !== activeTab) {
      selectionFeedback()
      announceTabActivation(id)
    }
    onSelect(id)
  }

  const handleWebKeyDown = (
    index: number,
    id: SystemTabId,
    event: { key: string; preventDefault: () => void }
  ) => {
    if (event.key === ' ') {
      event.preventDefault()
      select(id)
      return
    }
    let nextIndex: number | null = null
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % TAB_CONFIG.length
    else if (event.key === 'ArrowLeft')
      nextIndex = (index - 1 + TAB_CONFIG.length) % TAB_CONFIG.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = TAB_CONFIG.length - 1
    if (nextIndex === null) return

    event.preventDefault()
    const nextId = TAB_CONFIG[nextIndex].id
    select(nextId)
    const node = tabRefs.current[nextId]
    if (node && typeof (node as { focus?: () => void }).focus === 'function') {
      ;(node as { focus: () => void }).focus()
    }
  }

  return (
    <XStack
      testID={testID ?? 'tab-bar'}
      accessibilityRole="tablist"
      width="100%"
      bg="transparent"
      borderTopWidth={1}
      borderTopColor={dividerColor}
      pt="$1.5"
      pb={Math.max(insets.bottom, SPACE[2])}
      px="$2"
      items="stretch"
    >
      {TAB_CONFIG.map(({ id, label, Icon }, index) => {
        const isActive = activeTab === id
        const tint = isActive ? marker : words
        const opacity = isActive ? 1 : MUTED_ALPHA
        const webProps =
          Platform.OS === 'web'
            ? ({
                tabIndex: isActive ? 0 : -1,
                onKeyDown: (e: { key: string; preventDefault: () => void }) =>
                  handleWebKeyDown(index, id, e),
              } as Record<string, unknown>)
            : null

        return (
          <Pressable
            key={id}
            ref={(el) => {
              tabRefs.current[id] = el
            }}
            onPress={() => select(id)}
            testID={`tab-${id}`}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: isActive }}
            aria-selected={isActive}
            {...webProps}
            style={({ pressed }): ViewStyle => ({
              flex: 1,
              minHeight: 44,
              cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
              opacity: pressed ? MUTED_ALPHA : 1,
            })}
          >
            <YStack flex={1} minH={44} items="center" justify="center" gap="$1" py="$1">
              <TabIconMotion id={id} active={isActive}>
                <Icon size={22} color={tint} />
              </TabIconMotion>
              <Text
                testID={`tab-${id}-label`}
                fontFamily="$body"
                fontSize={labelType.fontSize}
                lineHeight={labelType.lineHeight}
                // Four labels across: they grow a little with the text size, then
                // shrink to fit their quarter rather than clip or run into the next
                maxFontSizeMultiplier={MAX_FONT_SCALE.tab}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                text="center"
                self="stretch"
                fontWeight={isActive ? '700' : '500'}
                color={tint}
                opacity={opacity}
                selectable={false}
              >
                {label}
              </Text>
            </YStack>
          </Pressable>
        )
      })}
    </XStack>
  )
}

export default TabBar
