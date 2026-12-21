import { RegisterSheet } from '../feedback/BugAction'
import React, { useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Keyboard, Platform } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ScrollView, Sheet, Text, View, XStack, YStack, type ColorTokens } from 'tamagui'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { RADIUS_ROLES } from '../../lib/spaceScale'
import {
  MUTED_ALPHA,
  resolveSportSlug,
  sportTheme,
  type Scheme,
  type Sport,
} from '../../lib/sportTokens'
import { MAX_FONT_SCALE, TYPE_SCALE } from '../../lib/typeScale'
import { useScaledType } from './textScale'
import { SystemThemeProvider } from './tokens'

const DEFAULT_SNAP_POINTS = [55]
const DEFAULT_KEYBOARD_SNAP_POINTS = [85]
const GRAB_ALPHA = 0.4
const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]):not([aria-disabled="true"]), [role="button"]:not([aria-disabled="true"]), [role="radio"]:not([aria-disabled="true"])'

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) =>
      el.tabIndex >= 0 &&
      !el.hasAttribute('disabled') &&
      el.getAttribute('aria-disabled') !== 'true'
  )
}

function hexWithAlpha(hex: string, opacity: number): ColorTokens {
  const clean = hex.replace(/^#/, '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  const clamped = Math.max(0, Math.min(1, opacity))
  return `rgba(${r}, ${g}, ${b}, ${clamped})` as ColorTokens
}

export interface SystemSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sport: Sport | string
  scheme: Scheme
  /** Optional section-scale sheet heading (18/24 SemiBold in words). */
  title?: string
  /** Optional trailing header control (e.g. a text-only Close button). */
  headerAction?: ReactNode
  /** Snap points when the software keyboard is hidden. Default `[55]`. */
  snapPoints?: number[]
  /** Snap points while the software keyboard is visible on native. Default `[85]`. */
  keyboardSnapPoints?: number[]
  /** Keep the Android scroll viewport above the keyboard for feedback inputs. */
  revealFocusedInput?: boolean
  dismissOnSnapToBottom?: boolean
  testID?: string
  children: ReactNode
}

/**
 * Keyboard-aware bottom sheet following DESIGN.md and AGENTS.md:
 * - Ground: `instrumentBackground` with 16pt top corner radius (`RADIUS_ROLES.sheet`).
 * - Scrim: `instrumentBackground` (chalkboard) or `ink` (whiteboard) at 0.72 opacity.
 * - Grab handle: centered 36x4 pill in words at 0.4 opacity.
 * - Raises snap point on native while keyboard is visible; scrolls with
 *   `keyboardShouldPersistTaps="handled"` and `insets.bottom + 16` bottom padding.
 */
