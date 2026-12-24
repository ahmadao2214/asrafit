import {
  chosenWeek,
  historyProgress,
  shownLifts,
  type HistoryPlan,
  type HistoryProgress,
} from '../../../../../lib/historyProgress'
import type { HistorySessionRow } from '../../../../../lib/historyScreen'
import type { HistoryScreenProps } from '../../HistoryScreen'

/** Wednesday, November 25, 2026, at noon where the test runs. */
export const NOW = new Date(2026, 10, 25, 12)

export const LIFTS = {
  bench: { exerciseId: 'bench', slug: 'bench_press', name: 'Bench Press' },
  squat: { exerciseId: 'squat', slug: 'back_squat', name: 'Back Squat' },
  deadlift: { exerciseId: 'deadlift', slug: 'trap_bar_deadlift', name: 'Trap Bar Deadlift' },
  row: { exerciseId: 'row', slug: 'dumbbell_row', name: 'Dumbbell Row' },
} as const

/** A finished 45-minute workout, on a day of 2026 at nine in the morning. */
export const historyRow = (
  id: string,
  month: number,
  date: number,
  rest: Partial<HistorySessionRow> = {}
): HistorySessionRow => {
  const startedAt = new Date(2026, month - 1, date, 9).getTime()
  const status = rest.status ?? 'completed'
  return {
    _id: id,
    userProgramId: 'program_1',
    templateId: `template_${id}`,
    startedAt,
    ...(status === 'completed'
      ? { completedAt: startedAt + 45 * 60_000, totalDurationSeconds: 45 * 60 }
      : {}),
    status,
    name: 'Lower Body Foundation',
    phase: 'GPP',
    lifts: [],
    ...rest,
  }
}

const lifted = (id: string, month: number, date: number, bench: number, squat?: number) =>
  historyRow(id, month, date, {
    phase: month === 11 && date >= 22 ? 'SPP' : 'GPP',
    lifts: [
      { ...LIFTS.bench, weight: bench, reps: 5 },
      ...(squat ? [{ ...LIFTS.squat, weight: squat, reps: 3 }] : []),
    ],
  })

/** Four weeks of Build and the first days of Train. */
export const HISTORY_ROWS: readonly HistorySessionRow[] = [
  lifted('oct25', 10, 25, 115, 155),
  lifted('oct27', 10, 27, 115),
  lifted('oct29', 10, 29, 120, 160),
  lifted('nov3', 11, 3, 125, 165),
  lifted('nov5', 11, 5, 125),
  lifted('nov10', 11, 10, 130, 175),
  lifted('nov12', 11, 12, 130),
  lifted('nov14', 11, 14, 135, 180),
  lifted('nov17', 11, 17, 135),
  historyRow('quit', 11, 23, { name: 'Power & Conditioning', phase: 'SPP', status: 'abandoned' }),
  lifted('done', 11, 25, 140, 185),
]

/** Three a week: Build until November 21, Train until December 19, then Sharpen, still locked. */
export const HISTORY_PLAN: HistoryPlan = {
  userProgramId: 'program_1',
  workoutsPerWeek: 3,
  phases: [
    { phase: 'GPP', from: '2026-10-25', to: '2026-11-21', locked: false },
    { phase: 'SPP', from: '2026-11-22', to: '2026-12-19', locked: false },
    { phase: 'SSP', from: '2026-12-20', to: '2027-01-16', locked: true },
  ],
}

export const progressOf = (
  rows: readonly HistorySessionRow[] = HISTORY_ROWS,
  plan: HistoryPlan = HISTORY_PLAN,
  rest: Partial<Parameters<typeof historyProgress>[0]> = {}
): HistoryProgress => historyProgress({ rows, plan, now: NOW, ...rest })!

type HistoryData = Omit<HistoryScreenProps, 'sport' | 'scheme'>

/** Everything History needs but the sport and the ground. */
export function historyData(overrides: Partial<HistoryData> = {}): HistoryData {
  const progress = overrides.progress ?? progressOf()
  const phase = overrides.phase ?? null
  return {
    progress,
    phase,
    onPhase: () => {},
    week: chosenWeek(progress, null, phase),
    onWeek: () => {},
    jump: { week: null },
    lifts: shownLifts(progress, null),
    choosing: false,
    onChoosing: () => {},
    chosenLifts: progress.defaultLifts,
    freshChoice: false,
    onToggleLift: () => {},
    choiceNote: null,
    lift: null,
    onLift: () => {},
    onRetry: () => {},
    onOpenSession: () => {},
    ...overrides,
  }
}

/** This week with only the workout that wasn't finished. */
export const UNFINISHED_WEEK = { ...historyData().week!, done: [] }
