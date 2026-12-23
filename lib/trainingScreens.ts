/**
 * The data contract for the redesigned Today and Program screens
 * (components/screens/training), and the pure mapping from the Convex
 * queries the routes make onto it.
 *
 * Every count here comes from data. Season length is not decided, so no
 * function writes a fixed number of weeks.
 */
import type { Phase } from '../types'
import { normalizeExerciseOrder, savedOrderOf } from './executionOrder'
import { PHASES } from './phase'
import { phaseStep, phaseWord, programWeek } from './sportScreen'
import { activeSeconds } from './sessionTiming'
import { countMainExercises, todayHeading } from './today'
import type { PhaseName } from './todayScorebug'
import type { WorkoutSlot } from './workoutSlot'

// ─────────────────────────────────────────────────────────────────────────────
// CONTRACT
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The two scorebug cells: the plan week, and the phase with its position.
 * No season cell: season length and the first-game date are undecided.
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
  /** Already logged today. The one button then opens the workout. */
  readonly done: boolean
  /** "~10 min · 15 exercises" for the warm-up row, or null when there is none. */
  readonly warmup?: string | null
  /** The first main lift, in the order the session will run: the scoreboard's ticker line. */
  readonly firstLift?: string | null
  /** Done today: what the logged session took. Null when the calendar says done but no session says how. */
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

