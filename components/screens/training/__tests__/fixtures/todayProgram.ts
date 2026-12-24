import type { WarmupSheetData } from '../../WorkoutDetailSheets'
import { PHASES } from '../../../../../lib/phase'
import {
  isoDate,
  monthScheduleFrom,
  programFrom,
  type CalendarDataInput,
  type MonthScheduleData,
  type ProgramData,
  type ScheduleMoveState,
  type ScheduleSession,
  type ScorebugData,
  type TodayData,
  type TodayPausedData,
  type WeekScheduleData,
} from '../../../../../lib/trainingScreens'

/**
 * Test data for Today, Today paused, Program, Program month and the week
 * schedule (Figma gK252qSTkr3F7wLEyHXFZ6, page "02 · Core Training Loop").
 * The first fixture of each screen is the approved picture: week 4, Build 1/3,
 * Wednesday Nov 25, 2026. The rest are worst cases the real data produces.
 *
 * Season length is undecided, so nothing here states a total number of weeks.
 */

/** Week 4, Build 1/3. No season cell: season length is undecided. */
export const SCOREBUG: ScorebugData = {
  week: 4,
  phase: 'Build',
  phaseStep: 1,
  phaseOf: 3,
}

/** The first week of the plan. */
export const SCOREBUG_OPEN: ScorebugData = {
  week: 1,
  phase: 'Build',
  phaseStep: 1,
  phaseOf: 3,
}

const UP_NEXT_FRIDAY = {
  dayShort: 'FRI',
  dayName: 'Friday',
  date: 27,
  month: null,
  dateISO: '2026-11-27',
  name: 'Upper Push/Pull',
  meta: '40 min · 5 exercises',
  exerciseCount: 5,
}

const THEN_SATURDAY = {
  dayShort: 'SAT',
  dayName: 'Saturday',
  date: 28,
  month: null,
  dateISO: '2026-11-28',
  name: 'Power & Conditioning - Foundation',
  meta: '35 min · 6 exercises',
  exerciseCount: 6,
}

export const TODAY: TodayData = {
  dateLabel: 'Wednesday, Nov 25',
  scorebug: SCOREBUG,
  workout: {
    name: 'Lower Body Foundation',
    minutes: 45,
    exerciseCount: 5,
    done: false,
    firstLift: 'Back Squat',
  },
  upNext: UP_NEXT_FRIDAY,
  upcoming: [UP_NEXT_FRIDAY, THEN_SATURDAY],
  checkIn: null,
}

/** The real template names, as long as they run ("Lower Body A - Build"). */
export const TODAY_REAL_NAME: TodayData = {
  ...TODAY,
  workout: {
    ...TODAY.workout!,
    name: 'Power & Conditioning - Foundation',
    minutes: 35,
    exerciseCount: 6,
  },
}

/** The longest names the templates carry, at the first week with no set season. */
export const TODAY_LONGEST_NAME: TodayData = {
  ...TODAY,
  scorebug: SCOREBUG_OPEN,
  workout: {
    ...TODAY.workout!,
    name: 'Total Body Power, Conditioning & Single-Leg Stability',
  },
  upNext: { ...TODAY.upNext!, name: 'Upper Body Push/Pull Strength & Anti-Rotation Core' },
  upcoming: [
    { ...UP_NEXT_FRIDAY, name: 'Upper Body Push/Pull Strength & Anti-Rotation Core' },
    { ...THEN_SATURDAY, name: 'Lower Body A - Build' },
  ],
}

/** Today with its warm-up row, as the card shows it before the workout is done. */
export const TODAY_WITH_WARMUP: TodayData = {
  ...TODAY,
  workout: { ...TODAY.workout!, warmup: '~8 min · 6 exercises' },
}

/** The warm-up sheet the warm-up row opens over Today. Reading only. */
export const TODAY_WARMUP_SHEET: WarmupSheetData = {
  summary: '~8 min · 6 exercises',
  steps: [
    { id: 'w1', name: 'Foam Roll Quads', prescription: '1 × 45s', note: '' },
    { id: 'w2', name: 'Foam Roll Upper Back', prescription: '1 × 45s', note: '' },
    { id: 'w3', name: "World's Greatest Stretch", prescription: '1 × 5 each side', note: '' },
    { id: 'w4', name: 'Hip Circles', prescription: '1 × 8 each way', note: '' },
    { id: 'w5', name: 'Dead Bug', prescription: '2 × 6 each side', note: '' },
    { id: 'w6', name: 'A-Skip', prescription: '2 × 10 yd', note: '' },
  ],
}

