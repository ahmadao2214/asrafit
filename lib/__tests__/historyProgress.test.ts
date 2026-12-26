import {
  canPick,
  chosenWeek,
  historyHeading,
  historyProgress,
  inPhase,
  liftInView,
  monthLabels,
  phaseById,
  phaseLabel,
  pointCount,
  pointLabel,
  pointLine,
  shownLifts,
  toggleLift,
  weekIn,
  weekLabel,
  weekTitle,
  workoutsIn,
  type HistoryPlan,
  type HistoryProgress,
} from '../historyProgress'
import { HISTORY_BLOCK_MS, historyBlocks, type HistorySessionRow } from '../historyScreen'
import { dayOf, isoOf } from '../monthCalendar'
import { dateToDayNumber, weekOf, weekStart } from '../weeksOnPlan'

/** 9am where the athlete is, on a "YYYY-MM-DD" date. */
const at = (date: string, hour = 9, minute = 0) => {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(year, month - 1, day, hour, minute).getTime()
}
const plus = (date: string, days: number) => isoOf(dateToDayNumber(date) + days)
const weekOn = (date: string) => weekOf(dateToDayNumber(date))

type Lift = HistorySessionRow['lifts'][number]
const NAMES: Record<string, string> = {
  back_squat: 'Back Squat',
  bench_press: 'Bench Press',
  trap_bar_deadlift: 'Trap Bar Deadlift',
  dumbbell_row: 'Dumbbell Row',
  farmers_carry: "Farmer's Carry",
}
const lift = (slug: string, weight: number, reps = 5, unit?: Lift['unit']): Lift => ({
  exerciseId: slug,
  slug,
  name: NAMES[slug] ?? slug,
  weight,
  reps,
  ...(unit ? { unit } : {}),
})

let made = 0
/** A workout finished on a date, in the current program's Build unless it says. */
const done = (date: string, rest: Partial<HistorySessionRow> = {}): HistorySessionRow => ({
  _id: `s${made++}`,
  userProgramId: 'now',
  templateId: 't',
  startedAt: at(date, 8),
  completedAt: at(date),
  status: 'completed',
  totalDurationSeconds: 45 * 60,
  name: 'Lower Body Foundation',
  phase: 'GPP',
  lifts: [],
  ...rest,
})
const quit = (date: string, rest: Partial<HistorySessionRow> = {}) =>
  done(date, { status: 'abandoned', completedAt: undefined, startedAt: at(date), ...rest })

/** Twelve weeks from a day, four to a phase, with Sharpen locked. */
const phasesFrom = (first: string, locked = ['SSP']): HistoryPlan['phases'] =>
  (['GPP', 'SPP', 'SSP'] as const).map((phase, i) => ({
    phase,
    from: plus(first, i * 28),
    to: plus(first, i * 28 + 27),
    locked: locked.includes(phase),
  }))

const PLAN: HistoryPlan = {
  userProgramId: 'now',
  workoutsPerWeek: 3,
  // Build Oct 18 to Nov 14, Train to Dec 12, Sharpen to Jan 9
  phases: phasesFrom('2026-10-18'),
}
/** Wednesday. The week runs from Sunday, December 6. */
const TODAY = '2026-12-09'

const progressOf = (
  rows: HistorySessionRow[],
  plan: Partial<HistoryPlan> = {},
  today = TODAY,
  rest: Partial<Parameters<typeof historyProgress>[0]> = {}
) => historyProgress({ rows, plan: { ...PLAN, ...plan }, now: new Date(at(today, 12)), ...rest })!

const ruler = (progress: HistoryProgress) =>
  progress.phases.map(({ word, from, to, locked }) =>
    [word, isoOf(weekStart(from)), to - from + 1, ...(locked ? ['locked'] : [])].join(' ')
  )

