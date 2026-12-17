import { BugAction } from '../../feedback/BugAction'
import React, { useEffect, useRef, useState, type ComponentRef } from 'react'
import {
  AccessibilityInfo,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
} from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { Lock } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { Body, MUTED_OPACITY, hexWithAlpha, useSystemRoles } from '../../system'

/** The glyph, in the words colour: never the marker. */
export const LOCK_GLYPH = 14
/**
 * The touch target: 44pt, starting where the title ends and pulled back by
 * negative margins on the other three sides, so the row keeps its height and
 * the target (and its focus ring) never covers the title.
 */
export const LOCK_HIT = 44
/** The space between the title and the glyph, inside the target. */
export const LOCK_LEAD = 6
const OUTSET_Y = (LOCK_HIT - LOCK_GLYPH) / 2
const OUTSET_END = LOCK_HIT - LOCK_LEAD - LOCK_GLYPH
/** The tip's width, and how close it may come to the screen's edge. */
const TIP_MAX_W = 280
const EDGE = 16
const GAP = 4
/** The tip comes in from where the lock is: a quick fade and a small scale, no bounce. */
const TIP_IN_MS = 150
const TIP_FROM_SCALE = 0.96
const TIP_EASE = Easing.bezier(0.23, 1, 0.32, 1)
/** After the modal is gone, so the screen reader accepts focus on the lock behind it. */
const REFOCUS_MS = 150

type Anchor = { x: number; y: number; width: number; height: number }

/** Where the tip sits: under the lock (over it near the bottom), inside the screen's gutters. */
export function lockTipPlacement(anchor: Anchor, screen: { width: number; height: number }) {
  const width = Math.min(TIP_MAX_W, screen.width - EDGE * 2)
  const centre = anchor.x + anchor.width / 2
  const left = Math.max(EDGE, Math.min(screen.width - EDGE - width, centre - width / 2))
  const above = anchor.y + anchor.height / 2 > screen.height * 0.6
  // Never taller than the room it has: at large text sizes it scrolls instead of running off
  return above
    ? {
        width,
        left,
        bottom: screen.height - anchor.y + GAP,
        maxHeight: Math.max(LOCK_HIT, anchor.y - GAP - EDGE),
        origin: 'bottom' as const,
      }
    : {
        width,
        left,
        top: anchor.y + anchor.height + GAP,
        maxHeight: Math.max(LOCK_HIT, screen.height - (anchor.y + anchor.height + GAP) - EDGE),
        origin: 'top' as const,
      }
}

/**
 * The lock glyph after a locked week's title, as a button: a tap opens a
 * small tip that says when the week unlocks and why, in one sentence (the
 * unlock line itself stays under the card). A tap anywhere else,
 * Escape on the web, Back on Android or the VoiceOver escape gesture closes
 * it. The tip floats over the screen in a transparent modal, so nothing
 * under it moves, and focus returns to the lock when it closes.
 */
export function LockTip({ why, testID }: { why: string; testID: string }) {
  const roles = useSystemRoles()
  const reduced = useReducedMotion()
  const screen = useWindowDimensions()
  const lockRef = useRef<ComponentRef<typeof Pressable>>(null)
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<Anchor | null>(null)
  const progress = useSharedValue(0)
  const style = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ scale: TIP_FROM_SCALE + (1 - TIP_FROM_SCALE) * progress.get() }],
  }))

  // In once the tip knows where the lock is. Under Reduce Motion it just shows.
  useEffect(() => {
    if (!open || !anchor) return
    if (reduced !== false) {
      progress.set(1)
      return
    }
    progress.set(0)
    progress.set(withTiming(1, { duration: TIP_IN_MS, easing: TIP_EASE }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, anchor])

  const show = () => {
    setAnchor(null)
    progress.set(0)
    setOpen(true)
    lockRef.current?.measureInWindow((x, y, width, height) => setAnchor({ x, y, width, height }))
  }

  const close = () => setOpen(false)

  // Back to the lock once the tip has closed, so VoiceOver and TalkBack don't
  // start over from the top. Sent after the modal is gone: while it is still
  // up, the views behind it are hidden from the screen reader and the event
  // is dropped. The web's focus trap returns focus by itself.
  const wasOpen = useRef(false)
  useEffect(() => {
    if (open) {
      wasOpen.current = true
      return
    }
    if (!wasOpen.current || Platform.OS === 'web') return
    wasOpen.current = false
    const timer = setTimeout(() => {
      const node = lockRef.current
      if (!node) return
      try {
        AccessibilityInfo.sendAccessibilityEvent(node, 'focus')
      } catch {
        // No assistive tech running.
      }
    }, REFOCUS_MS)
    return () => clearTimeout(timer)
  }, [open])

  const placement = anchor ? lockTipPlacement(anchor, screen) : null

  return (
    <>
      <Pressable
        ref={lockRef}
        testID={`${testID}-button`}
        onPress={show}
        accessibilityRole="button"
        accessibilityLabel="Why is this week locked?"
        accessibilityHint="Shows when it unlocks."
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        style={({ pressed }) => ({
          width: LOCK_HIT,
          height: LOCK_HIT,
          marginVertical: -OUTSET_Y,
          marginRight: -OUTSET_END,
          paddingLeft: LOCK_LEAD,
          alignItems: 'flex-start',
          justifyContent: 'center',
          opacity: pressed ? MUTED_OPACITY : 1,
          cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
        })}
      >
        <YStack aria-hidden pointerEvents="none">
          <Lock size={LOCK_GLYPH} color={roles.words} testID={testID} />
        </YStack>
      </Pressable>
      <Modal
        visible={open}
        transparent
        animationType="none"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={close}
      >
        <Animated.View
          testID={`${testID}-tip`}
          accessibilityLabel={why}
          onAccessibilityEscape={close}
          // Web: the modal's focus trap lands on the first focusable thing.
          // Make that the tip, so a screen reader reads it, not "Close".
          {...(Platform.OS === 'web' ? { tabIndex: 0 } : null)}
          style={[
            {
              position: 'absolute',
              zIndex: 1,
              borderRadius: RADIUS_ROLES.container,
              borderWidth: 1,
              borderColor: hexWithAlpha(roles.words, MUTED_OPACITY),
              backgroundColor: roles.instrumentBackground,
              transformOrigin: placement?.origin ?? 'top',
            },
            placement
              ? {
                  width: placement.width,
                  left: placement.left,
                  top: placement.top,
                  bottom: placement.bottom,
                  maxHeight: placement.maxHeight,
                }
              : { left: EDGE, right: EDGE, top: EDGE },
            style,
          ]}
        >
          <ScrollView contentContainerStyle={{ padding: 12 }} alwaysBounceVertical={false}>
            <XStack items="center" gap="$1">
              <YStack flex={1}>
                <Body>{why}</Body>
              </YStack>
              <BugAction screen="locked_week" control="dialog" onOpen={close} />
            </XStack>
          </ScrollView>
        </Animated.View>
        {/* Anywhere else closes it. */}
        <Pressable
          testID={`${testID}-tip-dismiss`}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close"
          onAccessibilityEscape={close}
          style={StyleSheet.absoluteFill}
        />
      </Modal>
    </>
  )
}
