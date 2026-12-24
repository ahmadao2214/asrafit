/**
 * The data contract for the Today and Program screens
 * (components/screens/training), and the pure mapping from the Convex
 * queries the routes make onto it.
 *
 * Every count here comes from data. Season length is not decided, so no
 * function writes a fixed number of weeks.
 */
import type { Phase } from '../types'
import { normalizeExerciseOrder, savedOrderOf } from './executionOrder'
import { sessionMinutes, type HistorySession } from './historyScreen'
import { dateOf, dayLabel, dayOf, monthGrid, monthOf } from './monthCalendar'
import { PHASES } from './phase'
import { phaseStep, phaseWord, programWeek } from './sportScreen'
import { activeSeconds } from './sessionTiming'
import { countMainExercises, todayHeading } from './today'
import type { PhaseName } from './todayScorebug'
import { dateToDayNumber } from './weeksOnPlan'
import type { WorkoutSlot } from './workoutSlot'

// ─────────────────────────────────────────────────────────────────────────────
// CONTRACT
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The plan week, and the phase with its position. The scorebug itself shows
 * only the week (DESIGN.md, "The scorebug").
 */
export interface ScorebugData {
  readonly week: number
  readonly phase: PhaseName
  readonly phaseStep: number
  readonly phaseOf: number
}

/** Today's workout card. The week is on the date row, not the card. */
export interface TodayWorkoutData {
  readonly name: string
  readonly minutes: number | null
  readonly exerciseCount: number
  /** Finished already. The one button then opens the workout. */
  readonly done: boolean
  /** "~10 min · 15 exercises" for the warm-up row, or null when there is none. */
  readonly warmup?: string | null
  /** The first main lift, in the order the session will run: the scoreboard's ticker line. */
  readonly firstLift?: string | null
  /** Once done, what the logged session took. Null when no session says how. */
  readonly final?: TodayFinal | null
}

/** A logged session's totals, for the FINAL board. */
export interface TodayFinal {
  /** Whole seconds the session took, when the server saved it. */
  readonly durationSeconds: number | null
  /** Main lifts logged (skipped ones left out). */
  readonly exercisesDone: number
  /** Main lifts in the session. */
  readonly exercisesTotal: number
}

/** A session still to do after today's, as on the Up next row. */
export interface UpNextData {
  /** "FRI" */
  readonly dayShort: string
  /** "Friday", for the screen reader. */
  readonly dayName: string
  readonly date: number
  /** "Jan", when it is a week or more away: the weekday alone doesn't say which one. */
  readonly month: string | null
  /** Local YYYY-MM-DD. */
  readonly dateISO: string
  readonly name: string
  /** "40 min · 5 exercises", and "· Today" when it is due today, as on Program. */
  readonly meta: string
  readonly templateId?: string
  /** Which week's copy of the workout, for a phase that repeats it. */
  readonly slot?: WorkoutSlot
  /** For the OFF DAY readout. */
  readonly exerciseCount?: number
}

/** A finished phase waiting on the check-in. */
export interface CheckInData {
  readonly phase: PhaseName
  /** The phase the check-in can unlock; null after the last phase. */
  readonly next: PhaseName | null
  /** That phase's first week, in day order, shown locked until the check-in. */
  readonly preview: readonly PhasePreviewRow[]
}

/** One session of the next phase's first week, as Today previews it. */
export interface PhasePreviewRow {
  readonly templateId: string
  readonly name: string
  /** "45 min · 5 exercises" */
  readonly meta: string
}

/**
 * The check-in Today offers when a phase is over: the next phase, and its
 * first week's sessions from the program calendar (where they sit locked).
 */
export function checkInFrom(
  phase: Phase | string,
  calendar: CalendarDataInput | null | undefined
): CheckInData {
  const nextPhase = PHASES[PHASES.indexOf(phase as Phase) + 1] ?? null
  const byDay = new Map<number, CalendarWorkoutInput>()
  if (nextPhase && calendar) {
    for (const iso of Object.keys(calendar).sort()) {
      for (const w of calendar[iso].workouts) {
        if (w.phase === nextPhase && w.week === 1 && !byDay.has(w.day)) byDay.set(w.day, w)
      }
    }
  }
  return {
    phase: phaseWord(phase),
    next: nextPhase ? phaseWord(nextPhase) : null,
    preview: [...byDay.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, w]) => ({
        templateId: w.templateId,
        name: w.name,
        meta: sessionMeta({ minutes: w.estimatedDurationMinutes, exerciseCount: w.exerciseCount }),
      })),
  }
}

/** Everything Today shows. A null scorebug means there is no program yet. */
export interface TodayData {
  readonly dateLabel: string
  readonly scorebug: ScorebugData | null
  /** Null on a day with no session to do (a rest day). */
  readonly workout: TodayWorkoutData | null
  readonly upNext: UpNextData | null
  /** The next two sessions to do (the first is `upNext`): the schedule under the board. */
  readonly upcoming?: readonly UpNextData[]
  readonly checkIn?: CheckInData | null
}

export type PausedLiftStatus = 'done' | 'next' | 'later'

export interface PausedLift {
  readonly id: string
  readonly name: string
  /** "4 × 6" */
  readonly prescription: string
  /** The working load, shown on the Next line ("30 lb each side"). */
  readonly load?: string | null
  readonly status: PausedLiftStatus
}

/** Today with a paused session. */
export interface TodayPausedData {
  readonly dateLabel: string
  readonly scorebug: ScorebugData | null
  readonly workoutName: string
  readonly doneCount: number
  readonly total: number
  readonly elapsedMinutes: number
  readonly lifts: readonly PausedLift[]
  /**
   * The session's clock, read honestly: `pausedAt` set means the athlete
   * paused it (the clock stands still); unset means it is running (LIVE).
   */
  readonly clock?: SessionClockData | null
}

/** The fields the active-time clock needs (hooks/useSessionClock.ts). */
export interface SessionClockData {
  readonly startedAt: number
  readonly pausedAt?: number
  readonly pausedSeconds?: number
}

export type SeasonWeekStatus = 'done' | 'current' | 'upcoming'

/** One session on Program's week card. */
export interface SeasonSession {
  readonly key: string
  readonly templateId: string
  /** Which week's copy of the workout, for a phase that repeats it. */
  readonly slot?: WorkoutSlot
  /** "WED" */
  readonly day: string
  readonly date: number
  /** "Jan", when the day is outside its week's own dates. */
  readonly month: string | null
  /** Local YYYY-MM-DD. */
  readonly dateISO: string
  /** "Wed, Nov 25", for the screen reader. */
  readonly dateLabel: string
  readonly name: string
  /** "45 min · 5 exercises" */
  readonly meta: string
  /** Done or Today; nothing for the rest. */
  readonly status: 'done' | 'today' | null
}

