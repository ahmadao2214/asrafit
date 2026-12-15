import React from 'react'
import { Pressable } from 'react-native'
import { Check, ChevronRight } from '@tamagui/lucide-icons'
import { View, XStack, YStack } from 'tamagui'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import {
  Body,
  Caption,
  Divider,
  SectionTitle,
  Supporting,
  SystemThemeProvider,
  TextAction,
  useSystemRoles,
  type SystemTabId,
} from '../../system'
import { ListCard, MIN_TOUCH, TrainingScreen, ROW_PRESS } from './TrainingParts'
import { MONTH_MOVE_HINT, type MonthScheduleData } from '../../../lib/trainingScreens'
import { PeriodNavigator, ScheduleTopBar, type ScheduleView } from './ProgramWeekScheduleScreen'

const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

/** The move line's action when the week's free days fall in another month. */
export const MONTH_WEEK_VIEW_ACTION = 'Use the Week view'

const CELL_HEIGHT = 60
const CELL_WIDTH = `${100 / 7}%` as const
const TODAY_RING = 36

type Cell = { date: number; weekday: number } | null

function monthWeeks(month: Pick<MonthScheduleData, 'firstWeekday' | 'days'>): Cell[][] {
  const cells: Cell[] = []
  for (let i = 0; i < month.firstWeekday; i++) cells.push(null)
  for (let date = 1; date <= month.days; date++) {
    cells.push({ date, weekday: (month.firstWeekday + date - 1) % 7 })
  }
  while (cells.length % 7 !== 0) cells.push(null)
  const weeks: Cell[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

function DayCell({
  cell,
  month,
  onSelectDate,
  onDropOnDate,
  testID,
}: {
  cell: Cell
  month: MonthScheduleData
  onSelectDate?: (date: number) => void
  onDropOnDate?: (date: number) => void
  testID: string
}) {
  const roles = useSystemRoles()
  if (!cell) return <YStack width={CELL_WIDTH} minH={CELL_HEIGHT} />

  const { date, weekday } = cell
  const isToday = date === month.today
  const isDone = month.done.includes(date)
  const upcoming = month.upcoming[date]
  const hasSession = isToday || isDone || Boolean(upcoming)
  const isSelected = month.selectedDate === date
  // While a workout is picked up, a free date from today on is where it can go.
  const isDrop = Boolean(month.moving && month.dropDates?.[date] && onDropOnDate)
  const status = isToday ? 'Today' : isDone ? 'Done' : upcoming ? upcoming : null
  const label = `${WEEKDAY_NAMES[weekday]}, ${month.monthShort} ${date}${status ? `, ${status}` : ''}`

  if (isDrop) {
    const movingName = month.selected?.name ?? 'workout'
    return (
      <Pressable
        onPress={() => onDropOnDate?.(date)}
        testID={`${testID}-drop-${date}`}
        accessibilityRole="button"
        accessibilityLabel={`Move ${movingName} to ${WEEKDAY_NAMES[weekday]}, ${month.monthShort} ${date}`}
        style={{ width: CELL_WIDTH, minHeight: CELL_HEIGHT }}
      >
        <YStack width="100%" minH={CELL_HEIGHT} items="center" pt="$1" pointerEvents="none">
          <YStack
            width={TODAY_RING}
            height={TODAY_RING}
            rounded={TODAY_RING / 2}
            borderWidth={1.5}
            borderStyle="dashed"
            borderColor={roles.marker}
            items="center"
            justify="center"
          >
            <Body numeric>{String(date)}</Body>
          </YStack>
        </YStack>
      </Pressable>
    )
  }

  const inner = (
    <YStack
      width="100%"
      minH={CELL_HEIGHT}
      items="center"
      pt="$1"
      gap="$0.5"
      pointerEvents={hasSession && onSelectDate ? 'none' : 'auto'}
    >
      <YStack
        width={TODAY_RING}
        height={TODAY_RING}
        rounded={TODAY_RING / 2}
        borderWidth={isToday || isSelected ? 2 : 0}
        borderColor={isToday || isSelected ? roles.marker : 'transparent'}
        items="center"
        justify="center"
      >
        <Body numeric fontWeight={isToday || isSelected || upcoming ? '700' : '400'}>
          {String(date)}
        </Body>
      </YStack>
      {isToday ? (
        <View aria-hidden width={5} height={5} rounded={3} bg={roles.marker} />
      ) : isDone ? (
        <YStack aria-hidden>
          <Check size={12} color={roles.words} />
        </YStack>
      ) : upcoming ? (
        <Caption text="center" testID={`${testID}-upcoming-${date}`}>
          {upcoming}
        </Caption>
      ) : null}
    </YStack>
  )

  if (hasSession && onSelectDate) {
    return (
      <Pressable
        onPress={() => onSelectDate(date)}
        testID={`${testID}-date-${date}`}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: isSelected }}
        style={{ width: CELL_WIDTH, minHeight: CELL_HEIGHT }}
      >
        {inner}
      </Pressable>
    )
  }

  return (
    <YStack
      width={CELL_WIDTH}
      minH={CELL_HEIGHT}
      testID={`${testID}-date-${date}`}
      accessible
      accessibilityLabel={label}
    >
      {inner}
    </YStack>
  )
}