describe('the weeks', () => {
  it('run Sunday to Saturday from the first workout to the end of the plan', () => {
    const saturday = done('2026-10-24')
    const sunday = done('2026-10-25')
    const { weeks, thisWeek } = progressOf([sunday, saturday])
    expect(weeks.map(({ week }) => isoOf(weekStart(week)))).toEqual(
      Array.from({ length: 12 }, (_, i) => plus('2026-10-18', i * 7))
    )
    expect(weeks.slice(0, 3).map((week) => week.done.map(({ id }) => id))).toEqual([
      [saturday._id],
      [sunday._id],
      [],
    ])
    expect(isoOf(weekStart(thisWeek))).toBe('2026-12-06')
  })

  it('put a late finish on the day it ended where the athlete is', () => {
    const late = done('2026-11-21', {
      startedAt: at('2026-11-21', 23, 30),
      completedAt: at('2026-11-22', 0, 20),
    })
    expect(weekIn(progressOf([late]), weekOn('2026-11-22'))?.done).toHaveLength(1)
  })

  it('hold the first week of a new athlete, and the whole plan ahead', () => {
    const progress = progressOf(
      [done('2026-12-08')],
      { phases: phasesFrom('2026-12-06', ['SPP', 'SSP']) },
      TODAY
    )
    expect(progress.weeks).toHaveLength(12)
    expect(ruler(progress)).toEqual([
      'Build 2026-12-06 4',
      'Train 2027-01-03 4 locked',
      'Sharpen 2027-01-31 4 locked',
    ])
    expect(progress.weeks.map(({ locked }) => locked).indexOf(true)).toBe(4)
  })

  it('keep a gap as empty weeks', () => {
    const { weeks } = progressOf([done('2026-11-10'), done('2026-12-08')])
    expect(weeks.slice(0, 5).map((week) => week.done.length)).toEqual([1, 0, 0, 0, 1])
    expect(weeks.slice(0, 5).map(canPick)).toEqual([true, false, false, false, true])
  })

  it('go past the end of the plan for an athlete still training', () => {
    const progress = progressOf(
      [done('2026-10-20'), done('2027-02-02', { phase: 'SSP' })],
      {
        phases: phasesFrom('2026-10-18', []),
      },
      '2027-02-03'
    )
    expect(isoOf(weekStart(progress.weeks.at(-1)!.week))).toBe('2027-01-31')
    expect(ruler(progress).at(-1)).toBe('Sharpen 2026-12-13 8')
  })

  it('count finished and not finished apart, oldest first', () => {
    const rows = [quit('2026-12-08'), done('2026-12-09'), done('2026-12-06')]
    const week = weekIn(progressOf(rows), weekOn(TODAY))!
    expect([week.done.map(({ id }) => id), week.open.map(({ id }) => id)]).toEqual([
      [rows[2]._id, rows[1]._id],
      [rows[0]._id],
    ])
    expect(workoutsIn(week).map(({ id }) => id)).toEqual([rows[1]._id, rows[0]._id, rows[2]._id])
  })

  it('start at an unfinished workout from before the first finished one', () => {
    const { weeks } = progressOf([quit('2026-10-20'), done('2026-11-10')])
    expect(isoOf(weekStart(weeks[0].week))).toBe('2026-10-18')
  })

  it('leave out the session Today resumes', () => {
    const live = quit(TODAY, { _id: 'live', status: 'in_progress' })
    const progress = progressOf([done('2026-11-10'), live], {}, TODAY, { resumableId: 'live' })
    expect(weekIn(progress, progress.thisWeek)?.open).toEqual([])
  })

  it('are nothing until a workout is finished', () => {
    expect(progressOf([])).toBeNull()
    expect(progressOf([quit(TODAY)])).toBeNull()
  })

  it('aim at the days the plan had in each one', () => {
    const from = weekOn(TODAY) - 1
    const { weeks } = progressOf([done('2026-11-10')], {
      plannedWeeks: { from, workouts: [2, 5] },
    })
    expect(weeks.slice(0, 6).map(({ target }) => target)).toEqual([2, 2, 2, 2, 5, 5])
  })

  it('stay blank, but in place, where workouts did not load', () => {
    const firstAt = at('2026-05-05')
    const [failed] = historyBlocks(firstAt, at(TODAY))
    const progress = progressOf([done('2026-12-08')], {}, TODAY, { failed: [failed], firstAt })
    expect(isoOf(weekStart(progress.weeks[0].week))).toBe('2026-05-03')
    expect([progress.missing, progress.weeks[0].loaded, progress.weeks.at(-1)!.loaded]).toEqual([
      true,
      false,
      true,
    ])
    expect(weekIn(progress, progress.thisWeek)?.loaded).toBe(true)
    // Not the empty screen: the first workout is among them
    expect(progressOf([], {}, TODAY, { failed: [failed], firstAt })).not.toBeNull()
  })

  it('still open on what did load, where a week is split between two blocks', () => {
    const firstAt = at('2026-05-05')
    const [failed] = historyBlocks(firstAt, at(TODAY))
    // Blocks turn on a Thursday: the Friday after it is in the next one
    const friday = isoOf(((failed + 1) * HISTORY_BLOCK_MS) / 864e5 + 1)
    const progress = progressOf([done(friday), done('2026-12-08')], {}, TODAY, {
      failed: [failed],
      firstAt,
    })
    const week = weekIn(progress, weekOn(friday))!
    expect([week.loaded, canPick(week)]).toEqual([false, true])
    expect(workoutsIn(chosenWeek(progress, week.week, null)!)).toHaveLength(1)
    expect(weekLabel(progress, week)).toMatch(/, 1 workout, some didn’t load(,|$)/)
  })
})