/** Build, Train or Sharpen on the season slider, in plan weeks. */
export interface SeasonPhase {
  readonly phase: Phase
  readonly word: PhaseName
  /** First and last plan week. */
  readonly from: number
  readonly to: number
  /** The athlete's own phase. */
  readonly current: boolean
  /** Not unlocked yet: its check-in is still ahead. */
  readonly locked: boolean
  /** "Unlocks after your Build check-in.", when locked. */
  readonly lockNote: string | null
}

/** One week of the plan: a step on the season slider and the card it shows. */
export interface SeasonWeek {
  /** The week of the whole plan, as the scorebug counts it. */
  readonly week: number
  readonly phase: Phase
  readonly word: PhaseName
  readonly status: SeasonWeekStatus
  readonly locked: boolean
  /** Its first date (YYYY-MM-DD); null when no date is known. */
  readonly start: string | null
  /** "Nov 29 – Dec 5", seven days from `start`. */
  readonly range: string | null
  /** Today falls inside `range`. */
  readonly holdsToday: boolean
  readonly sessions: readonly SeasonSession[]
}

/** Every week of the plan, for the season slider. No total is ever written out. */
export interface SeasonData {
  /** The athlete's own plan week (the scorebug's). */
  readonly currentWeek: number
  readonly phases: readonly SeasonPhase[]
  readonly weeks: readonly SeasonWeek[]
}

/** The week card under the slider, for one plan week. */
export interface SeasonWeekCard {
  readonly week: number
  /** The athlete's own week (its card offers no "Back to this week"). */
  readonly thisWeek: boolean
  /**
   * "This week · Nov 29 – Dec 5" on the athlete's own week while today falls
   * in its dates; just "Jan 4 – Jan 10" on any other (and on the athlete's
   * own week once the calendar has moved past it or not reached it): the
   * scorebug above already shows the week's number. "Week 7" when the week
   * has no dates.
   */
  readonly title: string
  /** The title as a screen reader hears it, with the week's number: "Week 7 · Jan 4 – Jan 10". */
  readonly label: string
  readonly word: PhaseName
  readonly status: SeasonWeekStatus
  readonly locked: boolean
  /** "Unlocks after your Train check-in.", when locked. */
  readonly lockNote: string | null
  /** Why it is locked, for the lock's tip: one plain sentence, when locked. */
  readonly lockWhy: string | null
  readonly sessions: readonly SeasonSession[]
  /** The slider's spoken value: "Week 7, Sharpen, locked". */
  readonly spoken: string
}

/** Program: the scorebug, the season's weeks for the slider and its week card. */
export interface ProgramData {
  readonly scorebug: ScorebugData
  readonly season: SeasonData
  /** A one-off line under the scorebug, such as the welcome visit's "Up next". */
  readonly notice?: string | null
}

/** Why a workout stays on its day: done, its phase locked, or the session under way. */
export type ScheduleFixed = 'done' | 'locked' | 'in-progress'

interface ScheduleRow {
  key: string
  /** "THU" */
  day: string
  date: number
  /** Local YYYY-MM-DD. */
  dateISO: string
  /** "Thu, Nov 26" */
  dateLabel: string
  /** Before today: nothing can move here. */
  past: boolean
}

/** A workout on the schedule. */
export interface ScheduleSession extends ScheduleRow {
  kind: 'session'
  name: string
  meta: string
  status: 'done' | 'today' | 'scheduled'
  /** Why it can't move, when it can't. */
  fixed?: ScheduleFixed
  /** Another workout was finished on its day: no other can trade into it. */
  besideDone?: boolean
  templateId: string
  /** The plan slot, which the move mutation names. */
  slot?: WorkoutSlot
  /** A logged workout's session (a Redo): it opens that review. */
  sessionId?: string
}

/** One row of the schedule: a workout, or a day without one. */
export type ScheduleDay = (ScheduleRow & { kind: 'rest' }) | ScheduleSession

/** One calendar week of the schedule. */
export interface WeekScheduleData {
  /** "Nov 22 – 28, 2026" */
  readonly title: string
  /** "Week 4 of 4", or null when every workout this week was planned for another one. */
  readonly supporting: string | null
  readonly days: readonly ScheduleDay[]
}

/** One month of the schedule, in day and month numbers (lib/monthCalendar). */
export interface MonthScheduleData {
  readonly today: number
  /** The first workout's day, and the last day that can be reached from here. */
  readonly firstDay: number
  readonly lastDay: number
  readonly month: number
  /** The day whose workouts are listed under the calendar. */
  readonly selectedDay: number | null
  /** Every day from `firstDay`'s month to `lastDay`. */
  readonly days: readonly ScheduleDay[]
  /** What the athlete did: finished workouts, then ones not finished. */
  readonly log: readonly LoggedWorkout[]
}

/** A workout done, or started and not finished, on the day it happened. */
export interface LoggedWorkout extends Pick<
  HistorySession,
  'id' | 'name' | 'day' | 'dateLabel' | 'minutes' | 'status'
> {
  templateId: string
  slot?: WorkoutSlot
  /** A finished workout's session, for its review; an older backend sends none. */
  sessionId?: string
  /**
   * The workout still to do that this one was a start on, when that is on the
   * same day: they are one workout, so the calendar draws and lists it once.
   */
  plan?: ScheduleSession
}

/** The move under way, the same on the Week and Month views. */
export interface ScheduleMoveState {
  /** The workout picked up with Move, wherever it is on the calendar. */
  readonly picked: ScheduleSession | null
  /** Why the last move didn't happen, or didn't save. */
  readonly notice: string | null
  /** A move is on its way to the server; the next one waits for it. */
  readonly saving: boolean
}

/** While the last move is still saving, a new one waits. */
export const WEEK_SAVING = 'Saving the last move…'

/** Where a picked-up workout can go: a free day (move) or another workout (swap). */
export interface ScheduleTarget {
  readonly kind: 'move' | 'swap'
  /** The key of the row that takes it. */
  readonly key: string
  /** The date the workout moves to, and its label: "Thu, Nov 26". */
  readonly dateISO: string
  readonly dateLabel: string
  /** What the target says: "Move to Thu, Nov 26" / "Swap with Upper Push/Pull". */
  readonly label: string
  /** The same for a screen reader, with a swap's day. */
  readonly spoken: string
  /** The workout it trades places with, on a swap. */
  readonly swap?: { readonly name: string; readonly slot: WorkoutSlot }
}

// ─────────────────────────────────────────────────────────────────────────────
// QUERY SHAPES (the parts the mapping reads)
// ─────────────────────────────────────────────────────────────────────────────

