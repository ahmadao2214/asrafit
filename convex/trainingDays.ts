/**
 * Which days an athlete trains, and what follows from it: how many workouts a
 * week and a phase hold, and which date each one falls on. Every reader on the
 * server asks here, so they can't disagree.
 *
 * Most programs have one list of days, on the linked intake, for every week.
 * A program can also hold a dated record (`user_programs.trainingDaySets`):
 * each entry starts in a program week and carries on until the next one. The
 * entries run oldest first and those that started stay, so past weeks keep the
 * days they had. One that hasn't started makes way for a newer choice.
 *
 * One rule reads it: the last entry that starts at or before the week (or the
 * date) is in force. A check-in that starts a phase again appends an entry at
 * its week 1 (`daysAfterCheckIn`), which outranks the entries of the earlier
 * run by that same rule. The intake answers only for weeks before the first
 * entry, so a check-in's copy of the old days never outranks one.
 *
 * The record holds nothing about a phase still to come. Days chosen for the
 * next one wait in `user_programs.nextPhaseDays` until its check-in.
 */
import type { Doc } from './_generated/dataModel'
import { anchorsAfterCheckIn, phaseAnchor, type CalendarAnchors } from './blockCompletion'
import { isoDate } from './athleteClock'
import { PEAK_SETTINGS } from './peakSettings'
import { phaseWeeks, weeksBefore } from './weekPlan'
import {
  dateToDayNumber,
  datesInWeek,
  toLocalDayNumber,
  weekOf,
  type PlannedWeeks,
} from '../lib/weeksOnPlan'

export type Phase = 'GPP' | 'SPP' | 'SSP'
export type ProgramWeek = { phase: Phase; week: number }
export type WorkoutSlot = ProgramWeek & { day: number }
export type TrainingDaySet = NonNullable<Doc<'user_programs'>['trainingDaySets']>[number]

export const PHASES: readonly Phase[] = ['GPP', 'SPP', 'SSP']

export type DaysProgram = Pick<
  Doc<'user_programs'>,
  | 'currentPhase'
  | 'createdAt'
  | 'calendarAnchors'
  | 'weeksPerPhase'
  | 'weekPlan'
  | 'targetDate'
  | 'trainingDaySets'
  | 'nextPhaseDays'
>
export type DaysIntake = Pick<
  Doc<'intake_responses'>,
  'preferredTrainingDaysPerWeek' | 'selectedTrainingDays'
> | null

// Common patterns, for an athlete who gave a number of days but not which ones
const DEFAULT_TRAINING_DAYS: Record<number, number[]> = {
  1: [1], // Monday
  2: [1, 4], // Mon, Thu
  3: [1, 3, 5], // Mon, Wed, Fri
  4: [1, 2, 4, 5], // Mon, Tue, Thu, Fri
  5: [1, 2, 3, 4, 5], // Mon-Fri
  6: [1, 2, 3, 4, 5, 6], // Mon-Sat
  7: [0, 1, 2, 3, 4, 5, 6], // Every day
}

/** The days for a number of days a week (0=Sun to 6=Sat). */
export function defaultTrainingDays(daysPerWeek: number | undefined): number[] {
  return DEFAULT_TRAINING_DAYS[daysPerWeek ?? 3] ?? DEFAULT_TRAINING_DAYS[3]
}

export const intakeDays = (intake: DaysIntake) =>
  intake?.selectedTrainingDays ?? defaultTrainingDays(intake?.preferredTrainingDaysPerWeek)

type DayRecord = Pick<DaysProgram, 'trainingDaySets' | 'nextPhaseDays'>

/** The entries, without one that names no days: it can't place a workout. */
export const daySets = (program: DayRecord) =>
  (program.trainingDaySets ?? []).filter((set) => set.days.length > 0)
export const nextDays = (program: DayRecord) =>
  program.nextPhaseDays?.length ? program.nextPhaseDays : undefined

/**
 * Whether the athlete's days changed in this program. Days that only wait for
 * the next phase change nothing about the current one.
 */
export const hasDayRecord = (program: DayRecord) => daySets(program).length > 0

