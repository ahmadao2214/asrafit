import type { Doc } from './_generated/dataModel'
import type { QueryCtx } from './_generated/server'
import { athleteDate, isoDate, type AthleteDay } from './athleteClock'
import { calendarStart, slotKey, type ScheduleProgram } from './blockCompletion'
import { isPhaseUnlocked } from './phaseUnlocks'
import { loadProgramCompletion, type ProgramCompletion } from './programCompletion'
import {
  addDays,
  daysAfterCheckIn,
  parseDate,
  PHASES,
  trainingSchedule,
  weekStartDate,
  type Phase,
  type ProgramWeek,
  type WorkoutSlot,
} from './trainingDays'
import { MAX_DAY_SKEW_MS } from './userPrograms'

/**
 * When this run of the calendar began. A new plan's calendar counts from the
 * athlete's own date at midnight (newPlanAnchors), which can read hours after
 * the plan was made: the plan's own time is used then. A check-in restarts the
 * calendar at the moment it is done, never at midnight.
 */
function calendarBeganAt(program: ScheduleProgram): number {
  const start = calendarStart(program)
  const isPlansDate =
    new Date(start).setHours(0, 0, 0, 0) === start.getTime() &&
    start.getTime() - program.createdAt <= MAX_DAY_SKEW_MS
  return isPlansDate ? Math.min(start.getTime(), program.createdAt) : start.getTime()
}

/**
 * The date of every workout, for Today, the calendar, moves and the assistant,
 * so they can't disagree. All dates are YYYY-MM-DD.
 */
export function slotDates(
  program: Doc<'user_programs'>,
  completion: Pick<ProgramCompletion, 'intake' | 'override' | 'sessionFor'>,
  day: AthleteDay
) {
  const { intake, override } = completion
  const schedule = trainingSchedule(program, intake)
  const moves = new Map((override?.dateOverrides ?? []).map((o) => [slotKey(o), o.dateISO]))
  const began = program.cycleStartedAt ?? calendarBeganAt(program)

  /**
   * The day a finished workout shows on: the day it was done, whatever day it
   * was planned for. Undefined for one done before this run of the calendar (an
   * earlier cycle's phase still counts as done): its slot keeps its planned day.
   */
  const doneOn = (slot: WorkoutSlot) => {
    const completedAt = completion.sessionFor(slot)?.completedAt
    return completedAt && completedAt >= began ? isoDate(athleteDate(completedAt, day)) : undefined
  }

  /**
   * The next phase can't open before the workouts of this one are done, so its
   * dates are a forecast. When one lands on or after its first day, the locked
   * phases are drawn as a check-in the day after would start them. Nothing is
   * stored: the check-in sets the real dates.
   */
  const locked = PHASES.find((phase) => !isPhaseUnlocked(program, phase))
  const isDrawn = ({ phase }: { phase: WorkoutSlot['phase'] }) =>
    locked !== undefined && PHASES.indexOf(phase) >= PHASES.indexOf(locked)
  const drawn = () => {
    const forecast = { program, schedule }
    if (!locked) return forecast
    const last = schedule.slots
      .filter((slot) => !isDrawn(slot))
      .map((slot) => doneOn(slot) ?? moves.get(slotKey(slot)) ?? isoDate(schedule.dateOf(slot)))
      .reduce((a, b) => (a > b ? a : b), '')
    if (last < isoDate(schedule.dateOf({ phase: locked, week: 1, day: 1 }))) return forecast
    // Noon, so a clock change can't put it on the day before
    const dayAfter = addDays(parseDate(last), 1).setHours(12)
    const started = {
      ...program,
      ...daysAfterCheckIn(program, intake, locked, dayAfter),
      currentPhase: locked,
    }
    return { program: started, schedule: trainingSchedule(started, intake) }
  }
  const later = drawn()
  const of = (at: ProgramWeek) => (isDrawn(at) ? later : { program, schedule })

  /** The slot's own date, before the athlete's moves. */
  const own = (slot: WorkoutSlot) => isoDate(of(slot).schedule.dateOf(slot))
  const { freeFrom } = schedule
  const planned = (slot: WorkoutSlot) => moves.get(slotKey(slot)) ?? own(slot)
  /**
   * Whether a plan built for a date still has room for a workout. The athlete is
   * behind when a locked phase is drawn later than planned, and what then falls
   * in the free days before the date or after it goes: the check-in shares out
   * the weeks again. A phase that is open can go past the date, as a repeat does.
   */
  const fits = (slot: WorkoutSlot) =>
    !freeFrom ||
    (slot.day <= of(slot).schedule.workoutsInWeek(slot) &&
      !(isDrawn(slot) && own(slot) >= isoDate(freeFrom)))
  const lastSlot = schedule.slots.findLast(fits)
  return {
    schedule,
    own,
    fits,
    /** The date of the plan's last workout. Undefined for a plan with none. */
    lastDate: lastSlot && own(lastSlot),
    /** Whether the athlete chose its date themselves. */
    isMoved: (slot: WorkoutSlot) => moves.has(slotKey(slot)),
    /** After the athlete's own moves. */
    planned,
    doneOn,
    /** Where the calendar puts it. */
    shown: (slot: WorkoutSlot) => doneOn(slot) ?? planned(slot),
    /** The first of a program week's seven dates, whatever moved in or out of it. */
    weekStart: (week: ProgramWeek) => weekStartDate(of(week).program, of(week).schedule, week),
  }
}

export type PhaseDates = { phase: Phase; from: string; to: string; locked: boolean }

/**
 * The first and last day of each phase, in order: its weeks as Program's ruler
 * draws them, seven days from each week's start. Read through `slotDates`, so
 * History and Program can't disagree. Phases can overlap by some days after an
 * early check-in, and leave a gap after a late one. Empty without the athlete's
 * own intake, when there is no calendar either. A phase not in the plan is
 * left out.
 *
 * What is done only matters once the open phases run into the first locked
 * one (see `drawn`), so what the program holds is read only then.
 */
export async function phaseDates(
  ctx: QueryCtx,
  program: Doc<'user_programs'>,
  linkedIntake: Doc<'intake_responses'> | null,
  day: AthleteDay
): Promise<PhaseDates[]> {
  if (linkedIntake?.userId !== program.userId) return []
  const override = await ctx.db
    .query('user_schedule_overrides')
    .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
    .first()
  let dates = slotDates(
    program,
    { intake: linkedIntake, override, sessionFor: () => undefined },
    day
  )

  const locked = PHASES.find((phase) => !isPhaseUnlocked(program, phase))
  if (locked) {
    const opens = isoDate(dates.schedule.dateOf({ phase: locked, week: 1, day: 1 }))
    const lastDone = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_completedAt_startedAt', (q) =>
        q.eq('userId', program.userId).gte('completedAt', 0)
      )
      .order('desc')
      .first()
    const runsInto =
      (lastDone?.completedAt && isoDate(athleteDate(lastDone.completedAt, day)) >= opens) ||
      dates.schedule.slots.some(
        (slot) => isPhaseUnlocked(program, slot.phase) && dates.planned(slot) >= opens
      )
    if (runsInto) dates = slotDates(program, await loadProgramCompletion(ctx, program), day)
  }

  const { weeksIn } = dates.schedule
  return PHASES.filter(weeksIn).map((phase) => ({
    phase,
    from: dates.weekStart({ phase, week: 1 }),
    to: isoDate(addDays(parseDate(dates.weekStart({ phase, week: weeksIn(phase) })), 6)),
    locked: !isPhaseUnlocked(program, phase),
  }))
}