/** `api.userPrograms.getCurrentProgramState` */
export interface ProgramStateInput {
  phase: Phase | string
  week: number
  day: number
  weeksPerPhase?: number | null
  seasonStartsAt?: number | null
  sportName?: string | null
}

/** A prescription row of a template, as `getTodayWorkout` or `getWorkoutWithScaling` returns it. */
export interface PrescriptionInput {
  exerciseId: string
  sets: number
  reps: string
  scaledSets?: number
  scaledReps?: string
  targetWeight?: number
  orderIndex?: number
  section?: string
  notes?: string
  exercise?: { name?: string } | null
}

/** `api.scheduleOverrides.getTodayWorkout` */
export interface TodayWorkoutInput {
  _id: string
  name: string
  estimatedDurationMinutes?: number
  exercises: readonly PrescriptionInput[]
  /** Finished already: there is nothing to start. */
  done: boolean
  /** The copy it is; null when no slot of the plan holds it. */
  slot?: WorkoutSlot | null
  /** An order set for it before starting. */
  plannedOrder?: number[]
}

/** `api.gppWorkoutSessions.getCurrentSession` (and `getSessionForTemplate`). */
export interface SessionInput {
  _id: string
  templateId: string
  status: string
  startedAt: number
  pausedAt?: number
  pausedSeconds?: number
  exercises: readonly { completed: boolean; skipped?: boolean }[]
  exerciseOrder?: readonly number[]
  templateSnapshot?: { name: string } | null
  template?: { name?: string } | null
}

/** One workout on a date of `api.workoutCalendar.getFullProgramCalendar`. */
export interface CalendarWorkoutInput {
  templateId: string
  name: string
  phase: Phase | string
  week: number
  day: number
  exerciseCount: number
  estimatedDurationMinutes: number
  isCompleted: boolean
  /** The day it was done. */
  completedOnDate?: string
  isToday?: boolean
  isInProgress?: boolean
  isLocked?: boolean
  /** The day a finished workout was planned for, when it was done on another one. */
  plannedDate?: string
  /** An unfinished workout's own date, before the athlete moved it. */
  movedFrom?: string
  /** A logged workout that is not one of the plan's slots (a Redo): history only. */
  loggedOnly?: boolean
  /** A finished workout's session; an older backend sends none, or only a `loggedOnly` row's. */
  sessionId?: string
  /** How long a finished workout took, when its session saved it. */
  totalDurationSeconds?: number
}

/** One of `getFullProgramCalendar().unfinished`: started, never finished, and not Today's to resume. */
export interface UnfinishedWorkoutInput {
  sessionId: string
  templateId: string
  slot?: WorkoutSlot
  name: string
  /** The day it was started. */
  date: string
}

/** `getFullProgramCalendar().calendarData`: ISO date → that day's workouts. */
export type CalendarDataInput = Readonly<
  Record<string, { workouts: readonly CalendarWorkoutInput[] }>
>

