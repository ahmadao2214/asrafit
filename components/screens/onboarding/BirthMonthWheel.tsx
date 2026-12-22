import React from 'react'
import {
  Platform,
  Pressable,
  ScrollView,
  View,
  type GestureResponderEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native'
import { YStack } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { TYPE_SCALE } from '../../../lib/typeScale'
import {
  Body,
  DIVIDER_OPACITY,
  MAX_FONT_SCALE,
  MUTED_OPACITY,
  hexWithAlpha,
  useFontScale,
  useSystemRoles,
} from '../../system'

export const BIRTH_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

/** The oldest birth year on the wheel, counted back from this one. */
export const BIRTH_YEAR_SPAN = 120

/** This year first, then back a year at a time. */
export function birthYears(now: Date = new Date()): string[] {
  return Array.from({ length: BIRTH_YEAR_SPAN + 1 }, (_, i) => String(now.getFullYear() - i))
}

/**
 * The year wheel opens beside this year, far enough back that most athletes
 * have a short turn either way. It is a place to start, not a suggestion:
 * nothing is picked, and the years run on past it in both directions.
 */
export const BIRTH_YEAR_START = '2005'

/** Rows above and below the slot. Two on a roomy screen, one when space is short. */
export function wheelRowsAround(compact: boolean): number {
  return compact ? 1 : 2
}

/**
 * One row's height: the body line at the text size the app allows, plus room
 * to tap. Never under 44pt.
 */
export function wheelRowHeight(fontScale: number): number {
  const scale = Math.min(Math.max(fontScale, 1), MAX_FONT_SCALE.running)
  return Math.max(44, Math.ceil(TYPE_SCALE.body.lineHeight * scale + 20))
}

/** The wheel row a scroll offset rests on, the first row being 0. */
export function wheelIndexAt(offset: number, rowHeight: number, count = 12): number {
  if (!(rowHeight > 0)) return 0
  return Math.max(0, Math.min(count, Math.round(offset / rowHeight)))
}

export type Entry =
  /** More keys are needed before it names one option. */
  | { state: 'open'; text: string }
  /** It names this option (1-based). */
  | { state: 'match'; text: string; index: number }
  /** A whole entry that is not on the wheel. */
  | { state: 'none' }
  /** The key can't start an option; it is ignored. */
  | { state: 'ignored' }

/**
 * What the keys typed so far say. An entry picks an option only once it can
 * mean nothing else: a month at the letter that settles it, a year (`whole`)
 * at its last digit, however slowly the keys come. Half of "2015" must never
 * leave some other year picked, because the age check reads what is picked.
 */
export function readEntry(
  labels: readonly string[],
  before: string,
  key: string,
  whole: boolean
): Entry {
  const starting = (text: string) =>
    labels.flatMap((label, i) =>
      label.toLowerCase().startsWith(text.toLowerCase()) ? [i + 1] : []
    )
  const text = before + key
  const matches = starting(text)
  if (whole) {
    if (!before && matches.length === 0) return { state: 'ignored' }
    if (text.length < labels[0].length) return { state: 'open', text }
    return matches.length === 1 ? { state: 'match', text, index: matches[0] } : { state: 'none' }
  }
  if (matches.length === 1) return { state: 'match', text, index: matches[0] }
  if (matches.length > 1) return { state: 'open', text }
  // The next word has begun.
  return before ? readEntry(labels, '', key, whole) : { state: 'ignored' }
}

/** The month a typed or stored value names, or 0 for none. */
export function monthFromValue(value: string): number {
  const trimmed = value.trim()
  if (!/^\d{1,2}$/.test(trimmed)) return 0
  const month = Number(trimmed)
  return month >= 1 && month <= 12 ? month : 0
}

export interface BirthMonthWheelProps {
  sport: Sport | string
  scheme: Scheme
  /** Birth month, '1'–'12', or '' when none is picked yet. */
  value: string
  /** Called with '1'–'12', or '' when the wheel is turned back to blank. */
  onChange: (value: string) => void
  /** Fewer rows around the slot, for short screens and large text. */
  compact?: boolean
  /** True while the wheel is turning or a typed answer is unfinished: what it holds may change. */
  onUnsettledChange?: (unsettled: boolean) => void
  testID?: string
}

const WEB_IDLE_MS = 140
/** A turn of the wheel or a finger scrolls at once; later than this, the scroll was not theirs. */
const HAND_MS = 400
const NATIVE_SETTLE_MS = 90

const NO_YEARS: readonly string[] = []

/** Birth month on a wheel. Each month is a radio with a `birth-month-<n>` test ID. */
export function BirthMonthWheel({
  value,
  onChange,
  testID = 'birth-month-input',
  ...rest
}: BirthMonthWheelProps) {
  return (
    <Wheel
      {...rest}
      label="Birth month"
      blank="Month"
      options={BIRTH_MONTHS}
      page={3}
      index={monthFromValue(value)}
      onChangeIndex={(index) => onChange(index === 0 ? '' : String(index))}
      rowTestID={monthTestID}
      testID={testID}
    />
  )
}

const monthTestID = (index: number) => `birth-month-${index}`

/**
 * Birth year on a wheel, this year first, opening beside `BIRTH_YEAR_START`.
 * A hundred years is too many rows to
 * swipe through with VoiceOver or TalkBack, so there it is one adjustable
 * control, with a ten-year jump.
 */
export function BirthYearWheel({
  value,
  onChange,
  years = NO_YEARS,
  testID = 'birth-year-input',
  ...rest
}: BirthMonthWheelProps & { years?: readonly string[] }) {
  const [fallback] = React.useState(() => birthYears())
  const options = years.length > 0 ? years : fallback
  return (
    <Wheel
      {...rest}
      label="Birth year"
      blank="Year"
      options={options}
      page={10}
      blankAt={Math.max(0, options.indexOf(BIRTH_YEAR_START))}
      wholeEntry
      adjustable
      index={options.indexOf(value.trim()) + 1}
      onChangeIndex={(index) => onChange(index === 0 ? '' : options[index - 1])}
      rowTestID={(index) => `birth-year-${options[index - 1]}`}
      testID={testID}
    />
  )
}

interface WheelProps extends Pick<
  BirthMonthWheelProps,
  'sport' | 'scheme' | 'compact' | 'onUnsettledChange'
> {
  label: string
  /** The word in the blank row the wheel starts on. */
  blank: string
  options: readonly string[]
  /** How many options sit above the blank row. */
  blankAt?: number
  /** A typed answer counts only when it is complete. */
  wholeEntry?: boolean
  /** Rows Page Up and Page Down move. */
  page: number
  /** On a phone, one adjustable control for screen readers instead of a row each. */
  adjustable?: boolean
  /** The picked option, 1-based, or 0. */
  index: number
  onChangeIndex: (index: number) => void
  rowTestID: (index: number) => string
  testID: string
}

/**
 * Options scroll past one slot and snap into it. Nothing is picked until the
 * athlete scrolls, taps or keys one; the slot starts on a blank row so the
 * first option never looks chosen by default.
 *
 * On web it is a radiogroup with one tab stop: arrows, Page Up, Page Down,
 * Home and End move the choice, and a finished typed answer jumps to it.
 */
function Wheel({
  sport,
  scheme,
  label,
  blank,
  options,
  page,
  blankAt = 0,
  wholeEntry = false,
  adjustable = false,
  index: selected,
  onChangeIndex: onChange,
  rowTestID,
  compact = false,
  onUnsettledChange,
  testID,
}: WheelProps) {
  const count = options.length
  // Rows are the options with the blank one among them; option 0 is the blank.
  const rowOf = React.useCallback(
    (index: number) => (index === 0 ? blankAt : index <= blankAt ? index - 1 : index),
    [blankAt]
  )
  const optionAt = (row: number) => (row === blankAt ? 0 : row < blankAt ? row + 1 : row)
  const roles = useSystemRoles({ sport, scheme })
  const fontScale = useFontScale()
  const reducedMotion = useReducedMotion()
  const rowHeight = wheelRowHeight(fontScale)
  const around = wheelRowsAround(compact)
  const height = rowHeight * (around * 2 + 1)

  const scrollRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null)
  const rowRefs = React.useRef<(React.ComponentRef<typeof View> | null)[]>([])
  const offsetRef = React.useRef(0)
  const draggingRef = React.useRef(false)
  /** Where the wheel is heading after our own scrollTo, so its scroll events aren't read as a pick. */
  const programmaticRef = React.useRef<number | null>(null)
  /** Web: when the athlete's hand last moved the wheel, and whether it made the scroll under way. */
  const handAtRef = React.useRef(-Infinity)
  const byHandRef = React.useRef(false)
  /** One gesture answers for one scroll, never for the next. */
  const forgetHand = () => {
    handAtRef.current = -Infinity
    byHandRef.current = false
  }
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const selectedRef = React.useRef(selected)
  selectedRef.current = selected
  const onChangeRef = React.useRef(onChange)
  onChangeRef.current = onChange

  const [entry, setEntry] = React.useState('')
  /** What was typed: an unfinished answer, or the start of the picked word. */
  const typedRef = React.useRef({ text: '', open: false })
  const movingRef = React.useRef(false)
  const report = () => onUnsettledChange?.(movingRef.current || typedRef.current.open)
  const setMoving = (moving: boolean) => {
    movingRef.current = moving
    report()
  }
  const setTyped = (text: string, open: boolean) => {
    typedRef.current = { text, open }
    setEntry(open ? text : '')
    report()
  }

  const clearTimer = () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
  }
  React.useEffect(() => clearTimer, [])

  const scrollToIndex = React.useCallback(
    (index: number, animated: boolean) => {
      const y = rowOf(index) * rowHeight
      if (Math.abs(offsetRef.current - y) < 1) return
      programmaticRef.current = y
      forgetHand()
      if (!animated) offsetRef.current = y
      scrollRef.current?.scrollTo({ y, animated })
    },
    [rowHeight, rowOf]
  )

  // Keep the slot on the chosen row, also when the value changes from
  // outside (cleared after a check) or the row height changes with text size.
  React.useEffect(() => {
    if (draggingRef.current) return
    scrollToIndex(selected, false)
  }, [selected, scrollToIndex])

  const commitIndex = React.useCallback((index: number) => {
    if (index === selectedRef.current) return
    onChangeRef.current(index)
  }, [])

  const choose = (row: number, focus = false) => {
    clearTimer()
    forgetHand()
    draggingRef.current = false
    setTyped('', false)
    setMoving(false)
    if (row !== selectedRef.current) onChangeRef.current(row)
    scrollToIndex(row, reducedMotion === false)
    if (focus) (rowRefs.current[row] as unknown as { focus?: () => void } | null)?.focus?.()
  }

  const settleFromOffset = () => {
    clearTimer()
    draggingRef.current = false
    setTyped('', false)
    setMoving(false)
    const index = optionAt(wheelIndexAt(offsetRef.current, rowHeight, count))
    commitIndex(index)
    // Native snapping lands on a row; on web, finish the snap if CSS didn't.
    scrollToIndex(index, reducedMotion === false)
  }

  type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>
  const readOffset = (event?: ScrollEvent) => {
    const y = event?.nativeEvent?.contentOffset?.y
    if (typeof y === 'number') offsetRef.current = y
  }
  /** True, and forgotten, when the wheel came to rest where our own scrollTo sent it. */
  const restedOnOwnScroll = () => {
    const target = programmaticRef.current
    programmaticRef.current = null
    return target !== null && Math.abs(offsetRef.current - target) < 1
  }

  const onScroll = (event: ScrollEvent) => {
    readOffset(event)
    if (Platform.OS !== 'web') return
    if (!timerRef.current) byHandRef.current = Date.now() - handAtRef.current < HAND_MS
    setMoving(true)
    // Web has no drag events for wheel and trackpad scrolls: settle when idle.
    clearTimer()
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      const byHand = byHandRef.current
      forgetHand()
      if (restedOnOwnScroll()) {
        setMoving(false)
        return
      }
      // The browser moved it (a hidden page coming back, a new layout): that is
      // nobody's answer, so go back to the one the wheel holds.
      if (!byHand) {
        setMoving(false)
        scrollToIndex(selectedRef.current, false)
        return
      }
      settleFromOffset()
    }, WEB_IDLE_MS)
  }

  const onHand = () => {
    handAtRef.current = Date.now()
    if (timerRef.current) byHandRef.current = true
  }
  const nativeScrollHandlers =
    Platform.OS === 'web'
      ? { onWheel: onHand, onTouchMove: onHand }
      : {
          onScrollBeginDrag: (event: ScrollEvent) => {
            clearTimer()
            readOffset(event)
            setMoving(true)
            draggingRef.current = true
            programmaticRef.current = null
          },
          onScrollEndDrag: (event: ScrollEvent) => {
            readOffset(event)
            // A release with no fling may not start momentum; settle shortly after.
            clearTimer()
            timerRef.current = setTimeout(settleFromOffset, NATIVE_SETTLE_MS)
          },
          onMomentumScrollBegin: () => clearTimer(),
          onMomentumScrollEnd: (event: ScrollEvent) => {
            readOffset(event)
            if (!draggingRef.current && restedOnOwnScroll()) return
            settleFromOffset()
          },
        }

  const type = (key: string) => {
    const read = readEntry(options, typedRef.current.text, key, wholeEntry)
    if (read.state === 'ignored') return
    if (read.state === 'open') return setTyped(read.text, true)
    // A whole year that isn't on the wheel leaves none picked, never the last one.
    const index = read.state === 'match' ? read.index : 0
    choose(index, index > 0)
    // The rest of a month's name still belongs to it.
    if (read.state === 'match' && !wholeEntry) setTyped(read.text, false)
  }

  /**
   * React Native Web also presses a row when Enter comes back up, whatever the
   * key did going down. `keyHandler` has answered it by then, and an unfinished
   * entry must not become the row that happens to have focus.
   */
  const onPressRow = (row: number) => (event?: { key?: string }) => {
    if (event?.key === undefined) choose(row)
  }

  /** Web radiogroup keys on the focused row. */
  const keyHandler =
    (row: number) =>
    (event: {
      key: string
      metaKey?: boolean
      ctrlKey?: boolean
      altKey?: boolean
      preventDefault: () => void
    }) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (typedRef.current.open) {
        // Until the answer is whole, Space and Enter have nothing to pick.
        if (event.key === ' ' || event.key === 'Enter') return event.preventDefault()
        if (event.key === 'Backspace' || event.key === 'Escape') {
          event.preventDefault()
          const left = event.key === 'Backspace' ? typedRef.current.text.slice(0, -1) : ''
          return setTyped(left, left !== '')
        }
      }
      if (/^[0-9a-z]$/i.test(event.key)) {
        event.preventDefault()
        return type(event.key)
      }
      const moves: Record<string, number> = {
        ArrowDown: row + 1,
        ArrowRight: row + 1,
        ArrowUp: row - 1,
        ArrowLeft: row - 1,
        PageDown: row + page,
        PageUp: row - page,
        Home: 1,
        End: count,
        ' ': row,
        Enter: row,
      }
      const to = moves[event.key]
      if (to === undefined) return
      event.preventDefault()
      const next = Math.min(count, Math.max(1, to))
      choose(next, next !== row)
    }

  // A phone's screen reader turns the long wheel as one control.
  const asOne = adjustable && Platform.OS !== 'web'
  const turn = (by: number) => {
    // From the blank row, one step either way is the option beside it.
    const from = selectedRef.current || (by > 0 ? blankAt : blankAt + 1)
    const next = Math.min(count, Math.max(1, from + by))
    if (next !== selectedRef.current) choose(next)
  }
  const oneControl = asOne
    ? {
        accessible: true,
        accessibilityRole: 'adjustable' as const,
        accessibilityValue: { text: selected ? options[selected - 1] : 'Not set' },
        accessibilityActions: [
          { name: 'increment' },
          { name: 'decrement' },
          { name: 'earlier', label: `${page} years earlier` },
          { name: 'later', label: `${page} years later` },
        ],
        onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) => {
          const step = { increment: -1, decrement: 1, earlier: page, later: -page }[
            event.nativeEvent.actionName
          ]
          if (step) turn(step)
        },
      }
    : { role: 'radiogroup' as const }

  const slotFill = hexWithAlpha(roles.words, 0.08)
  const hairline = hexWithAlpha(roles.words, DIVIDER_OPACITY)
  const tabStop = selected || Math.min(count, blankAt + 1)

  // Where the wheel starts, and how to clear it.
  const blankRow = (
    <View
      key="blank"
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        { height: rowHeight, alignItems: 'center', justifyContent: 'center' },
        Platform.OS === 'web' ? ({ scrollSnapAlign: 'center' } as never) : null,
      ]}
    >
      <Body color="words" opacity={MUTED_OPACITY}>
        {blank}
      </Body>
    </View>
  )

  return (
    <View
      testID={testID}
      nativeID={testID}
      {...oneControl}
      accessibilityLabel={label}
      style={{
        height,
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: String(hairline),
        overflow: 'hidden',
      }}
    >
      {/* The slot: outlined until a month sits in it, filled after. */}
      <YStack
        pointerEvents="none"
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        position="absolute"
        l={0}
        r={0}
        t={rowHeight * around}
        height={rowHeight}
        rounded={RADIUS_ROLES.control}
        bg={selected ? slotFill : 'transparent'}
        borderWidth={1}
        borderColor={selected ? 'transparent' : hairline}
        borderStyle={selected ? 'solid' : 'dashed'}
      />
      <ScrollView
        ref={scrollRef}
        testID={`${testID}-scroll`}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={rowHeight}
        snapToAlignment="start"
        decelerationRate="fast"
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        {...nativeScrollHandlers}
        contentOffset={{ x: 0, y: rowOf(selected) * rowHeight }}
        contentContainerStyle={{ paddingVertical: rowHeight * around }}
        style={
          Platform.OS === 'web'
            ? ({ scrollSnapType: 'y mandatory', overscrollBehavior: 'contain' } as never)
            : undefined
        }
      >
        {options.map((name, i) => {
          const row = i + 1
          const isSelected = row === selected
          const option = (
            <Pressable
              key={name}
              ref={(node) => {
                rowRefs.current[row] = node
              }}
              testID={rowTestID(row)}
              accessible={asOne ? false : undefined}
              importantForAccessibility={asOne ? 'no-hide-descendants' : undefined}
              role="radio"
              accessibilityRole="radio"
              accessibilityLabel={name}
              accessibilityState={{ selected: isSelected, checked: isSelected }}
              aria-checked={isSelected}
              {...(Platform.OS === 'web'
                ? ({
                    tabIndex: row === tabStop ? 0 : -1,
                    onKeyDown: keyHandler(row),
                  } as Record<string, unknown>)
                : null)}
              onPress={onPressRow(row) as (event: GestureResponderEvent) => void}
              style={[
                {
                  height: rowHeight,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: RADIUS_ROLES.control,
                },
                Platform.OS === 'web' ? ({ scrollSnapAlign: 'center' } as never) : null,
              ]}
            >
              <Body
                color={isSelected ? 'marker' : 'words'}
                fontWeight={isSelected ? '600' : '400'}
                opacity={isSelected ? 1 : MUTED_OPACITY}
              >
                {name}
              </Body>
            </Pressable>
          )
          return i === blankAt ? [blankRow, option] : option
        })}
      </ScrollView>
      {/* What has been typed so far, over the slot, until it names an option. */}
      {entry ? (
        <YStack
          testID={`${testID}-entry`}
          pointerEvents="none"
          role="status"
          accessibilityLiveRegion="polite"
          accessibilityLabel={`Typed ${entry}`}
          position="absolute"
          l={0}
          r={0}
          t={rowHeight * around}
          height={rowHeight}
          items="center"
          justify="center"
          rounded={RADIUS_ROLES.control}
          bg={roles.boardSurface}
          borderWidth={1}
          borderColor={roles.words}
        >
          <Body color="words" fontWeight="600">
            {wholeEntry ? entry.padEnd(options[0].length, '–') : `${entry}…`}
          </Body>
        </YStack>
      ) : null}
    </View>
  )
}