describe('the phases', () => {
  it('come from the plan, four weeks each', () => {
    const progress = progressOf([done('2026-10-20'), done('2026-12-08', { phase: 'SPP' })])
    expect(ruler(progress)).toEqual([
      'Build 2026-10-18 4',
      'Train 2026-11-15 4',
      'Sharpen 2026-12-13 4 locked',
    ])
    expect(progress.phases.map(({ target }) => target)).toEqual([12, 12, 12])
  })

  it('give a week two share to the one with most of its days', () => {
    // Weeks that start on a Tuesday: each phase ends on a Monday
    const progress = progressOf([done('2026-10-20')], { phases: phasesFrom('2026-10-20') })
    expect(ruler(progress)).toEqual([
      'Build 2026-10-18 4',
      'Train 2026-11-15 4',
      'Sharpen 2026-12-13 4 locked',
    ])
    // Friday: the first two days are Build's, and it has most of its last week
    const friday = progressOf([done('2026-10-23')], { phases: phasesFrom('2026-10-23') })
    expect(ruler(friday)).toEqual([
      'Build 2026-10-18 5',
      'Train 2026-11-22 4',
      'Sharpen 2026-12-20 4 locked',
    ])
    // Still the twelve workouts the plan holds, not fifteen
    expect(friday.phases[0].target).toBe(12)
  })

  it('give a week they share equally to the later one', () => {
    const phases = phasesFrom('2026-10-18').map((phase) => ({ ...phase }))
    phases[0].to = '2026-11-17'
    // Sunday to Tuesday is Build's, Wednesday nobody's, Thursday to Saturday Train's
    phases[1].from = '2026-11-19'
    const progress = progressOf([done('2026-10-20')], { phases })
    expect(phaseById(progress, weekIn(progress, weekOn('2026-11-17'))!.phase)?.word).toBe('Train')
  })

  it('share a week when an early check-in starts the next one before the last ends', () => {
    // Build to January 31, a Sunday, and Train from the Friday before
    const phases = [
      { phase: 'GPP' as const, from: '2027-01-03', to: '2027-01-31', locked: false },
      { phase: 'SPP' as const, from: '2027-01-29', to: '2027-02-27', locked: false },
    ]
    const rows = [
      done('2027-01-05'),
      done('2027-01-28'),
      done('2027-01-30', { phase: 'SPP' }),
      done('2027-02-01', { phase: 'SPP' }),
    ]
    const progress = progressOf(rows, { phases }, '2027-02-02')
    expect(ruler(progress)).toEqual(['Build 2027-01-03 4', 'Train 2027-01-31 4'])
    expect(progress.phases.map(({ done: count, target }) => [count, target])).toEqual([
      [2, 12],
      [2, 12],
    ])
  })

  it('stretch over the wait for a late check-in', () => {
    const [build, train, sharpen] = phasesFrom('2026-10-18')
    const later = (phase: typeof train) => ({
      ...phase,
      from: plus(phase.from, 14),
      to: plus(phase.to, 14),
    })
    const progress = progressOf([done('2026-10-20')], {
      phases: [build, later(train), later(sharpen)],
    })
    expect(ruler(progress)).toEqual([
      'Build 2026-10-18 6',
      'Train 2026-11-29 4',
      'Sharpen 2026-12-27 4 locked',
    ])
    // Two weeks of waiting planned nothing
    expect(progress.phases[0].target).toBe(12)
  })

  it('never lock a week with a finished workout, or one before it', () => {
    // Train is planned from November 15 but hasn't opened
    const phases = phasesFrom('2026-10-18', ['SPP', 'SSP'])
    const progress = progressOf([done('2026-10-20'), done('2026-12-01')], { phases })
    expect(ruler(progress)).toEqual([
      'Build 2026-10-18 7',
      'Train 2026-12-06 1 locked',
      'Sharpen 2026-12-13 4 locked',
    ])
    expect(weekIn(progress, weekOn('2026-12-01'))?.locked).toBe(false)
  })

  it('come from the workouts themselves before the current program', () => {
    const old = (date: string, phase: string) => done(date, { phase, userProgramId: 'old' })
    const progress = progressOf([
      old('2026-08-04', 'GPP'),
      old('2026-08-11', 'SPP'),
      // No workout in the week of August 16: still Train
      old('2026-08-25', 'SPP'),
      old('2026-10-06', 'GPP'),
      done('2026-10-20'),
    ])
    expect(ruler(progress)).toEqual([
      'Build 2026-08-02 1',
      'Train 2026-08-09 8',
      // Its own Build, apart from the one that starts the program after it
      'Build 2026-10-04 2',
      'Build 2026-10-18 4',
      'Train 2026-11-15 4',
      'Sharpen 2026-12-13 4 locked',
    ])
    expect(progress.phases.map(({ target }) => target)).toEqual([null, null, null, 12, 12, 12])
  })

  it('start with the first one known', () => {
    const progress = progressOf([
      done('2026-10-06', { userProgramId: 'old', phase: undefined }),
      done('2026-10-20'),
    ])
    expect(ruler(progress)[0]).toBe('Build 2026-10-04 6')
  })

  it('are not drawn without a plan, and the weeks still are', () => {
    const progress = progressOf([done('2026-11-10')], { phases: [] })
    expect([progress.phases, progress.weeks.length]).toEqual([[], 5])
    expect(weekLabel(progress, progress.weeks[0])).toBe('Nov 8 to 14, 1 of 3 workouts')
  })
})

