import {
  HISTORY_BLOCK_MS,
  blockRange,
  daysNeedBlock,
  historyBlocks,
  historyDayLabel,
  historyList,
  historyOverview,
  historySessionTarget,
  monthNeedsBlock,
  toHistorySessions,
  weeklyAverage,
  type HistorySessionRow,
} from '../historyScreen'
import { dayOf, monthOf } from '../monthCalendar'
import { weekOf } from '../weeksOnPlan'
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
    const [quit] = toHistorySessions([
      row({ ...times, completedAt: undefined, status: 'abandoned' }),
    ])
    expect(quit.dateLabel).toBe('Tue, Nov 24')
  })

  it('goes by the status when one not finished carries a finish time', () => {
    const quit = row({ status: 'abandoned', startedAt: time(10, 1), completedAt: time(11, 1) })
    expect(toHistorySessions([quit])[0].day).toBe(day(10, 1))
    const overview = (firstAt?: number) =>
      historyOverview({
        rows: [quit],
        plan: { userProgramId: 'now', workoutsPerWeek: 3 },
        now: NOW,
        firstAt,
      })
    expect(overview()?.firstDay).toBe(day(10, 1))
    expect(overview(time(11, 1))?.firstDay).toBe(day(10, 1))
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
      row({
        _id: 'quit',
        status: 'abandoned',
        startedAt: time(11, 25, 18),
        completedAt: undefined,
      }),
      row({ _id: 'old', completedAt: time(11, 21) }),
    ]).map((s) => s.id)
    expect(ids).toEqual(['early', 'quit', 'old'])
  })
})

/** A session per finish time, all of the current program. */
const finishes = (times: number[], extra: Partial<HistorySessionRow> = {}) =>
  times.map((completedAt, i) =>
    row({ _id: `f${i}`, userProgramId: 'now', startedAt: completedAt, completedAt, ...extra })
  )
/** What History says to an athlete on three a week. */
const overviewOf = (
  rows: HistorySessionRow[],
  extra: Partial<Parameters<typeof historyOverview>[0]> = {}
) =>
  historyOverview({ rows, plan: { userProgramId: 'now', workoutsPerWeek: 3 }, now: NOW, ...extra })

