import { RegisterSheet } from '../feedback/opener'
import React, {
  createContext,
  useCallback,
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
  View as NativeView,
  useWindowDimensions,
  type KeyboardMetrics,
  type ScrollViewInstance,
  type ViewInstance,
} from 'react-native'
import { useWindowInsets } from '../../hooks/useWindowInsets'
import {
  Configuration,
  ScrollView,
  Sheet,
  Text,
  View,
  XStack,
  YStack,
  useConfiguration,
  type ColorTokens,
} from 'tamagui'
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
import { Display } from './Typography'
import { wrappedTab } from './focusTrap'
import { reportingDriver } from './sheetDragDriver'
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
/** The tallest Android navigation bar. */
const MAX_NAVIGATION_BAR = 48
/** Wider than any phone held upright, so a sheet fills it. In a wider window it is centred. */
export const MAX_SHEET_WIDTH = 480
/** The frame's top padding and border, above the header. */
const FRAME_TOP = 9

/** A vertical span, in dp from the top of the focused field. */
export interface LineSpan {
  top: number
  bottom: number
}

export interface CaretLine extends LineSpan {
  /**
   * The line across a nearby wrap. The field can wrap a little earlier or later than the
   * copy the lines were measured in, and then draws the caret on this one.
   */
  neighbour?: LineSpan
}

/**
 * How a field taller than one line tells the sheet which line is being edited, so a sheet
 * too short for the whole field can keep that line in view.
 */
export interface SheetCaret {
  /** `measuring` until the lines of the current draft are known. `null` without such a field. */
  report: (line: CaretLine | 'measuring' | null) => void
}

export const SheetCaretContext = createContext<SheetCaret | null>(null)

/** Stands in when an event has no payload: the keyboard is up, but covers nothing. */
const EMPTY_METRICS: KeyboardMetrics = {
  screenX: 0,
  screenY: 0,
  width: 0,
  height: 0,
}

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
  // A hardware keyboard's toolbar can be as tall as the bar, and `screenY` can be from before
  // the bar showed. No full keyboard is this short, and counting a bar too many only adds
  // space, while one too few cuts Send off.
  if (
    near(inset, height) &&
    near(height, toScreenBottom) &&
    inset <= MAX_NAVIGATION_BAR + 1 &&
    sum < paneHeight
  )
    return sum
  const insetHasKeyboard =
    near(inset, toScreenBottom) ||
    // Android lifted the split off the navigation bar, so only the keyboard is left.
    near(inset, height) ||
    // Nothing covers the whole pane: the keyboard was counted twice.
    sum >= paneHeight
  return insetHasKeyboard ? inset : sum
}

/** An open keyboard and, once it has changed height, what it and the safe area were before. */
interface OpenKeyboard {
  metrics: KeyboardMetrics
  before?: { metrics: KeyboardMetrics; inset: number }
}

/** The keyboard's new height, with the old one kept while the safe area still holds it. */
function nextKeyboard(
  open: OpenKeyboard | null,
  metrics: KeyboardMetrics,
  inset: number
): OpenKeyboard {
  if (!open || open.metrics.height === 0) return { metrics }
  if (near(open.metrics.height, metrics.height)) return { ...open, metrics }
  const { before } = open
  // It changed height again before the safe area followed the first change.
  if (before && near(before.inset, inset)) return { metrics, before }
  return { metrics, before: { metrics: open.metrics, inset } }
}

/**
 * Where the safe area holds the keyboard, a new height arrives before the safe area lets go
 * of the old one (about 85 ms in Expo Go 58), and adding the two can cover the whole form.
 * The old pair gives the navigation bar, so the new height needs only that bar added.
 */