describe('the line on top', () => {
  const heading = (dates: string[], plan: Partial<HistoryPlan> = {}) =>
    historyHeading(progressOf([done('2026-10-20'), ...dates.map((d) => done(d))], plan), null)

  it('counts this week against the plan', () => {
    expect(heading(['2026-12-05'])).toBe('3 to go this week')
    expect(heading(['2026-12-06'])).toBe('1 of 3 this week')
    expect(heading(['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09'])).toBe(
      '4 this week, target 3'
    )
  })

  it('has words for a week with nothing planned', () => {
    const plannedWeeks = { from: weekOn(TODAY), workouts: [0] }
    expect(heading([], { plannedWeeks })).toBe('Nothing planned this week')
    expect(heading(['2026-12-07'], { plannedWeeks })).toBe('1 this week')
  })

  const inBuild = (count: number, rest: Partial<HistorySessionRow> = {}) => {
    const rows = Array.from({ length: count }, (_, i) => done(plus('2026-10-18', i), rest))
    const progress = progressOf(rows)
    return historyHeading(progress, progress.phases[0])
  }

  it('counts a picked phase against its plan', () => {
    expect([inBuild(11), inBuild(12), inBuild(13)]).toEqual([
      '11 of 12 in Build',
      '12 of 12 in Build',
      '13 workouts in Build',
    ])
  })

  it.each(['2026-10-19', '2026-10-21', '2026-10-22', '2026-10-23'])(
    'says 12 of 12 in each phase for a plan begun on %s and never missed',
    (first) => {
      // Three a week for twelve weeks, on the day it began and 2 and 4 days on
      const rows = Array.from({ length: 36 }, (_, i) =>
        done(plus(first, Math.floor(i / 3) * 7 + (i % 3) * 2), {
          phase: (['GPP', 'SPP', 'SSP'] as const)[Math.floor(i / 12)],
        })
      )
      const progress = progressOf(rows, { phases: phasesFrom(first, []) }, plus(first, 84))
      expect(progress.phases.map((phase) => historyHeading(progress, phase))).toEqual([
        '12 of 12 in Build',
        '12 of 12 in Train',
        '12 of 12 in Sharpen',
      ])
    }
  )

  it('holds the whole phase, though the first workout came later in it', () => {
    const progress = progressOf([done('2026-10-27')])
    expect(isoOf(weekStart(progress.weeks[0].week))).toBe('2026-10-25')
    expect(historyHeading(progress, progress.phases[0])).toBe('1 of 12 in Build')
  })

  it('leaves out a workout of another program in a week they share', () => {
    const progress = progressOf([done('2026-10-18', { userProgramId: 'old' }), done('2026-10-20')])
    expect(historyHeading(progress, progress.phases[0])).toBe('1 of 12 in Build')
  })

  it('only counts the workouts of an older program, whose plan is gone', () => {
    const progress = progressOf([done('2026-08-04', { userProgramId: 'old' }), done('2026-10-20')])
    expect(historyHeading(progress, progress.phases[0])).toBe('1 workout in Build')
  })

  it('counts nothing when some of the phase did not load', () => {
    const firstAt = at('2026-05-05')
    const [failed] = historyBlocks(firstAt, at(TODAY))
    const progress = progressOf([done('2026-12-08')], {}, TODAY, { failed: [failed], firstAt })
    expect(historyHeading(progress, progress.phases[0])).toBe('Build')
  })
})

