import type { PhaseName, TodaySeason } from '../../../lib/todayScorebug'

/**
 * Sample copy for the Page 02 Core Training Loop screens (Figma file
 * gK252qSTkr3F7wLEyHXFZ6, page "02 · Core Training Loop"). Stories and tests
 * render these values; the real screens will read them from Convex.
 *
 * Season length, price, and the plan after the first game are undecided
 * (DESIGN.md). The third scorebug cell reads "8 wks" from a dated season.
 */

export interface SampleScorebug {
  readonly week: number
  readonly phase: PhaseName
  readonly phaseStep: number
  readonly phaseOf: number
  readonly season: TodaySeason
}

/** Week 4, Build 1/3, first game in 8 weeks (`gameReadout(56)` = "8 wks"). */
export const SAMPLE_SCOREBUG: SampleScorebug = {
  week: 4,
  phase: 'Build',
  phaseStep: 1,
  phaseOf: 3,
  season: { kind: 'dated', daysToGame: 56 },
}

export interface SampleLift {
  readonly id: string
  /** Full name, as on Today, Workout detail, and the finish summary. */
  readonly name: string
  /** Short name, as in the completed review and the exercise queue. */
  readonly shortName: string
  readonly sets: number
  /** Reps per set, or a hold time such as "30s". */
  readonly reps: string
  /** Working load, or null for bodyweight. */
  readonly load: string | null
  /** Second line under the lift on Workout detail. */
  readonly loadNote: string
  /** What was logged, as in the completed review. */
  readonly logged: string
}

export const SAMPLE_LIFTS: readonly SampleLift[] = [
  {
    id: 'back-squat',
    name: 'Back Squat',
    shortName: 'Back Squat',
    sets: 4,
    reps: '6',
    load: '135 lb',
    loadNote: '135 lb',
    logged: '135 lb × 6, 6, 6, 6 · RPE 7',
  },
  {
    id: 'trap-bar-deadlift',
    name: 'Trap Bar Deadlift',
    shortName: 'Trap Bar Deadlift',
    sets: 3,
    reps: '5',
    load: '185 lb',
    loadNote: '185 lb',
    logged: '185 lb × 5, 5, 5 · RPE 8',
  },
  {
    id: 'single-leg-rdl',
    name: 'Single-Leg Romanian Deadlift',
    shortName: 'Single-Leg RDL',
    sets: 3,
    reps: '8',
    load: '30 lb',
    loadNote: '30 lb · each side',
    logged: '30 lb × 8, 8, 8',
  },
  {
    id: 'walking-lunge',
    name: 'Walking Lunge',
    shortName: 'Walking Lunge',
    sets: 3,
    reps: '10',
    load: '25 lb',
    loadNote: '25 lb · each side',
    logged: '25 lb × 10, 10, 10',
  },
  {
    id: 'plank',
    name: 'Plank',
    shortName: 'Plank',
    sets: 3,
    reps: '30s',
    load: null,
    loadNote: 'Bodyweight',
    logged: '30s, 30s, 30s',
  },
]

/** "4 × 6" */
export function prescriptionOf(lift: SampleLift): string {
  return `${lift.sets} × ${lift.reps}`
}

/** "4 × 6 · 135 lb", or "3 × 30s" for bodyweight. */
export function prescriptionWithLoad(lift: SampleLift): string {
  return lift.load ? `${prescriptionOf(lift)} · ${lift.load}` : prescriptionOf(lift)
}

export const SAMPLE_WORKOUT = {
  name: 'Lower Body Foundation',
  dateLabel: 'Wednesday, Nov 25',
  shortDateLabel: 'Wed, Nov 25',
  minutes: 45,
  exerciseCount: 5,
  weekLabel: 'Week 4 of 4',
  equipment: 'Barbell · Dumbbells · Bench',
} as const

export const SAMPLE_UP_NEXT = {
  dayShort: 'FRI',
  date: 27,
  name: 'Upper Push/Pull',
  meta: '40 min · 5 exercises',
} as const

export type ScheduleDay =
  | { kind: 'rest'; day: string; date: number }
  | {
      kind: 'session'
      day: string
      date: number
      name: string
      meta: string
      status: 'done' | 'today' | 'scheduled'
    }
  | { kind: 'target'; day: string; date: number; hint: string }

/** Week of Nov 22–28, 2026 (week 4 of 4). Wednesday is today, picked up to move; Thursday is free. */
export const SAMPLE_WEEK: readonly ScheduleDay[] = [
  { kind: 'rest', day: 'SUN', date: 22 },
  {
    kind: 'session',
    day: 'MON',
    date: 23,
    name: 'Power & Conditioning',
    meta: '35 min',
    status: 'done',
  },
  {
    kind: 'session',
    day: 'TUE',
    date: 24,
    name: 'Upper Push/Pull',
    meta: '40 min',
    status: 'done',
  },
  {
    kind: 'session',
    day: 'WED',
    date: 25,
    name: 'Lower Body Foundation',
    meta: '45 min · 5 exercises',
    status: 'today',
  },
  { kind: 'target', day: 'THU', date: 26, hint: 'Move to Thu, Nov 26' },
  {
    kind: 'session',
    day: 'FRI',
    date: 27,
    name: 'Upper Push/Pull',
    meta: '40 min',
    status: 'scheduled',
  },
  {
    kind: 'session',
    day: 'SAT',
    date: 28,
    name: 'Power & Conditioning',
    meta: '35 min',
    status: 'scheduled',
  },
]

/** November 2026 starts on a Sunday and has 30 days. */
export const SAMPLE_MONTH = {
  label: 'November 2026',
  phaseLabel: 'Build phase',
  firstWeekday: 0,
  days: 30,
  today: 25,
  /** Dates with a logged session (Mon, Tue, Wed, Fri, Sat before today). */
  done: [2, 3, 4, 6, 7, 9, 10, 11, 13, 14, 16, 17, 18, 20, 21, 23, 24] as readonly number[],
  /** Upcoming sessions after today, by date. */
  upcoming: { 27: 'Push/Pull', 28: 'Power' } as Readonly<Record<number, string>>,
} as const

export const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const
export const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
