import {
  isoDate,
  sessionMeta,
  shortDateLabel,
  type CalendarDataInput,
  type CalendarWorkoutInput,
} from './trainingScreens'

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
const WEEKDAY_LONG = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const

/** How far ahead a rest day looks for the next workout. */
const NEXT_WORKOUT_HORIZON_DAYS = 28

/**
 * - `rest`: nothing on the calendar.
 * - `planned`: a workout on the plan, not saved yet (a past one included: it
 *   was planned and isn't logged).
 * - `started`: a workout with a session open now.
 * - `saved`: every workout on the day is saved.
 */
export type JournalDayStatus = 'rest' | 'planned' | 'started' | 'saved'

export interface JournalDay {
  /** Local YYYY-MM-DD. */
  key: string
  /** `Mon` */
  weekday: string
  /** Day of the month. */
  date: number
  status: JournalDayStatus
  isToday: boolean
  /** The workouts on the day, in calendar order. */
  names: readonly string[]
  /** One line for VoiceOver: `Monday, Dec 21, today. Planned: Lower Body Foundation.` */
  spoken: string
}

export type JournalFocus =
  | {
      kind: 'workout'
      /** `Today · Monday, Dec 21` */
      eyebrow: string
      title: string
      /** `45 min · 5 exercises`, or why it can't start yet. */
      body: string
    }
  | {
      kind: 'rest'
      /** `Recovery day · Tuesday, Dec 22` */
      eyebrow: string
      title: string
      /** `Your next workout is Upper Push/Pull on Wednesday.` */
      body: string
    }
  | { kind: 'no-plan'; eyebrow: string; title: string; body: string }

export interface HistoryJournal {
  /** `This week · Dec 21–27` */
  rangeLabel: string
  /** Monday to Sunday. Empty when there is no plan. */
  days: readonly JournalDay[]
  focus: JournalFocus
  /** Where the one button goes: Today for a workout or no plan, Program's week on a rest day. */
  action: { label: string; target: 'today' | 'program' }
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

/** The Monday that starts the week holding `date` (local time). */
export function mondayOf(date: Date): Date {
  return addDays(date, -((date.getDay() + 6) % 7))
}

/** `Dec 21–27`, `Dec 28 – Jan 3`. */
export function journalRangeLabel(monday: Date): string {
  const sunday = addDays(monday, 6)
  const start = `${MONTH_SHORT[monday.getMonth()]} ${monday.getDate()}`
  return monday.getMonth() === sunday.getMonth()
    ? `${start}–${sunday.getDate()}`
    : `${start} – ${MONTH_SHORT[sunday.getMonth()]} ${sunday.getDate()}`
}

function longDate(date: Date): string {
  return `${WEEKDAY_LONG[date.getDay()]}, ${MONTH_SHORT[date.getMonth()]} ${date.getDate()}`
}

function dayStatus(workouts: readonly CalendarWorkoutInput[]): JournalDayStatus {
  if (workouts.length === 0) return 'rest'
  if (workouts.every((w) => w.isCompleted)) return 'saved'
  if (workouts.some((w) => !w.isCompleted && w.isInProgress)) return 'started'
  return 'planned'
}

const STATUS_WORD: Record<JournalDayStatus, string> = {
  rest: 'Rest day',
  planned: 'Planned',
  started: 'Started',
  saved: 'Saved',
}

function spokenDay(date: Date, status: JournalDayStatus, isToday: boolean, names: string[]) {
  const when = `${longDate(date)}${isToday ? ', today' : ''}`
  return status === 'rest'
    ? `${when}. Rest day.`
    : `${when}. ${STATUS_WORD[status]}: ${names.join(', ')}.`
}

/** The first workout not saved yet after `from`, within the horizon. */
function nextWorkout(
  calendar: CalendarDataInput,
  from: Date
): { date: Date; workout: CalendarWorkoutInput } | null {
  for (let i = 1; i <= NEXT_WORKOUT_HORIZON_DAYS; i++) {
    const date = addDays(from, i)
    const workout = calendar[isoDate(date)]?.workouts.find((w) => !w.isCompleted)
    if (workout) return { date, workout }
  }
  return null
}

/**
 * The journal for the week holding `now`. `calendar` is
 * `getFullProgramCalendar().calendarData`; null when the athlete has no plan.
 */
export function historyJournalFrom(input: {
  calendar: CalendarDataInput | null
  now: Date
}): HistoryJournal {
  const today = new Date(input.now.getFullYear(), input.now.getMonth(), input.now.getDate())
  const monday = mondayOf(today)
  const rangeLabel = `This week · ${journalRangeLabel(monday)}`
  const calendar = input.calendar

  if (!calendar) {
    return {
      rangeLabel,
      days: [],
      focus: {
        kind: 'no-plan',
        eyebrow: `Today · ${longDate(today)}`,
        title: 'No plan yet',
        body: 'Set up your plan on Today. Your training week shows here.',
      },
      action: { label: 'Go to Today', target: 'today' },
    }
  }

  const todayISO = isoDate(today)
  const days: JournalDay[] = []
  for (let i = 0; i < 7; i++) {
    const date = addDays(monday, i)
    const key = isoDate(date)
    const workouts = calendar[key]?.workouts ?? []
    const status = dayStatus(workouts)
    const names = workouts.map((w) => w.name)
    const isToday = key === todayISO
    days.push({
      key,
      weekday: WEEKDAY_SHORT[date.getDay()],
      date: date.getDate(),
      status,
      isToday,
      names,
      spoken: spokenDay(date, status, isToday, names),
    })
  }

  const unfinished = calendar[todayISO]?.workouts.filter((w) => !w.isCompleted) ?? []
  const todayWorkout =
    unfinished.find((w) => w.isInProgress) ?? unfinished.find((w) => !w.isLocked) ?? unfinished[0]
  if (todayWorkout) {
    return {
      rangeLabel,
      days,
      focus: {
        kind: 'workout',
        eyebrow: `Today · ${longDate(today)}`,
        title: todayWorkout.name,
        body: todayWorkout.isLocked
          ? `${todayWorkout.name} is locked until its phase opens.`
          : sessionMeta({
              minutes: todayWorkout.estimatedDurationMinutes,
              exerciseCount: todayWorkout.exerciseCount,
            }),
      },
      action: todayWorkout.isLocked
        ? { label: 'View the week', target: 'program' }
        : { label: 'Go to today’s workout', target: 'today' },
    }
  }

  const savedToday = (calendar[todayISO]?.workouts.length ?? 0) > 0
  const next = nextWorkout(calendar, today)
  const sunday = addDays(monday, 6)
  const nextWhen = next
    ? next.date.getTime() <= sunday.getTime()
      ? WEEKDAY_LONG[next.date.getDay()]
      : shortDateLabel(next.date)
    : null
  return {
    rangeLabel,
    days,
    focus: {
      kind: 'rest',
      eyebrow: `${savedToday ? 'Today' : 'Recovery day'} · ${longDate(today)}`,
      title: savedToday ? 'Today’s workout is saved' : 'Take today to recover',
      body: next
        ? `Your next workout is ${next.workout.name} on ${nextWhen}.`
        : 'No more workouts are on your calendar yet.',
    },
    action: { label: 'View the week', target: 'program' },
  }
}