describe('the chosen week', () => {
  const progress = progressOf([
    done('2026-10-20'),
    done('2026-11-10'),
    quit('2026-11-17'),
    done('2026-11-24'),
  ])
  const start = (week: number | null, phase: number | null = null) => {
    const chosen = chosenWeek(progress, week, phaseById(progress, phase))
    return chosen && isoOf(weekStart(chosen.week))
  }
  const [build, train, sharpen] = progress.phases

  it('is the latest with a workout until the athlete picks one', () => {
    expect(start(null)).toBe('2026-11-22')
    expect(start(weekOn('2026-10-20'))).toBe('2026-10-18')
    // One with only an unfinished workout can be picked
    expect(start(weekOn('2026-11-17'))).toBe('2026-11-15')
  })

  it('is never one with no workouts', () => {
    expect(start(weekOn('2026-11-03'))).toBe('2026-11-22')
  })

  it('stays in the picked phase, on its latest', () => {
    expect(start(null, build.id)).toBe('2026-11-08')
    expect(start(weekOn('2026-10-20'), build.id)).toBe('2026-10-18')
    expect(start(weekOn('2026-10-20'), train.id)).toBe('2026-11-22')
    expect(start(null, sharpen.id)).toBeNull()
    expect([inPhase(build, train.from), inPhase(null, train.from)]).toEqual([false, true])
  })

  it('is titled by its dates', () => {
    const title = (date: string) => weekTitle(weekOn(date), weekOn(TODAY))
    const dates = [TODAY, '2026-11-17', '2026-11-30', '2025-12-30', '2025-11-18']
    expect(dates.map(title)).toEqual([
      'This week',
      'Nov 15–21',
      'Nov 29 – Dec 5',
      'Dec 28 – Jan 3',
      'Nov 16–22, 2025',
    ])
  })
})

