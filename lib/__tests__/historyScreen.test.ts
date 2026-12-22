import {
  historyDayLabel,
  historyList,
  historyOverview,
  historySessionTarget,
  toHistorySessions,
  weeklyAverage,
  type HistoryProgress,
  type HistorySessionRow,
} from '../historyScreen'
import { dayOf, monthOf } from '../monthCalendar'
import { workoutReviewData } from '../workoutScreens'

const time = (month: number, date: number, hour = 9, minute = 0) =>
  new Date(2026, month - 1, date, hour, minute).getTime()
const day = (month: number, date: number) => dayOf(time(month, date))

const row = (overrides: Partial<HistorySessionRow>): HistorySessionRow => ({
  _id: 's1',
  // Wed Nov 25 2026, 9am local
  startedAt: time(11, 25),
  completedAt: time(11, 25, 9, 45),
  status: 'completed',
  name: 'Lower Body Foundation',
  phase: 'GPP',
  totalDurationSeconds: 45 * 60,
  ...overrides,
})

// Thu Nov 26 2026, noon local: the week runs Sun Nov 22 to Sat Nov 28
const NOW = new Date(2026, 10, 26, 12)
const TODAY = dayOf(NOW.getTime())

describe('completed session duration', () => {
  it.each([
    [undefined, null],
    [0, null],
    [1, 1],
    [59, 1],
    [60, 1],
    [89, 1],
    [90, 2],
    [119, 2],
    [45 * 60 + 59, 46],
  ] as const)(
    'shows the same minutes for %s seconds in History and review',
    (seconds, expected) => {
      const session = row({ totalDurationSeconds: seconds })
      const [entry] = toHistorySessions([session])
      const review = workoutReviewData({
        name: entry.name,
        totalDurationSeconds: session.totalDurationSeconds,
        exercises: [],
        plan: [],
      })
      expect(entry.minutes).toBe(expected)
      expect(review.meta).toBe(
        expected === null ? '0 sets logged' : `${expected} min · 0 sets logged`
      )
    }
  )
})

describe('toHistorySessions', () => {
  it('maps a finished session to the row History shows', () => {
    expect(toHistorySessions([row({})])).toEqual([
      {
        id: 's1',
        name: 'Lower Body Foundation',
        day: day(11, 25),
        dateLabel: 'Wed, Nov 25',
        minutes: 45,
        phase: 'Build',
        status: 'done',
      },
    ])
  })

  it('dates a finished session by when it finished, and any other by when it started', () => {
    const times = {
      startedAt: time(11, 24, 23, 40),
      completedAt: time(11, 25, 0, 20),
    }
    const [overnight] = toHistorySessions([row(times)])
    expect(overnight.dateLabel).toBe('Wed, Nov 25')
    const [quit] = toHistorySessions([row({ ...times, status: 'abandoned' })])
    expect(quit.dateLabel).toBe('Tue, Nov 24')
  })

  it('dates a row the way its review does', () => {
    const session = row({
      startedAt: time(11, 14, 18),
      completedAt: time(11, 16, 9),
    })
    const review = workoutReviewData({ ...session, exercises: [], plan: [] })
    expect(review.context).toBe(`${toHistorySessions([session])[0].dateLabel} · Done`)
  })

  it('leaves out the session Today resumes, and no other', () => {
    const sessions = toHistorySessions(
      [
        row({ _id: 'resume', status: 'in_progress' }),
        row({ _id: 'extra', status: 'in_progress', startedAt: time(11, 24) }),
      ],
      'resume'
    )
    expect(sessions.map((s) => [s.id, s.status])).toEqual([['extra', 'not-finished']])
    // A finished one with that id is never hidden
    expect(toHistorySessions([row({})], 's1')).toHaveLength(1)
  })

  it('leaves off the minutes and the phase it does not have', () => {
    const [session] = toHistorySessions([
      row({
        status: 'abandoned',
        totalDurationSeconds: undefined,
        phase: undefined,
      }),
    ])
    expect([session.status, session.minutes, session.phase]).toEqual(['not-finished', null, null])
  })

  it('sorts newest first, by the day each one counts', () => {
    const ids = toHistorySessions([
      row({ _id: 'early', startedAt: time(11, 20), completedAt: time(11, 26) }),
      row({ _id: 'quit', status: 'abandoned', startedAt: time(11, 25, 18) }),
      row({ _id: 'old', completedAt: time(11, 21) }),
    ]).map((s) => s.id)
    expect(ids).toEqual(['early', 'quit', 'old'])
  })
})

