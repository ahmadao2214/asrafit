import { api } from '../_generated/api'
import { isoDate } from '../athleteClock'
import { addDays, parseDate, PHASES } from '../trainingDays'
import {
  at,
  dayOf,
  FOUR_FROM_WEEK_3,
  iso,
  set,
  setup,
  useClock,
} from '../../jest/trainingDaysFixture'

useClock()

type Athlete = Awaited<ReturnType<typeof setup>>

const phases = async (s: Athlete, on: number) => {
  const { timezoneOffsetMinutes } = dayOf(on)
  const outline = await s.me.query(api.gppWorkoutSessions.getHistoryOutline, {
    timezoneOffsetMinutes,
  })
  return outline!.phases
}

/** The same, worked out from the weeks Program's ruler draws. */
const onProgram = async (s: Athlete, on: number) => {
  const { weekStarts, weeksPerPhase, unlockedPhases } = await s.calendar(on)
  return PHASES.map((phase, i) => ({
    phase,
    from: weekStarts[i * weeksPerPhase],
    to: isoDate(addDays(parseDate(weekStarts[(i + 1) * weeksPerPhase - 1]), 6)),
    locked: !unlockedPhases.includes(phase),
  }))
}

/** History's phases, once Program has been checked to agree. */
const agreed = async (s: Athlete, on: number) => {
  const history = await phases(s, on)
  expect(history).toEqual(await onProgram(s, on))
  return history
}

describe("History's phases are Program's", () => {
  it('runs four weeks each from the first workout, with later ones locked', async () => {
    const s = await setup(undefined)
    // Monday, January 7. Train starts on the 35th from January, Sharpen on the 63rd
    expect(await agreed(s, 7)).toEqual([
      { phase: 'GPP', from: iso(7), to: iso(34), locked: false },
      { phase: 'SPP', from: iso(35), to: iso(62), locked: true },
      { phase: 'SSP', from: iso(63), to: iso(90), locked: true },
    ])
  })

  it.each([
    ['changed from week 3', [FOUR_FROM_WEEK_3], undefined],
    ['changed to start on another weekday', [set('GPP', 2, 17, [0, 4])], undefined],
    ['waiting for the next phase', undefined, [2, 6]],
  ])('follows training days %s', async (_, sets, nextPhaseDays) => {
    await agreed(await setup(sets, { nextPhaseDays }), 22)
  })

  it('moves the locked phases when a workout is moved into them', async () => {
    const s = await setup(undefined)
    const before = await agreed(s, 7)
    // Within Build, then onto Train's third day
    await s.move(1, 2, 24, 7)
    expect(await agreed(s, 7)).toEqual(before)
    await s.move(4, 3, 37, 7)
    const [build, train] = await agreed(s, 7)
    expect(build).toEqual(before[0])
    expect(train.from > before[1].from).toBe(true)
  })

  it('moves the locked phases when a workout is finished late', async () => {
    const s = await setup(undefined)
    const before = await agreed(s, 7)
    await s.train('W1D1', 9)
    expect(await agreed(s, 9)).toEqual(before)
    await s.train('W1D2', 40)
    expect((await agreed(s, 40))[1].from > iso(40)).toBe(true)
  })

  it('puts them back when a workout moved into them was finished before', async () => {
    const s = await setup(undefined)
    const before = await agreed(s, 7)
    await s.move(4, 3, 37, 7)
    await s.train('W4D3', 30)
    expect(await agreed(s, 30)).toEqual(before)
  })

  it('goes by the check-in once a phase has opened', async () => {
    const s = await setup(undefined)
    await s.endPhase('GPP')
    await s.checkIn(41)
    const [, train, sharpen] = await agreed(s, 42)
    expect([train.locked, sharpen.locked]).toEqual([false, true])
    expect(train.from > iso(41)).toBe(true)
  })

  it('has none without the athlete’s own intake, as there is no calendar', async () => {
    const s = await setup(undefined)
    await s.t.run(async (ctx) => {
      const { intakeResponseId } = (await ctx.db.get(s.programId))!
      const userId = await ctx.db.insert('users', {
        email: 'o@example.com',
        name: 'O',
        clerkId: 'clerk_o',
        createdAt: 0,
      })
      await ctx.db.patch(intakeResponseId, { userId })
    })
    expect(await s.me.query(api.workoutCalendar.getFullProgramCalendar, dayOf(7))).toBeNull()
    expect(await phases(s, 7)).toEqual([])
  })
})