describe('what is said for a week and a phase', () => {
  const progress = progressOf([
    done('2025-12-30', { userProgramId: 'old' }),
    ...['2026-11-15', '2026-11-16', '2026-11-17'].map((d) => done(d, { phase: 'SPP' })),
    ...['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25'].map((d) => done(d)),
    quit('2026-11-26'),
    done('2026-12-08'),
  ])
  const label = (date: string) => weekLabel(progress, weekIn(progress, weekOn(date))!)

  it('has the dates, the count and the phase', () => {
    expect(label('2026-11-17')).toBe('Nov 15 to 21, 3 of 3 workouts, Train')
    expect(label('2026-11-24')).toBe('Nov 22 to 28, 4 workouts, 1 not finished, Train')
    expect(label(TODAY)).toBe('This week, 1 of 3 workouts, Train')
  })

  it('says the year once it is another one', () => {
    const later = progressOf([done('2025-11-18', { userProgramId: 'old' }), done('2026-12-08')])
    expect(weekLabel(later, later.weeks[0])).toBe('Nov 16 to 22, 2025, 1 of 3 workouts, Build')
  })

  it('says when a phase is locked', () => {
    expect(progress.phases.slice(-2).map((phase) => phaseLabel(progress, phase))).toEqual([
      'Train, Nov 15 to Dec 12',
      'Sharpen, Dec 13 to Jan 9, locked',
    ])
  })
})

describe('the months', () => {
  const labels = (first: string, weeks: number) =>
    monthLabels(Array.from({ length: weeks }, (_, i) => ({ week: weekOn(first) + i }))).map(
      ({ week, label }) => `${label} ${week - weekOn(first)}`
    )

  it('sit where their first Sunday is, and January says its year', () => {
    expect(labels('2026-10-18', 14)).toEqual(['Oct 0', 'Nov 2', 'Dec 7', 'Jan 2027 11'])
  })

  it('skip a first one with no room, and a year at the very end', () => {
    expect(labels('2026-10-25', 11)).toEqual(['Nov 1', 'Dec 6', 'Jan 10'])
  })
})

describe('the lifts', () => {
  const week = (n: number) => plus('2026-09-06', n * 7 + 2)
  const names = (progress: HistoryProgress, chosen: string[] | null = null) =>
    shownLifts(progress, chosen).map(({ exerciseId }) => exerciseId)

  it('start with the three logged in most weeks', () => {
    const progress = progressOf([
      ...[0, 1, 2, 3, 4].map((n) => done(week(n), { lifts: [lift('dumbbell_row', 40)] })),
      ...[1, 2, 3, 4].map((n) => done(week(n), { lifts: [lift('goblet_squat', 35)] })),
      ...[2, 3, 4].map((n) => done(week(n), { lifts: [lift('hip_thrust', 95)] })),
      ...[3, 4].map((n) => done(week(n), { lifts: [lift('back_squat', 95)] })),
    ])
    expect(names(progress)).toEqual(['dumbbell_row', 'goblet_squat', 'hip_thrust'])
    expect(progress.lifts.map(({ name, weeks }) => [name, weeks])).toEqual([
      ['Dumbbell Row', 5],
      ['goblet_squat', 4],
      ['hip_thrust', 3],
      ['Back Squat', 2],
    ])
  })

  it('put the core lifts first on a tie, then the most recent', () => {
    const progress = progressOf([
      done(week(0), { lifts: [lift('hip_thrust', 95), lift('trap_bar_deadlift', 135)] }),
      done(week(1), { lifts: [lift('dumbbell_row', 40), lift('back_squat', 95)] }),
    ])
    expect(progress.lifts.map(({ exerciseId }) => exerciseId)).toEqual([
      'back_squat',
      'trap_bar_deadlift',
      'dumbbell_row',
      'hip_thrust',
    ])
    expect(names(progress)).toEqual(['back_squat', 'trap_bar_deadlift', 'dumbbell_row'])
  })

  it('look at the latest twelve weeks with a weight, not the last twelve', () => {
    const old = Array.from({ length: 6 }, (_, n) =>
      done(plus('2026-01-06', n * 7), { lifts: [lift('dumbbell_row', 40)] })
    )
    const recent = Array.from({ length: 12 }, (_, n) =>
      done(week(n), { lifts: n % 6 === 0 ? [lift('back_squat', 95)] : [lift('bench_press', 65)] })
    )
    const progress = progressOf([...old, ...recent])
    // Six weeks of rows, all of them before the twelve
    expect(names(progress)).toEqual(['bench_press', 'back_squat'])
    expect(progress.lifts.map(({ exerciseId }) => exerciseId)).toEqual([
      'bench_press',
      'dumbbell_row',
      'back_squat',
    ])
    // The same after a long time away
    expect(names(progressOf([...old, done('2026-12-08')]))).toEqual(['dumbbell_row'])
  })

  it('show what the athlete chose, in that order, and none when they chose none', () => {
    const progress = progressOf([
      done(week(0), {
        lifts: ['back_squat', 'bench_press', 'dumbbell_row', 'hip_thrust'].map((s) => lift(s, 50)),
      }),
    ])
    expect(names(progress, ['hip_thrust', 'back_squat', 'gone'])).toEqual([
      'hip_thrust',
      'back_squat',
    ])
    expect(names(progress, [])).toEqual([])
  })

  it('add a tick at the end and take one out', () => {
    expect([toggleLift(['a', 'b'], 'c'), toggleLift(['a', 'b'], 'a'), toggleLift([], 'a')]).toEqual(
      [['a', 'b', 'c'], ['b'], ['a']]
    )
  })

  it('have a point a workout, and none from one not finished', () => {
    const rows = [
      done('2026-11-18', { lifts: [lift('back_squat', 155)] }),
      done('2026-11-16', { lifts: [lift('back_squat', 150)] }),
      quit('2026-11-20', { lifts: [lift('back_squat', 500)] }),
    ]
    const [squat] = progressOf(rows).lifts
    expect(squat.weeks).toBe(1)
    expect(squat.points.map(({ sessionId, weight }) => [sessionId, weight])).toEqual([
      [rows[1]._id, 150],
      [rows[0]._id, 155],
    ])
  })
})