function startOfDay(date: Date): Date {
  const result = new Date(date)
  result.setHours(0, 0, 0, 0)
  return result
}

export function addDays(date: Date, days: number): Date {
  const result = new Date(date)
  result.setDate(result.getDate() + days)
  return result
}

export function parseDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day)
}

/**
 * The date of a week's workout. Workout 1 is the first training day on or
 * after the start, so a week that starts on a Thursday can run Fri, Mon, Wed.
 */
function dateInWeek(start: Date, trainingDays: readonly number[], workout: number): Date {
  if (trainingDays.length === 0) throw new Error('trainingDays must not be empty')
  const days = [...trainingDays].sort((a, b) => a - b)
  const index = days.filter((d) => d < start.getDay()).length + workout - 1
  const weeks = Math.floor(index / days.length)
  return addDays(start, days[index % days.length] - start.getDay() + weeks * 7)
}

/** How many workouts each week holds, and each workout's place in its phase. */
function countsFrom(program: DaysProgram, workoutsInWeek: (at: ProgramWeek) => number) {
  const weeks = phaseWeeks(program)
  const weeksIn = (phase: Phase) => weeks[phase]
  const workoutsBefore = ({ phase, week }: ProgramWeek) => {
    let count = 0
    for (let w = 1; w < week; w++) count += workoutsInWeek({ phase, week: w })
    return count
  }
  return {
    /** How many weeks a phase has. None: it isn't in the plan. */
    weeksIn,
    workoutsInWeek,
    workoutsInPhase: (phase: Phase) => workoutsBefore({ phase, week: weeksIn(phase) + 1 }),
    /** A slot's place in its phase, from 0. */
    positionInPhase: (slot: WorkoutSlot) => workoutsBefore(slot) + slot.day - 1,
    /** The slot at a place in its phase, from 0. */
    slotAt: (phase: Phase, position: number): WorkoutSlot => {
      let week = 1
      let left = position
      while (week < weeksIn(phase) && left >= workoutsInWeek({ phase, week }))
        left -= workoutsInWeek({ phase, week: week++ })
      return { phase, week, day: left + 1 }
    },
  }
}

/** The set in force in a program week: the last one that starts at or before it. */
export function daySetAt(program: DaysProgram, at: ProgramWeek): TrainingDaySet | undefined {
  return daySets(program).findLast((set) => !isBefore(at, set))
}

/** Whether a program week comes before another, in program order. */
export function isBefore(a: ProgramWeek, b: ProgramWeek): boolean {
  const phases = PHASES.indexOf(a.phase) - PHASES.indexOf(b.phase)
  return phases < 0 || (phases === 0 && a.week < b.week)
}

/**
 * The workouts the athlete is expected to finish: what moves the program on,
 * brings up the check-in and sets the completion rate.
 *
 * Without a record this counts the intake's `preferredTrainingDaysPerWeek`,
 * as it always has, and not the days on the calendar; the two are saved
 * together and only differ on hand-made or damaged records. Four is for
 * a program whose intake is missing. A plan that sets its own weeks goes by
 * the calendar, like one whose days changed: its last week can hold fewer
 * workouts than the athlete has days.
 */
export function workoutCounts(program: DaysProgram, intake: DaysIntake) {
  if (hasDayRecord(program) || program.weekPlan) return trainingSchedule(program, intake)
  const perWeek = intake?.preferredTrainingDaysPerWeek ?? 4
  return countsFrom(program, () => perWeek)
}

export type WorkoutCounts = ReturnType<typeof countsFrom>

