import React, {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type HostInstance,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native'
import Svg from 'react-native-svg'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { crossInk, ringInk } from '../../lib/calendarInk'
import {
  MARKS_A_DAY,
  dateOf,
  monthGrid,
  monthName,
  monthOf,
  monthTitle,
} from '../../lib/monthCalendar'
import {
  Body,
  Caption,
  DIVIDER_OPACITY,
  MAX_FONT_SCALE,
  MUTED_OPACITY,
  SectionTitle,
  Supporting,
  TextAction,
  useFontScale,
  hexWithAlpha,
  useSystemRoles,
} from '../system'
import { CrossBeingDrawn, Ink } from './CalendarMarks'

/** One workout on the calendar. */
export interface CalendarMark {
  id: string
  /** Day number (lib/monthCalendar). */
  day: number
  status: 'done' | 'not-finished'
}

/** The finished workouts whose crosses draw themselves, one at a time (hooks/useCrossOff). */
export interface CrossOff {
  /** Still to draw, so not shown yet. */
  heldBack: readonly string[]
  drawing: string | null
}

/**
 * What "Modify your schedule" adds to the calendar: the workouts ahead, and
 * moving them. History has none of it.
 */
export interface CalendarSchedule {
  /** The last day that can be tapped; the calendar ends with its month. */
  lastDay: number
  /** One word for a day with a workout still to do. `faded` when it can't be moved. */
  wordOf: (day: number) => { word: string; faded: boolean } | null
  /** Workouts still to do in a month, for the month list. */
  plannedIn: (month: number) => number
  /** The day of the workout being moved: the others then show whether they take it. */
  source: number | null
  takes: (day: number) => boolean
  /** The day under a held workout. */
  over: number | null
  /** A workout is held: pages turn only when asked, and the page it was picked up on stays drawn. */
  held: boolean
  /** Left out, a slow press is a plain tap. */
  onHold?: (day: number, event: GestureResponderEvent) => void
  onLetGo: () => void
  /** Around the pages, with the drag's handlers and the held workout's card. */
  frame: (pages: React.ReactNode) => React.ReactNode
}

export interface MonthCalendarProps {
  schedule?: CalendarSchedule | null
  /** Today, as a day number. Without a schedule the calendar ends with its month. */
  today: number
  /** The first day that can be tapped; the calendar starts with its month. */
  firstDay: number
  /** The month shown (`monthOf`). */
  month: number
  onChangeMonth: (month: number) => void
  /** Today's square, on its own month's page. */
  todayRef?: React.Ref<HostInstance>
  /** The list of months is open, over the calendar. */
  choosing: boolean
  onChoosing: (open: boolean) => void
  selectedDay: number | null
  onSelectDay: (day: number) => void
  /** Back to this month with no day picked. */
  onReturn: () => void
  returnLabel: string
  /** A month's marks, days of the months beside it included. Undefined when they aren't loaded. */
  marksOf: (month: number) => readonly CalendarMark[] | undefined
  /** Finished workouts in a month, for the month list. Null when they aren't loaded. */
  doneIn: (month: number) => number | null
  /** What a screen reader hears for a day. No marks at all when they aren't loaded. */
  labelOf: (day: number, marks: readonly CalendarMark[] | undefined) => string
  crossOff?: CrossOff | null
  testID?: string
}

const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const
/** The screen's own gutter, which the calendar's ground runs past to both edges. */
export const SCREEN_GUTTER = 16
/** Seven columns between these leave the first and last date on the screen's gutter. */
export const CALENDAR_SIDE = 19
const DATE_HEIGHT = 20
export const DATE_TOP = 3
/** A five-week month's row. A six-week month fits the same height, so the list below never jumps. */
const ROW_HEIGHT = 56
const PRESSED = 0.6
/** A day that won't take the workout being moved. */
const NO_MOVE_OPACITY = 0.4
/** A planned workout's word is held to its column, seven to a phone. */
const WORD_SCALE = 1.15
/** A press this long picks a workout up. */
const HOLD_MS = 300

/** The sizes a page is drawn at. The date grows with the phone's text, and the rows with it. */
export function useGridSize() {
  const scale = Math.max(1, Math.min(useFontScale(), MAX_FONT_SCALE.running))
  return useMemo(() => {
    const date = Math.round(DATE_HEIGHT * scale)
    return { scale, date, height: 5 * (ROW_HEIGHT + date - DATE_HEIGHT) }
  }, [scale])
}

type GridSize = ReturnType<typeof useGridSize>

/** Where a mark sits under its date, and how big it can be. */
function markPlace(size: GridSize, rowHeight: number, row: number, column: number, width: number) {
  const free = rowHeight - DATE_TOP - size.date
  return {
    x: CALENDAR_SIDE + ((column + 0.5) * (width - CALENDAR_SIDE * 2)) / 7,
    y: row * rowHeight + DATE_TOP + size.date + free * 0.42,
    reach: free < 28 ? 11.5 : 13,
  }
}

interface MonthPageProps {
  month: number
  width: number
  size: GridSize
  today: number
  firstDay: number
  /** The page in view. The ones beside it are drawn for the swipe but can't be reached. */
  live: boolean
  selectedDay: number | null
  onSelectDay: (day: number) => void
  marks: readonly CalendarMark[] | undefined
  labelOf: MonthCalendarProps['labelOf']
  crossOff: CrossOff | null
  todayRef: MonthCalendarProps['todayRef']
  schedule: CalendarSchedule | null
  testID: string
}

/** The day at a point on a month's page, or null off the page. */
export function dayAtPoint(
  month: number,
  { width, height }: { width: number; height: number },
  x: number,
  y: number
): number | null {
  const { top, weeks } = monthGrid(month)
  if (x < 0 || x > width || y < 0 || y >= height) return null
  // The page's side margins belong to the first and last column
  const column = Math.floor(((x - CALENDAR_SIDE) * 7) / (width - CALENDAR_SIDE * 2))
  return top + Math.floor((y * weeks) / height) * 7 + Math.max(0, Math.min(6, column))
}

/** Where a day's square is on its month's page: the middle of its top edge. */
export function pointOfDay(
  month: number,
  { width, height }: { width: number; height: number },
  day: number
): { x: number; y: number } | null {
  const { top, weeks } = monthGrid(month)
  const cell = day - top
  if (cell < 0 || cell >= weeks * 7) return null
  return {
    x: CALENDAR_SIDE + (((cell % 7) + 0.5) * (width - CALENDAR_SIDE * 2)) / 7,
    y: (Math.floor(cell / 7) * height) / weeks,
  }
}

const MonthPage = memo(function MonthPage({
  month,
  width,
  size,
  today,
  firstDay,
  live,
  selectedDay,
  onSelectDay,
  marks,
  labelOf,
  crossOff,
  todayRef,
  schedule,
  testID,
}: MonthPageProps) {
  const roles = useSystemRoles()
  const { first, last, top, weeks } = monthGrid(month)
  const rowHeight = size.height / weeks
  const byDay = useMemo(() => {
    const map = new Map<number, CalendarMark[]>()
    for (const mark of marks ?? []) map.set(mark.day, [...(map.get(mark.day) ?? []), mark])
    // Finished first, so the cross leads when a day has both
    for (const list of map.values()) {
      list.sort((a, b) => Number(b.status === 'done') - Number(a.status === 'done'))
    }
    return map
  }, [marks])

  const crosses = useMemo(
    () =>
      [...byDay.entries()].flatMap(([day, all]) => {
        const cell = day - top
        if (cell < 0 || cell >= weeks * 7) return []
        const { x, y, reach } = markPlace(size, rowHeight, Math.floor(cell / 7), cell % 7, width)
        // Side by side, smaller, and a little uneven
        const shown = all.slice(0, MARKS_A_DAY)
        // The word takes the place under the date, so a cross goes beside it
        if (schedule?.wordOf(day)) {
          const [mark] = shown
          const at = {
            x: x + 12 * size.scale + 6,
            y: Math.floor(cell / 7) * rowHeight + DATE_TOP + size.date / 2,
          }
          const strokes = crossInk(mark.id, {
            ...at,
            size: 5,
            done: mark.status === 'done',
            scheme: roles.scheme,
          })
          return [{ id: mark.id, outside: day < first || day > last, ...at, strokes }]
        }
        const markSize = [reach, reach, 8.6, 6.2][shown.length]
        const apart = shown.length === 2 ? 22 : 15
        return shown.map((mark, i) => {
          const cx = x + (i - (shown.length - 1) / 2) * apart
          const cy = y + (shown.length > 1 ? 3 + (i % 2 ? -1 : 1) : 0)
          return {
            id: mark.id,
            outside: day < first || day > last,
            x: cx,
            y: cy,
            strokes: crossInk(mark.id, {
              x: cx,
              y: cy,
              size: markSize,
              done: mark.status === 'done',
              scheme: roles.scheme,
            }),
          }
        })
      }),
    [byDay, top, weeks, size, rowHeight, width, first, last, roles.scheme, schedule]
  )
  const ring = useMemo(() => {
    const cell = today - top
    if (cell < 0 || cell >= weeks * 7) return null
    return ringInk({
      x: markPlace(size, rowHeight, 0, cell % 7, width).x,
      y: Math.floor(cell / 7) * rowHeight + DATE_TOP + size.date / 2,
      scale: size.scale,
      scheme: roles.scheme,
    })
  }, [today, top, weeks, size, rowHeight, width, roles.scheme])

  const drawing = crosses.find((cross) => cross.id === crossOff?.drawing)
  const still = crosses.filter(
    (cross) => cross !== drawing && !crossOff?.heldBack.includes(cross.id)
  )

  const moving = schedule != null && schedule.source !== null

  return (
    <View
      style={{ width, height: size.height, paddingHorizontal: CALENDAR_SIDE }}
      accessibilityElementsHidden={!live}
      importantForAccessibility={live ? 'auto' : 'no-hide-descendants'}
      aria-hidden={!live}
      testID={live ? `${testID}-page` : undefined}
    >
      {Array.from({ length: weeks }, (_, row) => (
        <XStack key={row} height={rowHeight}>
          {WEEKDAY_LETTERS.map((_letter, column) => {
            const day = top + row * 7 + column
            const planned = schedule?.wordOf(day)
            return (
              <DayCell
                key={day}
                // The page before can end with today too
                ref={day === today && day >= first && day <= last ? todayRef : undefined}
                day={day}
                size={size}
                outside={day < first || day > last}
                nameMonth={(day < first || day > last) && (day === top || dateOf(day).date === 1)}
                active={day >= firstDay && day <= (schedule?.lastDay ?? today)}
                live={live}
                selected={day === selectedDay && !moving}
                word={planned?.word}
                faded={planned?.faded}
                move={
                  !moving
                    ? undefined
                    : day === schedule.source || day === schedule.over
                      ? 'marked'
                      : schedule.takes(day)
                        ? 'takes'
                        : 'no'
                }
                onHold={schedule?.onHold}
                onLetGo={schedule?.onLetGo}
                onSelect={onSelectDay}
                label={labelOf(day, marks ? (byDay.get(day) ?? []) : undefined)}
                testID={`${testID}-day-${day}`}
              />
            )
          })}
        </XStack>
      ))}
      <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
        <Svg width={width} height={size.height}>
          <Ink
            strokes={still.filter((c) => c.outside).flatMap((c) => c.strokes)}
            color={roles.words}
            ground={roles.boardSurface}
            opacity={0.42 * (moving ? NO_MOVE_OPACITY : 1)}
          />
          <Ink
            strokes={still.filter((c) => !c.outside).flatMap((c) => c.strokes)}
            color={roles.words}
            ground={roles.boardSurface}
            opacity={moving ? NO_MOVE_OPACITY : 1}
          />
          {ring ? <Ink strokes={[ring]} color={roles.words} ground={roles.boardSurface} /> : null}
        </Svg>
        {drawing ? (
          <CrossBeingDrawn
            key={drawing.id}
            strokes={drawing.strokes}
            x={drawing.x}
            y={drawing.y}
            ground={roles.boardSurface}
          />
        ) : null}
      </View>
    </View>
  )
})

const DayCell = memo(function DayCell({
  ref,
  day,
  size,
  outside,
  nameMonth,
  active,
  live,
  selected,
  onSelect,
  label,
  word,
  faded,
  move,
  onHold,
  onLetGo,
  testID,
}: {
  ref?: React.Ref<HostInstance>
  day: number
  size: GridSize
  outside: boolean
  /** The first day shown of the month before or after says which month it is. */
  nameMonth: boolean
  active: boolean
  live: boolean
  selected: boolean
  onSelect: (day: number) => void
  label: string
  /** The planned workout's word, muted when it can't be moved. */
  word?: string
  faded?: boolean
  /** While a workout is being moved: its own day or the one under it, a day that takes it, or neither. */
  move?: 'marked' | 'takes' | 'no'
  onHold?: CalendarSchedule['onHold']
  onLetGo?: CalendarSchedule['onLetGo']
  testID: string
}) {
  const roles = useSystemRoles()
  const { month, date } = dateOf(day)
  // At large text there is only room for the date; the label still says the month
  const named = nameMonth && size.scale <= 1.2
  const strong = word !== undefined && !faded
  const number = (
    <View
      style={[
        styles.date,
        { height: size.date, borderRadius: size.date / 2 },
        selected ? { backgroundColor: roles.buttonFace as string } : null,
      ]}
    >
      <Supporting
        numeric
        text="center"
        fontSize={named ? 12 : undefined}
        // Smaller text centers higher: back on the dates' baseline
        t={named ? 1 : undefined}
        fontWeight={strong ? '700' : undefined}
        color={selected ? 'buttonLabel' : 'words'}
        opacity={selected || (active && !outside) ? 1 : MUTED_OPACITY}
        numberOfLines={1}
      >
        {named ? `${monthName(month, true)} ${date}` : String(date)}
      </Supporting>
    </View>
  )
  const text =
    word === undefined ? (
      number
    ) : (
      <>
        {number}
        <Caption
          width="100%"
          text="center"
          mt="$1"
          fontSize={12}
          lineHeight={16}
          letterSpacing={-0.2}
          fontWeight={strong ? '600' : '400'}
          opacity={strong && !outside ? 1 : MUTED_OPACITY}
          maxFontSizeMultiplier={WORD_SCALE}
          numberOfLines={1}
          testID={`${testID}-word`}
        >
          {word}
        </Caption>
      </>
    )
  if (!active) {
    return (
      <View
        style={[styles.day, move ? { opacity: NO_MOVE_OPACITY } : null]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        {text}
      </View>
    )
  }
  return (
    <Pressable
      ref={ref}
      style={({ pressed }) => [
        styles.day,
        styles.tappable,
        move === 'no' ? { opacity: NO_MOVE_OPACITY } : null,
        pressed ? { opacity: PRESSED } : null,
      ]}
      disabled={!live}
      onPress={() => onSelect(day)}
      onLongPress={onHold ? (event) => onHold(day, event) : undefined}
      onPressOut={onLetGo}
      delayLongPress={onHold ? HOLD_MS : undefined}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      aria-pressed={selected}
      testID={testID}
    >
      {move === 'marked' || move === 'takes' ? (
        <View
          pointerEvents="none"
          style={[
            styles.outline,
            move === 'marked'
              ? { borderWidth: 2, borderColor: roles.marker as string }
              : {
                  borderWidth: 1,
                  borderStyle: 'dashed',
                  borderColor: hexWithAlpha(roles.words, DIVIDER_OPACITY) as string,
                },
          ]}
          testID={`${testID}-${move}`}
        />
      ) : null}
      {text}
    </Pressable>
  )
})

/**
 * A wall calendar the athlete crosses off: a cross for a finished workout,
 * one stroke for one not finished, a ring on today. Swipe or use the arrows
 * to turn the page; the month's name opens the list of months.
 *
 * It runs past the screen's 16pt gutter to both edges, on the board's ground.
 */
export function MonthCalendar({
  today,
  firstDay,
  month,
  onChangeMonth,
  todayRef,
  choosing,
  onChoosing,
  selectedDay,
  onSelectDay,
  onReturn,
  returnLabel,
  marksOf,
  doneIn,
  labelOf,
  crossOff = null,
  schedule = null,
  testID = 'calendar',
}: MonthCalendarProps) {
  const roles = useSystemRoles()
  const window = useWindowDimensions()
  const [measured, setMeasured] = useState<number | null>(null)
  const width = measured ?? window.width
  const size = useGridSize()
  // Counts the turns asked for by a control, so one always wins over a swipe
  // still settling, even back to the month it started from
  const [asked, setAsked] = useState(0)

  const firstMonth = Math.min(monthOf(firstDay), month)
  const lastMonth = monthOf(schedule?.lastDay ?? today)
  const months = Array.from({ length: lastMonth - firstMonth + 1 }, (_, i) => firstMonth + i)
  const many = months.length > 1

  const spoken = useRef(month)
  useEffect(() => {
    if (spoken.current === month) return
    spoken.current = month
    // Android and the web read the title's live region
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(monthTitle(month))
  }, [month])

  const title = monthTitle(month, width < 380)
  const turnTo = (turn: () => void) => {
    onChoosing(false)
    setAsked((count) => count + 1)
    turn()
  }
  const step = (by: 1 | -1) => turnTo(() => onChangeMonth(month + by))
  // The page a workout was picked up on, which can be the month beside its own
  const held = Boolean(schedule?.held)
  const [heldPage, setHeldPage] = useState<number | null>(held ? month : null)
  if (held !== (heldPage !== null)) setHeldPage(held ? month : null)
  const pages = (
    <Pager
      month={month}
      firstMonth={firstMonth}
      count={months.length}
      width={width}
      height={size.height}
      hidden={choosing}
      asked={asked}
      kept={heldPage}
      onChangeMonth={onChangeMonth}
      renderPage={(shown) => (
        <MonthPage
          month={shown}
          width={width}
          size={size}
          today={today}
          firstDay={firstDay}
          live={shown === month && !choosing}
          selectedDay={selectedDay}
          onSelectDay={onSelectDay}
          marks={marksOf(shown)}
          labelOf={labelOf}
          crossOff={crossOff}
          todayRef={todayRef}
          schedule={schedule}
          testID={testID}
        />
      )}
      testID={testID}
    />
  )

  return (
    <YStack gap="$1" testID={testID}>
      <XStack minH={44} items="center" justify="space-between" flexWrap="wrap">
        {many ? (
          <Pressable
            onPress={() => onChoosing(!choosing)}
            accessibilityRole="button"
            accessibilityLabel={`${monthTitle(month)}. Choose a month`}
            accessibilityState={{ expanded: choosing }}
            aria-expanded={choosing}
            style={({ pressed }) => [styles.title, pressed ? { opacity: PRESSED } : null]}
            testID={`${testID}-choose-month`}
          >
            <SectionTitle
              numeric
              accessibilityRole="text"
              accessibilityLiveRegion="polite"
              testID={`${testID}-title`}
            >
              {title}
            </SectionTitle>
            {choosing ? (
              <ChevronUp size={18} color={roles.words} />
            ) : (
              <ChevronDown size={18} color={roles.words} />
            )}
          </Pressable>
        ) : (
          <SectionTitle numeric testID={`${testID}-title`}>
            {title}
          </SectionTitle>
        )}
        <XStack items="center">
          {month !== monthOf(today) || (selectedDay !== null && !schedule) ? (
            <TextAction
              label={returnLabel}
              onPress={() => turnTo(onReturn)}
              testID={`${testID}-return`}
            />
          ) : null}
          {many ? (
            <XStack mr={-12} ml="$2">
              <StepButton
                label="Previous month"
                disabled={month <= firstMonth}
                onPress={() => step(-1)}
                testID={`${testID}-previous`}
              >
                <ChevronLeft size={22} color={roles.words} />
              </StepButton>
              <StepButton
                label="Next month"
                disabled={month >= lastMonth}
                onPress={() => step(1)}
                testID={`${testID}-next`}
              >
                <ChevronRight size={22} color={roles.words} />
              </StepButton>
            </XStack>
          ) : null}
        </XStack>
      </XStack>

      <YStack
        mx={-SCREEN_GUTTER}
        bg={roles.boardSurface}
        pb="$3"
        onLayout={(event: LayoutChangeEvent) => {
          const next = Math.round(event.nativeEvent.layout.width)
          if (next > 0) setMeasured(next)
        }}
      >
        <XStack
          pt="$2"
          pb="$0.5"
          px={CALENDAR_SIDE}
          aria-hidden
          importantForAccessibility="no-hide-descendants"
        >
          {WEEKDAY_LETTERS.map((letter, index) => (
            <Caption key={index} flex={1} text="center">
              {letter}
            </Caption>
          ))}
        </XStack>
        {schedule ? schedule.frame(pages) : pages}
        {choosing ? (
          <MonthList
            months={months}
            month={month}
            doneIn={doneIn}
            plannedIn={schedule?.plannedIn}
            onPick={(picked) => turnTo(() => onChangeMonth(picked))}
            testID={testID}
          />
        ) : null}
      </YStack>
    </YStack>
  )
}

function StepButton({
  label,
  disabled,
  onPress,
  children,
  testID,
}: {
  label: string
  disabled: boolean
  onPress: () => void
  children: React.ReactNode
  testID: string
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.step, { opacity: disabled ? 0.3 : pressed ? PRESSED : 1 }]}
      testID={testID}
    >
      {children}
    </Pressable>
  )
}