/** A day with no session to do, and the next one on Friday. */
export const TODAY_REST_DAY: TodayData = { ...TODAY, dateLabel: 'Thursday, Nov 26', workout: null }

/** Today's session is logged (47:10, all five lifts). The one button opens it. */
export const TODAY_DONE: TodayData = {
  ...TODAY,
  workout: {
    ...TODAY.workout!,
    done: true,
    final: { durationSeconds: 2830, exercisesDone: 5, exercisesTotal: 5 },
  },
}

/** A finished phase waiting on the check-in. */
export const TODAY_CHECK_IN: TodayData = {
  ...TODAY,
  checkIn: {
    phase: 'Build',
    next: 'Train',
    preview: [
      { templateId: 'train-1', name: 'Lower Body Power', meta: '45 min · 5 exercises' },
      { templateId: 'train-2', name: 'Speed & Agility', meta: '35 min · 6 exercises' },
      { templateId: 'train-3', name: 'Upper Strength', meta: '40 min · 5 exercises' },
      { templateId: 'train-4', name: 'Conditioning', meta: '30 min · 4 exercises' },
    ],
  },
}

/** Signed in, intake not finished: no program yet. */
export const TODAY_NO_PROGRAM: TodayData = {
  dateLabel: 'Wednesday, Nov 25',
  scorebug: null,
  workout: null,
  upNext: null,
  checkIn: null,
}

/** Started at 8:30 on Nov 25, paused after 18:42 of active time. */
const PAUSED_CLOCK = {
  startedAt: new Date(2026, 10, 25, 8, 30).getTime(),
  pausedAt: new Date(2026, 10, 25, 8, 30).getTime() + 1122_000,
  pausedSeconds: 0,
}

export const TODAY_PAUSED: TodayPausedData = {
  dateLabel: 'Wednesday, Nov 25',
  scorebug: SCOREBUG,
  workoutName: 'Lower Body Foundation',
  doneCount: 2,
  total: 5,
  elapsedMinutes: 18,
  clock: PAUSED_CLOCK,
  lifts: [
    { id: 'back-squat', name: 'Back Squat', prescription: '4 × 6', status: 'done' },
    { id: 'trap-bar-deadlift', name: 'Trap Bar Deadlift', prescription: '3 × 5', status: 'done' },
    {
      id: 'single-leg-rdl',
      name: 'Single-Leg Romanian Deadlift',
      prescription: '3 × 8',
      load: '30 lb each side',
      status: 'next',
    },
    { id: 'walking-lunge', name: 'Walking Lunge', prescription: '3 × 10', status: 'later' },
    { id: 'plank', name: 'Plank', prescription: '3 × 30s', status: 'later' },
  ],
}

/** Paused before the first lift was logged, with the longest workout name. */
export const TODAY_PAUSED_AT_START: TodayPausedData = {
  ...TODAY_PAUSED,
  workoutName: 'Total Body Power, Conditioning & Single-Leg Stability',
  doneCount: 0,
  elapsedMinutes: 0,
  clock: { startedAt: PAUSED_CLOCK.startedAt, pausedAt: PAUSED_CLOCK.startedAt, pausedSeconds: 0 },
  lifts: TODAY_PAUSED.lifts.map((lift, index) => ({
    ...lift,
    load: undefined,
    status: index === 0 ? 'next' : 'later',
  })),
}

/**
 * A session under way that was never paused (the app was closed mid-workout):
 * the board reads LIVE and its clock runs, 18:42 in when the test file loads.
 */
export const TODAY_LIVE: TodayPausedData = {
  ...TODAY_PAUSED,
  clock: { startedAt: Date.now() - 1122_000, pausedSeconds: 0 },
}

/** The fixtures' today: Wednesday, Nov 25, 2026. */
export const FIXTURE_TODAY = new Date(2026, 10, 25, 9, 0)

/** The plan's rotation: three sessions a week, the templates' own names. */
const ROTATION = [
  { name: 'Lower Body Foundation', minutes: 45, exercises: 5 },
  { name: 'Upper Push/Pull', minutes: 40, exercises: 5 },
  { name: 'Power & Conditioning', minutes: 35, exercises: 4 },
] as const