describe("what Program's month needs", () => {
  const abandon = async (s: Athlete, name: string, on: number) => {
    const { sessionId } = await s.start(name, on)
    await s.me.mutation(api.gppWorkoutSessions.abandonSession, { sessionId })
    return sessionId
  }

  it('lists a workout never finished on the day it was started, apart from the plan', async () => {
    const s = await setup(undefined)
    const before = (await s.calendar(9)).calendarData
    const sessionId = await abandon(s, 'W1D1', 8)
    const { unfinished, calendarData } = await s.calendar(9)
    expect(unfinished).toEqual([
      {
        sessionId,
        templateId: s.templates.W1D1,
        slot: { phase: 'GPP', week: 1, day: 1 },
        name: 'W1D1',
        date: iso(8),
      },
    ])
    expect(Object.keys(calendarData)).toEqual(Object.keys(before))
    expect(Object.values(calendarData).flatMap((d) => d.workouts.map((w) => w.name))).toEqual(
      Object.values(before).flatMap((d) => d.workouts.map((w) => w.name))
    )
  })

  it('leaves out the workout Today offers to resume, and finished ones', async () => {
    const s = await setup(undefined)
    await s.train('W1D1', 7)
    const quit = await abandon(s, 'W1D2', 9)
    const { sessionId: open } = await s.start('W1D3', 11)
    // An older workout left open beside it, which nothing offers
    const forgotten = await s.t.run(async (ctx) => {
      const { _id, _creationTime, ...session } = (await ctx.db.get(open))!
      return ctx.db.insert('gpp_workout_sessions', { ...session, startedAt: at(10) })
    })
    expect((await s.me.query(api.gppWorkoutSessions.getCurrentSession, {}))?._id).toBe(open)
    expect((await s.calendar(11)).unfinished.map((w) => [w.sessionId, w.date])).toEqual([
      [quit, iso(9)],
      [forgotten, iso(10)],
    ])
  })

  it('keeps to this program and this athlete', async () => {
    const s = await setup(undefined)
    const sessionId = await abandon(s, 'W1D1', 8)
    await s.t.run(async (ctx) => {
      const { _id, _creationTime, ...session } = (await ctx.db.get(sessionId))!
      const { _id: _p, _creationTime: _c, ...program } = (await ctx.db.get(s.programId))!
      const older = await ctx.db.insert('user_programs', program)
      const userId = await ctx.db.insert('users', {
        email: 'o@example.com',
        name: 'O',
        clerkId: 'clerk_o',
        createdAt: 0,
      })
      await ctx.db.insert('gpp_workout_sessions', { ...session, userProgramId: older })
      await ctx.db.insert('gpp_workout_sessions', { ...session, userId })
    })
    expect((await s.calendar(9)).unfinished.map((w) => w.sessionId)).toEqual([sessionId])
  })

  it("uses the athlete's day, and names no slot when none holds the workout", async () => {
    const s = await setup(undefined)
    const sessionId = await abandon(s, 'W1D1', 8)
    await s.t.run(async (ctx) => {
      const { _id, _creationTime, ...template } = (await ctx.db.get(s.templates.W1D1))!
      const templateId = await ctx.db.insert('program_templates', { ...template, gppCategoryId: 3 })
      await ctx.db.patch(sessionId, { templateId, scalingSnapshot: undefined })
    })
    const day = dayOf(8)
    // 13 hours behind the server's noon is still the evening before
    const calendar = await s.me.query(api.workoutCalendar.getFullProgramCalendar, {
      ...day,
      timezoneOffsetMinutes: day.timezoneOffsetMinutes + 13 * 60,
    })
    expect(calendar!.unfinished).toEqual([
      { sessionId, templateId: expect.any(String), name: 'W1D1', date: iso(7) },
    ])
  })

  it('gives a finished workout its session and how long it took, whether or not it has a slot', async () => {
    const s = await setup(undefined)
    await s.train('W1D1', 7)
    await s.train('W1D1', 8)
    const sessions = await s.t.run((ctx) => ctx.db.query('gpp_workout_sessions').collect())
    const rows = await s.shown(8)
    expect(
      rows
        .filter((w) => w.isCompleted)
        .map((w) => [w.on, w.loggedOnly, w.sessionId, w.totalDurationSeconds])
    ).toEqual([
      [7, undefined, sessions[0]._id, 60],
      [8, true, sessions[1]._id, 60],
    ])
    expect(rows.filter((w) => !w.isCompleted && w.sessionId)).toEqual([])
  })
})