/** The next session after today's, as on the Up next row. */
export interface UpNextData {
  /** "FRI" */
  readonly dayShort: string
  /** "Friday", for the screen reader. */
  readonly dayName: string
  readonly date: number
  readonly name: string
  /** "40 min · 5 exercises" */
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
  /** The next two sessions after today (the first is `upNext`): the schedule under the board. */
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
  /** "Nov 29 – Dec 5", from its sessions' dates; null when no date is known. */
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

/** Why a workout stays on its day: done, its phase locked, its day past, or the session under way. */
export type ScheduleFixed = 'done' | 'locked' | 'past' | 'in-progress'

export type ScheduleDay =
  | {
      kind: 'rest'
      key: string
      day: string
      date: number
      /** Local YYYY-MM-DD. */
      dateISO?: string
      /** "Thu, Nov 26" */
      dateLabel?: string
      /** Today or later: a workout can be moved here. */
      free?: boolean
    }
  | {
      kind: 'session'
      key: string
      day: string
      date: number
      dateISO?: string
      dateLabel?: string
      name: string
      meta: string
      status: 'done' | 'today' | 'scheduled'
      /** True when this workout can be moved to a free day or swapped with another workout. */
      canMove?: boolean
      /** Why it can't move, when it can't. */
      fixed?: ScheduleFixed
      templateId?: string
      /** The plan slot, which the move mutation names. */
      slot?: { phase: Phase; week: number; day: number }
      /** A logged workout's session (a Redo): it opens that review. */
      sessionId?: string
    }

/** One calendar week of the schedule. */
export interface WeekScheduleData {
  /** "Nov 22 – 28, 2026" */
  readonly title: string
  /** "Week 4 of 4": the plan week it was opened for, else its first workout's. */
  readonly supporting: string
  readonly days: readonly ScheduleDay[]
  /** True while a workout is picked up with Move (the tap path). */
  readonly moving?: boolean
  /** The picked-up workout's day key, while `moving`. */
  readonly movingKey?: string | null
  /** A workout is picked up, but nothing this week can take it: no free day, no workout to swap with. */
  readonly noTarget?: boolean
  /** Why the last move didn't happen, or didn't save. */
  readonly notice?: string | null
  /** A move is on its way to the server; the next one waits for it. Left out where nothing saves (the workbench). */
  readonly saving?: boolean
}

/** While the last move is still saving, a new one waits. */
export const WEEK_SAVING = 'Saving the last move…'

/** Where a picked-up workout can go: a free day (move) or another workout (swap). */
export interface ScheduleTarget {
  readonly kind: 'move' | 'swap'
  /** The target row's day key. */
  readonly key: string
  /** The date the workout moves to, and its label: "Thu, Nov 26". */
  readonly dateISO: string
  readonly dateLabel: string
  /** What the target says: "Move to Thu, Nov 26" / "Swap with Upper Push/Pull". */
  readonly label: string
  /** The same, naming the workout that moves, for screen readers. */
  readonly spoken: string
  /** The swapped workout's name, on a swap. */
  readonly swapName?: string
}

export interface MonthSelectedDay {
  /** "Wed, Nov 25 · Today" */
  readonly label: string
  readonly name: string
  /** "45 min · 5 exercises" */
  readonly meta: string
  readonly templateId?: string
  /** The plan slot, which the move mutation names. */
  readonly slot?: { phase: Phase; week: number; day: number }
  /** A logged workout's session (a Redo): it opens that review. */
  readonly sessionId?: string
  /** True when this workout can be rescheduled: not done, not locked, not past. */
  readonly canMove?: boolean
}

/** One calendar month of the schedule. */
export interface MonthScheduleData {
  /** "November 2026" */
  readonly label: string
  /** "Nov", for each date's spoken label. */
  readonly monthShort: string
  /** "Build phase" */
  readonly phaseLabel: string
  /** 0 is Sunday. */
  readonly firstWeekday: number
  readonly days: number
  /** Today's date in this month, or null when today is in another month. */
  readonly today: number | null
  readonly done: readonly number[]
  /** Upcoming sessions after today, by date, as a short label. */
  readonly upcoming: Readonly<Record<number, string>>
  /** Selected date of the month (1..31), if any. */
  readonly selectedDate?: number | null
  readonly selected: MonthSelectedDay | null
  /** True while the selected workout is picked up to reschedule. */
  readonly moving?: boolean
  /** While moving: the free dates from today on in the selected workout's week, by date, with their ISO date. */
  readonly dropDates?: Readonly<Record<number, string>>
  /** While moving: where the workout can go, or why it can't go anywhere on this month. */
  readonly moveHint?: string | null
  /** While moving: the week's free days fall in the month before or after, so the Week view can take the move. */
  readonly moveInWeekView?: boolean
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
  /** The copy it is (an older backend sends none). */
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
  isToday?: boolean
  isInProgress?: boolean
  isLocked?: boolean
  /** The day a finished workout was planned for, when it was done on another one. */
  plannedDate?: string
  /** A logged workout that is not one of the plan's slots (a Redo): history only. */
  loggedOnly?: boolean
  /** The session of a `loggedOnly` row; an older backend sends none. */
  sessionId?: string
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

function fromISO(iso: string): Date {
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

/**
 * Whether a workout's program slots are done, from the program calendar, the
 * way the server decides it (`isWorkoutDone` in convex/blockCompletion.ts):
 * every slot that holds it in the athlete's phase up to their week; a workout
 * of a later week or another phase once its first slot is. Undefined when
 * the calendar doesn't hold the workout (or hasn't loaded).
 */
export function workoutSlotsDone(
  calendar: CalendarDataInput | null | undefined,
  templateId: string,
  state: Pick<ProgramStateInput, 'phase' | 'week'>
): boolean | undefined {
  if (!calendar) return undefined
  // In program order: a done workout can sit on a later date than the open
  // one that repeats it
  const slots = Object.values(calendar)
    .flatMap((date) => date.workouts.filter((w) => w.templateId === templateId && !w.loggedOnly))
    .sort((a, b) => phaseStep(a.phase) - phaseStep(b.phase) || a.week - b.week || a.day - b.day)
  if (slots.length === 0) return undefined
  const due = slots.filter((w) => w.phase === state.phase && w.week <= state.week)
  return (due.length > 0 ? due : [slots[0]]).every((w) => w.isCompleted)
}

/**
 * Whether Today's workout is done. A session of it that is under way comes
 * first. Otherwise it is done when its latest session is completed (the
 * server only reports a completion that counts where the athlete is now), or
 * when its program slots are, from the calendar. The latest session alone
 * can't say: a redo the athlete discarded leaves an abandoned session on a
 * workout that is done, and Start would begin another redo. When the server
 * names the copy, only that slot counts, not the workout's other weeks.
 */
export function todayWorkoutDone(
  workout: Pick<TodayWorkoutInput, '_id' | 'slot'>,
  state: Pick<ProgramStateInput, 'phase' | 'week'>,
  session: { status: string } | null | undefined,
  calendar?: CalendarDataInput | null
): boolean {
  if (session?.status === 'in_progress') return false
  if (session?.status === 'completed') return true
  if (workout.slot) return slotDone(calendar, workout.slot)
  return workoutSlotsDone(calendar, workout._id, state) === true
}

/** Whether one plan slot is done, from the program calendar. */
function slotDone(calendar: CalendarDataInput | null | undefined, slot: WorkoutSlot): boolean {
  return Object.values(calendar ?? {}).some((date) =>
    date.workouts.some(
      (w) =>
        w.isCompleted &&
        !w.loggedOnly &&
        w.phase === slot.phase &&
        w.week === slot.week &&
        w.day === slot.day
    )
  )
}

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

/** Today's card from the workout, the program state, and today's session for it. */
export function todayWorkoutFrom(
  workout: TodayWorkoutInput,
  state: ProgramStateInput,
  session: TodaySessionInput | null | undefined,
  calendar?: CalendarDataInput | null
): TodayWorkoutData {
  const minutes = workout.estimatedDurationMinutes ?? null
  const done = todayWorkoutDone(workout, state, session, calendar)
  return {
    name: workout.name,
    minutes: minutes && minutes > 0 ? minutes : null,
    exerciseCount: countMainExercises(workout.exercises),
    done,
    firstLift: firstLiftOf(workout, session),
    final: done ? todayFinalFrom(workout, session) : null,
  }
}

/**
 * The next sessions after today that are not done, not locked and not today's
 * workout, from the program calendar: at most `count`, one per date.
 */
export function upcomingFrom(
  calendar: CalendarDataInput | null | undefined,
  today: Date,
  excludeTemplateId?: string,
  count = 2
): UpNextData[] {
  if (!calendar) return []
  const todayISO = isoDate(today)
  const dates = Object.keys(calendar)
    .filter((iso) => iso > todayISO)
    .sort()
  const out: UpNextData[] = []
  for (const iso of dates) {
    const workout = calendar[iso].workouts.find(
      (w) => !w.isCompleted && !w.isLocked && w.templateId !== excludeTemplateId
    )
    if (!workout) continue
    const date = fromISO(iso)
    out.push({
      dayShort: DAY_SHORT[date.getDay()].toUpperCase(),
      dayName: DAY_NAMES[date.getDay()],
      date: date.getDate(),
      name: workout.name,
      meta: sessionMeta({
        minutes: workout.estimatedDurationMinutes,
        exerciseCount: workout.exerciseCount,
      }),
      templateId: workout.templateId,
      slot: slotOf(workout),
      exerciseCount: workout.exerciseCount > 0 ? workout.exerciseCount : undefined,
    })
    if (out.length >= count) break
  }
  return out
}

/**
 * The first session after today that is not done and is not today's workout,
 * from the program calendar.
 */
export function upNextFrom(
  calendar: CalendarDataInput | null | undefined,
  today: Date,
  excludeTemplateId?: string
): UpNextData | null {
  return upcomingFrom(calendar, today, excludeTemplateId, 1)[0] ?? null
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
  const upcoming = upcomingFrom(input.calendar, now, workout?._id)
  return {
    dateLabel: todayHeading(now),
    scorebug: scorebugFrom(state),
    workout: workout ? todayWorkoutFrom(workout, state, input.todaySession, input.calendar) : null,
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
  workout: TodayWorkoutInput | null | undefined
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
 * its week card. A week's sessions are its program slots wherever the
 * calendar put them (a moved session stays in its plan week). Its dates run
 * for seven days from `weekStarts`, longer when a session was moved past them; a
 * workout done early or late doesn't change them. Without `weekStarts` they
 * run from its first planned session, and a week with nothing on the calendar
 * takes them from the nearest week that has some. Weeks before the athlete's own are done; a phase not unlocked yet
 * locks its weeks.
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
  const byWeek = new Map<number, { sessions: SeasonSession[]; first: Date; last: Date }>()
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
      const planned = w.plannedDate ? fromISO(w.plannedDate) : date
      const entry = byWeek.get(week) ?? {
        sessions: [],
        first: planned,
        last: planned,
      }
      if (planned < entry.first) entry.first = planned
      if (planned > entry.last) entry.last = planned
      entry.sessions.push({
        key: `${iso}-${week}-${w.day}`,
        templateId: w.templateId,
        slot: slotOf(w),
        day: DAY_SHORT[date.getDay()].toUpperCase(),
        date: date.getDate(),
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
    let span: { start: Date; end: Date } | null = null
    const planned = input.weekStarts?.[i]
    const start = planned ? fromISO(planned) : entry?.first
    if (start) {
      const end = addDays(start, 6)
      span = {
        start: entry && entry.first < start ? entry.first : start,
        end: entry && entry.last > end ? entry.last : end,
      }
    } else if (dated.length > 0) {
      const near = dated.reduce((a, b) => (Math.abs(b - week) < Math.abs(a - week) ? b : a))
      const start = addDays(byWeek.get(near)!.first, 7 * (week - near))
      span = { start, end: addDays(start, 6) }
    }
    const range = span ? seasonRangeLabel(span.start, span.end) : null
    const holdsToday = span
      ? isoDate(span.start) <= todayISO && todayISO <= isoDate(span.end)
      : false
    return {
      week,
      phase: phase.phase,
      word: phase.word,
      status: week < currentWeek ? 'done' : week === currentWeek ? 'current' : 'upcoming',
      locked: phase.locked,
      range,
      holdsToday,
      sessions: entry?.sessions ?? [],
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
 * on any other (the living scorebug carries the number; `label` keeps it
 * for the screen reader). An athlete behind the calendar (or ahead of it) sees their own
 * week by number, like any other week: the card never says "behind".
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
 * How many calendar weeks from today's week a plan week's schedule opens on:
 * the calendar week of its first session not done yet, or of its first
 * session when every one is done. A plan week can straddle two calendar
 * weeks (a program started midweek), so this is the calendar week where its
 * next session to train is. Null when the calendar has none of that week.
 */
export function weekOffsetFor(input: {
  calendar: CalendarDataInput | null | undefined
  phase: Phase | string
  /** The week of the whole plan, as the board lists it. */
  planWeek: number
  weeksPerPhase: number
  today: Date
}): number | null {
  const calendar = input.calendar
  if (!calendar) return null
  const phaseWeek = phaseWeekOf(input.planWeek, input.phase, input.weeksPerPhase)
  let first: string | null = null
  let firstOpen: string | null = null
  for (const iso of Object.keys(calendar).sort()) {
    for (const w of calendar[iso]?.workouts ?? []) {
      if (w.loggedOnly || String(w.phase) !== String(input.phase) || w.week !== phaseWeek) continue
      first ??= iso
      if (!w.isCompleted) firstOpen ??= iso
    }
    if (firstOpen) break
  }
  const date = firstOpen ?? first
  return date ? calendarWeekOffset(input.today, fromISO(date)) : null
}

/**
 * Where Program's "Week schedule" opens for a plan week, the athlete's own
 * included: the calendar week of its first session not done yet (see
 * `weekOffsetFor`), labelled with that plan week as its phase counts it. A
 * week with nothing on the calendar yet opens as many weeks from today's as
 * it is from the athlete's own.
 */
export function planWeekSchedule(input: {
  season: SeasonData
  planWeek: number
  calendar: CalendarDataInput | null | undefined
  weeksPerPhase: number
  today: Date
}): { offset: number; phaseWeek: number | null } {
  const phase = input.season.weeks[input.planWeek - 1]?.phase
  const offset = phase
    ? weekOffsetFor({
        calendar: input.calendar,
        phase,
        planWeek: input.planWeek,
        weeksPerPhase: input.weeksPerPhase,
        today: input.today,
      })
    : null
  return {
    offset: offset ?? input.planWeek - input.season.currentWeek,
    phaseWeek: phase ? phaseWeekOf(input.planWeek, phase, input.weeksPerPhase) : null,
  }
}

/** How many Sunday-to-Saturday weeks `date` falls after today's week (negative before it). */
export function calendarWeekOffset(today: Date, date: Date): number {
  const from = weekStart(today).getTime()
  const to = weekStart(date).getTime()
  return Math.round((to - from) / (7 * 24 * 60 * 60 * 1000))
}

/**
 * One calendar week, Sunday to Saturday. A day with no session is rest; a
 * rest day from today on is free to take a workout. While a workout is picked
 * up with Move (`movingKey`), `moving` says so and `noTarget` says when
 * nothing this week can take it (see `scheduleTargets`).
 */
export function weekScheduleFrom(input: {
  calendar: CalendarDataInput
  anchor: Date
  today: Date
  weeksPerPhase: number
  /** The day key of the workout picked up with Move, if any. */
  movingKey?: string | null
  /**
   * The week of its phase it was opened for, from Program's week card. A
   * plan week can straddle two calendar weeks, so the label names the week
   * the athlete asked for, not whichever week's workout comes first.
   */
  phaseWeek?: number | null
}): WeekScheduleData {
  const start = weekStart(input.anchor)
  const todayISO = isoDate(input.today)
  let planWeek: { phase: string; week: number } | null = null
  const days: ScheduleDay[] = []
  for (let i = 0; i < 7; i++) {
    const date = addDays(start, i)
    const iso = isoDate(date)
    const day = DAY_SHORT[date.getDay()].toUpperCase()
    const dateLabel = shortDateLabel(date)
    const workouts = input.calendar[iso]?.workouts ?? []
    if (workouts.length === 0) {
      days.push({
        kind: 'rest',
        key: iso,
        day,
        date: date.getDate(),
        dateISO: iso,
        dateLabel,
        free: iso >= todayISO,
      })
      continue
    }
    for (let idx = 0; idx < workouts.length; idx++) {
      const workout = workouts[idx]
      if (!planWeek) planWeek = { phase: String(workout.phase), week: workout.week }
      // A locked workout is never today's: Today can't offer it.
      const isToday = iso === todayISO && !workout.isCompleted && !workout.isLocked
      // The order matters: a done workout reads as done before anything else.
      const fixed: ScheduleFixed | undefined = workout.isCompleted
        ? 'done'
        : workout.isLocked
          ? 'locked'
          : iso < todayISO
            ? 'past'
            : workout.isInProgress
              ? 'in-progress'
              : undefined
      days.push({
        kind: 'session',
        key: idx === 0 ? iso : `${iso}-${workout.templateId}-${idx}`,
        day,
        date: date.getDate(),
        dateISO: iso,
        dateLabel,
        name: workout.name,
        meta: isToday
          ? sessionMeta({
              minutes: workout.estimatedDurationMinutes,
              exerciseCount: workout.exerciseCount,
            })
          : sessionMeta({ minutes: workout.estimatedDurationMinutes }),
        status: workout.isCompleted ? 'done' : isToday ? 'today' : 'scheduled',
        canMove: !fixed,
        ...(fixed ? { fixed } : {}),
        templateId: workout.templateId,
        ...opensOf(workout),
      })
    }
  }
  const found = planWeek as { phase: string; week: number } | null
  const labelWeek = input.phaseWeek ?? found?.week
  const source = input.movingKey ? movableAt(days, input.movingKey) : null
  return {
    title: weekRangeLabel(start),
    supporting:
      labelWeek != null ? `Week ${labelWeek} of ${input.weeksPerPhase}` : 'No sessions this week',
    days,
    moving: !!source,
    movingKey: source ? source.key : null,
    noTarget: !!source && Object.keys(scheduleTargets(days, source.key)).length === 0,
  }
}

type SessionDay = Extract<ScheduleDay, { kind: 'session' }>

/** The workout on a day key, when it can be picked up. */
function movableAt(days: readonly ScheduleDay[], key: string): SessionDay | null {
  const day = days.find((d) => d.key === key)
  return day && day.kind === 'session' && day.canMove !== false && !day.fixed && day.slot
    ? day
    : null
}

/** How many workouts sit on each date. A swap needs the target alone on its date. */
function workoutsPerDate(days: readonly ScheduleDay[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const d of days) {
    if (d.kind === 'session' && d.dateISO) counts.set(d.dateISO, (counts.get(d.dateISO) ?? 0) + 1)
  }
  return counts
}

/**
 * Every place this week the workout on `sourceKey` can go, by the target
 * row's key: a free day from today on (move), or another workout that can
 * move itself, in the same phase and alone on its date (swap). The server
 * moves a workout only within its own Sunday-to-Saturday week and swaps
 * only within a phase; this week's rows are all one week.
 */
export function scheduleTargets(
  days: readonly ScheduleDay[],
  sourceKey: string
): Record<string, ScheduleTarget> {
  const source = movableAt(days, sourceKey)
  if (!source) return {}
  const counts = workoutsPerDate(days)
  const targets: Record<string, ScheduleTarget> = {}
  for (const d of days) {
    if (d.key === source.key || !d.dateISO || d.dateISO === source.dateISO) continue
    if (d.kind === 'rest') {
      if (!d.free) continue
      const label = `Move to ${d.dateLabel}`
      targets[d.key] = {
        kind: 'move',
        key: d.key,
        dateISO: d.dateISO,
        dateLabel: d.dateLabel ?? '',
        label,
        spoken: `Move ${source.name} to ${d.dateLabel}`,
      }
      continue
    }
    if (!movableAt(days, d.key)) continue
    if (d.slot?.phase !== source.slot?.phase) continue
    if ((counts.get(d.dateISO) ?? 0) !== 1) continue
    targets[d.key] = {
      kind: 'swap',
      key: d.key,
      dateISO: d.dateISO,
      dateLabel: d.dateLabel ?? '',
      label: `Swap with ${d.name}`,
      spoken: `Swap ${source.name} with ${d.name}, on ${d.dateLabel}`,
      swapName: d.name,
    }
  }
  return targets
}

/** Why a workout can't be picked up, in the words a notice uses. */
export function fixedReason(day: ScheduleDay): string | null {
  if (day.kind !== 'session' || !day.fixed) return null
  switch (day.fixed) {
    case 'done':
      return `${day.name} is done, so it stays on its day.`
    case 'locked':
      return `${day.name} is locked until its phase opens.`
    case 'past':
      return `${day.name} was on a day that has passed.`
    case 'in-progress':
      return `${day.name} is in progress. Finish or end it before moving it.`
  }
}

/**
 * Why the workout on `sourceKey` can't go to `targetKey`, in the words a
 * notice uses; null when it can (or when the target is its own row, which
 * just puts it back).
 */
export function moveRefusal(
  days: readonly ScheduleDay[],
  sourceKey: string,
  targetKey: string
): string | null {
  if (sourceKey === targetKey) return null
  if (scheduleTargets(days, sourceKey)[targetKey]) return null
  const source = days.find((d) => d.key === sourceKey)
  if (!source || source.kind !== 'session') return null
  const sourceFixed = fixedReason(source)
  if (sourceFixed) return sourceFixed
  const target = days.find((d) => d.key === targetKey)
  if (!target) return null
  if (target.dateISO && target.dateISO === source.dateISO) return null
  if (target.kind === 'rest') return `${target.dateLabel ?? 'That day'} has passed.`
  const targetFixed = fixedReason(target)
  if (targetFixed) return targetFixed
  if (target.slot?.phase !== source.slot?.phase) {
    return 'Workouts swap only within a phase.'
  }
  return `${target.dateLabel ?? 'That day'} already has two workouts.`
}

/**
 * The calendar as it will be once a move saves: the workout on `fromISO`
 * goes to `toISO`, and on a swap the workout there comes to `fromISO`. The
 * Week view draws this while the move saves, so it lands at once.
 */
export function applyScheduleMove(
  calendar: CalendarDataInput,
  move: {
    fromISO: string
    toISO: string
    templateId: string
    swapTemplateId?: string
  }
): CalendarDataInput {
  const from = calendar[move.fromISO]?.workouts ?? []
  const to = calendar[move.toISO]?.workouts ?? []
  // The same workout can already be done on that date, where a week repeats it
  const moving = from.find((w) => w.templateId === move.templateId && !w.isCompleted)
  if (!moving) return calendar
  const swapped = move.swapTemplateId
    ? to.find((w) => w.templateId === move.swapTemplateId && !w.isCompleted)
    : undefined
  return {
    ...calendar,
    [move.fromISO]: {
      ...calendar[move.fromISO],
      workouts: [...from.filter((w) => w !== moving), ...(swapped ? [swapped] : [])],
    },
    [move.toISO]: {
      ...calendar[move.toISO],
      workouts: [...to.filter((w) => w !== swapped), moving],
    },
  }
}

/** What a move that didn't save says, from the server's error. */
export function moveFailureNotice(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '')
  if (/only be moved within the same week|more than \d+ days forward/i.test(message)) {
    return "A workout moves only within its own week. It's back where it was."
  }
  if (/past date/i.test(message)) return "That day has passed. It's back where it was."
  if (/completed workout|already done/i.test(message)) {
    return "A done workout stays on its day. It's back where it was."
  }
  if (/same phase/i.test(message))
    return "Workouts swap only within a phase. It's back where it was."
  if (/locked/i.test(message)) return "That phase is still locked. It's back where it was."
  if (/in progress/i.test(message)) {
    return "Finish or end the workout in progress first. It's back where it was."
  }
  return "Couldn't save the move. It's back where it was. Try again."
}

/** What a screen reader hears once a move saves. */
export function moveDoneSpoken(sourceName: string, target: ScheduleTarget): string {
  return target.kind === 'swap'
    ? `Swapped ${sourceName} with ${target.swapName}.`
    : `Moved ${sourceName} to ${target.dateLabel}.`
}

/** The month's line while a workout is picked up: the server moves it only within its own week. */
export const MONTH_MOVE_HINT = 'Tap a free day this week (Sun–Sat) to move it.'
/**
 * The month's line when the workout's week has no free day left from today
 * on. The Week view says the same when a picked-up workout has nowhere to go.
 */
export const MONTH_NO_FREE_DAY = 'No free day left this week.'

/**
 * One calendar month. Done dates carry a check, today is ringed, later
 * sessions carry a short label, and the selected day is the tapped date (or
 * today's session / the month's next session / the last completed session).
 */
export function monthScheduleFrom(input: {
  calendar: CalendarDataInput
  anchor: Date
  today: Date
  phase: Phase | string
  selectedDate?: number | null
  /** The selected workout is picked up: free dates from today on become drop targets. */
  moving?: boolean
}): MonthScheduleData {
  const year = input.anchor.getFullYear()
  const month = input.anchor.getMonth()
  const first = new Date(year, month, 1)
  const days = new Date(year, month + 1, 0).getDate()
  const todayISO = isoDate(input.today)
  const inMonth = input.today.getFullYear() === year && input.today.getMonth() === month
  const done: number[] = []
  const upcoming: Record<number, string> = {}
  const freeDates: Record<number, string> = {}
  let defaultSelected: { date: number; detail: MonthSelectedDay } | null = null
  let explicitSelected: { date: number; detail: MonthSelectedDay } | null = null
  let fallbackDone: { date: number; detail: MonthSelectedDay } | null = null
  let monthPhase: string | null = null

  for (let date = 1; date <= days; date++) {
    const d = new Date(year, month, date)
    const iso = isoDate(d)
    const workouts = input.calendar[iso]?.workouts ?? []
    if (workouts.length === 0) {
      if (input.moving && iso >= todayISO) freeDates[date] = iso
      continue
    }
    if (!monthPhase) monthPhase = String(workouts[0].phase)
    const workout = workouts.find((w) => !w.isCompleted) ?? workouts[0]
    if (workouts.every((w) => w.isCompleted)) done.push(date)
    else if (iso > todayISO) upcoming[date] = monthCellLabel(workout.name)
    const isTodayISO = iso === todayISO
    const detail: MonthSelectedDay = {
      label: `${shortDateLabel(d)}${isTodayISO ? ' · Today' : workout.isCompleted ? ' · Done' : ''}`,
      name: workout.name,
      meta: sessionMeta({
        minutes: workout.estimatedDurationMinutes,
        exerciseCount: workout.exerciseCount,
      }),
      templateId: workout.templateId,
      ...opensOf(workout),
      // The workout under way (or paused) stays on its day, as on the Week view.
      canMove:
        !workout.isCompleted && !workout.isLocked && !workout.isInProgress && iso >= todayISO,
    }
    if (input.selectedDate === date) {
      explicitSelected = { date, detail }
    }
    // Dates run in order, so today (when it has a session) is picked before any later day.
    if (!defaultSelected && !workout.isCompleted && iso >= todayISO) {
      defaultSelected = { date, detail }
    }
    if (workout.isCompleted) {
      fallbackDone = { date, detail }
    }
  }

  const chosen = explicitSelected ?? defaultSelected ?? fallbackDone
  // The server moves a workout only within its own Sunday-to-Saturday week,
  // so only the free dates in that week are drop targets.
  const dropDates: Record<number, string> = {}
  let moveHint: string | null = null
  let moveInWeekView = false
  if (input.moving && chosen?.detail.canMove) {
    const chosenStart = weekStart(new Date(year, month, chosen.date))
    const chosenWeek = isoDate(chosenStart)
    for (const [date, iso] of Object.entries(freeDates)) {
      if (isoDate(weekStart(new Date(year, month, Number(date)))) === chosenWeek) {
        dropDates[Number(date)] = iso
      }
    }
    if (Object.keys(dropDates).length > 0) {
      moveHint = MONTH_MOVE_HINT
    } else {
      // The week's free days may sit in the month before or after this one;
      // the Week view shows the whole week.
      const freeElsewhere = Array.from({ length: 7 }, (_, i) => addDays(chosenStart, i)).some(
        (d) =>
          d.getMonth() !== month &&
          isoDate(d) >= todayISO &&
          (input.calendar[isoDate(d)]?.workouts.length ?? 0) === 0
      )
      moveHint = freeElsewhere
        ? `No free day this week in ${MONTH_NAMES[month]}.`
        : MONTH_NO_FREE_DAY
      moveInWeekView = freeElsewhere
    }
  }
  const phase = inMonth || !monthPhase ? String(input.phase) : monthPhase
  return {
    label: `${MONTH_NAMES[month]} ${year}`,
    monthShort: MONTH_SHORT[month],
    phaseLabel: `${phaseWord(phase)} phase`,
    firstWeekday: first.getDay(),
    days,
    today: inMonth ? input.today.getDate() : null,
    done,
    upcoming,
    selectedDate: chosen?.date ?? null,
    selected: chosen?.detail ?? null,
    moving: Boolean(input.moving && chosen?.detail.canMove),
    dropDates,
    moveHint,
    moveInWeekView,
  }
}