/** How long after the last scroll event the page counts as at rest. */
const REST_MS = 90
/** A turn asked for by a control is given this long to start moving. */
const TURN_MS = 800

/**
 * The months side by side, one screen each. Only the month in view and the
 * ones beside it are drawn; the rest hold their place.
 *
 * Two things move it: a turn asked for by a control, and the athlete's hand.
 * A turn drops any swipe still settling, is not taken for one on its way, and
 * always ends on its page. A swipe sets the month where it comes to rest.
 */
function Pager({
  month,
  firstMonth,
  count,
  width,
  height,
  hidden,
  asked,
  kept,
  onChangeMonth,
  renderPage,
  testID,
}: {
  month: number
  firstMonth: number
  count: number
  width: number
  height: number
  hidden: boolean
  /** Goes up each time a control asks for a month. */
  asked: number
  /**
   * The page a held workout was picked up on. It stays drawn, because a touch
   * dies with the view it started on, and swipes wait.
   */
  kept: number | null
  onChangeMonth: (month: number) => void
  renderPage: (month: number) => React.ReactNode
  testID: string
}) {
  const reduced = useReducedMotion()
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const index = month - firstMonth
  // The page under the finger while it moves, so the next one is already drawn
  const [passing, setPassing] = useState(index)
  const [start] = useState(() => ({ x: index * width, y: 0 }))
  /** How far across the months it is scrolled. */
  const at = useRef(index * width)
  const rest = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** Where a turn on its way is going. */
  const turning = useRef<number | null>(null)
  const shown = useRef({ month, width, firstMonth, count, asked })
  /** The web ignores `contentOffset`, so there the first page is set by the effect below. */
  const placed = useRef(Platform.OS !== 'web')
  const change = useRef(onChangeMonth)
  useLayoutEffect(() => {
    change.current = onChangeMonth
  }, [onChangeMonth])

  const settle = useCallback(() => {
    const target = turning.current
    if (target !== null) {
      turning.current = null
      at.current = target
      ref.current?.scrollTo({ x: target, animated: false })
      return
    }
    const { month: was, width: page, firstMonth: from, count: pages } = shown.current
    const landed = from + Math.max(0, Math.min(pages - 1, Math.round(at.current / page)))
    if (landed === was) return
    // The page is already there: record it so the effect below doesn't turn it again
    shown.current = { ...shown.current, month: landed }
    change.current(landed)
  }, [])
  const settleIn = useCallback(
    (ms: number) => {
      clearTimeout(rest.current)
      rest.current = setTimeout(settle, ms)
    },
    [settle]
  )
  useEffect(() => () => clearTimeout(rest.current), [])

  // Turn to a month asked for by a control, and stay on the month when the
  // width changes or an earlier month appears.
  useLayoutEffect(() => {
    const was = shown.current
    shown.current = { month, width, firstMonth, count, asked }
    const sameSize = was.width === width && was.firstMonth === firstMonth
    const x = index * width
    const pages = Math.abs((turning.current ?? at.current) - x) / width
    const still = (was.month === month && was.asked === asked) || pages === 0
    if (placed.current && sameSize && still) return
    const animated = placed.current && sameSize && reduced === false && pages <= 1.5
    placed.current = true
    turning.current = x
    // A jump is there at once. Until its scroll event comes, `at` would still
    // hold the place in the old width or the old first month.
    if (!animated) at.current = x
    ref.current?.scrollTo({ x, animated })
    settleIn(TURN_MS)
    setPassing(index)
  }, [month, width, firstMonth, count, asked, index, reduced, settleIn])

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = Math.max(0, Math.min((count - 1) * width, event.nativeEvent.contentOffset.x))
      at.current = x
      if (turning.current !== null && Math.abs(x - turning.current) <= 1) {
        turning.current = null
        clearTimeout(rest.current)
        return
      }
      settleIn(REST_MS)
      if (turning.current !== null) return
      setPassing(Math.round(x / width))
    },
    [count, width, settleIn]
  )
  // A drag, not just a finger down: a touch alone moves nothing, so the turn
  // under it still ends on its page. The web has no drag event.
  const byHand = () => {
    if (turning.current === null) return
    turning.current = null
    settleIn(REST_MS)
  }

  return (
    <ScrollView
      ref={ref}
      horizontal
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      contentOffset={start}
      scrollEventThrottle={16}
      onScroll={onScroll}
      onScrollBeginDrag={byHand}
      onTouchMove={Platform.OS === 'web' && kept === null ? byHand : undefined}
      scrollEnabled={!hidden && kept === null}
      style={{ height, opacity: hidden ? 0 : 1 }}
      testID={`${testID}-pager`}
    >
      {Array.from({ length: count }, (_, i) => (
        <View key={firstMonth + i} style={{ width, height }}>
          {Math.abs(i - index) <= 1 || Math.abs(i - passing) <= 1 || firstMonth + i === kept
            ? renderPage(firstMonth + i)
            : null}
        </View>
      ))}
    </ScrollView>
  )
}