/**
 * A whole plan on the calendar, as `getFullProgramCalendar` lays it out:
 * Build, Train and Sharpen end to end from `firstDay`, the rotation on the
 * same weekdays each week (`offsets` days after the week's first), every
 * session before today done.
 */
function seasonCalendar({
  firstDay,
  weeksPerPhase,
  offsets = [0, 2, 4],
  names = ROTATION.map((r) => r.name),
}: {
  firstDay: Date
  weeksPerPhase: number
  offsets?: readonly number[]
  names?: readonly string[]
}): CalendarDataInput {
  const calendar: Record<string, { workouts: CalendarDataInput[string]['workouts'][number][] }> = {}
  const todayISO = isoDate(FIXTURE_TODAY)
  for (let i = 0; i < PHASES.length * weeksPerPhase; i++) {
    offsets.forEach((offset, d) => {
      const date = new Date(
        firstDay.getFullYear(),
        firstDay.getMonth(),
        firstDay.getDate() + i * 7 + offset
      )
      const iso = isoDate(date)
      const rotation = ROTATION[d % ROTATION.length]
      calendar[iso] = {
        workouts: [
          {
            templateId: `t-${i + 1}-${d + 1}`,
            name: names[d % names.length],
            phase: PHASES[Math.floor(i / weeksPerPhase)],
            week: (i % weeksPerPhase) + 1,
            day: d + 1,
            exerciseCount: rotation.exercises,
            estimatedDurationMinutes: rotation.minutes,
            isCompleted: iso < todayISO,
          },
        ],
      }
    })
  }
  return calendar
}

/** Week 4 of four-week phases (Build 1/3): Mon Nov 23 done, Wed Nov 25 today, Fri to come. */
export const PROGRAM: ProgramData = programFrom({
  now: FIXTURE_TODAY,
  state: { phase: 'GPP', week: 4, day: 2, weeksPerPhase: 4 },
  calendar: seasonCalendar({ firstDay: new Date(2026, 10, 2), weeksPerPhase: 4 }),
  unlockedPhases: ['GPP'],
})

/** A Sharpen week of PROGRAM, before the Train check-in: locked. */
export const PROGRAM_LOCKED_WEEK = 9

/**
 * The first visit after the First Run saves: week 1 of three-week phases,
 * starting tomorrow (Thu Nov 26) on Thu, Sat and Mon, so the week runs into
 * December. Up next under the scorebug.
 */
export const PROGRAM_FIRST_WEEK: ProgramData = programFrom({
  now: FIXTURE_TODAY,
  state: { phase: 'GPP', week: 1, day: 1, weeksPerPhase: 3 },
  calendar: seasonCalendar({ firstDay: new Date(2026, 10, 26), weeksPerPhase: 3 }),
  unlockedPhases: ['GPP'],
  notice: 'Up next · Tomorrow · Lower Body Foundation',
})

/** The longest names the templates carry, on the athlete's own week. */
export const PROGRAM_LONGEST_NAMES: ProgramData = programFrom({
  now: FIXTURE_TODAY,
  state: { phase: 'GPP', week: 4, day: 2, weeksPerPhase: 4 },
  calendar: seasonCalendar({
    firstDay: new Date(2026, 10, 2),
    weeksPerPhase: 4,
    names: [
      'Total Body Power, Conditioning & Single-Leg Stability',
      'Upper Body Push/Pull Strength & Anti-Rotation Core',
      'Lower Body Foundation',
    ],
  }),
  unlockedPhases: ['GPP'],
})