export interface ProgramMonthScreenProps extends MonthScheduleData {
  sport?: Sport | string
  scheme?: Scheme
  onBack?: () => void
  onChangeView?: (view: ScheduleView) => void
  onPreviousMonth?: () => void
  onNextMonth?: () => void
  onSelectDate?: (date: number) => void
  onOpenWorkout?: () => void
  /** Picks the selected workout up; the free dates then take a tap. */
  onReschedule?: () => void
  /** While moving: a free date was tapped. */
  onDropOnDate?: (date: number) => void
  onCancelMove?: () => void
  onSelectTab?: (tab: SystemTabId) => void
  testID?: string
}

function ProgramMonthInner({
  sport,
  scheme,
  onBack,
  onChangeView,
  onPreviousMonth,
  onNextMonth,
  onSelectDate,
  onOpenWorkout,
  onReschedule,
  onDropOnDate,
  onCancelMove,
  onSelectTab,
  testID,
  ...month
}: Required<Pick<ProgramMonthScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<ProgramMonthScreenProps, 'sport' | 'scheme' | 'testID'>) {
  const roles = useSystemRoles()
  const weeks = monthWeeks(month)
  const selected = month.selected

  return (
    <TrainingScreen
      sport={sport}
      scheme={scheme}
      ground="instrument"
      activeTab="program"
      onSelectTab={onSelectTab}
      testID={testID}
    >
      <YStack gap="$3">
        <ScheduleTopBar view="month" onChangeView={onChangeView} onBack={onBack} testID={testID} />
        <PeriodNavigator
          title={month.label}
          supporting={month.phaseLabel}
          unit="month"
          onPrevious={onPreviousMonth}
          onNext={onNextMonth}
          testID={testID}
        />
      </YStack>

      <YStack testID={`${testID}-grid`}>
        <XStack pb="$2" aria-hidden>
          {WEEKDAY_LETTERS.map((letter, index) => (
            <Caption
              key={`${letter}-${index}`}
              width={CELL_WIDTH}
              text="center"
              testID={`${testID}-weekday-${index}`}
            >
              {letter}
            </Caption>
          ))}
        </XStack>
        {weeks.map((week, row) => (
          <YStack key={row}>
            {row > 0 ? <Divider sport={sport} scheme={scheme} /> : null}
            <XStack pt="$1.5">
              {week.map((cell, column) => (
                <DayCell
                  key={cell ? cell.date : `empty-${row}-${column}`}
                  cell={cell}
                  month={month}
                  onSelectDate={month.moving ? undefined : onSelectDate}
                  onDropOnDate={onDropOnDate}
                  testID={testID}
                />
              ))}
            </XStack>
          </YStack>
        ))}
      </YStack>

      {selected ? (
        <ListCard testID={`${testID}-selected-day`}>
          <YStack px="$4" pt="$3" pb="$1" gap="$1">
            <Caption numeric>{selected.label}</Caption>
            <Pressable
              onPress={onOpenWorkout}
              accessibilityRole="button"
              accessibilityLabel={`${selected.name}${selected.meta ? `, ${selected.meta.replace(' · ', ', ')}` : ''}. Open workout.`}
              style={{ ...ROW_PRESS, minHeight: MIN_TOUCH }}
            >
              <XStack items="center" gap="$3" pointerEvents="none">
                <YStack flex={1} gap="$0.5">
                  <SectionTitle accessibilityRole="text">{selected.name}</SectionTitle>
                  {selected.meta ? <Supporting numeric>{selected.meta}</Supporting> : null}
                </YStack>
                <YStack aria-hidden>
                  <ChevronRight size={18} color={roles.words} />
                </YStack>
              </XStack>
            </Pressable>
            <Divider sport={sport} scheme={scheme} />
            {month.moving && month.moveInWeekView ? (
              // The week's free days are in the month before or after: the
              // Week view opens on that week with the workout still picked up.
              <YStack gap="$1">
                <Supporting testID={`${testID}-move-hint`}>{month.moveHint}</Supporting>
                <XStack items="center" justify="space-between" gap="$3">
                  <TextAction
                    label={MONTH_WEEK_VIEW_ACTION}
                    accessibilityLabel={`Move ${selected.name} in the Week view`}
                    onPress={() => onChangeView?.('week')}
                    testID={`${testID}-move-in-week`}
                  />
                  <TextAction
                    label="Cancel"
                    onPress={onCancelMove}
                    testID={`${testID}-cancel-move`}
                  />
                </XStack>
              </YStack>
            ) : month.moving ? (
              <XStack items="center" justify="space-between" gap="$3">
                <Supporting flex={1} testID={`${testID}-move-hint`}>
                  {month.moveHint ?? MONTH_MOVE_HINT}
                </Supporting>
                <TextAction
                  label="Cancel"
                  onPress={onCancelMove}
                  testID={`${testID}-cancel-move`}
                />
              </XStack>
            ) : selected.canMove !== false ? (
              <TextAction
                label="Reschedule"
                onPress={onReschedule}
                testID={`${testID}-reschedule`}
              />
            ) : null}
          </YStack>
        </ListCard>
      ) : null}
    </TrainingScreen>
  )
}

/**
 * Program month view (Instrument). No play. The month with done days in the
 * words, today ringed in `marker`, and the selected day's workout.
 */
export function ProgramMonthScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'program-month',
  ...rest
}: ProgramMonthScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <ProgramMonthInner sport={sport} scheme={scheme} testID={testID} {...rest} />
    </SystemThemeProvider>
  )
}
