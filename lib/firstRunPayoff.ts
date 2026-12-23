/**
 * What the First Run shows of a plan before it is saved: the week on the days
 * step, and the size, phases and first week on the finish. Pure functions only.
 * Every number comes from `programShape`, the function `completeIntake` saves
 * with, so the screens can't promise a different plan.
 */
import { programShape, type ProgramShape, type SkillLevel } from '../convex/programShape'
import {
  dayLabel,
  firstTrainingDate,
  normalizeTrainingDays,
  seasonWeeksArg,
  yearsForChoice,
  type YearsChoice,
} from './firstRun'
import { DAY_FULL, DAY_SHORT, WEEK_ORDER, workoutShortName, type CategoryId } from './firstRunStory'
import type { PayoffCue } from './exerciseFigure/chalk/payoffSequence'
import { boardSpecFor } from './sportBoards'
import { resolveSportSlug, type PhaseKey, type Sport } from './sportTokens'
import type { EquipmentPreset } from './trainingEquipment'

export type { CategoryId } from './firstRunStory'

export const DEFAULT_CATEGORY: CategoryId = 2

export const CATEGORY_LABELS: Readonly<Record<CategoryId, string>> = {
  1: 'ENDURANCE',
  2: 'POWER',
  3: 'ROTATION',
  4: 'STRENGTH',
}

/** A sport row's `gppCategoryId`, or the default for one that has none. */
export function categoryFor(gppCategoryId: number | null | undefined): CategoryId {
  return gppCategoryId === 1 || gppCategoryId === 3 || gppCategoryId === 4
    ? gppCategoryId
    : DEFAULT_CATEGORY
}

/** "POWER · NOVICE", over the finish's headline. */
export function identityLine(categoryId: CategoryId, skillLevel: SkillLevel): string {
  return `${CATEGORY_LABELS[categoryId]} · ${skillLevel.toUpperCase()}`
}

/** What the athlete on the stage is about to do, for the sports whose payoff is their own move. */
const SHARPEN_LINES: Partial<Record<Sport, string>> = {
  badminton: 'Smash it down.',
  baseball: 'Send it over the fence.',
  basketball: 'Take it to the rim.',
  football: 'Go up and get it.',
  'general-fitness': 'Explode onto the box.',
  pickleball: 'Drop it in the kitchen.',
  soccer: 'Put it upper 90.',
  softball: 'Send it over the fence.',
  tennis: 'Rip the winner.',
  'track-distance': 'Finish through the line.',
  'track-sprints-jumps': 'Finish through the line.',
  volleyball: 'Rise above the net.',
  weightlifting: 'Lock it overhead.',
}

/**
 * The finish's one quiet line, about what the athlete on the stage is doing.
 * A sport with its own move names it; every other is told where its plan leads: its first
 * event, but only when the plan ends before it (`RunwaySummary.endsInTime`).
 */
export function payoffCueLine(sport: Sport | string, cue: PayoffCue, endsInTime = true): string {
  switch (cue) {
    case 'build':
      return 'Master the base.'
    case 'train':
      return 'Add speed.'
    case 'sharpen':
      return (
        SHARPEN_LINES[resolveSportSlug(sport)] ??
        (endsInTime
          ? `Take it to your ${boardSpecFor(sport).firstEvent.toLowerCase()}.`
          : 'Bring it to game speed.')
      )
    case 'ready':
      return 'Week 1 starts here.'
  }
}

// ─── Runway ─────────────────────────────────────────────────────────────────

export interface RunwaySummary extends ProgramShape {
  daysPerWeek: number
  noSeason: boolean
  /** The last workout lands before the first event. False with no set season. */
  endsInTime: boolean
  /** "First game" or "First meet". */
  event: string
  /** "Mar 15", or null with no set season. */
  eventDate: string | null
  /** After the count on the finish: "sessions to first game", or "sessions". */
  countLead: string
  /** "Mar 15 · 12 wks", or "12-week block". */
  countTail: string
  /** The finish's: "36 sessions to first game", or "36 sessions · 12-week block". */
  headline: string
}

export function buildRunwaySummary({
  sport,
  seasonStart,
  trainingDays,
  years,
  now,
}: {
  sport: Sport | string
  seasonStart: string | null
  /** An empty list is no days, not the default week. */
  trainingDays: readonly number[]
  years?: YearsChoice
  now: Date
}): RunwaySummary {
  const daysPerWeek = WEEK_ORDER.filter((day) => trainingDays.includes(day)).length
  const weeksLeft = seasonWeeksArg(seasonStart, now)
  const shape = programShape({
    yearsOfExperience: yearsForChoice(years ?? 'new'),
    weeksUntilSeason: weeksLeft,
    trainingDaysPerWeek: daysPerWeek,
  })
  const event = boardSpecFor(sport).firstEvent
  // By date, not by week: the weeks left are rounded up, so a plan that fills
  // them can still end after the first game.
  const lastSession = lastSessionDate(trainingDays, shape.sessionCount, now)
  const endsInTime =
    seasonStart !== null && lastSession !== null && lastSession < parseLocalDate(seasonStart)
  const block = `${shape.programWeeks}-week block`
  const eventDate = seasonStart === null ? null : monthDay(seasonStart)
  const sessions = shape.sessionCount === 1 ? 'session' : 'sessions'
  const count = `${shape.sessionCount} ${sessions}`
  return {
    ...shape,
    daysPerWeek,
    noSeason: seasonStart === null,
    endsInTime,
    event,
    eventDate,
    countLead: endsInTime ? `${sessions} to ${event.toLowerCase()}` : sessions,
    countTail: endsInTime ? `${eventDate} · ${shape.programWeeks} wks` : block,
    headline: endsInTime ? `${count} to ${event.toLowerCase()}` : `${count} · ${block}`,
  }
}

function parseLocalDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function monthDay(isoDate: string): string {
  return shortDate(parseLocalDate(isoDate))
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

// ─── Moves ──────────────────────────────────────────────────────────────────

/** An exercise for each phase and each workout of the week. All have a live figure. */
export const PAYOFF_EXERCISES = {
  goblet_squat: 'Goblet Squat',
  front_squat: 'Front Squat',
  bench_press: 'Bench Press',
  push_up: 'Push-Up',
  box_jump: 'Box Jump',
  split_squat_jump: 'Split Squat Jump',
  jump_squat: 'Jump Squat',
  reverse_lunge: 'Reverse Lunge',
  sprint: 'Sprint',
  med_ball_rotational_throw: 'Rotational Throw',
} as const
export type PayoffSlug = keyof typeof PAYOFF_EXERCISES

/** What a move needs. One not listed needs only the athlete. */
const NEEDS: Partial<
  Record<PayoffSlug, { home: readonly string[] | null; barbell?: true; advanced?: true }>
> = {
  front_squat: { home: null, barbell: true, advanced: true },
  bench_press: { home: null, barbell: true },
  goblet_squat: { home: ['dumbbell', 'kettlebell'] },
  box_jump: { home: ['box'] },
  med_ball_rotational_throw: { home: ['medicine_ball'] },
}

interface MoveRules {
  equipmentPreset: EquipmentPreset
  /** Gear ticked under Some equipment. */
  gear?: readonly string[]
  /** A Novice's opening plan has no barbell lifts, and only an Advanced plan has `advanced` ones. */
  skillLevel?: SkillLevel
}

function canDo(slug: PayoffSlug, { equipmentPreset, gear = [], skillLevel }: MoveRules): boolean {
  const needs = NEEDS[slug]
  if (!needs) return true
  if (needs.advanced && skillLevel !== 'Advanced') return false
  if (needs.barbell && skillLevel === 'Novice') return false
  if (equipmentPreset === 'gym') return true
  return equipmentPreset === 'home' && !!needs.home?.some((item) => gear.includes(item))
}

/** The first move the athlete can do. Every list ends in one that needs nothing. */
function pick(moves: readonly PayoffSlug[], rules: MoveRules) {
  const slug = moves.find((move) => canDo(move, rules)) ?? 'reverse_lunge'
  return { slug, exerciseName: PAYOFF_EXERCISES[slug] }
}

type ByCategory = Readonly<Record<CategoryId, readonly PayoffSlug[]>>
const every = (moves: readonly PayoffSlug[]): ByCategory => ({
  1: moves,
  2: moves,
  3: moves,
  4: moves,
})

// ─── Phases ─────────────────────────────────────────────────────────────────

const PHASE_NAMES = ['Build', 'Train', 'Sharpen'] as const satisfies readonly PhaseKey[]

const PHASE_MOVES: readonly ByCategory[] = [
  { ...every(['goblet_squat', 'reverse_lunge']), 1: ['reverse_lunge'] },
  {
    1: ['sprint'],
    2: ['box_jump', 'jump_squat'],
    3: ['med_ball_rotational_throw', 'jump_squat'],
    4: ['front_squat', 'jump_squat'],
  },
  { ...every(['split_squat_jump']), 4: ['box_jump', 'split_squat_jump'] },
]

export interface PhaseSpec {
  name: (typeof PHASE_NAMES)[number]
  /** "Wks 1–4", or "Wk 1" for a one-week phase. */
  weeks: string
  /**
   * "Dec 23–Jan 19", or "Dec 23–29" inside one month. Build and Train span whole weeks from the
   * first training day; Sharpen ends on the final workout so it can't pass the first game.
   */
  dateRange: string
  /** One per session. The three add up to the whole plan. */
  ticks: number
  slug: PayoffSlug
  exerciseName: string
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

export function buildPhaseSpecs({
  categoryId,
  weeksPerPhase,
  sessionCount,
  trainingDays,
  now = new Date(),
  ...rules
}: {
  categoryId: CategoryId
  weeksPerPhase: number
  sessionCount: number
  /** Week 1 opens on the first of these from `now`. Defaults to the default week. */
  trainingDays?: readonly number[]
  now?: Date
} & MoveRules): PhaseSpec[] {
  const days = normalizeTrainingDays(trainingDays)
  const start = firstTrainingDate(days, now)
  // By calendar day, so a clock change can't move a date.
  const dayOfPlan = (offset: number) =>
    new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset)
  const lastWorkout = lastSessionDate(days, sessionCount, now)
  const each = Math.floor(sessionCount / 3)
  const over = sessionCount - each * 3
  return PHASE_NAMES.map((name, i) => {
    const from = i * weeksPerPhase + 1
    const to = (i + 1) * weeksPerPhase
    const phaseStart = dayOfPlan((from - 1) * 7)
    const weekEnd = dayOfPlan(to * 7 - 1)
    const isFinalPhase = i === PHASE_NAMES.length - 1
    const phaseEnd =
      isFinalPhase && lastWorkout && lastWorkout >= phaseStart && lastWorkout < weekEnd
        ? lastWorkout
        : weekEnd
    return {
      name,
      weeks: from === to ? `Wk ${from}` : `Wks ${from}–${to}`,
      dateRange: shortDateRange(phaseStart, phaseEnd),
      ticks: each + (i < over ? 1 : 0),
      ...pick(PHASE_MOVES[i][categoryId], rules),
    }
  })
}

// ─── Week 1 ─────────────────────────────────────────────────────────────────

/** A row of `api.programTemplates.getWeekOverview`, as far as the First Run needs it. */
export interface WeekTemplate {
  /** 1 for the week's first workout. */
  day: number
  name: string
  estimatedDurationMinutes: number
}

/** The week's workouts while the real ones are loading, or can't be. */
const SLOTS: readonly { name: string; minutes: number; moves: ByCategory }[] = [
  {
    name: 'Lower Body A',
    minutes: 42,
    moves: {
      ...every(['front_squat', 'goblet_squat', 'jump_squat']),
      1: ['reverse_lunge'],
    },
  },
  {
    name: 'Upper Body A',
    minutes: 40,
    moves: every(['bench_press', 'push_up']),
  },
  {
    name: 'Power & Conditioning',
    minutes: 38,
    moves: {
      1: ['sprint'],
      2: ['box_jump', 'split_squat_jump'],
      3: ['med_ball_rotational_throw', 'split_squat_jump'],
      4: ['box_jump', 'jump_squat'],
    },
  },
  {
    name: 'Lower Body B',
    minutes: 42,
    moves: {
      ...every(['reverse_lunge']),
      1: ['goblet_squat', 'jump_squat'],
      4: ['goblet_squat', 'reverse_lunge'],
    },
  },
  {
    name: 'Upper Body B',
    minutes: 40,
    moves: every(['bench_press', 'push_up']),
  },
  {
    name: 'Full Body Athletic',
    minutes: 45,
    moves: { ...every(['split_squat_jump']), 4: ['jump_squat'] },
  },
  { name: 'Active Recovery', minutes: 38, moves: every(['reverse_lunge']) },
]

export interface Week1Session {
  /** 0 = Sunday. */
  day: number
  /** 0 for the week's first workout. */
  slotIndex: number
  name: string
  minutes: number
  date: Date
  /** "Wed, Dec 23". */
  dateLabel: string
  /** "Today", "Tomorrow", or the date again. */
  whenWord: string
  /** Today or tomorrow. */
  isSoon: boolean
  slug: PayoffSlug
  exerciseName: string
}

interface WeekInput extends MoveRules {
  categoryId: CategoryId
  trainingDays: readonly number[]
  templates?: readonly WeekTemplate[] | null
  now: Date
}

function isTemplate(row: Partial<WeekTemplate> | null | undefined): row is WeekTemplate {
  return (
    !!row &&
    Number.isInteger(row.day) &&
    typeof row.name === 'string' &&
    row.name.trim() !== '' &&
    typeof row.estimatedDurationMinutes === 'number' &&
    row.estimatedDurationMinutes > 0
  )
}

/**
 * The first week in the order it is trained. The first workout goes on the
 * first training day from today, as the saved plan's does, so a week begun on
 * a Thursday opens with Lower Body A on that day and not on the Monday after.
 */
export function buildWeek1Sessions({
  categoryId,
  trainingDays,
  templates,
  now,
  ...rules
}: WeekInput): Week1Session[] {
  const rows = (templates ?? []).filter(isTemplate)
  return firstWeekDates(trainingDays, now).map((date, slotIndex) => {
    const slot = SLOTS[slotIndex]
    const real = rows.find((row) => row.day === slotIndex + 1)
    const whenWord = dayLabel(date, now)
    return {
      day: date.getDay(),
      slotIndex,
      name: real ? workoutShortName(real.name) : slot.name,
      minutes: real ? Math.round(real.estimatedDurationMinutes) : slot.minutes,
      date,
      dateLabel: date.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }),
      whenWord,
      isSoon: whenWord === 'Today' || whenWord === 'Tomorrow',
      ...pick(slot.moves[categoryId], rules),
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
    notes[session.slotIndex] = {
      change,
      caption: `${shortDate(session.date)}, ${change}`,
    }
  }
  return {
    notes,
    dropped: before
      .filter((one) => !after.some((session) => session.slotIndex === one.slotIndex))
      .sort((a, b) => a.slotIndex - b.slotIndex)
      .map((one) => one.name),
  }
}