/** The calendar: which days each week has, and the date of every workout. */
export function trainingSchedule(program: DaysProgram, intake: DaysIntake) {
  const current = PHASES.indexOf(program.currentPhase)
  const weekNumber = ({ phase, week }: ProgramWeek) => weeksBefore(program, phase) + week - 1

  const trainingDays = (at: ProgramWeek) =>
    (PHASES.indexOf(at.phase) > current ? nextDays(program) : undefined) ??
    daySetAt(program, at)?.days ??
    intakeDays(intake)

  /**
   * Where a week's dates count from: the latest known start at or before it.
   * That is the set in force, or the anchor a check-in gave a phase that
   * began after the set did. A phase still to come follows the current one.
   */
  const weekStart = (at: ProgramWeek): Date => {
    const set = daySetAt(program, at)
    const lastAnchored = Math.min(PHASES.indexOf(at.phase), current)
    return set && PHASES.indexOf(set.phase) >= lastAnchored
      ? addDays(parseDate(set.startDate), (weekNumber(at) - weekNumber(set)) * 7)
      : addDays(startOfDay(phaseAnchor(program, at.phase)), weekNumber(at) * 7)
  }

  const dateOf = (slot: WorkoutSlot) => dateInWeek(weekStart(slot), trainingDays(slot), slot.day)

  /**
   * The first date with no workout, in a plan built for a date: the days right
   * before it are free, and so is the date.
   */
  const freeFrom =
    program.weekPlan && program.targetDate
      ? addDays(parseDate(program.targetDate), -PEAK_SETTINGS.freeDaysBeforeDate)
      : undefined
  /** The same for one week. One that starts after the date belongs to what comes after it. */
  const freeFromIn = (at: ProgramWeek) =>
    freeFrom && weekStart(at) < parseDate(program.targetDate!) ? freeFrom : undefined
  const heldBy = (at: ProgramWeek) => {
    const planned = trainingDays(at).length
    const from = freeFromIn(at)
    if (!from) return planned
    let held = planned
    while (held > 0 && dateOf({ ...at, day: held }) >= from) held--
    return held
  }
  // Every slot asks for the weeks before it again
  const held = new Map<string, number>()
  const counts = countsFrom(program, (at) => {
    const key = `${at.phase}-${at.week}`
    const known = held.get(key) ?? heldBy(at)
    held.set(key, known)
    return known
  })

  const slotsIn = (phase: Phase) =>
    Array.from({ length: counts.workoutsInPhase(phase) }, (_, i) => counts.slotAt(phase, i))
  /** Every workout of the program, in program order. */
  const slots = PHASES.flatMap(slotsIn)

  return {
    ...counts,
    trainingDays,
    weekStart,
    dateOf,
    freeFrom,
    freeFromIn,
    slots,
    /** Missing for a plan too close to its date to hold a workout. */
    lastSlot: slots.at(-1),
    /** A slot's place in the whole program, from 0. */
    position: (slot: WorkoutSlot) =>
      PHASES.slice(0, PHASES.indexOf(slot.phase)).reduce(
        (sum, phase) => sum + counts.workoutsInPhase(phase),
        counts.positionInPhase(slot)
      ),
    /**
     * The slot planned for a date. Phases can share dates after an early
     * check-in on an older program: the current phase and later ones win,
     * then the most recent past phase.
     */
    slotOn: (date: Date): WorkoutSlot | null => {
      const iso = isoDate(date)
      const order = [...PHASES.slice(current), ...PHASES.slice(0, current).reverse()]
      for (const phase of order) {
        const slot = slotsIn(phase).find((s) => isoDate(dateOf(s)) === iso)
        if (slot) return slot
      }
      return null
    },
  }
}

export type TrainingSchedule = ReturnType<typeof trainingSchedule>

/**
 * The date a week shows as its first, in the Training days sheet and on
 * Program: its first workout under the first days, so the list runs from that
 * weekday. Once days have changed, weeks have a recorded start and keep to it,
 * so going back to the days before puts every workout back where it was.
 */
export const weekStartDate = (
  program: DaysProgram,
  schedule: TrainingSchedule,
  week: ProgramWeek
) =>
  isoDate(daySetAt(program, week) ? schedule.weekStart(week) : schedule.dateOf({ ...week, day: 1 }))

/**
 * Whether the athlete's own program has this slot. The catalog holds seven
 * days for every week; the program holds the workouts that week's days plan.
 * Every slot a client names is checked here. Without the athlete's own intake
 * there is no saying which days those are.
 */
