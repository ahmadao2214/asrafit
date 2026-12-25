/**
 * What the First Run shows of a plan before it is saved: the week on the days
 * step, and the size, phases and first week on the finish. Pure functions only.
 * The numbers come from the functions `completeIntake` saves with, so the
 * screens can't promise a different plan: `programShape`, and with a date
 * `newDatedPlan` and the calendar's own `trainingSchedule`.
 */
import {
  firstPhase,
  isLightOnly,
  isNewerAthlete,
  newDatedPlan,
  planFields,
} from '../convex/peakPlan'
import { programShape, type ProgramShape, type SkillLevel } from '../convex/programShape'
import { isOpenDate } from '../convex/targetDate'
import { trainingSchedule } from '../convex/trainingDays'
import { phaseWeeks, weeksBefore, type PlanWeeks, type WeekPlan } from '../convex/weekPlan'
import {
  dayLabel,
  firstTrainingDate,
  normalizeTrainingDays,
  seasonWeeksArg,
  toIsoDate,
  yearsForChoice,
  type YearsChoice,
} from './firstRun'
import { countdownTo } from './firstRunScorebug'
import { DAY_FULL, DAY_SHORT, WEEK_ORDER, workoutShortName } from './firstRunStory'
import { CATEGORY_NAMES, isCategoryId, type CategoryId } from './positions'
import type { PayoffCue } from './exerciseFigure/chalk/payoffSequence'
import { phaseWord } from './sportScreen'
import { resolveSportSlug, type Sport } from './sportTokens'

export type { CategoryId } from './positions'

export const DEFAULT_CATEGORY: CategoryId = 2

/** A sport row's `gppCategoryId`, or the default for one that has none. */
export function categoryFor(gppCategoryId: number | null | undefined): CategoryId {
  return isCategoryId(gppCategoryId) ? gppCategoryId : DEFAULT_CATEGORY
}

/** Over the finish's headline: the position alone, or "POWER · NOVICE" without one. */
export function identityLine(
  categoryId: CategoryId,
  skillLevel: SkillLevel,
  position?: string
): string {
  if (position) return position.toUpperCase()
  return `${CATEGORY_NAMES[categoryId]} · ${skillLevel}`.toUpperCase()
}

/** What the athlete on the stage is about to do, for the sports whose payoff is their own move. */
const SHARPEN_LINES: Partial<Record<Sport, string>> = {
  badminton: 'Smash it down.',
  baseball: 'Send it over the fence.',
  basketball: 'Take it to the rim.',
  running: 'Kick past the last flag.',
  'ultimate-frisbee': 'Lay out and grab it.',
  rugby: 'Dive and ground it.',
  swimming: 'Push long off the block.',
  cheerleading: 'Jump and hit your toe touch.',
  gymnastics: 'Swing, jump and tuck.',
  wrestling: 'Shoot, then drive up.',
  cricket: 'Drive it through the covers.',
  'field-hockey': 'Rattle the backboard.',
  'ice-hockey': 'Rip the slap shot.',
  lacrosse: 'Fire it top corner.',
  football: 'Haul in the touchdown.',
  'general-fitness': 'Carry it all in one trip.',
  golf: 'Split the fairway.',
  pickleball: 'Drop it in the kitchen.',
  soccer: 'Put it in the upper 90.',
  softball: 'Send it over the fence.',
  tennis: 'Hit the winner.',
  'track-sprints-jumps': 'Explode out of the blocks.',
  volleyball: 'Rise above the net.',
  weightlifting: 'Lock it overhead.',
  'martial-arts': 'Break the board.',
}

/** An unknown sport resolves to basketball, but it doesn't dunk (`payoffChainFor`), so it has no line. */
function ownSharpenLine(sport: Sport | string): string | undefined {
  const slug = resolveSportSlug(sport)
  if (slug === 'basketball' && !/^basketball$/i.test(sport.trim())) return undefined
  return SHARPEN_LINES[slug]
}

/**
 * The finish's one quiet line, about what the athlete on the stage is doing.
 * A sport with its own move names it; every other is told where its plan leads: the athlete's
 * date, but only when the plan ends before it (`RunwaySummary.endsInTime`).
 */