/** Week of Nov 22–28, 2026. Wednesday is today: Sunday has passed, Thursday is free. */
export const WEEK_SCHEDULE: WeekScheduleData = {
  title: 'Nov 22 – 28, 2026',
  supporting: 'Week 4 of 4',
  days: [
    {
      kind: 'rest',
      key: '2026-11-22',
      day: 'SUN',
      date: 22,
      dateISO: '2026-11-22',
      dateLabel: 'Sun, Nov 22',
      past: true,
    },
    {
      kind: 'session',
      key: '2026-11-23',
      day: 'MON',
      date: 23,
      dateISO: '2026-11-23',
      dateLabel: 'Mon, Nov 23',
      name: 'Power & Conditioning',
      meta: '35 min',
      status: 'done',
      past: true,
      fixed: 'done',
      templateId: 't-4-1',
      slot: { phase: 'GPP', week: 4, day: 1 },
    },
    {
      kind: 'session',
      key: '2026-11-24',
      day: 'TUE',
      date: 24,
      dateISO: '2026-11-24',
      dateLabel: 'Tue, Nov 24',
      name: 'Upper Push/Pull',
      meta: '40 min',
      status: 'done',
      past: true,
      fixed: 'done',
      templateId: 't-4-2',
      slot: { phase: 'GPP', week: 4, day: 2 },
    },
    {
      kind: 'session',
      key: '2026-11-25',
      day: 'WED',
      date: 25,
      dateISO: '2026-11-25',
      dateLabel: 'Wed, Nov 25',
      name: 'Lower Body Foundation',
      meta: '45 min · 5 exercises',
      status: 'today',
      past: false,
      templateId: 't-4-3',
      slot: { phase: 'GPP', week: 4, day: 3 },
    },
    {
      kind: 'rest',
      key: '2026-11-26',
      day: 'THU',
      date: 26,
      dateISO: '2026-11-26',
      dateLabel: 'Thu, Nov 26',
      past: false,
    },
    {
      kind: 'session',
      key: '2026-11-27',
      day: 'FRI',
      date: 27,
      dateISO: '2026-11-27',
      dateLabel: 'Fri, Nov 27',
      name: 'Upper Push/Pull',
      meta: '40 min',
      status: 'scheduled',
      past: false,
      templateId: 't-4-4',
      slot: { phase: 'GPP', week: 4, day: 4 },
    },
    {
      kind: 'session',
      key: '2026-11-28',
      day: 'SAT',
      date: 28,
      dateISO: '2026-11-28',
      dateLabel: 'Sat, Nov 28',
      name: 'Power & Conditioning',
      meta: '35 min',
      status: 'scheduled',
      past: false,
      templateId: 't-4-5',
      slot: { phase: 'GPP', week: 4, day: 5 },
    },
  ],
}

/** Wednesday's workout, today's. */
export const WEDNESDAY = WEEK_SCHEDULE.days[3] as ScheduleSession

/**
 * Today's workout picked up with Move: Thursday takes it, and Friday's and
 * Saturday's workouts would trade places with it.
 */
export const PICKED_WEDNESDAY: ScheduleMoveState = {
  picked: WEDNESDAY,
  notice: null,
  saving: false,
}

/** Today's workout held mid-drag, over Saturday's: "Swap with Power & Conditioning". */
export const WEEK_SCHEDULE_HELD_SWAP = {
  sourceKey: '2026-11-25',
  overISO: '2026-11-28',
  offsetY: 196,
} as const

/** Today's workout is under way (or paused), so it stays put and nothing swaps with it. */
export const WEEK_SCHEDULE_IN_PROGRESS: WeekScheduleData = {
  ...WEEK_SCHEDULE,
  days: WEEK_SCHEDULE.days.map((day) =>
    day === WEDNESDAY ? { ...WEDNESDAY, fixed: 'in-progress' as const } : day
  ),
}

const planned = (name: string, day: number, isCompleted = false, phase = 'GPP') => ({
  workouts: [
    {
      templateId: `t-4-${day}`,
      name,
      phase,
      week: 4,
      day,
      exerciseCount: 5,
      estimatedDurationMinutes: 45,
      isCompleted,
      isLocked: phase !== 'GPP',
    },
  ],
})

/** The same week in its plan: Train starts, locked, on Monday Nov 30. */
export const MONTH_CALENDAR: CalendarDataInput = {
  '2026-11-19': planned('Missed Mobility', 6),
  '2026-11-23': planned('Power & Conditioning', 1, true),
  '2026-11-24': planned('Upper Push/Pull', 2, true),
  '2026-11-25': planned('Lower Body Foundation', 3),
  '2026-11-27': planned('Upper Push/Pull', 4),
  '2026-11-28': planned('Power & Conditioning', 5),
  '2026-11-30': planned('Lower Body Strength', 1, false, 'SPP'),
}

/** November 2026, on Wednesday the 25th. */
export const MONTH: MonthScheduleData = monthScheduleFrom({
  calendar: MONTH_CALENDAR,
  today: new Date(2026, 10, 25, 9),
  month: 2026 * 12 + 10,
  selectedDay: null,
})