export function inProgram(
  program: DaysProgram,
  intake: DaysIntake,
  slot: { phase: string; week: number; day: number }
): slot is WorkoutSlot {
  if (!intake || !(PHASES as readonly string[]).includes(slot.phase)) return false
  const { weeksIn, workoutsInWeek } = trainingSchedule(program, intake)
  const at = { phase: slot.phase as Phase, week: slot.week }
  return (
    slot.week >= 1 &&
    slot.week <= weeksIn(at.phase) &&
    slot.day >= 1 &&
    slot.day <= workoutsInWeek(at)
  )
}

/**
 * How a changed program's slots differ from the template days. Undefined
 * without a record: every week has the same days then, and all seven template
 * days stay in the layout.
 */
export function changedSlots(program: DaysProgram, intake: DaysIntake) {
  if (!hasDayRecord(program)) return undefined
  const schedule = trainingSchedule(program, intake)
  type Slot = { phase: string; week: number; day: number }
  const weekOfSlot = (slot: Slot): ProgramWeek => ({ phase: slot.phase as Phase, week: slot.week })
  return {
    /**
     * Whether the athlete's days plan it. Templates exist for seven days
     * whatever the athlete trains, so a repeated template week can hold a
     * workout one of its weeks plans and the other doesn't.
     */
    planned: (slot: Slot) => slot.day <= schedule.workoutsInWeek(weekOfSlot(slot)),
    /**
     * Whether a finished workout was an extra: its week, as it was then,
     * didn't plan its slot. One that didn't save its week's number is from
     * before days could change, so the first days apply.
     */
    wasExtra: ({ slotKey, workoutsInWeek }: { slotKey?: string; workoutsInWeek?: number } = {}) =>
      !!slotKey && Number(slotKey.split('-')[2]) > (workoutsInWeek ?? intakeDays(intake).length),
    /** Whether its week comes after a change, so the change planned it. */
    afterChange: (slot: Slot) => daySetAt(program, weekOfSlot(slot)) !== undefined,
  }
}

export type ChangedSlots = NonNullable<ReturnType<typeof changedSlots>>

/** A finished workout, as far as weeks need it. */
type FinishedWorkout = {
  startedAt: number
  completedAt?: number
  redo?: boolean
  scalingSnapshot?: { workoutsInWeek?: number }
}

/**
 * How many whole program weeks finished workouts add up to. Each is a share
 * of the program week it was planned in, so a week is one when it is done,
 * whatever dates it ran on and however often a phase is repeated. A workout
 * from before days could change didn't save its week's number: `perWeek`, by
 * the first days, applies.
 */
export function weeksOfWorkouts(
  sessions: readonly Pick<FinishedWorkout, 'scalingSnapshot'>[],
  perWeek: number
): number {
  const weeks = sessions.reduce(
    (sum, session) => sum + 1 / Math.max(1, session.scalingSnapshot?.workoutsInWeek ?? perWeek),
    0
  )
  // Thirds don't add up to exactly one
  return Math.floor(weeks + 1e-9)
}

/**
 * Sunday-to-Saturday weeks (see lib/weeksOnPlan) of an athlete whose days changed.
 * Undefined without a record. Pass the finished workouts to judge the weeks
 * that had one before a check-in.
 */