export function payoffCueLine(sport: Sport | string, cue: PayoffCue, endsInTime = true): string {
  switch (cue) {
    case 'build':
      return 'Master the base.'
    case 'train':
      return 'Add speed.'
    case 'sharpen':
      return (
        ownSharpenLine(sport) ??
        (endsInTime ? 'Take it to your big day.' : 'Bring it to game speed.')
      )
    case 'ready':
      return 'Week 1 starts here.'
  }
}

// ─── Runway ─────────────────────────────────────────────────────────────────

/** The answers that decide the weeks of a plan for a date. */
export interface PlanAnswers {
  seasonStart: string | null
  ageGroup?: string
  strengthTrainingExperience?: YearsChoice
}

/** The weeks of each phase of the plan for their date, or undefined with no date. */
export function datedPlan(
  { seasonStart, ...athlete }: PlanAnswers,
  now: Date
): WeekPlan | undefined {
  const start = toIsoDate(now)
  if (seasonStart === null || !isOpenDate(seasonStart, start)) return undefined
  return newDatedPlan({ start, targetDate: seasonStart, newer: isNewerAthlete(athlete) })
}

/** Where the plan's first workouts are: its first phase, and the template week that opens it. */
export function openingWeek(answers: PlanAnswers, now: Date) {
  const plan = datedPlan(answers, now)
  if (!plan) return { phase: 'GPP' as const, week: 1 }
  const phase = firstPhase(plan)
  return { phase, week: plan[phase][0] }
}

export interface RunwaySummary extends ProgramShape {
  /** The weeks of each phase, for a plan with a date. */
  weekPlan?: WeekPlan
  /** The date is so close that every workout is a light one. */
  isLightOnly: boolean
  /** The last workout lands before the athlete's date. False with no date yet. */
  endsInTime: boolean
  /** "12 weeks to March 20", counted as the scorebug counts it, or "12-week plan". */
  headline: string
}

export function buildRunwaySummary({
  trainingDays,
  years,
  now,
  ...answers
}: PlanAnswers & {
  /** An empty list is no days, not the default week. */
  trainingDays: readonly number[]
  years?: YearsChoice
  now: Date
}): RunwaySummary {
  const { seasonStart } = answers
  const days = WEEK_ORDER.filter((day) => trainingDays.includes(day))
  const weeksLeft = seasonWeeksArg(seasonStart, now)
  const shape = programShape({
    yearsOfExperience: yearsForChoice(years ?? 'new'),
    weeksUntilSeason: weeksLeft,
    trainingDaysPerWeek: days.length,
  })
  const headlineToDate = (date: string) =>
    `${countdownWords(date, now)} to ${longDate(parseLocalDate(date))}`

  const weekPlan = datedPlan(answers, now)
  if (weekPlan && seasonStart) {
    const schedule = trainingSchedule(
      {
        currentPhase: firstPhase(weekPlan),
        createdAt: now.getTime(),
        weekPlan,
        targetDate: seasonStart,
      },
      { preferredTrainingDaysPerWeek: days.length, selectedTrainingDays: days }
    )
    const { weeksPerPhase, totalProgramWeeks } = planFields(weekPlan)
    return {
      ...shape,
      weekPlan,
      weeksPerPhase,
      totalProgramWeeks,
      programWeeks: totalProgramWeeks,
      sessionCount: schedule.slots.length,
      isLightOnly: isLightOnly(weekPlan),
      endsInTime: true,
      headline: headlineToDate(seasonStart),
    }
  }

  // By date, not by week: the weeks left are rounded up, so a plan that fills
  // them can still end after the date.
  const lastSession = lastSessionDate(trainingDays, shape.sessionCount, now)
  const endsInTime =
    seasonStart !== null && lastSession !== null && lastSession < parseLocalDate(seasonStart)
  return {
    ...shape,
    isLightOnly: false,
    endsInTime,
    headline: endsInTime ? headlineToDate(seasonStart) : `${shape.programWeeks}-week plan`,
  }
}