describe('historyOverview', () => {
  it('counts each week against the days it had once they have changed', () => {
    const say = (workouts: number[], finished: number[]) => {
      const overview = historyOverview({
        rows: finishes(finished),
        plan: {
          userProgramId: 'now',
          workoutsPerWeek: 3,
          plannedWeeks: { from: weekOf(TODAY) - workouts.length + 1, workouts },
        },
        now: NOW,
      })
      return [overview?.heading, overview?.streak]
    }
    const two = [time(11, 9), time(11, 11), time(11, 16), time(11, 18)]
    // Two a week for the last three weeks, then as before
    expect(say([2, 2, 2], two)).toEqual(['2 to go this week', '2 weeks on plan'])
    expect(say([3, 3, 2], two)).toEqual(['2 to go this week', null])
    // Nothing planned this week
    expect(say([2, 2, 0], two)).toEqual(['Nothing planned this week', '2 weeks on plan'])
    expect(say([2, 2, 0], [...two, time(11, 23)])[0]).toBe('1 this week')
  })

  it('counts this week, Sunday to Saturday, against the plan', () => {
    const heading = (...finished: number[]) =>
      overviewOf(finishes([time(11, 2), ...finished]))?.heading
    expect(heading(time(11, 21))).toBe('3 to go this week')
    expect(heading(time(11, 22))).toBe('1 of 3 this week')
    expect(heading(time(11, 22), time(11, 23), time(11, 25))).toBe('3 of 3 this week')
    expect(heading(time(11, 22), time(11, 23), time(11, 25), time(11, 26))).toBe(
      '4 this week, target 3'
    )
  })

  const weekFrom = (month: number, sunday: number) =>
    [1, 3, 6].map((later) => time(month, sunday + later))

  it('shows the streak from two weeks, and never a zero or a loss', () => {
    const streak = (...weeks: number[][]) => overviewOf(finishes(weeks.flat()))?.streak
    expect([
      streak([time(11, 25)]),
      streak(weekFrom(11, 15)),
      streak(weekFrom(11, 8), weekFrom(11, 15)),
    ]).toEqual([null, null, '2 weeks on plan'])
  })

  it('keeps workouts from before the athlete started over, but not in the streak', () => {
    const before = finishes([...weekFrom(11, 8), ...weekFrom(11, 15)], { userProgramId: 'old' })
    const overview = overviewOf(before)
    expect([overview?.streak, overview?.total]).toEqual([
      null,
      '6 workouts, 3 a week over the last full week',
    ])
  })

  it('holds the streak while the program is paused', () => {
    const rows = finishes([...weekFrom(10, 18), ...weekFrom(10, 25)])
    const plan = { userProgramId: 'now', workoutsPerWeek: 3 }
    expect(overviewOf(rows)?.streak).toBeNull()
    expect(overviewOf(rows, { plan: { ...plan, pausedAt: time(11, 2) } })?.streak).toBe(
      '2 weeks on plan'
    )
  })

  it('says how many workouts there are and the average, once there is one', () => {
    const total = (finished: number[]) => overviewOf(finishes(finished))?.total
    expect(total([time(11, 25)])).toBe('Your first workout is on the calendar.')
    expect(total([time(11, 23), time(11, 25)])).toBe('2 workouts')
    expect(total([time(11, 10), time(11, 16), time(11, 18), time(11, 25)])).toBe(
      '4 workouts, 2 a week over the last full week'
    )
    // Back after a long break: the count alone, not "0 a week"
    expect(total([time(6, 1), time(6, 3), time(11, 25)])).toBe('3 workouts')
  })

  it('counts each month by the day a workout finished', () => {
    const overview = overviewOf(finishes([time(10, 31, 23, 59), time(11, 1, 0, 1), time(11, 25)]))
    expect([...(overview?.doneByMonth ?? [])]).toEqual([
      [monthOf(day(10, 31)), 1],
      [monthOf(day(11, 1)), 2],
    ])
    expect(overview?.firstDay).toBe(day(10, 31))
  })

  it('starts the calendar at an unfinished workout when that came first', () => {
    const quit = row({ status: 'abandoned', startedAt: time(11, 20), completedAt: undefined })
    expect(overviewOf([...finishes([time(11, 25)]), quit])?.firstDay).toBe(day(11, 20))
  })

  it('has nothing to show when the only session is the one Today resumes', () => {
    const only = [row({ status: 'in_progress', completedAt: undefined })]
    expect(overviewOf(only, { resumableId: 's1' })).toBeNull()
    expect(overviewOf(only)?.total).toBe('1 workout logged')
  })

  it('leaves out the total and the streak when some workouts did not load', () => {
    const rows = finishes([...weekFrom(11, 8), ...weekFrom(11, 15), time(11, 25)])
    expect(overviewOf(rows, { firstAt: time(3, 4) })).toMatchObject({
      heading: '1 of 3 this week',
      streak: null,
      total: null,
      firstDay: day(3, 4),
    })
    // Not the empty screen, even when nothing else loaded
    expect(overviewOf([], { firstAt: time(3, 4) })?.heading).toBe('3 to go this week')
  })

  describe('across clock changes and time zones', () => {
    /** Reads every date where the athlete is. Changing TZ while tests run isn't reliable. */
    const from = (timeZone: string) => {
      const format = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
      })
      const part = (date: Date, type: string) =>
        Number(format.formatToParts(date.getTime()).find((p) => p.type === type)?.value)
      const read = (name: 'getFullYear' | 'getMonth' | 'getDate', type: string, less = 0) =>
        jest.spyOn(Date.prototype, name).mockImplementation(function (this: Date) {
          return part(this, type) - less
        })
      read('getFullYear', 'year')
      read('getMonth', 'month', 1)
      read('getDate', 'day')
    }
    afterEach(() => jest.restoreAllMocks())

    it('keeps a Saturday night workout in its own week after the clocks change', () => {
      from('America/Los_Angeles')
      // Two a week. The clocks go forward on Sunday, March 8, after a finish
      // at 11:30 on Saturday night.
      const rows = finishes(
        ['2026-02-25T17:00Z', '2026-02-27T17:00Z', '2026-03-03T17:00Z', '2026-03-08T07:30Z'].map(
          Date.parse
        )
      )
      const overview = overviewOf(rows, {
        plan: { userProgramId: 'now', workoutsPerWeek: 2 },
        now: new Date('2026-03-09T19:00Z'),
      })
      expect(overview?.streak).toBe('2 weeks on plan')
    })

    it('moves a workout to its day where the athlete is now', () => {
      const rows = finishes([Date.parse('2026-10-05T18:00Z'), Date.parse('2026-11-01T05:30Z')])
      const month = 2026 * 12 + 10
      const november = (timeZone: string) => {
        from(timeZone)
        const done = overviewOf(rows)?.doneByMonth.get(month) ?? 0
        const listed = toHistorySessions(rows).filter((s) => monthOf(s.day) === month).length
        jest.restoreAllMocks()
        return [done, listed]
      }
      expect([november('America/Los_Angeles'), november('America/New_York')]).toEqual([
        [0, 0],
        [1, 1],
      ])
    })
  })
})

