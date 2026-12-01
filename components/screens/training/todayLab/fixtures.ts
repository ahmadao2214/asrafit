/**
 * The lab's forced states: one session (Lower Body Foundation, five lifts,
 * week 4, Wednesday Nov 25, 2026) in each state, so every direction is shown
 * on the same data. Built with todayLabFrom, the same mapping the real data
 * goes through. No season length or price anywhere.
 */
import {
  todayLabFrom,
  type TodayLabDay,
  type TodayLabModel,
  type TodayLabState,
  type TodayLabUpcoming,
} from '../../../../lib/todayLab'
import type { TodayData, TodayPausedData } from '../../../../lib/trainingScreens'

/** The fixtures' today: Wednesday, Nov 25, 2026, 9:00. */
export const LAB_NOW = new Date(2026, 10, 25, 9, 0)

const SCOREBUG = { week: 4, phase: 'Build' as const, phaseStep: 1, phaseOf: 3 }

const LIFTS = [
  'Back Squat',
  'Trap Bar Deadlift',
  'Single-Leg Romanian Deadlift',
  'Walking Lunge',
  'Plank',
] as const

const TODAY: TodayData = {
  dateLabel: 'Wednesday, Nov 25',
  scorebug: SCOREBUG,
  workout: { name: 'Lower Body Foundation', minutes: 45, exerciseCount: LIFTS.length, done: false },
  upNext: null,
  checkIn: null,
}

const PAUSED: TodayPausedData = {
  dateLabel: 'Wednesday, Nov 25',
  scorebug: SCOREBUG,
  workoutName: 'Lower Body Foundation',
  doneCount: 2,
  total: LIFTS.length,
  elapsedMinutes: 18,
  lifts: LIFTS.map((name, i) => ({
    id: `lift-${i}`,
    name,
    prescription: '3 × 8',
    status: i < 2 ? 'done' : i === 2 ? 'next' : 'later',
  })),
}

const UPCOMING: TodayLabUpcoming[] = [
  {
    dayName: 'Friday',
    dayShort: 'FRI',
    date: 27,
    name: 'Upper Push/Pull',
    exerciseCount: 6,
    minutes: 40,
    meta: '40 min · 6 exercises',
  },
  {
    dayName: 'Saturday',
    dayShort: 'SAT',
    date: 28,
    name: 'Power & Conditioning',
    exerciseCount: 5,
    minutes: 35,
    meta: '35 min · 5 exercises',
  },
]

/** Mon 23 done, Wed 25 today, Fri 27 and Sat 28 planned. */
function week(todayDone: boolean, todayTraining = true): TodayLabDay[] {
  const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
  return letters.map((letter, i) => {
    const date = 23 + i
    const training = date === 23 || date === 27 || date === 28 || (date === 25 && todayTraining)
    return {
      letter,
      date,
      isToday: date === 25,
      training,
      done: date === 23 || (date === 25 && todayDone),
    }
  })
}

/** 18:42 of active time, paused. */
const CLOCK = {
  startedAt: LAB_NOW.getTime() - 25 * 60_000,
  pausedAt: LAB_NOW.getTime() - 25 * 60_000 + 1122_000,
  pausedSeconds: 0,
}

export const LAB_FIXTURES: Record<TodayLabState, TodayLabModel> = {
  ready: todayLabFrom({ now: LAB_NOW, today: TODAY, liftNames: LIFTS, upcoming: UPCOMING, weekDays: week(false) }),
  live: todayLabFrom({ now: LAB_NOW, paused: PAUSED, clock: CLOCK, upcoming: UPCOMING, weekDays: week(false) }),
  done: todayLabFrom({
    now: LAB_NOW,
    today: { ...TODAY, workout: { ...TODAY.workout!, done: true } },
    liftNames: LIFTS,
    finalSeconds: 2830,
    upcoming: UPCOMING,
    weekDays: week(true),
  }),
  rest: todayLabFrom({
    now: LAB_NOW,
    today: { ...TODAY, workout: null },
    upcoming: UPCOMING,
    weekDays: week(false, false),
  }),
  locked: todayLabFrom({
    now: LAB_NOW,
    today: TODAY,
    liftNames: LIFTS,
    locked: { text: 'Train opens after your Build check-in.', actionLabel: 'Check in' },
    upcoming: UPCOMING,
    weekDays: week(false),
  }),
  setup: todayLabFrom({ now: LAB_NOW, today: { ...TODAY, scorebug: null, workout: null } }),
}

/** The longest real template name, for the worst case. */
export const LAB_LONG_NAME: TodayLabModel = {
  ...LAB_FIXTURES.ready,
  workout: { name: 'Total Body Power, Conditioning & Single-Leg Stability', minutes: 55, exerciseCount: 7 },
  stops: [...LAB_FIXTURES.ready.stops, { id: 'stop-5', name: 'Box Jump', status: 'later' }, { id: 'stop-6', name: 'Farmer Carry', status: 'later' }],
}