function countdownWords(date: string, now: Date): string {
  const { count, unit } = countdownTo(date, now)
  return `${count} ${unit}${count === 1 ? '' : 's'}`
}

function parseLocalDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** "March 20", on one line: at 360pt "52 weeks to September 30" would leave the day alone on the next. */
function longDate(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }).replace(' ', '\u00a0')
}

function shortDate(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** The training days in the seven days that open on the first one, in date order. */
function firstWeekDates(trainingDays: readonly number[], now: Date): Date[] {
  const days = normalizeTrainingDays(trainingDays)
  const start = firstTrainingDate(days, now)
  return Array.from(
    { length: 7 },
    (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
  ).filter((date) => days.includes(date.getDay()))
}

/** The day of the plan's last workout, one on each training day from the first. Null with none. */
function lastSessionDate(
  trainingDays: readonly number[],
  sessionCount: number,
  now: Date
): Date | null {
  if (sessionCount < 1) return null
  const week = firstWeekDates(trainingDays, now)
  const last = week[(sessionCount - 1) % week.length]
  const weeksOn = Math.floor((sessionCount - 1) / week.length)
  return new Date(last.getFullYear(), last.getMonth(), last.getDate() + weeksOn * 7)
}

// ─── Phases ─────────────────────────────────────────────────────────────────

const PHASES = ['GPP', 'SPP', 'SSP'] as const

export interface PhaseSpec {
  name: ReturnType<typeof phaseWord>
  /** "Wks 1–4", or "Wk 1" for a one-week phase. */
  weeks: string
  /**
   * "Dec 23–Jan 19", or "Dec 23–29" inside one month. Phases span whole weeks from the
   * first training day; the last one ends on the final workout so it can't pass the athlete's date.
   * Empty for a plan too close to its date to hold a workout.
   */
  dateRange: string
}

/** "Dec 23–Jan 19", "Dec 23–29" inside one month, or "Mar 22" for a single day. */
function shortDateRange(from: Date, to: Date): string {
  if (
    from.getFullYear() === to.getFullYear() &&
    from.getMonth() === to.getMonth() &&
    from.getDate() === to.getDate()
  ) {
    return shortDate(from)
  }
  const sameMonth = from.getMonth() === to.getMonth() && from.getFullYear() === to.getFullYear()
  return `${shortDate(from)}–${sameMonth ? to.getDate() : shortDate(to)}`
}

/** The phases of the plan in order, without the ones it leaves out. */
export function buildPhaseSpecs({
  weeksPerPhase,
  weekPlan,
  sessionCount,
  trainingDays,
  now = new Date(),
}: PlanWeeks & {
  sessionCount: number
  /** Week 1 opens on the first of these from `now`. Defaults to the default week. */
  trainingDays?: readonly number[]
  now?: Date
}): PhaseSpec[] {
  const days = normalizeTrainingDays(trainingDays)
  const start = firstTrainingDate(days, now)
  // By calendar day, so a clock change can't move a date.
  const dayOfPlan = (offset: number) =>
    new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset)
  const lastWorkout = lastSessionDate(days, sessionCount, now)
  const plan = { weeksPerPhase, weekPlan }
  const lengths = phaseWeeks(plan)
  const inPlan = PHASES.filter((phase) => lengths[phase])
  return inPlan.map((phase, i) => {
    const from = weeksBefore(plan, phase) + 1
    const to = from + lengths[phase] - 1
    const phaseStart = dayOfPlan((from - 1) * 7)
    const weekEnd = dayOfPlan(to * 7 - 1)
    const isFinalPhase = i === inPlan.length - 1
    const phaseEnd =
      isFinalPhase && lastWorkout && lastWorkout >= phaseStart && lastWorkout < weekEnd
        ? lastWorkout
        : weekEnd
    return {
      name: phaseWord(phase),
      weeks: from === to ? `Wk ${from}` : `Wks ${from}–${to}`,
      dateRange: sessionCount > 0 ? shortDateRange(phaseStart, phaseEnd) : '',
    }
  })
}

// ─── Week 1 ─────────────────────────────────────────────────────────────────

/** A row of `api.programTemplates.getWeekOverview`, as far as the First Run needs it. */
export interface WeekTemplate {
  /** 1 for the week's first workout. */
  day: number
  name: string
}

/** The week's workouts while the real ones are loading, or can't be. */
const SLOTS = [
  'Lower Body A',
  'Upper Body A',
  'Power & Conditioning',
  'Lower Body B',
  'Upper Body B',
  'Full Body Athletic',
  'Active Recovery',
] as const

export interface Week1Session {
  /** 0 = Sunday. */
  day: number
  /** 0 for the week's first workout. */
  slotIndex: number
  name: string
  date: Date
  /** "Wed, Dec 23". */
  dateLabel: string
  /** "Today", "Tomorrow", or the date again. */
  whenWord: string
  /** Today or tomorrow. */
  isSoon: boolean
}

interface WeekInput {
  trainingDays: readonly number[]
  templates?: readonly WeekTemplate[] | null
  now: Date
  /** The workouts in the whole plan. One right before the athlete's date can hold less than a week. */
  sessionCount?: number
}

function isTemplate(row: Partial<WeekTemplate> | null | undefined): row is WeekTemplate {
  return (
    !!row && Number.isInteger(row.day) && typeof row.name === 'string' && row.name.trim() !== ''
  )
}

/**
 * The first week in the order it is trained. The first workout goes on the
 * first training day from today, as the saved plan's does, so a week begun on
 * a Thursday opens with Lower Body A on that day and not on the Monday after.
 */
export function buildWeek1Sessions({
  trainingDays,
  templates,
  now,
  sessionCount,
}: WeekInput): Week1Session[] {
  const rows = (templates ?? []).filter(isTemplate)
  const dates = firstWeekDates(trainingDays, now).slice(0, sessionCount)
  return dates.map((date, slotIndex) => {
    const real = rows.find((row) => row.day === slotIndex + 1)
    const whenWord = dayLabel(date, now)
    return {
      day: date.getDay(),
      slotIndex,
      name: real ? workoutShortName(real.name) : SLOTS[slotIndex],
      date,
      dateLabel: date.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }),
      whenWord,
      isSoon: whenWord === 'Today' || whenWord === 'Tomorrow',
    }
  })
}