describe('a lift in view', () => {
  const squats = (...weights: [string, number][]) =>
    progressOf(weights.map(([date, weight]) => done(date, { lifts: [lift('back_squat', weight)] })))
  const see = (progress: HistoryProgress, phase: number | null = null) => {
    const { latest, up, points } = liftInView(
      progress.lifts[0],
      progress,
      phase === null ? null : progress.phases[phase]
    )
    return [latest?.weight ?? null, up, points.length]
  }

  it('says how far it is up from the first point, in the picked phase too', () => {
    const progress = squats(
      ['2026-10-20', 155],
      ['2026-11-10', 170],
      ['2026-11-17', 165],
      ['2026-12-08', 190]
    )
    expect([see(progress), see(progress, 0), see(progress, 1), see(progress, 2)]).toEqual([
      [190, 35, 4],
      [170, 15, 2],
      [190, 25, 2],
      [null, null, 0],
    ])
  })

  it('says nothing when it went down, stayed or has one point', () => {
    expect(see(squats(['2026-10-20', 155], ['2026-11-10', 150]))).toEqual([150, null, 2])
    expect(see(squats(['2026-10-20', 155], ['2026-11-10', 155]))).toEqual([155, null, 2])
    expect(see(squats(['2026-10-20', 155]))).toEqual([155, null, 1])
    expect(see(squats(['2026-10-20', 0.1], ['2026-11-10', 0.3]))).toEqual([0.3, 0.2, 2])
  })

  it('says nothing about a gain it cannot know', () => {
    const firstAt = at('2026-05-05')
    const [failed] = historyBlocks(firstAt, at(TODAY))
    const progress = progressOf(
      [
        done('2026-11-17', { lifts: [lift('back_squat', 100)] }),
        done('2026-12-08', { lifts: [lift('back_squat', 110)] }),
      ],
      {},
      TODAY,
      { failed: [failed], firstAt }
    )
    const train = progress.phases.find(({ word }) => word === 'Train')!
    expect([
      liftInView(progress.lifts[0], progress, null).up,
      liftInView(progress.lifts[0], progress, train).up,
    ]).toEqual([null, 10])
  })
})