export function calendarWeeks(
  program: DaysProgram,
  intake: DaysIntake,
  finished?: { sessions: readonly FinishedWorkout[]; timezoneOffsetMinutes: number }
) {
  if (!hasDayRecord(program)) return undefined
  const sets = daySets(program)
  const daysOn = (date: string, from: readonly TrainingDaySet[] = sets) =>
    from.findLast((set) => set.startDate <= date)?.days ?? intakeDays(intake)
  const isPlanned = (date: string, from = sets) =>
    daysOn(date, from).includes(parseDate(date).getDay())
  /**
   * Whether a check-in started this set in a week that already had a workout
   * of the run before it, whose own week planned another number.
   */
  const startedAfterTraining = ({ checkInAt, days }: TrainingDaySet, week: number) =>
    checkInAt !== undefined &&
    !!finished?.sessions.some((s) => {
      const doneAt = s.completedAt ?? s.startedAt
      return (
        !s.redo &&
        doneAt <= checkInAt &&
        weekOf(toLocalDayNumber(doneAt, finished.timezoneOffsetMinutes)) === week &&
        (s.scalingSnapshot?.workoutsInWeek ?? intakeDays(intake).length) !== days.length
      )
    })
  /**
   * The workouts a week began with, whatever changed after its first one: the
   * days in force on the first date that plans a workout. So days that start
   * on a Monday count for that whole week, unless the old ones had a workout
   * on the Sunday. A check-in can also start new days on the date of a workout
   * just done: that week still began with the days before it.
   */
  const atStart = (week: number) => {
    const before = sets.filter((set) => !startedAfterTraining(set, week))
    const dates = datesInWeek(week)
    return daysOn(dates.find((date) => isPlanned(date, before)) ?? dates[0], before).length
  }
  const weeks = {
    /**
     * The workouts due in a week, by the days in force on each date. A change
     * after the week's first workout can lower that but never raise it: a
     * check-in after its last one can't add more to it.
     */
    due: (week: number) =>
      Math.min(atStart(week), datesInWeek(week).filter((date) => isPlanned(date)).length),
    /** `due` as a list, for History, which counts its weeks on the device. */
    list: (): PlannedWeeks => {
      const changes = sets.map((set) => weekOf(dateToDayNumber(set.startDate)))
      const from = Math.min(...changes) - 1
      const length = Math.max(...changes) + 2 - from
      return { from, workouts: Array.from({ length }, (_, i) => weeks.due(from + i)) }
    },
  }
  return weeks
}

/**
 * What a check-in that starts `nextPhase` at `startedAt` changes. Without a
 * record, only the anchors (`anchorsAfterCheckIn`).
 *
 * The days in force carry on, or the ones chosen for the next phase take
 * over. They get an entry of their own at week 1, on the real start date,
 * when they are new or were last set for a week this run reaches again (a
 * repeat, a new cycle). Earlier entries stay as they are, for the dates and
 * the streak of the weeks they covered.
 *
 * `notBefore` starts the phase no earlier than that date, for a first week too
 * full for the workouts moved into it (`clearOfMoves`). A phase that starts on
 * another day than its check-in passes both: `checkInAt` is when it was done.
 */
export function daysAfterCheckIn(
  program: DaysProgram,
  intake: DaysIntake,
  nextPhase: Phase,
  startedAt: number,
  notBefore?: Date,
  checkInAt = startedAt
): {
  calendarAnchors: CalendarAnchors
  trainingDaySets?: TrainingDaySet[]
  nextPhaseDays?: undefined
} {
  const chosen = nextDays(program)
  const earliest = notBefore?.getTime() ?? -Infinity
  if (!hasDayRecord(program) && !chosen)
    return {
      calendarAnchors: anchorsAfterCheckIn(program, nextPhase, startedAt, earliest),
    }

  // A set can start its week on another weekday than the anchor's, so the
  // phase before ends by the record
  const previous = PHASES[PHASES.indexOf(nextPhase) - 1]
  const schedule = trainingSchedule(program, intake)
  const previousEnd = previous
    ? addDays(
        schedule.weekStart({ phase: previous, week: schedule.weeksIn(previous) }),
        7
      ).getTime()
    : -Infinity
  const calendarAnchors = anchorsAfterCheckIn(
    program,
    nextPhase,
    startedAt,
    Math.max(previousEnd, earliest)
  )

  const first: ProgramWeek = { phase: nextPhase, week: 1 }
  const sets = daySets(program)
  const latest = sets[sets.length - 1]
  if (!chosen && isBefore(latest, first)) return { calendarAnchors }
  const started = {
    ...program,
    currentPhase: nextPhase,
    calendarAnchors,
    trainingDaySets: [],
    nextPhaseDays: undefined,
  }
  const startDate = isoDate(trainingSchedule(started, intake).weekStart(first))
  return {
    calendarAnchors,
    trainingDaySets: [
      ...(program.trainingDaySets ?? []),
      { ...first, startDate, days: chosen ?? latest.days, checkInAt },
    ],
    // Clears the field
    nextPhaseDays: undefined,
  }
}