export function SystemSheet({
  open,
  onOpenChange,
  sport,
  scheme,
  title,
  headerAction,
  snapPoints = DEFAULT_SNAP_POINTS,
  keyboardSnapPoints = DEFAULT_KEYBOARD_SNAP_POINTS,
  revealFocusedInput = false,
  dismissOnSnapToBottom = true,
  testID,
  children,
}: SystemSheetProps) {
  const insets = useSafeAreaInsets()
  const registerSheet = useContext(RegisterSheet)
  useEffect(() => {
    if (open) return registerSheet?.()
  }, [open, registerSheet])
  const reducedMotion = useReducedMotion()
  const titleType = useScaledType(TYPE_SCALE.section, MAX_FONT_SCALE.heading)
  const avoidKeyboard = revealFocusedInput && Platform.OS === 'android'
  const [keyboardHeight, setKeyboardHeight] = useState<number | null>(null)
  const isKeyboardVisible = keyboardHeight !== null
  const [viewportHeight, setViewportHeight] = useState(0)
  const [restingViewport, setRestingViewport] = useState<{ height: number; bottom: number } | null>(
    null
  )
  // Android may lay out the resized portal before keyboardDidShow. Snapshot
  // the current pane on focus, or on a tap to reopen an already focused field.
  // Switching fields with the keyboard up must keep the original measurement.
  const rememberPane =
    avoidKeyboard && !isKeyboardVisible
      ? () => setRestingViewport({ height: viewportHeight, bottom: insets.bottom })
      : undefined
  useEffect(() => {
    if (!open) setRestingViewport(null)
    else if (avoidKeyboard && !isKeyboardVisible && viewportHeight > 0) {
      // Keep the initial layout as a fallback for focus without a tap.
      setRestingViewport(
        (previous) => previous ?? { height: viewportHeight, bottom: insets.bottom }
      )
    }
  }, [avoidKeyboard, open, isKeyboardVisible, viewportHeight, insets.bottom])

  // Android reports the IME height without the navigation bar. Compare the
  // portal's height before and after resize, independent of its screen origin.
  const resizedBy = Math.max(0, (restingViewport?.height ?? 0) - viewportHeight)
  const keyboardInset =
    avoidKeyboard && keyboardHeight !== null && keyboardHeight > 0
      ? Math.max(0, keyboardHeight + (restingViewport?.bottom ?? insets.bottom) - resizedBy)
      : 0
  const dialogRef = useRef<unknown>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (Platform.OS === 'web') return

    const showSub = Keyboard.addListener('keyboardDidShow', (event) => {
      setKeyboardHeight(event?.endCoordinates?.height ?? 0)
    })
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardHeight(null)
    })

    return () => {
      showSub.remove()
      hideSub.remove()
    }
  }, [])

  // Web modal dialog focus management: move focus inside on open, contain Tab,
  // dismiss on Escape, and restore focus to the opener on close.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return

    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        const opener = openerRef.current
        openerRef.current = null
        if (opener && typeof opener.focus === 'function' && document.contains(opener)) {
          opener.focus()
        }
      }
      return
    }

    wasOpenRef.current = true
    const getDialogEl = (): HTMLElement | null => {
      const node = dialogRef.current
      return node instanceof HTMLElement ? node : null
    }

    const activeBefore =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    const initialDialog = getDialogEl()
    if (activeBefore && (!initialDialog || !initialDialog.contains(activeBefore))) {
      openerRef.current = activeBefore
    }

    const focusInside = () => {
      const dialogEl = getDialogEl()
      if (!dialogEl) return
      if (dialogEl.contains(document.activeElement)) return
      const focusables = getFocusableElements(dialogEl)
      ;(focusables[0] ?? dialogEl).focus()
    }

    focusInside()
    const rafId =
      typeof requestAnimationFrame === 'function' ? requestAnimationFrame(focusInside) : null

    const handleKeyDown = (event: KeyboardEvent) => {
      const dialogEl = getDialogEl()
      if (!dialogEl) return

      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onOpenChange(false)
        return
      }

      if (event.key !== 'Tab') return

      const focusables = getFocusableElements(dialogEl)
      if (focusables.length === 0) {
        event.preventDefault()
        dialogEl.focus()
        return
      }

      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
      const first = focusables[0]
      const last = focusables[focusables.length - 1]

      if (!active || !dialogEl.contains(active)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
        return
      }

      if (event.shiftKey && (active === first || active === dialogEl)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId)
      }
      document.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [open, onOpenChange])

  const theme = sportTheme(resolveSportSlug(sport), scheme)
  const wordsHex = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
  const scrimBase = scheme === 'chalkboard' ? theme.instrumentBackground.hex : theme.ink.hex

  const groundColor = theme.instrumentBackground.hex as ColorTokens
  const wordsColor = wordsHex as ColorTokens
  const mutedColor = hexWithAlpha(wordsHex, MUTED_ALPHA)
  const scrimColor = hexWithAlpha(scrimBase, MUTED_ALPHA)
  const grabColor = hexWithAlpha(wordsHex, GRAB_ALPHA)

  const activeSnapPoints = isKeyboardVisible ? keyboardSnapPoints : snapPoints
  const sheetAnimationConfig = reducedMotion !== false ? ({ type: 'direct' } as const) : undefined

  return (
    <Sheet
      modal
      open={open}
      onOpenChange={onOpenChange}
      snapPoints={activeSnapPoints}
      dismissOnSnapToBottom={dismissOnSnapToBottom}
      animationConfig={sheetAnimationConfig}
    >
      <Sheet.Overlay
        testID={testID ? `${testID}-overlay` : undefined}
        bg={scrimColor}
        onLayout={
          avoidKeyboard ? (event) => setViewportHeight(event.nativeEvent.layout.height) : undefined
        }
      />
      <Sheet.Frame
        {...(Platform.OS === 'web' ? { 'data-ph-no-capture': 'true' } : {})}
        testID={testID ? `${testID}-frame` : undefined}
        bg={groundColor}
        rounded={RADIUS_ROLES.sheet}
        borderTopLeftRadius={RADIUS_ROLES.sheet}
        borderTopRightRadius={RADIUS_ROLES.sheet}
        borderBottomLeftRadius={0}
        borderBottomRightRadius={0}
        borderTopWidth={1}
        borderColor={mutedColor}
        maxW={402}
        self="center"
        width="100%"
        px="$4"
        pt="$2"
      >
        {/*
          A modal sheet renders through Tamagui's portal. On native (Fabric) that
          is a portal host at the app root, outside the screen's
          SystemThemeProvider, so the children would read the default
          chalkboard roles. Re-provide the sheet's own theme here so its
          content follows the same scheme as its frame.
        */}
        <SystemThemeProvider sport={sport} scheme={scheme}>
          {open ? (
            <YStack
              ref={dialogRef as never}
              testID={testID ? `${testID}-dialog` : undefined}
              role="dialog"
              aria-modal
              aria-label={title ?? 'Sheet'}
              accessibilityViewIsModal
              tabIndex={Platform.OS === 'web' ? -1 : undefined}
              flex={1}
              width="100%"
            >
              <View
                testID={testID ? `${testID}-handle` : undefined}
                self="center"
                width={36}
                height={4}
                rounded={2}
                bg={grabColor}
                mt="$1"
                mb="$3"
                accessible={false}
                importantForAccessibility="no"
                aria-hidden
              />

              {title || headerAction ? (
                <XStack items="center" justify="space-between" gap="$3" pb="$3">
                  {title ? (
                    <Text
                      testID={testID ? `${testID}-title` : undefined}
                      accessibilityRole="header"
                      fontFamily="$body"
                      fontWeight="600"
                      fontSize={titleType.fontSize}
                      lineHeight={titleType.lineHeight}
                      maxFontSizeMultiplier={MAX_FONT_SCALE.heading}
                      color={wordsColor}
                      flex={1}
                      shrink={1}
                    >
                      {title}
                    </Text>
                  ) : (
                    <View flex={1} />
                  )}
                  {headerAction ?? null}
                </XStack>
              ) : null}

              <ScrollView
                {...(keyboardInset > 0 ? { mb: keyboardInset + 12 } : null)}
                testID={testID ? `${testID}-scroll` : undefined}
                onFocus={rememberPane}
                onTouchStart={rememberPane}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <YStack
                  testID={testID ? `${testID}-content` : undefined}
                  pb={keyboardInset ? 16 : insets.bottom + 16}
                  gap="$4"
                >
                  {children}
                </YStack>
              </ScrollView>
            </YStack>
          ) : null}
        </SystemThemeProvider>
      </Sheet.Frame>
    </Sheet>
  )
}
