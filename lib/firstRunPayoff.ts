/**
 * What the First Run shows of a plan before it is saved: the live total on the
 * days step, and the phases and first week on the finish. Pure functions only.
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
import { boardSpecFor } from './sportBoards'
import type { PhaseKey, Sport } from './sportTokens'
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

/** The finish's training days, set like the scorebug's labels. Index 0 = Sunday. */
export const DAY_CUES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const
export const EVERY_DAY_CUE = 'EVERY DAY'

/** The level as a step of three. */
export function levelRung(skillLevel: SkillLevel): 1 | 2 | 3 {
  return skillLevel === 'Advanced' ? 3 : skillLevel === 'Moderate' ? 2 : 1
}

// ─── Runway ─────────────────────────────────────────────────────────────────

export interface RunwaySummary extends ProgramShape {
  daysPerWeek: number
  noSeason: boolean
  /** "First game" or "First meet". */
  event: string
  /** "Mar 15", or null with no set season. */
  eventDate: string | null
  /** Under the count on the days step: "before your first game", or "· 12-week block". */
  daysTail: string
  /** After the count on the finish: "sessions to first game", or "sessions". */
  countLead: string
  /** "Mar 15 · 12 wks", or "12-week block". */
  countTail: string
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
  return {
    ...shape,
    daysPerWeek,
    noSeason: seasonStart === null,
    event,
    eventDate,
    daysTail: endsInTime ? `before your ${event.toLowerCase()}` : `· ${block}`,
    countLead: endsInTime ? `${sessions} to ${event.toLowerCase()}` : sessions,
    countTail: endsInTime ? `${eventDate} · ${shape.programWeeks} wks` : block,
  }
}

function parseLocalDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function monthDay(isoDate: string): string {
  return parseLocalDate(isoDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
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

/** The exercises the finish shows. Each has a live figure and a still. */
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
  /** One per session. The three add up to the whole plan. */
  ticks: number
  slug: PayoffSlug
  exerciseName: string
}

export function buildPhaseSpecs({
  categoryId,
  weeksPerPhase,
  sessionCount,
  ...rules
}: {
  categoryId: CategoryId
  weeksPerPhase: number
  sessionCount: number
} & MoveRules): PhaseSpec[] {
  const each = Math.floor(sessionCount / 3)
  const over = sessionCount - each * 3
  return PHASE_NAMES.map((name, i) => {
    const from = i * weeksPerPhase + 1
    const to = (i + 1) * weeksPerPhase
    return {
      name,
      weeks: from === to ? `Wk ${from}` : `Wks ${from}–${to}`,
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
    moves: { ...every(['front_squat', 'goblet_squat', 'jump_squat']), 1: ['reverse_lunge'] },
  },
  { name: 'Upper Body A', minutes: 40, moves: every(['bench_press', 'push_up']) },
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
  { name: 'Upper Body B', minutes: 40, moves: every(['bench_press', 'push_up']) },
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