function openKeyboardOverlap({ metrics, before }: OpenKeyboard, inset: number, paneHeight: number) {
  const overlap = keyboardOverlap(metrics, inset, paneHeight)
  if (!before) return overlap
  const held = near(keyboardOverlap(before.metrics, before.inset, paneHeight), before.inset)
  const bar = Math.max(0, before.inset - before.metrics.height)
  if (!held || bar > MAX_NAVIGATION_BAR + 1) return overlap
  const resized = metrics.height + bar
  if (near(inset, resized)) return resized
  if (!near(inset, before.inset)) return overlap
  // The safe area moved first: it already ends at the keyboard's new top edge.
  const isSettled =
    !near(metrics.screenY, before.metrics.screenY) &&
    near(inset, Dimensions.get('screen').height - metrics.screenY)
  return isSettled ? overlap : resized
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

/** Web: script can move focus to the title, Tab skips it, and it draws no ring. */
const FOCUSABLE_TITLE =
  Platform.OS === 'web' ? { tabIndex: -1 as const, outlineStyle: 'none' as never } : null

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
  /** `display` sets the title like a First Run question (28/34). Default `section`. */
  titleRole?: 'section' | 'display'
  /** The title itself, for moving focus to it when the sheet's content changes. */
  titleRef?: RefObject<ViewInstance | null>
  /** A control before the title, such as a way back to the sheet's last page. */
  headerLead?: ReactNode
  /** Optional trailing header control (e.g. a text-only Close button). */
  headerAction?: ReactNode
  /** Snap points when the software keyboard is hidden. Default `[55]`. */
  snapPoints?: number[]
  /**
   * Makes the sheet as tall as what it holds, up to this percent of the screen, whenever the
   * native keyboard is hidden. `snapPoints` is then only the guess for its first frame.
   */
  fitContentUpTo?: number
  /** Android's Back, when it should do something other than close the sheet. */
  onBack?: () => void
  /** Snap points while the software keyboard is visible on native. Default `[85]`. */
  keyboardSnapPoints?: number[]
  /** Keep the line being typed, and the end of the form, above the native keyboard. */
  revealFocusedInput?: boolean
  /**
   * With `revealFocusedInput`: also keep this view, usually the button under the fields,
   * above the keyboard. The field wins when there isn't room for both.
   */
  revealThroughRef?: RefObject<ViewInstance | null>
  dismissOnSnapToBottom?: boolean
  /** Stays over the scroll, such as a search field. Scrolling then puts the keyboard away. */
  pinned?: ReactNode
  /** A new page of content starts at its top. */
  page?: string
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
 * - With `revealFocusedInput`, iOS insets the scroll area by the keyboard and scrolls to
 *   the caret itself; `revealThroughRef` adds the button under the field. A short Android
 *   pane gives the sheet its full height below the status bar and scrolls the header with
 *   the content while the keyboard is open.
 */
export function SystemSheet({
  open,
  onOpenChange,
  sport,
  scheme,
  title,
  titleRole = 'section',
  titleRef,
  headerLead,
  headerAction,
  snapPoints = DEFAULT_SNAP_POINTS,
  fitContentUpTo,
  onBack,
  keyboardSnapPoints = DEFAULT_KEYBOARD_SNAP_POINTS,
  revealFocusedInput = false,
  revealThroughRef,
  dismissOnSnapToBottom = true,
  pinned,
  page = '',
  testID,
  children,
}: SystemSheetProps) {
  const insets = useWindowInsets()
  const { animationDriver } = useConfiguration()
  const registerSheet = useContext(RegisterSheet)
  useEffect(() => {
    if (open) return registerSheet?.()
  }, [open, registerSheet])
  // Before paint, so no frame or touch on the sheet is ever recorded
  useIsomorphicLayoutEffect(() => {
    if (open) return suspendSessionReplay()
  }, [open])
  useAndroidBackSheet(open, onBack ?? (() => onOpenChange(false)))
  // Stable, because Tamagui draws its overlay again for each new onPress
  const askToClose = useRef(onOpenChange)
  useIsomorphicLayoutEffect(() => {
    askToClose.current = onOpenChange
  })
  const pressOutside = useCallback(() => askToClose.current(false), [])
  const reducedMotion = useReducedMotion()
  const titleType = useScaledType(TYPE_SCALE.section, MAX_FONT_SCALE.heading)
  const avoidKeyboard = revealFocusedInput && Platform.OS === 'android'
  // React Native only repeats keyboardDidShow when the height changes, so a sheet that
  // mounts with the keyboard already up has to ask for it.
  const [openKeyboard, setOpenKeyboard] = useState<OpenKeyboard | null>(() => {
    const metrics = avoidKeyboard ? Keyboard.metrics() : undefined
    return metrics ? { metrics } : null
  })
  const keyboard = openKeyboard?.metrics ?? null
  const insetRef = useRef(insets.bottom)
  useLayoutEffect(() => {
    insetRef.current = insets.bottom
  }, [insets.bottom])
  const isKeyboardVisible = keyboard !== null
  const [viewportHeight, setViewportHeight] = useState(0)
  // On Android, React Native gets the app pane from WindowMetrics. Moving
  // the split-screen divider changes that height. Gboard can shrink the
  // portal inside it before or after keyboardDidShow, even between taps.
  const { height: paneHeight } = useWindowDimensions()
  const resizedBy = viewportHeight > 0 ? Math.max(0, paneHeight - viewportHeight) : 0
  const isCovered = avoidKeyboard && openKeyboard !== null && openKeyboard.metrics.height > 0
  const overlap = isCovered ? openKeyboardOverlap(openKeyboard, insets.bottom, paneHeight) : 0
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
  const fits = fitContentUpTo !== undefined
  const [headerHeight, setHeaderHeight] = useState(0)
  const [contentHeight, setContentHeight] = useState(0)
  const dialogRef = useRef<unknown>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (Platform.OS === 'web') return

    const showSub = Keyboard.addListener('keyboardDidShow', (event) => {
      const metrics = event?.endCoordinates ?? EMPTY_METRICS
      const inset = insetRef.current
      setOpenKeyboard((open) => nextKeyboard(open, metrics, inset))
    })
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setOpenKeyboard(null)
    })
    // It may have opened or closed between the first render and this subscription.
    if (avoidKeyboard) {
      const metrics = Keyboard.metrics()
      setOpenKeyboard(metrics ? { metrics } : null)
    }

    return () => {
      showSub.remove()
      hideSub.remove()
    }
  }, [avoidKeyboard])

  // A sheet as short as its form is under the iPhone's keyboard before the keyboard is fully up,
  // so it starts to rise as soon as the keyboard is announced.
  const [keyboardComing, setKeyboardComing] = useState(false)
  useEffect(() => {
    if (!fits || Platform.OS !== 'ios') return
    const showSub = Keyboard.addListener('keyboardWillShow', () => setKeyboardComing(true))
    const hideSub = Keyboard.addListener('keyboardWillHide', () => setKeyboardComing(false))
    return () => {
      setKeyboardComing(false)
      showSub.remove()
      hideSub.remove()
    }
  }, [fits])

  // Android scrolls to the focused field while the keyboard is still opening. The scroll
  // area then shrinks and a short pane's header moves into it, which can push the edited
  // line back under the keyboard. Check again once the layout is quiet.
  const scrollRef = useRef<ScrollViewInstance | null>(null)
  const scrollOffset = useRef(0)
  const scrollHeight = useRef(0)
  const caretLine = useRef<CaretLine | 'measuring' | null>(null)
  /** The check ran before the lines were measured, so it runs again when they are. */
  const awaitsLines = useRef(false)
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
      const caret = caretLine.current
      let span: LineSpan = { top: 0, bottom: height }
      if (height > room && caret === 'measuring') {
        awaitsLines.current = true
        return
      }
      if (height > room && caret !== null && caret !== 'measuring') {
        const top = Math.min(caret.top, caret.neighbour?.top ?? caret.top)
        const bottom = Math.max(caret.bottom, caret.neighbour?.bottom ?? caret.bottom)
        const { top: lineTop, bottom: lineBottom } = bottom - top <= room ? { top, bottom } : caret
        const gap = Math.max(0, Math.min(LINE_GAP, room - (lineBottom - lineTop)))
        span = { top: lineTop, bottom: lineBottom + gap }
      }
      const reveal = (bottom: number) => {
        const offset = Math.max(
          0,
          Math.min(y + span.top, Math.max(scrollOffset.current, bottom - room))
        )
        if (offset !== scrollOffset.current) {
          scrollRef.current?.scrollTo({ y: offset, animated: false })
        }
      }
      const revealField = () => reveal(y + span.bottom)
      const through = revealThroughRef?.current
      if (!through) {
        revealField()
        return
      }
      through.measureLayout(
        content,
        (_left, top, _w, throughHeight) => {
          const bottom = top + throughHeight
          if (bottom - (y + span.top) <= room) reveal(bottom)
          else revealField()
        },
        revealField
      )
    })
  }
  const cancelReveal = () => {
    clearTimeout(revealTimer.current)
    awaitsLines.current = false
  }
  const scheduleReveal = () => {
    cancelReveal()
    if (open && isCovered && !hasDragged.current)
      revealTimer.current = setTimeout(revealEditedLine, REVEAL_DELAY_MS)
  }
  const [caretContext] = useState<SheetCaret>(() => ({
    report: (line) => {
      caretLine.current = line
      if (!awaitsLines.current || line === 'measuring') return
      awaitsLines.current = false
      if (line) revealEditedLine()
    },
  }))
  useEffect(() => {
    hasDragged.current = false
  }, [open, isKeyboardVisible])
  // The scroll area mounts again, at the top, when the sheet opens or its content switches
  // between a form and plain text (see the ScrollView's key).
  useLayoutEffect(() => {
    scrollOffset.current = 0
  }, [open, revealFocusedInput])
  useEffect(() => {
    scheduleReveal()
    return cancelReveal
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, openKeyboard, keyboardMargin, isTight, viewportHeight])

  // iOS scrolls only to the field being typed in, which leaves the button under it behind
  // the keyboard (#457).
  const revealsThrough =
    revealFocusedInput && revealThroughRef !== undefined && Platform.OS === 'ios'
  const revealThrough = (keyboardHeight: number) => {
    const input = TextInput.State.currentlyFocusedInput()
    const content = scrollRef.current?.getInnerViewRef()
    const through = revealThroughRef?.current
    if (!open || !keyboardHeight || !input || !content || !through || hasDragged.current) return
    // The scroll area ends at the bottom of the screen, so the keyboard covers its full height.
    const room = scrollHeight.current - keyboardHeight
    input.measureLayout(content, (_x, fieldTop) => {
      through.measureLayout(content, (_left, top, _width, height) => {
        const offset = top + height + LINE_GAP - room
        if (offset > Math.max(0, scrollOffset.current) && offset <= fieldTop) {
          scrollRef.current?.scrollTo({ y: offset, animated: reducedMotion === false })
        }
      })
    })
  }
  // iOS announces the keyboard just before the field reports focus. Scrolling on focus, with
  // the height it announced, moves the button along with the keyboard.
  const announcedHeight = useRef(0)
  useEffect(() => {
    if (!revealsThrough) return
    const showSub = Keyboard.addListener('keyboardWillShow', (event) => {
      announcedHeight.current = event.endCoordinates.height
    })
    const hideSub = Keyboard.addListener('keyboardWillHide', () => {
      announcedHeight.current = 0
    })
    return () => {
      announcedHeight.current = 0
      showSub.remove()
      hideSub.remove()
    }
  }, [revealsThrough])
  // Check again once the keyboard is up.
  useEffect(() => {
    if (revealsThrough) revealThrough(openKeyboard?.metrics.height ?? 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealsThrough, open, openKeyboard])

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

    const justOpened = !wasOpenRef.current
    wasOpenRef.current = true
    const getDialogEl = (): HTMLElement | null => {
      const node = dialogRef.current
      return node instanceof HTMLElement ? node : null
    }

    const activeBefore =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    const initialDialog = getDialogEl()
    if (justOpened && activeBefore && (!initialDialog || !initialDialog.contains(activeBefore))) {
      openerRef.current = activeBefore
    }

    const focusInside = () => {
      const dialogEl = getDialogEl()
      if (!dialogEl) return
      if (dialogEl.contains(document.activeElement)) return
      const focusables = getFocusableElements(dialogEl)
      ;(focusables[0] ?? dialogEl).focus()
    }

    // Most callers pass a new onOpenChange each render, so this runs on every redraw too. Halfway
    // through a tap the browser has taken focus from one control and not yet given it to the next.
    // Taking it then would leave a tapped field without it, and lose what is typed. A frame later
    // the tap is over, and focus is only outside if the control that had it is gone.
    if (justOpened) focusInside()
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

      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
      const target = wrappedTab(dialogEl, getFocusableElements(dialogEl), active, event.shiftKey)
      if (!target) return
      event.preventDefault()
      target.focus()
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

  const askedSnapPoints = isTight
    ? [safeSnapPoint]
    : isKeyboardVisible || keyboardComing
      ? keyboardSnapPoints
      : snapPoints
  // The overlay, not the window: on web the window's height drops with the keyboard, and the
  // sheet is laid out in the page.
  const room = viewportHeight || paneHeight
  const points = (percent: number) => Math.round((room * percent) / 100)
  const isMeasured = headerHeight > 0 && contentHeight > 0
  const activeSnapPoints = !fits
    ? askedSnapPoints
    : isMeasured && askedSnapPoints === snapPoints
      ? [Math.min(points(fitContentUpTo), Math.ceil(FRAME_TOP + headerHeight + contentHeight))]
      : askedSnapPoints.map(points)
  const sheetAnimationConfig = reducedMotion !== false ? ({ type: 'direct' } as const) : undefined

  const headerContent = (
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
          {headerLead ?? null}
          {title && titleRole === 'display' ? (
            <Display
              ref={titleRef as never}
              testID={testID ? `${testID}-title` : undefined}
              flex={1}
              shrink={1}
              {...FOCUSABLE_TITLE}
            >
              {title}
            </Display>
          ) : title ? (
            <Text
              ref={titleRef as never}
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
              {...FOCUSABLE_TITLE}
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
  const header = fits ? (
    <NativeView onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}>
      {headerContent}
    </NativeView>
  ) : (
    headerContent
  )

  const sheet = (
    <Sheet
      modal
      open={open}
      onOpenChange={onOpenChange}
      // Tamagui's own way hides the sheet before it asks, so one that stays open, to go back a
      // page or to finish saving, was gone with `open` still true
      dismissOnOverlayPress={false}
      snapPoints={activeSnapPoints}
      // From a percentage, Tamagui works the screen's height out of the sheet's last measured
      // one. A sheet whose height changes would go below the screen until it is measured again,
      // and on web nothing off the screen is measured.
      snapPointsMode={fits ? 'constant' : 'percent'}
      dismissOnSnapToBottom={dismissOnSnapToBottom}
      animationConfig={sheetAnimationConfig}
    >
      <Sheet.Overlay
        testID={testID ? `${testID}-overlay` : undefined}
        bg={scrimColor}
        onPress={pressOutside}
        onLayout={
          avoidKeyboard || fits
            ? (event) => setViewportHeight(event.nativeEvent.layout.height)
            : undefined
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
        disableHideBottomOverflow
        maxW={MAX_SHEET_WIDTH}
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
                {pinned ?? null}

                <ScrollView
                  key={`${revealFocusedInput ? 'form' : 'text'}${page}`}
                  {...(pinned ? { keyboardDismissMode: 'on-drag' as const } : null)}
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
                          if (revealThroughRef) scheduleReveal()
                        },
                        onLayout: (event) => {
                          scrollHeight.current = event.nativeEvent.layout.height
                          scheduleReveal()
                        },
                        // An error under the field pushes the button down.
                        onContentSizeChange: revealThroughRef ? scheduleReveal : undefined,
                      }
                    : null)}
                  {...(revealsThrough
                    ? {
                        ref: scrollRef as never,
                        scrollEventThrottle: 16,
                        onScroll: (event) => {
                          scrollOffset.current = event.nativeEvent.contentOffset.y
                        },
                        onScrollBeginDrag: () => {
                          hasDragged.current = true
                        },
                        onFocus: () => {
                          hasDragged.current = false
                          revealThrough(announcedHeight.current)
                        },
                        onLayout: (event) => {
                          scrollHeight.current = event.nativeEvent.layout.height
                          revealThrough(keyboard?.height ?? 0)
                        },
                        // An error under the field pushes the button down.
                        onContentSizeChange: () => revealThrough(keyboard?.height ?? 0),
                      }
                    : null)}
                  testID={testID ? `${testID}-scroll` : undefined}
                  automaticallyAdjustKeyboardInsets={revealFocusedInput && Platform.OS === 'ios'}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  {isTight ? header : null}
                  {/*
                    React Native's own view: on web it reports a new height at once, and
                    Tamagui's looks for one four times a second.
                  */}
                  <NativeView
                    onLayout={
                      fits
                        ? (event) => setContentHeight(event.nativeEvent.layout.height)
                        : undefined
                    }
                  >
                    <YStack
                      testID={testID ? `${testID}-content` : undefined}
                      pb={isTight ? 0 : keyboardInset ? 16 : insets.bottom + 16}
                      gap="$4"
                    >
                      <SheetCaretContext.Provider value={avoidKeyboard ? caretContext : null}>
                        {children}
                      </SheetCaretContext.Provider>
                    </YStack>
                  </NativeView>
                </ScrollView>
              </YStack>
            </ReplayMask>
          ) : null}
        </SystemThemeProvider>
      </Sheet.Frame>
      {/*
        The ground below the sheet, seen when a drag or spring lifts it past its snap point.
        Tamagui's own copies the frame, but `self` can't centre it there, so on a wide window
        it showed at the left (#464).
      */}
      <XStack
        testID={testID ? `${testID}-ground` : undefined}
        position="absolute"
        t="100%"
        l={0}
        r={0}
        height="100%"
        justify="center"
        pointerEvents="none"
      >
        <View width="100%" maxW={MAX_SHEET_WIDTH} height="100%" bg={groundColor} />
      </XStack>
    </Sheet>
  )

  // Only the web driver loses the drag. See `reportingDriver`.
  return Platform.OS === 'web' && animationDriver ? (
    <Configuration animationDriver={reportingDriver(animationDriver)}>{sheet}</Configuration>
  ) : (
    sheet
  )
}