export interface WeekdayRow {
  /** 0 = Sunday. */
  day: number
  short: string
  full: string
  /** Null on a rest day. */
  session: Week1Session | null
}

/** Monday to Sunday, each with its workout or none. No days chosen is a week of rest. */
export function buildWeekdaySchedule(input: WeekInput): WeekdayRow[] {
  const sessions = input.trainingDays.length === 0 ? [] : buildWeek1Sessions(input)
  return WEEK_ORDER.map((day) => ({
    day,
    short: DAY_SHORT[day],
    full: DAY_FULL[day],
    session: sessions.find((session) => session.day === day) ?? null,
  }))
}

export interface WeekChanges {
  /**
   * What happened to each workout that isn't where it was, by `slotIndex`:
   * `change` is "was Wed" or "added to your week", `caption` puts its date first.
   */
  notes: Readonly<Record<number, { change: string; caption: string }>>
  /** The names of the workouts that no longer fit, in the order they were trained. */
  dropped: readonly string[]
}

/**
 * The week against the one the athlete came with. A workout keeps its place in
 * the order, so taking a day off moves the ones after it and drops the last.
 */
export function weekChanges(
  before: readonly Week1Session[],
  after: readonly Week1Session[]
): WeekChanges {
  const notes: Record<number, { change: string; caption: string }> = {}
  for (const session of after) {
    const was = before.find((one) => one.slotIndex === session.slotIndex)
    if (was?.day === session.day) continue
    const change = was ? `was ${DAY_SHORT[was.day]}` : 'added to your week'
    notes[session.slotIndex] = { change, caption: `${shortDate(session.date)}, ${change}` }
  }
  return {
    notes,
    dropped: before
      .filter((one) => !after.some((session) => session.slotIndex === one.slotIndex))
      .sort((a, b) => a.slotIndex - b.slotIndex)
      .map((one) => one.name),
  }
}
