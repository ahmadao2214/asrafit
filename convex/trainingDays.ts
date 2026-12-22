/**
 * Which days an athlete trains, and what follows from it: how many workouts a
 * week and a phase hold, and which date each one falls on. Every reader on the
 * server asks here, so they can't disagree.
 *
 * Most programs have one list of days, on the linked intake, for every week.
 * A program can also hold a dated record (`user_programs.trainingDaySets`):
 * each entry starts in a program week and carries on until the next one. The
 * list only grows, oldest first, so past weeks keep the days they had.
 *
 * One rule reads it: the last entry that starts at or before the week (or the
 * date) is in force. A check-in that starts a phase again appends an entry at
 * its week 1 (`trainingDaySetsAfterCheckIn`), which outranks the entries of
 * the earlier run by that same rule. The intake answers only for weeks before
 * the first entry, so a check-in's copy of the old days never outranks one.
 */
import type { Doc } from './_generated/dataModel'
import { anchorsAfterCheckIn, phaseAnchor, type CalendarAnchors } from './blockCompletion'
import { isoDate } from './athleteClock'
import { DEFAULT_WEEKS_PER_PHASE } from './weekMapping'
import { datesInWeek } from '../lib/weeksOnPlan'

export type Phase = 'GPP' | 'SPP' | 'SSP'
export type ProgramWeek = { phase: Phase; week: number }
export type WorkoutSlot = ProgramWeek & { day: number }
export type TrainingDaySet = NonNullable<Doc<'user_programs'>['trainingDaySets']>[number]

export const PHASES: readonly Phase[] = ['GPP', 'SPP', 'SSP']

type DaysProgram = Pick<
  Doc<'user_programs'>,
  'currentPhase' | 'createdAt' | 'calendarAnchors' | 'weeksPerPhase' | 'trainingDaySets'
>
type DaysIntake = Pick<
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

const intakeDays = (intake: DaysIntake) =>
  intake?.selectedTrainingDays ?? defaultTrainingDays(intake?.preferredTrainingDaysPerWeek)

export const hasDayRecord = (program: Pick<DaysProgram, 'trainingDaySets'>) =>
  !!program.trainingDaySets?.length

function startOfDay(date: Date): Date {
  const result = new Date(date)
  result.setHours(0, 0, 0, 0)
  return result
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date)
  result.setDate(result.getDate() + days)
  return result
}

