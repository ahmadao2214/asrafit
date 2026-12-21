import { RegisterSheet } from '../feedback/BugAction'
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  Keyboard,
  Platform,
  TextInput,
  type KeyboardEvent as RNKeyboardEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ScrollView, Sheet, Text, View, XStack, YStack, type ColorTokens } from 'tamagui'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { keyboardOverlap, revealScrollOffset } from '../../lib/keyboardReveal'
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
// Long enough for the keyboard snap point to settle before measuring.
const REVEAL_DELAY_MS = 250

type Measurable = {
  measureInWindow?: (cb: (x: number, y: number, width: number, height: number) => void) => void
}
type Scrollable = { scrollTo?: (options: { y: number; animated?: boolean }) => void }

function measure(node: unknown): Promise<{ top: number; bottom: number } | null> {
  const target = node as Measurable | null
  if (!target || typeof target.measureInWindow !== 'function') return Promise.resolve(null)
  return new Promise((resolve) => {
    target.measureInWindow!((_x, y, _w, h) =>
      resolve(Number.isFinite(y) && Number.isFinite(h) ? { top: y, bottom: y + h } : null)
    )
  })
}

/**
 * Inside a sheet that reveals focused fields (Android only), call this when a
 * field takes focus so it scrolls above the keyboard when the keyboard is
 * already open. Null everywhere else.
 */
export const SheetFieldFocusContext = createContext<(() => void) | null>(null)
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
  dismissOnSnapToBottom?: boolean
  /**
   * Android only: scroll the focused field above the software keyboard when it
   * opens or focus moves, and pad the content by the part of the sheet the
   * keyboard covers so the last control still scrolls into view. iOS and web
   * ignore it.
   */
  revealFocusedInput?: boolean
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
  dismissOnSnapToBottom = true,
  revealFocusedInput = false,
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
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false)
  const dialogRef = useRef<unknown>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const wasOpenRef = useRef(false)
  const reveals = revealFocusedInput && Platform.OS === 'android'
  const scrollRef = useRef<unknown>(null)
  const scrollOffsetRef = useRef(0)
  const keyboardTopRef = useRef<number | null>(null)
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [keyboardInset, setKeyboardInset] = useState(0)

  // Measure after the snap point settles: pad by what the keyboard covers
  // (zero when the window already resized), then bring the focused field into
  // the visible part. A field already in view is left where the athlete put it.
  const revealFocused = useCallback(() => {
    if (!reveals) return
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current)
    revealTimerRef.current = setTimeout(async () => {
      revealTimerRef.current = null
      const keyboardTop = keyboardTopRef.current
      if (keyboardTop === null) return
      const focused = TextInput.State.currentlyFocusedInput?.()
      const dialog = await measure(dialogRef.current)
      if (dialog) setKeyboardInset(keyboardOverlap(dialog.bottom, keyboardTop))
      const [field, view] = await Promise.all([measure(focused), measure(scrollRef.current)])
      if (!field || !view || keyboardTopRef.current === null) return
      const next = revealScrollOffset({
        fieldTop: field.top,
        fieldBottom: field.bottom,
        viewTop: view.top,
        viewBottom: view.bottom,
        keyboardTop: keyboardTopRef.current,
        offset: scrollOffsetRef.current,
      })
      if (next !== null) (scrollRef.current as Scrollable | null)?.scrollTo?.({ y: next, animated: true })
    }, REVEAL_DELAY_MS)
  }, [reveals])

  useEffect(
    () => () => {
      if (revealTimerRef.current) clearTimeout(revealTimerRef.current)
    },
    []
  )

  useEffect(() => {
    if (Platform.OS === 'web') return

    const showSub = Keyboard.addListener('keyboardDidShow', (event?: RNKeyboardEvent) => {
      setIsKeyboardVisible(true)
      if (!reveals) return
      const top = event?.endCoordinates?.screenY
      keyboardTopRef.current = typeof top === 'number' && Number.isFinite(top) ? top : null
      revealFocused()
    })
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setIsKeyboardVisible(false)
      if (!reveals) return
      keyboardTopRef.current = null
      setKeyboardInset(0)
    })

    return () => {
      showSub.remove()
      hideSub.remove()
    }
  }, [reveals, revealFocused])

  useEffect(() => {
    if (open) return
    keyboardTopRef.current = null
    scrollOffsetRef.current = 0
    setKeyboardInset(0)
  }, [open])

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
      <Sheet.Overlay testID={testID ? `${testID}-overlay` : undefined} bg={scrimColor} />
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
                ref={scrollRef as never}
                testID={testID ? `${testID}-scroll` : undefined}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                {...(reveals
                  ? {
                      scrollEventThrottle: 16,
                      onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
                        scrollOffsetRef.current = event.nativeEvent.contentOffset.y
                      },
                    }
                  : null)}
              >
                <YStack
                  testID={testID ? `${testID}-content` : undefined}
                  pb={insets.bottom + 16 + keyboardInset}
                  gap="$4"
                >
                  <SheetFieldFocusContext.Provider value={reveals ? revealFocused : null}>
                    {children}
                  </SheetFieldFocusContext.Provider>
                </YStack>
              </ScrollView>
            </YStack>
          ) : null}
        </SystemThemeProvider>
      </Sheet.Frame>
    </Sheet>
  )
}
