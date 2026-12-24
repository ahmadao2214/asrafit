import {
  HISTORY_BLOCK_MS,
  blockRange,
  daysNeedBlock,
  historyBlocks,
  historySessionTarget,
  toHistorySessions,
  type HistorySessionRow,
} from '../historyScreen'
import { dayOf } from '../monthCalendar'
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
  lifts: [],
  ...overrides,
})

// Thu Nov 26 2026, noon local
const NOW = new Date(2026, 10, 26, 12)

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
        at: time(11, 25, 9, 45),
        day: day(11, 25),
        dateLabel: 'Wed, Nov 25',
        minutes: 45,
        phase: 'Build',
        status: 'done',
      },
    ])
  })

  it('says the year of a workout from another one', () => {
    const label = (today: number) => toHistorySessions([row({})], null, today)[0].dateLabel
    expect(label(day(12, 9))).toBe('Wed, Nov 25')
    expect(label(day(12, 9) + 365)).toBe('Wed, Nov 25, 2026')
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

  it('say which days need them', () => {
    // A block's last instant, and the first day after it
    const block = historyBlocks(time(6, 15), time(6, 15))[0]
    const { to } = blockRange(block)
    const last = dayOf(to - 1)
    expect(daysNeedBlock(last, last, [block])).toBe(true)
    expect(daysNeedBlock(last + 1, last + 40, [block])).toBe(false)
    expect(daysNeedBlock(last - 3, last + 40, [block])).toBe(true)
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
