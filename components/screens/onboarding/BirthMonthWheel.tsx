import React from 'react'
import {
  Platform,
  Pressable,
  ScrollView,
  View,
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

/**
 * The wheel index a scroll offset rests on: 0 is the blank row above the
 * first option, then the options in order.
 */
export function wheelIndexAt(offset: number, rowHeight: number, count = 12): number {
  if (!(rowHeight > 0)) return 0
  return Math.max(0, Math.min(count, Math.round(offset / rowHeight)))
}

/** The first option (1-based) that starts with what was keyed, or 0. */
export function typedOption(labels: readonly string[], typed: string): number {
  if (!typed) return 0
  return labels.findIndex((label) => label.toLowerCase().startsWith(typed.toLowerCase())) + 1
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
  onScrollingChange?: (moving: boolean) => void
  testID?: string
}

const WEB_IDLE_MS = 140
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
 * Birth year on a wheel, this year first. A hundred years is too many rows to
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
  'sport' | 'scheme' | 'compact' | 'onScrollingChange'
> {
  label: string
  /** The word in the blank row the wheel starts on. */
  blank: string
  options: readonly string[]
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

/** Keys pressed this close together spell one word or year. */
const TYPE_AHEAD_MS = 900

/**
 * Options scroll past one slot and snap into it. Nothing is picked until the
 * athlete scrolls, taps or keys one; the slot starts on a blank row so the
 * first option never looks chosen by default.
 *
 * On web it is a radiogroup with one tab stop: arrows, Page Up, Page Down,
 * Home and End move the choice, and typing jumps to it.
 */
function Wheel({
  sport,
  scheme,
  label,
  blank,
  options,
  page,
  adjustable = false,
  index: selected,
  onChangeIndex: onChange,
  rowTestID,
  compact = false,
  onScrollingChange,
  testID,
}: WheelProps) {
  const count = options.length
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
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const selectedRef = React.useRef(selected)
  selectedRef.current = selected
  const onChangeRef = React.useRef(onChange)
  onChangeRef.current = onChange

  const clearTimer = () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
  }
  React.useEffect(() => clearTimer, [])

  const scrollToIndex = React.useCallback(
    (index: number, animated: boolean) => {
      const y = index * rowHeight
      if (Math.abs(offsetRef.current - y) < 1) return
      programmaticRef.current = y
      if (!animated) offsetRef.current = y
      scrollRef.current?.scrollTo({ y, animated })
    },
    [rowHeight]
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
    draggingRef.current = false
    onScrollingChange?.(false)
    if (row !== selectedRef.current) onChangeRef.current(row)
    scrollToIndex(row, reducedMotion === false)
    if (focus) (rowRefs.current[row] as unknown as { focus?: () => void } | null)?.focus?.()
  }

  const settleFromOffset = () => {
    clearTimer()
    draggingRef.current = false
    onScrollingChange?.(false)
    const index = wheelIndexAt(offsetRef.current, rowHeight, count)
    commitIndex(index)
    // Native snapping lands on a row; on web, finish the snap if CSS didn't.
    if (Math.abs(offsetRef.current - index * rowHeight) >= 1) {
      scrollToIndex(index, reducedMotion === false)
    }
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
    onScrollingChange?.(true)
    // Web has no drag events for wheel and trackpad scrolls: settle when idle.
    clearTimer()
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      if (restedOnOwnScroll()) {
        onScrollingChange?.(false)
        return
      }
      settleFromOffset()
    }, WEB_IDLE_MS)
  }

  const nativeScrollHandlers =
    Platform.OS === 'web'
      ? {}
      : {
          onScrollBeginDrag: (event: ScrollEvent) => {
            clearTimer()
            readOffset(event)
            onScrollingChange?.(true)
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

  const typedRef = React.useRef({ text: '', at: 0 })
  const typedIndex = (key: string): number | null => {
    const now = Date.now()
    const before = now - typedRef.current.at < TYPE_AHEAD_MS ? typedRef.current.text : ''
    typedRef.current = { text: before + key, at: now }
    // A match that fails on the whole word starts again from this key.
    const match = typedOption(options, before + key)
    return match || typedOption(options, key) || null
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
      const to = moves[event.key] ?? (/^[0-9a-z]$/i.test(event.key) ? typedIndex(event.key) : null)
      if (to === null) return
      event.preventDefault()
      const next = Math.min(count, Math.max(1, to))
      choose(next, next !== row)
    }

  // A phone's screen reader turns the long wheel as one control.
  const asOne = adjustable && Platform.OS !== 'web'
  const turn = (by: number) => {
    const next = Math.min(count, Math.max(1, selectedRef.current + by))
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
  const tabStop = selected || 1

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
        contentOffset={{ x: 0, y: selected * rowHeight }}
        contentContainerStyle={{ paddingVertical: rowHeight * around }}
        style={
          Platform.OS === 'web'
            ? ({ scrollSnapType: 'y mandatory', overscrollBehavior: 'contain' } as never)
            : undefined
        }
      >
        {/* The blank row: where the wheel starts, and how to clear it. */}
        <View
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
        {options.map((name, i) => {
          const row = i + 1
          const isSelected = row === selected
          return (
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
              onPress={() => choose(row)}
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
        })}
      </ScrollView>
    </View>
  )
}