describe('the blocks History loads in', () => {
  it('run without a gap from the first workout to now', () => {
    const first = time(1, 5)
    const blocks = historyBlocks(first, NOW.getTime())
    const ranges = blocks.map(blockRange)
    expect(ranges[0].from <= first && ranges[ranges.length - 1].to > NOW.getTime()).toBe(true)
    expect(ranges.slice(1).map((r) => r.from)).toEqual(ranges.slice(0, -1).map((r) => r.to))
    expect(blocks).toHaveLength(5)
  })

  it('include the next one a day early, for a phone whose clock runs behind', () => {
    const edge = 250 * HISTORY_BLOCK_MS
    expect(historyBlocks(edge - 1000, edge - 1000)).toEqual([249, 250])
    expect(historyBlocks(edge + 5, edge - 2 * 24 * 60 * 60 * 1000)).toEqual([249])
  })

  it('say which months need them', () => {
    const [block] = historyBlocks(time(6, 15), time(6, 15))
    const { from, to } = blockRange(block)
    expect(monthNeedsBlock(monthOf(dayOf(from)), dayOf(to), [block])).toBe(true)
    // Its days are all still to come
    expect(monthNeedsBlock(monthOf(dayOf(from)), dayOf(from) - 2, [block])).toBe(false)
    expect(monthNeedsBlock(monthOf(dayOf(to)) + 2, dayOf(to) + 90, [block])).toBe(false)
    expect(monthNeedsBlock(monthOf(dayOf(from)), dayOf(to), [])).toBe(false)
  })

  it('leave out the month whose grid only borrows a day from them', () => {
    // A block's last instant, and the first day after it
    const block = historyBlocks(time(6, 15), time(6, 15))[0]
    const { to } = blockRange(block)
    const last = dayOf(to - 1)
    expect(daysNeedBlock(last, last, [block])).toBe(true)
    expect(daysNeedBlock(last + 1, last + 40, [block])).toBe(false)
    expect(daysNeedBlock(last - 3, last + 40, [block])).toBe(true)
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

  it('names a month that did not load without counting it', () => {
    const month = monthOf(day(10, 1))
    expect(historyList({ ...base, month, sessions: undefined, done: null })).toMatchObject({
      title: 'October',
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
    expect(historyDayLabel(day(11, 20), TODAY, undefined)).toBe(
      "Friday, November 20. These workouts didn't load."
    )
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