/** Every month since the first workout, newest year first, with what each finished or has planned. */
function MonthList({
  months,
  month,
  doneIn,
  plannedIn,
  onPick,
  testID,
}: {
  months: readonly number[]
  month: number
  doneIn: (month: number) => number | null
  plannedIn?: (month: number) => number
  onPick: (month: number) => void
  testID: string
}) {
  const roles = useSystemRoles()
  const years = [...new Set(months.map((m) => Math.floor(m / 12)))].reverse()
  return (
    <View
      style={[StyleSheet.absoluteFill, { backgroundColor: roles.boardSurface as string }]}
      testID={`${testID}-months`}
    >
      <ScrollView nestedScrollEnabled contentContainerStyle={styles.months}>
        {years.map((year) => (
          <YStack key={year}>
            <Caption numeric px="$2" pt="$2" accessibilityRole="header">
              {String(year)}
            </Caption>
            <XStack flexWrap="wrap">
              {months
                .filter((m) => Math.floor(m / 12) === year)
                .map((m) => {
                  const current = m === month
                  const planned = plannedIn?.(m) ?? 0
                  const count = planned > 0 ? planned : doneIn(m)
                  const what = planned > 0 ? 'planned' : 'done'
                  const color = current ? 'buttonLabel' : 'words'
                  return (
                    <Pressable
                      key={m}
                      onPress={() => onPick(m)}
                      accessibilityRole="button"
                      accessibilityLabel={`${monthTitle(m)}, ${count === null ? 'not loaded' : `${count} ${count === 1 ? 'workout' : 'workouts'} ${what}`}`}
                      accessibilityState={{ selected: current }}
                      aria-pressed={current}
                      style={({ pressed }) => [
                        styles.month,
                        current ? { backgroundColor: roles.buttonFace as string } : null,
                        pressed ? { opacity: PRESSED } : null,
                      ]}
                      testID={`${testID}-month-${m}`}
                    >
                      <Body fontWeight="600" text="left" color={color}>
                        {monthName(m, true)}
                      </Body>
                      <Caption numeric text="left" color={color} opacity={current ? 1 : undefined}>
                        {count === null ? 'Not loaded' : count > 0 ? `${count} ${what}` : 'None'}
                      </Caption>
                    </Pressable>
                  )
                })}
            </XStack>
          </YStack>
        ))}
      </ScrollView>
    </View>
  )
}

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as const) : null

const styles = StyleSheet.create({
  title: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    ...pointer,
  },
  step: {
    width: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    ...pointer,
  },
  day: { flex: 1, alignItems: 'center', paddingTop: DATE_TOP },
  tappable: { ...pointer },
  outline: { position: 'absolute', top: 0, right: 1, bottom: 3, left: 1, borderRadius: 9 },
  date: {
    minWidth: 24,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  months: { paddingHorizontal: 8, paddingBottom: 12 },
  month: {
    width: '25%',
    minHeight: 52,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    justifyContent: 'center',
    ...pointer,
  },
})
