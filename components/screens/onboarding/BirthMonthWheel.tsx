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
 * The wheel index a scroll offset rests on: 0 is the blank row above
 * January, 1–12 the months.
 */
export function wheelIndexAt(offset: number, rowHeight: number): number {
  if (!(rowHeight > 0)) return 0
  return Math.max(0, Math.min(12, Math.round(offset / rowHeight)))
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

/**
 * Birth month as a wheel: the months scroll past one slot and snap into it.
 * Nothing is picked until the athlete scrolls, taps or keys a month; the slot
 * starts on a blank row so January never looks chosen by default.
 *
 * Each month is a radio with its own label and `birth-month-<n>` test ID, so
 * VoiceOver, TalkBack and a keyboard reach it without the scroll; on web the
 * arrow keys, Home and End move the choice (one tab stop, as in a radiogroup).
 */
export function BirthMonthWheel({
  sport,
  scheme,
  value,
  onChange,
  compact = false,
  onScrollingChange,
  testID = 'birth-month-input',
}: BirthMonthWheelProps) {
  const roles = useSystemRoles({ sport, scheme })
  const fontScale = useFontScale()
  const reducedMotion = useReducedMotion()
  const rowHeight = wheelRowHeight(fontScale)
  const around = wheelRowsAround(compact)
  const height = rowHeight * (around * 2 + 1)
  const selected = monthFromValue(value)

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

  // Keep the slot on the chosen month, also when the value changes from
  // outside (cleared after a check) or the row height changes with text size.
  React.useEffect(() => {
    if (draggingRef.current) return
    scrollToIndex(selected, false)
  }, [selected, scrollToIndex])

  const commitIndex = React.useCallback((index: number) => {
    if (index === selectedRef.current) return
    onChangeRef.current(index === 0 ? '' : String(index))
  }, [])

  const choose = (month: number, focus = false) => {
    clearTimer()
    draggingRef.current = false
    onScrollingChange?.(false)
    if (month !== selectedRef.current) onChangeRef.current(String(month))
    scrollToIndex(month, reducedMotion === false)
    if (focus) (rowRefs.current[month] as unknown as { focus?: () => void } | null)?.focus?.()
  }

  const settleFromOffset = () => {
    clearTimer()
    draggingRef.current = false
    onScrollingChange?.(false)
    const index = wheelIndexAt(offsetRef.current, rowHeight)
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

  /** Web radiogroup keys on the focused month: arrows move and pick, Home and End jump. */
  const keyHandler = (month: number) => (event: { key: string; preventDefault: () => void }) => {
    const next =
      event.key === 'ArrowDown' || event.key === 'ArrowRight'
        ? Math.min(12, month + 1)
        : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
          ? Math.max(1, month - 1)
          : event.key === 'Home'
            ? 1
            : event.key === 'End'
              ? 12
              : event.key === ' ' || event.key === 'Enter'
                ? month
                : null
    if (next === null) return
    event.preventDefault()
    choose(next, next !== month)
  }

  const slotFill = hexWithAlpha(roles.words, 0.08)
  const hairline = hexWithAlpha(roles.words, DIVIDER_OPACITY)
  const tabStop = selected || 1

  return (
    <View
      testID={testID}
      nativeID={testID}
      role="radiogroup"
      accessibilityLabel="Birth month"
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
        {/* Blank row above January: where the wheel starts, and how to clear it. */}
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
            {selected ? ' ' : 'Scroll or tap a month'}
          </Body>
        </View>
        {BIRTH_MONTHS.map((name, i) => {
          const month = i + 1
          const isSelected = month === selected
          return (
            <Pressable
              key={name}
              ref={(node) => {
                rowRefs.current[month] = node
              }}
              testID={`birth-month-${month}`}
              role="radio"
              accessibilityRole="radio"
              accessibilityLabel={name}
              accessibilityState={{ selected: isSelected, checked: isSelected }}
              aria-checked={isSelected}
              {...(Platform.OS === 'web'
                ? ({
                    tabIndex: month === tabStop ? 0 : -1,
                    onKeyDown: keyHandler(month),
                  } as Record<string, unknown>)
                : null)}
              onPress={() => choose(month)}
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