describe('more reps at the same weight', () => {
  const rows = (...sets: [string, number, number][]) =>
    progressOf(
      sets.map(([date, weight, reps]) => done(date, { lifts: [lift('back_squat', weight, reps)] }))
    )
  const see = (progress: HistoryProgress) => {
    const view = liftInView(progress.lifts[0], progress, null)
    return [view.repsFrom, view.up, pointLine(view.latest!, view, null, false, progress.thisWeek)]
  }

  it('says where the reps came from, in place of a gain in weight', () => {
    expect(
      see(rows(['2026-11-10', 25, 15], ['2026-11-17', 25, 17], ['2026-12-08', 25, 18]))
    ).toEqual([15, null, '15 → 18 reps'])
    // After a lighter weight than before, from the first time with this one
    expect(
      see(rows(['2026-11-10', 30, 8], ['2026-11-17', 25, 12], ['2026-12-08', 25, 14]))
    ).toEqual([12, null, '12 → 14 reps'])
  })

  it('says nothing when they stayed, went down, or the weight went up', () => {
    expect(see(rows(['2026-11-10', 25, 15], ['2026-12-08', 25, 15]))[0]).toBeNull()
    expect(see(rows(['2026-11-10', 25, 15], ['2026-12-08', 25, 12]))[0]).toBeNull()
    expect(
      see(rows(['2026-11-10', 20, 15], ['2026-11-17', 25, 8], ['2026-12-08', 25, 12])).slice(0, 2)
    ).toEqual([null, 5])
  })
})

describe('a point in words', () => {
  const day = dayOf(at('2026-12-07'))
  const point = { sessionId: 's', day, weight: 190, reps: 3 }

  it('counts reps, or what the set counted', () => {
    expect([
      pointCount(point),
      pointCount({ ...point, reps: 1 }),
      pointCount({ ...point, reps: 20, unit: 'meters' }),
      pointCount({ ...point, reps: 30, unit: 'seconds' }),
      pointCount({ ...point, reps: 20, unit: 'yards' }),
      pointCount({ ...point, reps: 16, unit: 'steps' }),
      pointCount({ ...point, reps: 0 }),
    ]).toEqual(['3 reps', '1 rep', '20 m', '30s', '20 yards', '16 steps', null])
  })

  it('is said in full', () => {
    const label = (rest: object, today = TODAY) => pointLabel({ ...point, ...rest }, weekOn(today))
    expect(label({})).toBe('190 pounds, 3 reps, Mon, Dec 7')
    expect(label({}, '2027-12-08')).toBe('190 pounds, 3 reps, Mon, Dec 7, 2026')
    expect(label({ reps: 20, unit: 'meters' })).toBe('190 pounds, 20 meters, Mon, Dec 7')
    expect(label({ reps: 0, unit: 'meters' })).toBe('190 pounds, Mon, Dec 7')
  })

  it('has its gain under the large weight until another point is picked', () => {
    const progress = progressOf([
      done('2026-10-19', { lifts: [lift('back_squat', 155)] }),
      done('2026-11-17', { lifts: [lift('back_squat', 170)] }),
      done('2026-12-07', { lifts: [lift('back_squat', 190, 3)] }),
    ])
    const [squat] = progress.lifts
    const train = progress.phases[1]
    const all = liftInView(squat, progress, null)
    const inTrain = liftInView(squat, progress, train)
    const now = weekOn(TODAY)
    expect(pointLine(all.latest!, all, null, false, now)).toBe('3 reps. Up 35 lb since Oct 19.')
    expect(pointLine(all.latest!, inTrain, train, false, now)).toBe('3 reps. Up 20 lb in Train.')
    expect(pointLine(all.points[0], all, null, true, now)).toBe('5 reps')
    expect(pointLine({ ...all.latest!, reps: 0 }, all, null, false, now)).toBe(
      'Up 35 lb since Oct 19.'
    )
    expect(pointLine(all.latest!, all, null, false, weekOn('2027-12-08'))).toBe(
      '3 reps. Up 35 lb since Oct 19, 2026.'
    )
  })
})