/** An athlete on three a week who finished at these times. */
const progress = (
  finishedAt: number[],
  extra: Partial<HistoryProgress['history']> & { weeksOnPlan?: number } = {}
): HistoryProgress => {
  const { weeksOnPlan = 0, ...history } = extra
  return {
    weeksOnPlan,
    history: { workoutsPerWeek: 3, finishedAt, unfinished: [], ...history },
  }
}

describe('historyOverview', () => {
  it('counts this week, Sunday to Saturday, against the plan', () => {
    const heading = (...finished: number[]) =>
      historyOverview(progress([time(11, 2), ...finished]), NOW)?.heading
    expect(heading(time(11, 21))).toBe('3 to go this week')
    expect(heading(time(11, 22))).toBe('1 of 3 this week')
    expect(heading(time(11, 22), time(11, 23), time(11, 25))).toBe('3 of 3 this week')
    expect(heading(time(11, 22), time(11, 23), time(11, 25), time(11, 26))).toBe(
      '4 this week, target 3'
    )
  })

  it('shows the streak from two weeks, and never a zero or a loss', () => {
    const streak = (weeksOnPlan: number) =>
      historyOverview(progress([time(11, 25)], { weeksOnPlan }), NOW)?.streak
    expect([streak(0), streak(1), streak(2)]).toEqual([null, null, '2 weeks on plan'])
  })

  it('says how many workouts there are and the average, once there is one', () => {
    const total = (finished: number[]) => historyOverview(progress(finished), NOW)?.total
    expect(total([time(11, 25)])).toBe('Your first workout is on the calendar.')
    expect(total([time(11, 23), time(11, 25)])).toBe('2 workouts')
    expect(total([time(11, 10), time(11, 16), time(11, 18), time(11, 25)])).toBe(
      '4 workouts, 2 a week over the last full week'
    )
    // Back after a long break: the count alone, not "0 a week"
    expect(total([time(6, 1), time(6, 3), time(11, 25)])).toBe('3 workouts')
  })

  it('counts each month by the day a workout finished', () => {
    const overview = historyOverview(
      progress([time(10, 31, 23, 59), time(11, 1, 0, 1), time(11, 25)]),
      NOW
    )
    expect([...(overview?.doneByMonth ?? [])]).toEqual([
      [monthOf(day(10, 31)), 1],
      [monthOf(day(11, 1)), 2],
    ])
    expect(overview?.firstDay).toBe(day(10, 31))
  })

  it('starts the calendar at an unfinished workout when that came first', () => {
    const overview = historyOverview(
      progress([time(11, 25)], {
        unfinished: [{ id: 'quit', startedAt: time(11, 20) }],
      }),
      NOW
    )
    expect(overview?.firstDay).toBe(day(11, 20))
  })

  it('has nothing to show when the only session is the one Today resumes', () => {
    const only = progress([], {
      unfinished: [{ id: 's1', startedAt: time(11, 25) }],
    })
    expect(historyOverview(only, NOW, 's1')).toBeNull()
    expect(historyOverview(only, NOW, null)?.total).toBe('1 workout logged')
  })
})

describe('weeklyAverage', () => {
  const days = (...dates: [number, number][]) => dates.map(([m, d]) => day(m, d))

  it('is over the last four full weeks, without this week or the first', () => {
    // Weeks start Oct 18 (first), Oct 25, Nov 1, 8, 15, and Nov 22 (this one)
    const finished = days(
      [10, 21],
      [10, 26],
      [11, 2],
      [11, 4],
      [11, 9],
      [11, 11],
      [11, 13],
      [11, 16],
      [11, 21],
      [11, 22],
      [11, 25]
    )
    expect(weeklyAverage(finished, TODAY)).toEqual({ perWeek: 2, weeks: 4 })
  })

  it('counts an empty week as empty, to one decimal', () => {
    const finished = days([10, 1], [10, 26], [11, 2], [11, 3], [11, 4], [11, 5], [11, 6], [11, 7])
    expect(weeklyAverage(finished, TODAY)).toEqual({ perWeek: 1.8, weeks: 4 })
  })

  it('uses the full weeks there are, and is nothing until there is one', () => {
    expect(weeklyAverage(days([11, 11], [11, 16], [11, 17]), TODAY)).toEqual({
      perWeek: 2,
      weeks: 1,
    })
    expect(weeklyAverage(days([11, 18]), TODAY)).toBeNull()
    expect(weeklyAverage([], TODAY)).toBeNull()
  })
})