function parseDate(iso: string): Date {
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
function countsFrom(weeksPerPhase: number, workoutsInWeek: (at: ProgramWeek) => number) {
  const workoutsBefore = ({ phase, week }: ProgramWeek) => {
    let count = 0
    for (let w = 1; w < week; w++) count += workoutsInWeek({ phase, week: w })
    return count
  }
  return {
    weeksPerPhase,
    workoutsInWeek,
    workoutsInPhase: (phase: Phase) => workoutsBefore({ phase, week: weeksPerPhase + 1 }),
    /** A slot's place in its phase, from 0. */
    positionInPhase: (slot: WorkoutSlot) => workoutsBefore(slot) + slot.day - 1,
    /** The slot at a place in its phase, from 0. */
    slotAt: (phase: Phase, position: number): WorkoutSlot => {
      let week = 1
      let left = position
      while (week < weeksPerPhase && left >= workoutsInWeek({ phase, week }))
        left -= workoutsInWeek({ phase, week: week++ })
      return { phase, week, day: left + 1 }
    },
    /** Whole program weeks that this many workouts fill, from the first week. */
    weeksFilledBy: (workouts: number): number => {
      const weeks = PHASES.flatMap((phase) =>
        Array.from({ length: weeksPerPhase }, (_, i) => workoutsInWeek({ phase, week: i + 1 }))
      )
      const perProgram = weeks.reduce((sum, n) => sum + n, 0)
      if (!(perProgram > 0)) return 0
      let filled = Math.floor(workouts / perProgram) * weeks.length
      let left = workouts % perProgram
      for (const n of weeks) {
        if (left < n) break
        left -= n
        filled++
      }
      return filled
    },
  }
}

/** The set in force in a program week: the last one that starts at or before it. */
function daySetAt(program: DaysProgram, at: ProgramWeek): TrainingDaySet | undefined {
  return program.trainingDaySets?.findLast((set) => !isBefore(at, set))
}

function isBefore(a: ProgramWeek, b: ProgramWeek): boolean {
  const phases = PHASES.indexOf(a.phase) - PHASES.indexOf(b.phase)
  return phases < 0 || (phases === 0 && a.week < b.week)
}

/**
 * The workouts the athlete is expected to finish: what moves the program on,
 * brings up the check-in and sets the completion rate.
 *
 * Without a record this counts the intake's `preferredTrainingDaysPerWeek`,
 * as it always has, and not the days on the calendar; the two are saved
 * together and only differ on hand-made or damaged records. `fallback` is for
 * a program whose intake is missing.
 */
export function workoutCounts(program: DaysProgram, intake: DaysIntake, fallback = 4) {
  if (hasDayRecord(program)) return trainingSchedule(program, intake)
  const perWeek = intake?.preferredTrainingDaysPerWeek ?? fallback
  return countsFrom(program.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE, () => perWeek)
}

export type WorkoutCounts = ReturnType<typeof countsFrom>

/** The calendar: which days each week has, and the date of every workout. */
export function trainingSchedule(program: DaysProgram, intake: DaysIntake) {
  const weeksPerPhase = program.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE
  const current = PHASES.indexOf(program.currentPhase)
  const weekNumber = ({ phase, week }: ProgramWeek) =>
    PHASES.indexOf(phase) * weeksPerPhase + week - 1

  const trainingDays = (at: ProgramWeek) => daySetAt(program, at)?.days ?? intakeDays(intake)
  const counts = countsFrom(weeksPerPhase, (at) => trainingDays(at).length)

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

  const slotsIn = (phase: Phase) =>
    Array.from({ length: counts.workoutsInPhase(phase) }, (_, i) => counts.slotAt(phase, i))
  /** Every workout of the program, in program order. */
  const slots = PHASES.flatMap(slotsIn)

  return {
    ...counts,
    trainingDays,
    weekStart,
    dateOf,
    slots,
    lastSlot: slots[slots.length - 1],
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
 * Which template days a program's weeks leave out. Templates exist for seven
 * days whatever the athlete trains, so a repeated template week can hold a
 * workout one of its weeks plans and the other doesn't. Undefined without a
 * record: every week has the same days then, and all seven stay in the layout.
 */
export function plannedSlots(
  program: DaysProgram,
  intake: DaysIntake
): ((slot: { phase: string; week: number; day: number }) => boolean) | undefined {
  if (!hasDayRecord(program)) return undefined
  const { workoutsInWeek } = trainingSchedule(program, intake)
  return (slot) => slot.day <= workoutsInWeek({ phase: slot.phase as Phase, week: slot.week })
}

/**
 * The workouts planned in a Monday-to-Sunday week (see lib/weeksOnPlan), by
 * the days in force on each of its dates. Undefined without a record.
 */
export function workoutsInCalendarWeek(
  program: DaysProgram,
  intake: DaysIntake
): ((week: number) => number) | undefined {
  if (!hasDayRecord(program)) return undefined
  const sets = program.trainingDaySets!.filter((set, i, all) => !isPending(all, i, program))
  return (week) =>
    datesInWeek(week).filter((date) => {
      const days = sets.findLast((set) => set.startDate <= date)?.days ?? intakeDays(intake)
      return days.includes(parseDate(date).getDay())
    }).length
}

/** A set saved for a phase the athlete hasn't started: its date is a guess. */
function isPending(
  sets: readonly TrainingDaySet[],
  index: number,
  program: Pick<DaysProgram, 'currentPhase'>
): boolean {
  const set = sets[index]
  return (
    PHASES.indexOf(set.phase) > PHASES.indexOf(program.currentPhase) &&
    // Not one from an earlier cycle, which a later entry has replaced
    !sets.slice(index + 1).some((later) => !isBefore(set, later))
  )
}

/**
 * The anchors and the record after a check-in that starts `nextPhase` at
 * `startedAt`. Without a record, `anchorsAfterCheckIn` as it is.
 *
 * The days in force carry on. When they were saved for a week the new run
 * reaches again (a repeat, a new cycle) or for a phase it only starts now,
 * they get an entry of their own at week 1, on the real start date. Past
 * entries stay, for the dates and the streak of the weeks they covered.
 */
export function daysAfterCheckIn(
  program: DaysProgram,
  intake: DaysIntake,
  nextPhase: Phase,
  startedAt: number
): { calendarAnchors: CalendarAnchors; trainingDaySets?: TrainingDaySet[] } {
  const sets = program.trainingDaySets
  const weeksPerPhase = program.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE
  if (!sets?.length)
    return { calendarAnchors: anchorsAfterCheckIn(program, nextPhase, startedAt, weeksPerPhase) }

  // A set can start its week on another weekday than the anchor's, so the
  // phase before ends by the record
  const previous = PHASES[PHASES.indexOf(nextPhase) - 1]
  const previousEnd =
    previous &&
    addDays(
      trainingSchedule(program, intake).weekStart({ phase: previous, week: weeksPerPhase }),
      7
    ).getTime()
  const calendarAnchors = anchorsAfterCheckIn(
    program,
    nextPhase,
    startedAt,
    weeksPerPhase,
    previousEnd
  )

  const first: ProgramWeek = { phase: nextPhase, week: 1 }
  const latest = sets[sets.length - 1]
  const begun = sets.filter((_, i) => !isPending(sets, i, program))
  if (isBefore(latest, first)) return { calendarAnchors, trainingDaySets: begun }
  const started = { ...program, currentPhase: nextPhase, calendarAnchors, trainingDaySets: [] }
  const startDate = isoDate(trainingSchedule(started, intake).weekStart(first))
  return {
    calendarAnchors,
    trainingDaySets: [...begun, { ...first, startDate, days: latest.days }],
  }
}
