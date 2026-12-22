import { RegisterSheet } from '../feedback/BugAction'
import React, {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import {
  Dimensions,
  Keyboard,
  Platform,
  TextInput,
  useWindowDimensions,
  type KeyboardMetrics,
  type ScrollViewInstance,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ScrollView, Sheet, Text, View, XStack, YStack, type ColorTokens } from 'tamagui'
import { useAndroidBackSheet } from '../../hooks/useAndroidBackSheet'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { suspendSessionReplay } from '../../lib/sessionReplay'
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
import { ReplayMask } from '../ReplayMask'
import { SystemThemeProvider } from './tokens'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

const DEFAULT_SNAP_POINTS = [55]
const DEFAULT_KEYBOARD_SNAP_POINTS = [85]
const GRAB_ALPHA = 0.4
/** Space between the scroll area and the Android keyboard. A short pane drops it. */
const KEYBOARD_GAP = 12
/** The header (about 105 at large text) plus a labelled note field (about 135). */
const MIN_KEYBOARD_SPACE = 240
/** Quiet time after the last keyboard or layout change before the edited line is checked. */
const REVEAL_DELAY_MS = 80
/** Space kept under the edited line, when there is room for it. */
const LINE_GAP = 12

/** A vertical span, in dp from the top of the focused field. */
export interface CaretLine {
  top: number
  bottom: number
}

/**
 * The line being edited in the focused field. A field taller than one line sets it,
 * so a sheet too short for the whole field can keep that line in view.
 */
export const SheetCaretContext = createContext<RefObject<CaretLine | null> | null>(null)

/** Stands in when an event has no payload: the keyboard is up, but covers nothing. */
const EMPTY_METRICS: KeyboardMetrics = { screenX: 0, screenY: 0, width: 0, height: 0 }

const near = (a: number, b: number) => Math.abs(a - b) <= 1

/**
 * How much of the pane's bottom the Android keyboard and navigation bar cover.
 *
 * React Native reports the keyboard's height without the bar, so the safe area adds
 * the bar back. Some hosts (seen in Expo Go 58) put the keyboard in the safe area too,
 * before or after keyboardDidShow. An inset at least as tall as the keyboard is then
 * either that, or a real bar under a short keyboard toolbar. The keyboard's top edge on
 * the screen tells them apart, with nothing remembered from before it opened.
 */
function keyboardOverlap(keyboard: KeyboardMetrics, inset: number, paneHeight: number) {
  const { height, screenY } = keyboard
  const sum = height + inset
  if (inset < height - 1) return sum
  const toScreenBottom = Dimensions.get('screen').height - screenY
  if (near(sum, toScreenBottom)) return sum
  const insetHasKeyboard =
    near(inset, toScreenBottom) ||
    // Android lifted the split off the navigation bar, so only the keyboard is left.
    near(inset, height) ||
    // Nothing covers the whole pane: the keyboard was counted twice.
    sum >= paneHeight
  return insetHasKeyboard ? inset : sum
}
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
  /** Keep form fields scrollable above a docked iOS keyboard, even in an already tall sheet. */
  adjustKeyboardInsets?: boolean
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
 * - With `revealFocusedInput`, a short Android pane gives the sheet its full height
 *   below the status bar and scrolls the header with the content while the
 *   keyboard is open.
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
  adjustKeyboardInsets = false,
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
  // Before paint, so no frame or touch on the sheet is ever recorded
  useIsomorphicLayoutEffect(() => {
    if (open) return suspendSessionReplay()
  }, [open])
  useAndroidBackSheet(open, () => onOpenChange(false))
  const reducedMotion = useReducedMotion()
  const titleType = useScaledType(TYPE_SCALE.section, MAX_FONT_SCALE.heading)
  const avoidKeyboard = revealFocusedInput && Platform.OS === 'android'
  // React Native only repeats keyboardDidShow when the height changes, so a sheet that
  // mounts with the keyboard already up has to ask for it.
  const [keyboard, setKeyboard] = useState<KeyboardMetrics | null>(() =>
    avoidKeyboard ? (Keyboard.metrics() ?? null) : null
  )
  const isKeyboardVisible = keyboard !== null
  const [viewportHeight, setViewportHeight] = useState(0)
  // On Android, React Native gets the app pane from WindowMetrics. Moving
  // the split-screen divider changes that height. Gboard can shrink the
  // portal inside it before or after keyboardDidShow, even between taps.
  const { height: paneHeight } = useWindowDimensions()
  const resizedBy = viewportHeight > 0 ? Math.max(0, paneHeight - viewportHeight) : 0
  const isCovered = avoidKeyboard && keyboard !== null && keyboard.height > 0
  const overlap = isCovered ? keyboardOverlap(keyboard, insets.bottom, paneHeight) : 0
  const keyboardInset = Math.max(0, overlap - resizedBy)
  // In a short pane the header and the keyboard can leave no room for the form.
  // Then the sheet runs from the status bar to the keyboard with no padding, and
  // its header scrolls. Decide from the pane, not the portal, which Android can
  // resize several times while the keyboard moves.
  const isTight =
    isCovered && (paneHeight * Math.max(...keyboardSnapPoints)) / 100 - overlap < MIN_KEYBOARD_SPACE
  const safeSnapPoint = 100 * (1 - insets.top / (viewportHeight || paneHeight))
  const keyboardMargin =
    keyboardInset > 0 && !isTight ? keyboardInset + KEYBOARD_GAP : keyboardInset
  const dialogRef = useRef<unknown>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (Platform.OS === 'web') return

    const showSub = Keyboard.addListener('keyboardDidShow', (event) => {
      setKeyboard(event?.endCoordinates ?? EMPTY_METRICS)
    })
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboard(null)
    })
    // It may have opened or closed between the first render and this subscription.
    if (avoidKeyboard) setKeyboard(Keyboard.metrics() ?? null)

    return () => {
      showSub.remove()
      hideSub.remove()
    }
  }, [avoidKeyboard])

  // Android scrolls to the focused field while the keyboard is still opening. The scroll
  // area then shrinks and a short pane's header moves into it, which can push the edited
  // line back under the keyboard. Check again once the layout is quiet.
  const scrollRef = useRef<ScrollViewInstance | null>(null)
  const scrollOffset = useRef(0)
  const scrollHeight = useRef(0)
  const caretLine = useRef<CaretLine | null>(null)
  const revealTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /**
   * Once the athlete scrolls, for example to Send, leave them there until they move to
   * another field or the keyboard reopens.
   */
  const hasDragged = useRef(false)

  const revealEditedLine = () => {
    const input = TextInput.State.currentlyFocusedInput()
    const content = scrollRef.current?.getInnerViewRef()
    if (!input || !content) return
    input.measureLayout(content, (_x, y, _width, height) => {
      const room = scrollHeight.current
      const line = height > room ? caretLine.current : null
      const gap = line ? Math.max(0, Math.min(LINE_GAP, room - (line.bottom - line.top))) : 0
      const top = y + (line?.top ?? 0)
      const bottom = y + (line?.bottom ?? height) + gap
      const offset = Math.max(0, Math.min(top, Math.max(scrollOffset.current, bottom - room)))
      if (offset !== scrollOffset.current) {
        scrollRef.current?.scrollTo({ y: offset, animated: false })
      }
    })
  }
  const cancelReveal = () => clearTimeout(revealTimer.current)
  const scheduleReveal = () => {
    cancelReveal()
    if (open && isCovered && !hasDragged.current)
      revealTimer.current = setTimeout(revealEditedLine, REVEAL_DELAY_MS)
  }
  useEffect(() => {
    hasDragged.current = false
  }, [open, isKeyboardVisible])
  useEffect(() => {
    // The scroll area mounts again, at the top, each time the sheet opens.
    if (!open) scrollOffset.current = 0
    scheduleReveal()
    return cancelReveal
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, keyboard, keyboardMargin, isTight, viewportHeight])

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

  const activeSnapPoints = isTight
    ? [safeSnapPoint]
    : isKeyboardVisible
      ? keyboardSnapPoints
      : snapPoints
  const sheetAnimationConfig = reducedMotion !== false ? ({ type: 'direct' } as const) : undefined

  const header = (
    <>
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
    </>
  )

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
        pt={isTight ? 0 : '$2'}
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
            // Native twin of the frame's data-ph-no-capture
            <ReplayMask style={{ flex: 1, width: '100%' }}>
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
                {isTight ? null : header}

                <ScrollView
                  {...(keyboardMargin > 0 ? { mb: keyboardMargin } : null)}
                  {...(avoidKeyboard
                    ? {
                        ref: scrollRef as never,
                        scrollEventThrottle: 16,
                        onScroll: (event) => {
                          scrollOffset.current = event.nativeEvent.contentOffset.y
                        },
                        onScrollBeginDrag: () => {
                          hasDragged.current = true
                          cancelReveal()
                        },
                        // Focus bubbles up from the fields. It doesn't fire again for a tap
                        // in the field that already has it.
                        onFocus: () => {
                          hasDragged.current = false
                        },
                        onLayout: (event) => {
                          scrollHeight.current = event.nativeEvent.layout.height
                          scheduleReveal()
                        },
                      }
                    : null)}
                  testID={testID ? `${testID}-scroll` : undefined}
                  automaticallyAdjustKeyboardInsets={Platform.OS === 'ios' && adjustKeyboardInsets}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  {isTight ? header : null}
                  <YStack
                    testID={testID ? `${testID}-content` : undefined}
                    pb={isTight ? 0 : keyboardInset ? 16 : insets.bottom + 16}
                    gap="$4"
                  >
                    <SheetCaretContext.Provider value={avoidKeyboard ? caretLine : null}>
                      {children}
                    </SheetCaretContext.Provider>
                  </YStack>
                </ScrollView>
              </YStack>
            </ReplayMask>
          ) : null}
        </SystemThemeProvider>
      </Sheet.Frame>
    </Sheet>
  )
}