// ─────────────────────────────────────────────────────────────────────────────
// DATES (by hand, so nothing depends on the device's Intl data)
// ─────────────────────────────────────────────────────────────────────────────

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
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
const MONTH_NAMES = [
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

/** Local YYYY-MM-DD. */
export function isoDate(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${m}-${d}`
}

/**
 * The athlete's day, for the Convex functions that take `athleteDayArgs`: the
 * device's date and its UTC offset, so "today" and "the past" are the
 * athlete's, not the server's (UTC) day.
 */
export function athleteDayOf(now: Date): {
  today: string
  timezoneOffsetMinutes: number
} {
  return {
    today: isoDate(now),
    timezoneOffsetMinutes: now.getTimezoneOffset(),
  }
}

/** Midnight on a local YYYY-MM-DD. */
export function fromISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

/** The Sunday that starts the week holding `date`. */
export function weekStart(date: Date): Date {
  return addDays(date, -date.getDay())
}

/** "Nov 22 – 28, 2026", "Nov 29 – Dec 5, 2026", or "Dec 27, 2026 – Jan 2, 2027". */
export function weekRangeLabel(start: Date): string {
  const end = addDays(start, 6)
  const s = `${MONTH_SHORT[start.getMonth()]} ${start.getDate()}`
  if (start.getFullYear() !== end.getFullYear()) {
    return `${s}, ${start.getFullYear()} – ${MONTH_SHORT[end.getMonth()]} ${end.getDate()}, ${end.getFullYear()}`
  }
  const e =
    start.getMonth() === end.getMonth()
      ? `${end.getDate()}`
      : `${MONTH_SHORT[end.getMonth()]} ${end.getDate()}`
  return `${s} – ${e}, ${end.getFullYear()}`
}

/** "Wed, Nov 25" */
export function shortDateLabel(date: Date): string {
  return `${DAY_SHORT[date.getDay()]}, ${MONTH_SHORT[date.getMonth()]} ${date.getDate()}`
}

// ─────────────────────────────────────────────────────────────────────────────
// SMALL PIECES
// ─────────────────────────────────────────────────────────────────────────────

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

/** "45 min · 5 exercises". A zero part is left out. */
export function sessionMeta({
  minutes,
  exerciseCount,
}: {
  minutes?: number | null
  exerciseCount?: number
}): string {
  const parts: string[] = []
  if (minutes && minutes > 0) parts.push(`${minutes} min`)
  if (exerciseCount && exerciseCount > 0) parts.push(plural(exerciseCount, 'exercise', 'exercises'))
  return parts.join(' · ')
}

/** "4 × 6" */
export function prescriptionLine(sets: number, reps: string): string {
  return `${sets} × ${reps}`
}

/** A short calendar-cell label: the first word of the workout's name, e.g. "Upper". */
export function monthCellLabel(name: string): string {
  const short = name.split(' - ')[0].trim()
  return short.split(/\s+/)[0] ?? short
}

function weeksPerPhaseOf(state: ProgramStateInput): number {
  const w = state.weeksPerPhase ?? 4
  return w > 0 ? w : 4
}

function toPhase(phase: Phase | string): Phase {
  return phase === 'SPP' || phase === 'SSP' ? phase : 'GPP'
}

/** A calendar workout's plan slot. */
function slotOf(workout: Pick<CalendarWorkoutInput, 'phase' | 'week' | 'day'>): WorkoutSlot {
  return { phase: toPhase(workout.phase), week: workout.week, day: workout.day }
}

/**
 * What a schedule row opens: its slot's workout, or for a logged workout (a
 * Redo) that session, whose week and day here are only its template's.
 */
function opensOf(workout: CalendarWorkoutInput): { slot?: WorkoutSlot; sessionId?: string } {
  return workout.loggedOnly ? { sessionId: workout.sessionId } : { slot: slotOf(workout) }
}

function isMain(ex: { section?: string; notes?: string }): boolean {
  return ex.section !== 'warmup' && !(!ex.section && ex.notes === 'Warmup')
}

// ─────────────────────────────────────────────────────────────────────────────
// SCOREBUG
// ─────────────────────────────────────────────────────────────────────────────

/** The scorebug from the program state: plan week and phase step of three. */
export function scorebugFrom(state: ProgramStateInput): ScorebugData {
  const weeksPerPhase = weeksPerPhaseOf(state)
  return {
    week: programWeek(state.phase, state.week, weeksPerPhase),
    phase: phaseWord(state.phase),
    phaseStep: phaseStep(state.phase),
    phaseOf: PHASES.length,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// TODAY
// ─────────────────────────────────────────────────────────────────────────────

/** Today's session as the route reads it: its status, and once logged, its totals. */
export interface TodaySessionInput {
  status: string
  startedAt?: number
  completedAt?: number
  totalDurationSeconds?: number
  exercises?: readonly { completed: boolean; skipped?: boolean }[]
  exerciseOrder?: number[]
}

/** The first main lift in the order the session runs (a saved order wins over the template's). */
export function firstLiftOf(
  workout: Pick<TodayWorkoutInput, 'exercises' | 'plannedOrder'>,
  session?: Partial<Pick<TodaySessionInput, 'status' | 'exerciseOrder'>> | null
): string | null {
  const order = normalizeExerciseOrder(savedOrderOf(workout, session), workout.exercises)
  for (const index of order) {
    const ex = workout.exercises[index]
    if (ex && isMain(ex)) return ex.exercise?.name ?? null
  }
  return null
}

/** A completed session's totals: time taken and main lifts logged. Null until it is completed. */
export function todayFinalFrom(
  workout: Pick<TodayWorkoutInput, 'exercises'>,
  session: TodaySessionInput | null | undefined
): TodayFinal | null {
  if (session?.status !== 'completed') return null
  const seconds =
    session.totalDurationSeconds ??
    (session.completedAt && session.startedAt
      ? Math.round((session.completedAt - session.startedAt) / 1000)
      : null)
  let done = 0
  let total = 0
  workout.exercises.forEach((ex, index) => {
    if (!isMain(ex)) return
    total += 1
    const logged = session.exercises?.[index]
    if (logged?.completed && !logged.skipped) done += 1
  })
  return {
    durationSeconds: seconds !== null && seconds > 0 ? seconds : null,
    exercisesDone: done,
    exercisesTotal: total,
  }
}

/** Today's card from the server's workout, which says whether it is done, and the session for it. */
export function todayWorkoutFrom(
  workout: TodayWorkoutInput,
  session: TodaySessionInput | null | undefined
): TodayWorkoutData {
  const minutes = workout.estimatedDurationMinutes ?? null
  return {
    name: workout.name,
    minutes: minutes && minutes > 0 ? minutes : null,
    exerciseCount: countMainExercises(workout.exercises),
    done: workout.done,
    firstLift: firstLiftOf(workout, session),
    final: workout.done ? todayFinalFrom(workout, session) : null,
  }
}

/**
 * What the athlete does after today's workout: the unfinished, unlocked ones on
 * the program calendar by date, at most `count`. A missed one comes first, then
 * one due today, as Today will offer them (`todayWorkoutFor` in
 * convex/scheduleOverrides.ts). Of a phase the athlete has left, Today only
 * offers what they moved to a day still to come. `offered` is the copy Today
 * shows: another week's copy of the same workout still counts.
 */
export function upcomingFrom(
  calendar: CalendarDataInput | null | undefined,
  today: Date,
  phase: Phase | string,
  offered?: WorkoutSlot | null,
  count = 2
): UpNextData[] {
  if (!calendar) return []
  const todayISO = isoDate(today)
  const isNext = (w: CalendarWorkoutInput, iso: string) =>
    !w.isCompleted &&
    !w.isLocked &&
    !(offered && sameSlot(slotOf(w), offered)) &&
    (phaseStep(w.phase) >= phaseStep(phase) || (!!w.movedFrom && iso >= todayISO))
  return Object.keys(calendar)
    .sort()
    .flatMap((iso) =>
      calendar[iso].workouts.filter((w) => isNext(w, iso)).map((workout) => ({ iso, workout }))
    )
    .slice(0, count)
    .map(({ iso, workout }) => {
      const date = fromISO(iso)
      const daysAway = Math.abs(dateToDayNumber(iso) - dateToDayNumber(todayISO))
      const meta = sessionMeta({
        minutes: workout.estimatedDurationMinutes,
        exerciseCount: workout.exerciseCount,
      })
      return {
        dayShort: DAY_SHORT[date.getDay()].toUpperCase(),
        dayName: DAY_NAMES[date.getDay()],
        date: date.getDate(),
        month: daysAway < 7 ? null : MONTH_SHORT[date.getMonth()],
        dateISO: iso,
        name: workout.name,
        meta: iso === todayISO ? [meta, 'Today'].filter(Boolean).join(' · ') : meta,
        templateId: workout.templateId,
        slot: slotOf(workout),
        exerciseCount: workout.exerciseCount > 0 ? workout.exerciseCount : undefined,
      }
    })
}

/** Everything Today shows when no session is paused. */
export function todayFrom(input: {
  now: Date
  state: ProgramStateInput | null
  workout: TodayWorkoutInput | null | undefined
  todaySession: TodaySessionInput | null | undefined
  calendar: CalendarDataInput | null | undefined
  checkInPhase?: Phase | string | null
}): TodayData {
  const { now, state, workout } = input
  if (!state)
    return {
      dateLabel: todayHeading(now),
      scorebug: null,
      workout: null,
      upNext: null,
      upcoming: [],
      checkIn: null,
    }
  const upcoming = upcomingFrom(input.calendar, now, state.phase, workout?.slot)
  return {
    dateLabel: todayHeading(now),
    scorebug: scorebugFrom(state),
    workout: workout ? todayWorkoutFrom(workout, input.todaySession) : null,
    upNext: upcoming[0] ?? null,
    upcoming,
    checkIn: input.checkInPhase ? checkInFrom(input.checkInPhase, input.calendar) : null,
  }
}

/**
 * Today with a paused session. The lifts follow the session's order; a lift is
 * done once the session marks it completed or skipped, and the first one left
 * is next.
 */
export function todayPausedFrom(input: {
  now: Date
  state: ProgramStateInput | null
  session: SessionInput
  workout: Omit<TodayWorkoutInput, 'done'> | null | undefined
}): TodayPausedData {
  const { now, state, session } = input
  const template = input.workout && input.workout._id === session.templateId ? input.workout : null
  const prescriptions = template?.exercises ?? []
  const order = normalizeExerciseOrder(session.exerciseOrder, prescriptions)

  let nextSeen = false
  const lifts: PausedLift[] = []
  for (const index of order) {
    const ex = prescriptions[index]
    if (!ex || !isMain(ex)) continue
    const logged = session.exercises[index]
    const isDone = !!logged && (logged.completed || !!logged.skipped)
    let status: PausedLiftStatus = 'later'
    if (isDone) status = 'done'
    else if (!nextSeen) {
      status = 'next'
      nextSeen = true
    }
    lifts.push({
      id: `${ex.exerciseId}-${index}`,
      name: ex.exercise?.name ?? 'Exercise',
      prescription: prescriptionLine(ex.scaledSets ?? ex.sets, ex.scaledReps ?? ex.reps),
      status,
    })
  }

  const workoutName =
    template?.name ?? session.templateSnapshot?.name ?? session.template?.name ?? 'Your workout'
  return {
    dateLabel: todayHeading(now),
    scorebug: state ? scorebugFrom(state) : null,
    workoutName,
    doneCount: lifts.filter((l) => l.status === 'done').length,
    total: lifts.length,
    elapsedMinutes: Math.floor(activeSeconds(session, now.getTime()) / 60),
    lifts,
    clock: {
      startedAt: session.startedAt,
      ...(typeof session.pausedAt === 'number' ? { pausedAt: session.pausedAt } : null),
      ...(typeof session.pausedSeconds === 'number'
        ? { pausedSeconds: session.pausedSeconds }
        : null),
    },
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// PROGRAM
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The phases the athlete can train in. Without the server's list, every phase
 * up to the athlete's own is open and the later ones are locked.
 */
export function unlockedPhasesOf(
  state: ProgramStateInput,
  unlockedPhases?: readonly (Phase | string)[] | null
): Phase[] {
  if (unlockedPhases) return PHASES.filter((phase) => unlockedPhases.map(String).includes(phase))
  return PHASES.filter((phase) => phaseStep(phase) <= phaseStep(state.phase))
}

/** "Unlocks after your Build check-in.": a locked phase opens after the check-in that ends the phase before it. */
export function phaseUnlockNote(phase: Phase | string): string {
  const step = phaseStep(phase)
  const before = PHASES[Math.max(0, step - 2)]
  return `Unlocks after your ${phaseWord(before)} check-in.`
}

/**
 * Why a phase is locked, said once in plain words for the lock's tip:
 * "Each phase builds on the one before, so Sharpen opens once you finish
 * your Train check-in."
 */
export function phaseUnlockWhy(phase: Phase | string): string {
  const step = phaseStep(phase)
  const before = PHASES[Math.max(0, step - 2)]
  return `Each phase builds on the one before, so ${phaseWord(phase)} opens once you finish your ${phaseWord(before)} check-in.`
}

/**
 * Every week of the plan, Build to Sharpen, for Program's season slider and
 * its week card. A moved session stays in its plan week, listed on its new date.
 * A week's dates are always seven days from `weekStarts`, wherever its sessions
 * were moved or done. Without `weekStarts` they run from its first planned
 * session, and a week with nothing on the calendar takes them from the nearest
 * week that has some. Weeks before the athlete's own are
 * done; a phase not unlocked yet locks its weeks.
 */
export function seasonFrom(input: {
  today: Date
  state: ProgramStateInput
  calendar: CalendarDataInput | null | undefined
  /** From the program calendar; without it, phases after the athlete's own read as locked. */
  unlockedPhases?: readonly (Phase | string)[] | null
  /**
   * The calendar's weeks per phase, so the slider and the Week schedule
   * count the same weeks; the program state's when absent.
   */
  weeksPerPhase?: number
  /** The date each week of the plan starts on, from the calendar; an older backend sends none. */
  weekStarts?: readonly string[]
}): SeasonData {
  const weeksPerPhase =
    input.weeksPerPhase && input.weeksPerPhase > 0
      ? input.weeksPerPhase
      : weeksPerPhaseOf(input.state)
  const currentWeek = programWeek(input.state.phase, input.state.week, weeksPerPhase)
  const own = toPhase(input.state.phase)
  const open = unlockedPhasesOf(input.state, input.unlockedPhases)
  const todayISO = isoDate(input.today)

  const phases: SeasonPhase[] = PHASES.map((phase) => {
    const locked = !open.includes(phase)
    const from = (phaseStep(phase) - 1) * weeksPerPhase + 1
    return {
      phase,
      word: phaseWord(phase),
      from,
      to: from + weeksPerPhase - 1,
      current: phase === own,
      locked,
      lockNote: locked ? phaseUnlockNote(phase) : null,
    }
  })

  // Each plan week's sessions, in date order; a slot counts once.
  const byWeek = new Map<number, { sessions: SeasonSession[]; first: string }>()
  const seen = new Set<string>()
  const calendar = input.calendar ?? {}
  for (const iso of Object.keys(calendar).sort()) {
    const date = fromISO(iso)
    for (const w of calendar[iso].workouts) {
      const phase = toPhase(w.phase)
      const slot = `${phase}-${w.week}-${w.day}`
      if (w.loggedOnly || seen.has(slot) || w.week < 1 || w.week > weeksPerPhase) continue
      seen.add(slot)
      const week = programWeek(phase, w.week, weeksPerPhase)
      // A locked session is never today's: Today can't offer it.
      const locked = !!w.isLocked || !open.includes(phase)
      const own = ownDate(w, iso)
      const entry = byWeek.get(week) ?? { sessions: [], first: own }
      if (own < entry.first) entry.first = own
      entry.sessions.push({
        key: `${iso}-${week}-${w.day}`,
        templateId: w.templateId,
        slot: slotOf(w),
        day: DAY_SHORT[date.getDay()].toUpperCase(),
        date: date.getDate(),
        month: null,
        dateISO: iso,
        dateLabel: shortDateLabel(date),
        name: w.name,
        meta: sessionMeta({
          minutes: w.estimatedDurationMinutes,
          exerciseCount: w.exerciseCount,
        }),
        status: w.isCompleted ? 'done' : iso === todayISO && !locked ? 'today' : null,
      })
      byWeek.set(week, entry)
    }
  }
  const dated = [...byWeek.keys()].sort((a, b) => a - b)

  const lastWeek = PHASES.length * weeksPerPhase
  const weeks: SeasonWeek[] = Array.from({ length: lastWeek }, (_, i) => {
    const week = i + 1
    const phase = phases[Math.floor(i / weeksPerPhase)]
    const entry = byWeek.get(week)
    let start = input.weekStarts?.[i] ?? entry?.first ?? null
    if (!start && dated.length > 0) {
      const near = dated.reduce((a, b) => (Math.abs(b - week) < Math.abs(a - week) ? b : a))
      start = isoDate(addDays(fromISO(byWeek.get(near)!.first), 7 * (week - near)))
    }
    const end = start ? addDays(fromISO(start), 6) : null
    const holds = (iso: string) => !!start && !!end && start <= iso && iso <= isoDate(end)
    return {
      week,
      phase: phase.phase,
      word: phase.word,
      status: week < currentWeek ? 'done' : week === currentWeek ? 'current' : 'upcoming',
      locked: phase.locked,
      start,
      range: start && end ? seasonRangeLabel(fromISO(start), end) : null,
      holdsToday: holds(todayISO),
      sessions: (entry?.sessions ?? []).map((session) =>
        !start || holds(session.dateISO)
          ? session
          : { ...session, month: MONTH_SHORT[fromISO(session.dateISO).getMonth()] }
      ),
    }
  })

  return { currentWeek, phases, weeks }
}

/** "Nov 29 – Dec 5", "Jan 4 – Jan 10": both months written, no year. */
export function seasonRangeLabel(start: Date, end: Date): string {
  return `${MONTH_SHORT[start.getMonth()]} ${start.getDate()} – ${MONTH_SHORT[end.getMonth()]} ${end.getDate()}`
}

/**
 * The week card for one plan week (clamped to the season): "This week · …"
 * on the athlete's own week while today falls in its dates, just the dates
 * on any other (the scorebug carries the number; `label` keeps it for the
 * screen reader). An athlete behind or ahead of the calendar sees their own
 * week like any other: the card never says "behind".
 */
export function seasonWeekCard(season: SeasonData, week: number): SeasonWeekCard {
  const last = season.weeks.length
  const n = Math.min(Math.max(1, week), Math.max(1, last))
  const row = season.weeks[n - 1]
  const phase = season.phases.find((p) => p.phase === row?.phase) ?? season.phases[0]
  const thisWeek = n === season.currentWeek
  // With no dates at all there is nothing to disagree with.
  const calledThisWeek = thisWeek && (!row?.range || row.holdsToday)
  const lead = calledThisWeek ? 'This week' : `Week ${n}`
  const locked = row?.locked ?? false
  const label = row?.range ? `${lead} · ${row.range}` : lead
  return {
    week: n,
    thisWeek,
    title: calledThisWeek || !row?.range ? label : row.range,
    label,
    word: phase.word,
    status: row?.status ?? 'upcoming',
    locked,
    lockNote: locked ? phase.lockNote : null,
    lockWhy: locked ? phaseUnlockWhy(phase.phase) : null,
    sessions: row?.sessions ?? [],
    spoken: `Week ${n}, ${phase.word}${locked ? ', locked' : ''}${calledThisWeek ? ', this week' : ''}`,
  }
}

/**
 * The welcome visit's line, right after the First Run saves the plan. Empty
 * on any later visit.
 */
export function programNotice(input: {
  welcome: boolean
  kept: boolean
  next?: string
  upNextName?: string | null
}): string | null {
  if (!input.welcome) return null
  if (input.kept) return 'You already had a plan on this account, so we kept it and its history.'
  const when = input.next ? `Up next · ${input.next}` : 'Up next'
  return input.upNextName ? `${when} · ${input.upNextName}` : null
}

/** Program: the athlete's scorebug and the season the slider steps through. */
export function programFrom(input: {
  now: Date
  state: ProgramStateInput
  calendar: CalendarDataInput | null | undefined
  notice?: string | null
  /** From the program calendar; without it, phases after the athlete's own read as locked. */
  unlockedPhases?: readonly (Phase | string)[] | null
  /** The calendar's weeks per phase; the one number the Week schedule counts with too. */
  weeksPerPhase?: number
  /** The calendar's start date of each week of the plan. */
  weekStarts?: readonly string[]
}): ProgramData {
  return {
    scorebug: scorebugFrom(input.state),
    season: seasonFrom({
      today: input.now,
      state: input.state,
      calendar: input.calendar,
      unlockedPhases: input.unlockedPhases,
      weeksPerPhase: input.weeksPerPhase,
      weekStarts: input.weekStarts,
    }),
    notice: input.notice ?? null,
  }
}

/** A plan week (of the whole plan) as its phase counts it: plan week 5 is Train's week 1 at four a phase. */
export function phaseWeekOf(
  planWeek: number,
  phase: Phase | string,
  weeksPerPhase: number
): number {
  return planWeek - (phaseStep(phase) - 1) * weeksPerPhase
}

/**
 * Where "Modify your schedule" opens for a plan week: the calendar week of its
 * first unfinished workout inside the card's dates, else of the card's first
 * date. A week with no dates opens as many weeks from today's as it is from
 * the athlete's own. The Week view names the plan week it was opened for.
 */
export function planWeekSchedule(input: {
  season: SeasonData
  planWeek: number
  weeksPerPhase: number
  today: Date
}): { offset: number; phaseWeek: number | null } {
  const { season, planWeek, weeksPerPhase, today } = input
  const row = season.weeks[planWeek - 1]
  const open = row?.sessions.find((session) => session.status !== 'done' && !session.month)
  const date = open?.dateISO ?? row?.start
  return {
    offset: date ? calendarWeekOffset(today, fromISO(date)) : planWeek - season.currentWeek,
    phaseWeek: row ? phaseWeekOf(planWeek, row.phase, weeksPerPhase) : null,
  }
}

/** How many Sunday-to-Saturday weeks `date` falls after today's week (negative before it). */
export function calendarWeekOffset(today: Date, date: Date): number {
  const from = weekStart(today).getTime()
  const to = weekStart(date).getTime()
  return Math.round((to - from) / (7 * 24 * 60 * 60 * 1000))
}

/** The day a workout was planned for, whatever day it shows on. */
function ownDate(workout: CalendarWorkoutInput, shownISO: string): string {
  return workout.plannedDate ?? workout.movedFrom ?? shownISO
}

/**
 * Done, on this day. Last season's finished workouts wait in a locked phase,
 * on days they weren't done on. The server lets a move have such a day.
 */
function isDoneOn(iso: string, workout: CalendarWorkoutInput): boolean {
  return workout.isCompleted && !(workout.isLocked && workout.completedOnDate !== iso)
}

/**
 * The schedule's rows from `from`, for `count` days: every workout, and a rest
 * row for a day without one. The Week and Month views and the move rules all
 * read these.
 */
export function scheduleDays(input: {
  calendar: CalendarDataInput
  from: Date
  count: number
  today: Date
}): ScheduleDay[] {
  const todayISO = isoDate(input.today)
  return Array.from({ length: input.count }, (_, i) => addDays(input.from, i)).flatMap(
    (date): ScheduleDay[] => {
      const iso = isoDate(date)
      const row: ScheduleRow = {
        key: iso,
        day: DAY_SHORT[date.getDay()].toUpperCase(),
        date: date.getDate(),
        dateISO: iso,
        dateLabel: shortDateLabel(date),
        past: iso < todayISO,
      }
      const workouts = input.calendar[iso]?.workouts ?? []
      if (workouts.length === 0) return [{ ...row, kind: 'rest' }]
      const hasDone = workouts.some((workout) => isDoneOn(iso, workout))
      return workouts.map((workout, index) => {
        // A locked workout is never today's: Today can't offer it.
        const isToday = iso === todayISO && !workout.isCompleted && !workout.isLocked
        const done = isDoneOn(iso, workout)
        // The order matters: a done workout reads as done before anything else.
        const fixed: ScheduleFixed | undefined = done
          ? 'done'
          : workout.isLocked
            ? 'locked'
            : workout.isInProgress
              ? 'in-progress'
              : undefined
        return {
          ...row,
          kind: 'session',
          key: index === 0 ? iso : `${iso}-${workout.templateId}-${index}`,
          name: workout.name,
          meta: sessionMeta({
            minutes: workout.estimatedDurationMinutes,
            ...(isToday ? { exerciseCount: workout.exerciseCount } : null),
          }),
          status: done ? 'done' : isToday ? 'today' : 'scheduled',
          ...(fixed ? { fixed } : null),
          ...(hasDone && !done ? { besideDone: true } : null),
          templateId: workout.templateId,
          ...opensOf(workout),
        }
      })
    }
  )
}

/**
 * One calendar week, Sunday to Saturday. "Week N of M" is the plan week the
 * card opened it for, else the week's first planned workout's: one moved here
 * from another week doesn't rename it, and one moved away still counts.
 */
export function weekScheduleFrom(input: {
  calendar: CalendarDataInput
  anchor: Date
  today: Date
  weeksPerPhase: number
  /** The week of its phase it was opened for, from Program's week card. */
  phaseWeek?: number | null
}): WeekScheduleData {
  const start = weekStart(input.anchor)
  const from = isoDate(start)
  const to = isoDate(addDays(start, 6))
  const days = scheduleDays({ calendar: input.calendar, from: start, count: 7, today: input.today })
  const planned = Object.entries(input.calendar)
    .flatMap(([iso, { workouts }]) =>
      workouts.filter((w) => !w.loggedOnly).map((w) => ({ own: ownDate(w, iso), week: w.week }))
    )
    .filter(({ own }) => own >= from && own <= to)
    .sort((a, b) => (a.own < b.own ? -1 : a.own > b.own ? 1 : 0))
  const week = input.phaseWeek ?? planned[0]?.week
  return {
    title: weekRangeLabel(start),
    supporting:
      week != null
        ? `Week ${week} of ${input.weeksPerPhase}`
        : days.every((d) => d.kind === 'rest')
          ? 'No sessions this week'
          : null,
    days,
  }
}

/** Every workout done or not finished, for the month's marks and the tapped day's list. */
function monthLog(
  calendar: CalendarDataInput,
  unfinished: readonly UnfinishedWorkoutInput[],
  days: readonly ScheduleDay[]
): LoggedWorkout[] {
  const done = Object.entries(calendar).flatMap(([iso, { workouts }]) =>
    workouts
      .filter((workout) => isDoneOn(iso, workout))
      .map((workout, index): LoggedWorkout => {
        const day = dateToDayNumber(iso)
        return {
          id: workout.sessionId ?? `${iso}-${workout.templateId}-${index}`,
          name: workout.name,
          day,
          dateLabel: dayLabel(day),
          minutes: sessionMinutes(workout.totalDurationSeconds),
          status: 'done',
          templateId: workout.templateId,
          ...opensOf(workout),
          sessionId: workout.sessionId,
        }
      })
  )
  const taken = new Set<string>()
  const open = unfinished.map(({ sessionId, templateId, slot, name, date }): LoggedWorkout => {
    const day = dateToDayNumber(date)
    const plan = days.find(
      (row): row is ScheduleSession =>
        row.dateISO === date &&
        canMove(row) &&
        !taken.has(row.key) &&
        !!slot &&
        sameSlot(row.slot!, slot)
    )
    if (plan) taken.add(plan.key)
    return {
      id: sessionId,
      name,
      day,
      dateLabel: dayLabel(day),
      minutes: null,
      status: 'not-finished',
      templateId,
      slot,
      plan,
    }
  })
  return [...done, ...open]
}

/**
 * The months of the schedule: from the first workout's to the last one's, and
 * always one past the month shown, so a workout can go to any month. With no
 * day tapped, the day listed is today's workout or the month's next one.
 */
export function monthScheduleFrom(input: {
  calendar: CalendarDataInput
  /** An older backend sends none. */
  unfinished?: readonly UnfinishedWorkoutInput[]
  today: Date
  /** The month shown (`monthOf`). */
  month: number
  /** The day tapped. */
  selectedDay: number | null
}): MonthScheduleData {
  const { calendar, month, unfinished = [] } = input
  const today = dayOf(input.today.getTime())
  const used = [
    ...Object.keys(calendar).filter((iso) => calendar[iso].workouts.length > 0),
    ...unfinished.map(({ date }) => date),
  ].map(dateToDayNumber)
  const firstDay = Math.min(today, ...used)
  const lastMonth = Math.max(month + 1, monthOf(Math.max(today, ...used)))
  const lastDay = monthGrid(lastMonth).last
  const from = monthGrid(Math.min(month, monthOf(firstDay))).top
  const start = dateOf(from)
  // To the end of the last page, which shows days of the month after it
  const { top, weeks } = monthGrid(lastMonth)
  const days = scheduleDays({
    calendar,
    from: new Date(start.year, start.month, start.date),
    count: top + weeks * 7 - from,
    today: input.today,
  })
  const next = days.find(
    (d) =>
      d.kind === 'session' &&
      !d.past &&
      d.status !== 'done' &&
      monthOf(dateToDayNumber(d.dateISO)) === month
  )
  return {
    today,
    firstDay,
    lastDay,
    month,
    selectedDay: input.selectedDay ?? (next ? dateToDayNumber(next.dateISO) : null),
    days,
    log: monthLog(calendar, unfinished, days),
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MOVES
// The server has the last word (convex/workoutCalendar.ts, `planMove`). These
// are the same rules, so the athlete is never offered a day it refuses.
// ─────────────────────────────────────────────────────────────────────────────

/** A workout that can be picked up: not done, locked or under way. */
export function canMove(day: ScheduleDay): day is ScheduleSession {
  return day.kind === 'session' && !day.fixed && !!day.slot
}

function sameSlot(a: WorkoutSlot, b: WorkoutSlot): boolean {
  return a.phase === b.phase && a.week === b.week && a.day === b.day
}

/** The date a slot's workout is on. */
function dateOfSlot(calendar: CalendarDataInput, slot: WorkoutSlot): string | undefined {
  return Object.keys(calendar).find((iso) =>
    calendar[iso].workouts.some((w) => !w.loggedOnly && sameSlot(slotOf(w), slot))
  )
}

/** The picked-up workout on the calendar as it is now, or null when it can't move any more. */
export function pickedWorkout(
  calendar: CalendarDataInput,
  slot: WorkoutSlot,
  today: Date
): ScheduleSession | null {
  const iso = dateOfSlot(calendar, slot)
  if (!iso) return null
  const rows = scheduleDays({ calendar, from: fromISO(iso), count: 1, today })
  return rows.filter(canMove).find((row) => sameSlot(row.slot!, slot)) ?? null
}

/**
 * What one day (its rows) does with the workout `source`: takes it, or says
 * why it won't. Its own day has nothing to say. A finished workout keeps its
 * day to itself. A locked phase's workouts make room, so they don't count.
 */
function dayAnswer(rows: readonly ScheduleDay[], source: ScheduleSession): ScheduleTarget | string {
  const [first] = rows
  const sessions = rows.filter((row) => row.kind === 'session')
  const done = sessions.find((row) => row.fixed === 'done')
  if (done) return fixedReason(done)!
  if (first.past) return `${first.dateLabel} has passed.`
  const { dateISO, dateLabel } = first
  const [open, another] = sessions.filter((row) => row.fixed !== 'locked')
  if (!open) {
    const label = `Move to ${dateLabel}`
    return { kind: 'move', key: first.key, dateISO, dateLabel, label, spoken: label }
  }
  if (another) return `${dateLabel} already has two workouts.`
  if (open.slot?.phase !== source.slot?.phase) return 'Workouts swap only within a phase.'
  if (source.past) return 'A missed workout can only go to a free day.'
  if (source.besideDone) {
    return `${source.dateLabel} has a finished workout, so ${source.name} can only go to a free day.`
  }
  if (!canMove(open)) return fixedReason(open)!
  const label = `Swap with ${open.name}`
  return {
    kind: 'swap',
    key: open.key,
    dateISO,
    dateLabel,
    label,
    spoken: `${label}, ${dateLabel}`,
    swap: { name: open.name, slot: open.slot! },
  }
}

/** Every day in `days` that takes the workout `source`, by date. It need not be one of them. */
export function scheduleTargets(
  days: readonly ScheduleDay[],
  source: ScheduleSession
): Record<string, ScheduleTarget> {
  const byDate = new Map<string, ScheduleDay[]>()
  for (const day of days) byDate.set(day.dateISO, [...(byDate.get(day.dateISO) ?? []), day])
  byDate.delete(source.dateISO)
  const targets: Record<string, ScheduleTarget> = {}
  for (const [date, rows] of byDate) {
    const answer = dayAnswer(rows, source)
    if (typeof answer !== 'string') targets[date] = answer
  }
  return targets
}

/** Why a workout can't be picked up, in the words a notice uses. */
export function fixedReason(day: ScheduleSession): string | null {
  switch (day.fixed) {
    case 'done':
      return `${day.name} is done, so it stays on its day.`
    case 'locked':
      return `${day.name} is locked until its phase opens.`
    case 'in-progress':
      return `${day.name} is in progress. Finish or end it before moving it.`
    default:
      return null
  }
}

/** Why `date` won't take the workout `source`; null when it will, or when it is its own day. */
export function moveRefusal(
  days: readonly ScheduleDay[],
  source: ScheduleSession,
  date: string
): string | null {
  const rows = days.filter((day) => day.dateISO === date)
  if (rows.length === 0 || date === source.dateISO) return null
  const answer = dayAnswer(rows, source)
  return typeof answer === 'string' ? answer : null
}

/** A move on its way to the server. */
export interface ScheduleMove {
  slot: WorkoutSlot
  toISO: string
  /** The workout it trades places with. */
  swap?: WorkoutSlot
}

/**
 * The calendar as it will be once a move saves, so it shows at once. A locked
 * workout gives up the day: the server draws its phase later.
 */
export function applyScheduleMove(
  calendar: CalendarDataInput,
  { slot, toISO, swap }: ScheduleMove
): CalendarDataInput {
  const fromISO = dateOfSlot(calendar, slot)
  // Already there: the server's calendar can arrive before its answer
  if (!fromISO || fromISO === toISO) return calendar
  const from = calendar[fromISO].workouts
  const to = calendar[toISO]?.workouts ?? []
  const at = (workouts: readonly CalendarWorkoutInput[], wanted: WorkoutSlot) =>
    workouts.find((w) => !w.loggedOnly && !w.isCompleted && sameSlot(slotOf(w), wanted))
  const moving = at(from, slot)
  if (!moving) return calendar
  const swapped = swap ? at(to, swap) : undefined
  const put = (workout: CalendarWorkoutInput, was: string, now: string) => {
    const { movedFrom = was, ...rest } = workout
    return movedFrom === now ? rest : { ...rest, movedFrom }
  }
  return {
    ...calendar,
    [fromISO]: {
      ...calendar[fromISO],
      workouts: [
        ...from.filter((w) => w !== moving),
        ...(swapped ? [put(swapped, toISO, fromISO)] : []),
      ],
    },
    [toISO]: {
      ...calendar[toISO],
      workouts: [...to.filter((w) => w !== swapped && !w.isLocked), put(moving, fromISO, toISO)],
    },
  }
}

/**
 * What a move that didn't save says. The server's reason is a ConvexError's
 * data; an older server throws it as a plain error.
 */
export function moveFailureNotice(error: unknown): string {
  const data = (error as { data?: unknown } | null | undefined)?.data
  const message =
    typeof data === 'string' ? data : error instanceof Error ? error.message : String(error ?? '')
  const why = /missed workout/i.test(message)
    ? 'A missed workout can only go to a free day.'
    : /past date/i.test(message)
      ? 'That day has passed.'
      : /completed workout|already done/i.test(message)
        ? 'A done workout stays on its day.'
        : /same phase/i.test(message)
          ? 'Workouts swap only within a phase.'
          : /locked/i.test(message)
            ? 'That phase is still locked.'
            : /in progress/i.test(message)
              ? 'Finish or end the workout in progress first.'
              : null
  return why
    ? `${why} It's back where it was.`
    : "Couldn't save the move. It's back where it was. Try again."
}

/** What a screen reader hears once a move saves. */
export function moveDoneSpoken(sourceName: string, target: ScheduleTarget): string {
  return target.swap
    ? `Swapped ${sourceName} with ${target.swap.name}.`
    : `Moved ${sourceName} to ${target.dateLabel}.`
}
