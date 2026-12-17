import {
  groupHistoryWeeks,
  historySessionTarget,
  historySummary,
  toHistorySessions,
  type HistorySessionRow,
} from '../historyScreen'
import { workoutReviewData } from '../workoutScreens'

const row = (overrides: Partial<HistorySessionRow>): HistorySessionRow => ({
  _id: 's1',
  // Wed Nov 25 2026, 9am local
  startedAt: new Date(2026, 10, 25, 9).getTime(),
  status: 'completed',
  templateName: 'Lower Body Foundation',
  templateSnapshot: { name: 'Lower Body Foundation', phase: 'GPP' },
  totalDurationSeconds: 45 * 60,
  ...overrides,
})

// Thu Nov 26 2026, noon local: the week runs Sun Nov 22 to Sat Nov 28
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
        dateLabel: 'Wed, Nov 25',
        minutes: 45,
        phase: 'Build',
        status: 'done',
      },
    ])
  })

  it('leaves out the session Today resumes', () => {
    expect(toHistorySessions([row({ status: 'in_progress' })], 's1')).toEqual([])
  })

  it('reads every other session in progress as not finished', () => {
    // Today resumes one session; a second live one must not stay invisible
    const sessions = toHistorySessions(
      [
        row({ _id: 'resume', status: 'in_progress' }),
        row({
          _id: 'extra',
          status: 'in_progress',
          startedAt: new Date(2026, 10, 24, 9).getTime(),
        }),
      ],
      'resume'
    )
    expect(sessions.map((s) => [s.id, s.status])).toEqual([['extra', 'not-finished']])
  })

  it('lists a session in progress as not finished when Today has nothing to resume', () => {
    expect(toHistorySessions([row({ status: 'in_progress' })], null).map((s) => s.status)).toEqual([
      'not-finished',
    ])
  })

  it('leaves the minutes off a session that never finished', () => {
    const [session] = toHistorySessions([
      row({ status: 'in_progress', totalDurationSeconds: undefined }),
    ])
    expect(session.minutes).toBeNull()
  })

  it('only hides an in-progress row, never a finished one that shares the id', () => {
    expect(toHistorySessions([row({ status: 'completed' })], 's1').map((s) => s.status)).toEqual([
      'done',
    ])
  })

  it('reads an abandoned session as not finished', () => {
    expect(toHistorySessions([row({ status: 'abandoned' })])[0].status).toBe('not-finished')
  })

  it('falls back to the template name and phase when there is no snapshot', () => {
    const [session] = toHistorySessions([
      row({ templateSnapshot: undefined, templateName: 'Upper Push/Pull', phase: 'SSP' }),
    ])
    expect([session.name, session.phase]).toEqual(['Upper Push/Pull', 'Sharpen'])
  })

  it('leaves the phase off when neither the snapshot nor the template has one', () => {
    expect(
      toHistorySessions([row({ templateSnapshot: null, phase: undefined })])[0].phase
    ).toBeNull()
  })

  it('sorts newest first', () => {
    const ids = toHistorySessions([
      row({ _id: 'old', startedAt: new Date(2026, 10, 20).getTime() }),
      row({ _id: 'new', startedAt: new Date(2026, 10, 25).getTime() }),
    ]).map((s) => s.id)
    expect(ids).toEqual(['new', 'old'])
  })
})

describe('groupHistoryWeeks', () => {
  it('groups by Sunday-to-Saturday week: This week, Last week, then Week of a Sunday', () => {
    const weeks = groupHistoryWeeks(
      [
        row({ _id: 'mon', startedAt: new Date(2026, 10, 23, 8).getTime() }),
        row({ _id: 'wed', startedAt: new Date(2026, 10, 25, 8).getTime() }),
        row({ _id: 'sun', startedAt: new Date(2026, 10, 22, 20).getTime() }),
        row({ _id: 'sat', startedAt: new Date(2026, 10, 21, 20).getTime() }),
        row({ _id: 'old', startedAt: new Date(2026, 10, 11, 8).getTime() }),
      ],
      NOW
    )
    expect(weeks.map((w) => [w.label, w.sessions.map((s) => s.id)])).toEqual([
      ['This week', ['wed', 'mon', 'sun']],
      ['Last week', ['sat']],
      ['Week of Nov 8', ['old']],
    ])
  })

  it('starts a new week on Sunday: on Mon Nov 30 a Sunday Nov 29 session is this week', () => {
    const monday = new Date(2026, 10, 30, 9)
    const weeks = groupHistoryWeeks(
      [
        row({ _id: 'sun', startedAt: new Date(2026, 10, 29, 18).getTime() }),
        row({ _id: 'sat', startedAt: new Date(2026, 10, 28, 18).getTime() }),
        row({ _id: 'sun-before', startedAt: new Date(2026, 10, 22, 7).getTime() }),
        row({ _id: 'sat-before', startedAt: new Date(2026, 10, 21, 7).getTime() }),
      ],
      monday
    )
    expect(weeks.map((w) => [w.label, w.sessions.map((s) => s.id)])).toEqual([
      ['This week', ['sun']],
      ['Last week', ['sat', 'sun-before']],
      ['Week of Nov 15', ['sat-before']],
    ])
  })

  it('on a Sunday, that Sunday is this week and the day before is last week', () => {
    const sunday = new Date(2026, 10, 29, 23, 30)
    const weeks = groupHistoryWeeks(
      [
        row({ _id: 'sun', startedAt: new Date(2026, 10, 29, 0, 5).getTime() }),
        row({ _id: 'sat', startedAt: new Date(2026, 10, 28, 23, 55).getTime() }),
      ],
      sunday
    )
    expect(weeks.map((w) => [w.label, w.sessions.map((s) => s.id)])).toEqual([
      ['This week', ['sun']],
      ['Last week', ['sat']],
    ])
  })

  it('has no weeks when the only session is the one Today resumes', () => {
    expect(groupHistoryWeeks([row({ status: 'in_progress' })], NOW, 's1')).toEqual([])
  })

  it('puts an extra unfinished session in its week as not finished', () => {
    const weeks = groupHistoryWeeks(
      [row({ _id: 'resume', status: 'in_progress' }), row({ _id: 'extra', status: 'in_progress' })],
      NOW,
      'resume'
    )
    expect(weeks.map((w) => w.sessions.map((s) => [s.id, s.status]))).toEqual([
      [['extra', 'not-finished']],
    ])
  })
})

describe('historySummary', () => {
  it('states workouts done and weeks on plan from two up', () => {
    expect(historySummary({ daysCompleted: 15, weeksOnPlan: 2 }, 15)).toBe(
      '15 workouts done · 2 weeks on plan'
    )
    expect(historySummary({ daysCompleted: 4, weeksOnPlan: 1 }, 4)).toBe('4 workouts done')
  })

  it('counts the rows before the first finished workout', () => {
    expect(historySummary({ daysCompleted: 0, weeksOnPlan: 0 }, 1)).toBe('1 workout logged')
    expect(historySummary(null, 3)).toBe('3 workouts logged')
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