describe('historyList', () => {
  const sessions = toHistorySessions([
    row({ _id: 'wed' }),
    row({ _id: 'sun', completedAt: time(11, 22) }),
    row({ _id: 'sat', completedAt: time(11, 21) }),
    row({ _id: 'oct', completedAt: time(10, 30) }),
  ])
  const base = { today: TODAY, selectedDay: null, sessions, done: 3 }
  const ids = (list: ReturnType<typeof historyList>) => list.sessions?.map((s) => s.id)

  it("shows this week's workouts while the calendar shows this month", () => {
    const list = historyList({ ...base, month: monthOf(TODAY) })
    expect([list.title, ids(list), list.dated]).toEqual(['This week', ['wed', 'sun'], true])
  })

  it("shows the tapped day's, under its own date", () => {
    const list = historyList({
      ...base,
      month: monthOf(TODAY),
      selectedDay: day(11, 21),
    })
    expect([list.title, ids(list), list.dated]).toEqual(['Saturday, November 21', ['sat'], false])
    const free = historyList({
      ...base,
      month: monthOf(TODAY),
      selectedDay: day(11, 20),
    })
    expect([ids(free), free.empty]).toEqual([[], 'No workouts this day.'])
  })

  it("shows an earlier month's own workouts, not the days beside it", () => {
    const later = new Date(2026, 11, 26, 12)
    const list = historyList({
      ...base,
      today: dayOf(later.getTime()),
      month: monthOf(TODAY),
    })
    expect([list.title, ids(list)]).toEqual(['3 workouts in November', ['wed', 'sun', 'sat']])
  })

  it('knows a month is still loading, and still names it', () => {
    const month = monthOf(day(10, 1))
    expect(historyList({ ...base, month, sessions: undefined, done: 1 })).toMatchObject({
      title: '1 workout in October',
      sessions: undefined,
    })
    expect(historyList({ ...base, month, sessions: [], done: 0 }).title).toBe('October')
  })
})

describe('historyDayLabel', () => {
  const marks = (...status: ('done' | 'not-finished')[]) => status.map((s) => ({ status: s }))

  it('says the day, whether it is today, and what was done', () => {
    expect(historyDayLabel(TODAY, TODAY, marks('done'))).toBe(
      'Thursday, November 26, today. 1 workout done.'
    )
    expect(historyDayLabel(day(11, 21), TODAY, marks('done', 'done', 'not-finished'))).toBe(
      'Saturday, November 21. 2 workouts done, 1 not finished.'
    )
    expect(historyDayLabel(day(11, 20), TODAY, [])).toBe('Friday, November 20. No workouts.')
  })
})

describe('historySessionTarget', () => {
  const rows = [
    row({ _id: 'done', templateId: 't1', status: 'completed' }),
    row({ _id: 'quit', templateId: 't2', status: 'abandoned' }),
    row({ _id: 'live', templateId: 't3', status: 'in_progress' }),
    row({ _id: 'orphan', templateId: undefined, status: 'abandoned' }),
  ]

  it("opens a finished session's own review, by session id", () => {
    expect(historySessionTarget(rows, 'done')).toEqual({ kind: 'review', sessionId: 'done' })
  })

  it('opens the workout of a session not finished, to resume or restart it', () => {
    expect([historySessionTarget(rows, 'quit'), historySessionTarget(rows, 'live')]).toEqual([
      { kind: 'workout', templateId: 't2' },
      { kind: 'workout', templateId: 't3' },
    ])
  })

  it('goes nowhere for an unknown session, or an unfinished one with no workout', () => {
    expect([historySessionTarget(rows, 'nope'), historySessionTarget(rows, 'orphan')]).toEqual([
      null,
      null,
    ])
  })
})
