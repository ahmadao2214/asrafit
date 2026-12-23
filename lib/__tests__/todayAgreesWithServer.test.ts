/**
 * Today, through the app's own reading of the server's answers: the server's
 * functions run for real, and `todayFrom` turns what they return into the
 * board and Up next. The first Up next is the workout the server offers once
 * today's is done. The one exception is a missed workout listed first when the
 * next day has one of its own: Today offers that day's.
 */
import { api } from '../../convex/_generated/api'
import { at, clock, dayOf, setup, useClock } from '../../jest/trainingDaysFixture'
import { todayFrom } from '../trainingScreens'

useClock()

type Athlete = Awaited<ReturnType<typeof setup>>

/** What Today shows on a day of January 2030: "W1D1 done" or "Rest day", then Up next. */
async function shown({ me, calendar, today, status }: Athlete, day: number) {
  clock.now = at(day)
  const state = await me.query(api.userPrograms.getCurrentProgramState, {})
  const workout = await today(day)
  const checkIn = await status()
  const { calendarData } = await calendar(day)
  const data = todayFrom({
    now: new Date(at(day)),
    state,
    workout: workout as Parameters<typeof todayFrom>[0]['workout'],
    todaySession: null,
    calendar: calendarData,
    checkInPhase: checkIn?.reassessmentPending ? checkIn.pendingForPhase : null,
  })
  return {
    board: data.workout ? `${data.workout.name}${data.workout.done ? ' done' : ''}` : 'Rest day',
    upNext: data.upcoming!.map((u) => `${u.dayShort} ${u.date} ${u.name}`),
    slots: data.upcoming!.map((u) => u.slot),
    checkIn: data.checkIn?.next ?? null,
  }
}

describe("Today and the server's calendar", () => {
  it('offers a new athlete the first workout before its day, and lists the ones after it', async () => {
    // Signed up on Tuesday, training Monday, Wednesday and Friday
    const athlete = await setup(undefined, { start: 8 })
    expect(await shown(athlete, 8)).toMatchObject({
      board: 'W1D1',
      upNext: ['FRI 11 W1D2', 'MON 14 W1D3'],
    })
  })

  it("after Monday's missed workout on Wednesday, Wednesday's own comes first", async () => {
    const athlete = await setup(undefined)
    await athlete.train('W1D1', 7)
    await athlete.train('W1D2', 9)
    await athlete.train('W1D3', 11)
    // Monday 14 is missed
    expect(await shown(athlete, 16)).toMatchObject({
      board: 'W2D1',
      upNext: ['WED 16 W2D2', 'FRI 18 W2D3'],
    })
    await athlete.train('W2D1', 16)
    expect(await shown(athlete, 16)).toMatchObject({
      board: 'W2D1 done',
      upNext: ['WED 16 W2D2', 'FRI 18 W2D3'],
    })
    // Left undone, it is what the server offers the next day
    expect(await shown(athlete, 17)).toMatchObject({
      board: 'W2D2',
      upNext: ['FRI 18 W2D3', 'MON 21 W3D1'],
    })
  })

  it('lists a missed workout first, though tomorrow offers the one moved there', async () => {
    const athlete = await setup(undefined)
    await athlete.train('W1D1', 7)
    await athlete.train('W1D2', 9)
    await athlete.train('W1D3', 11)
    // Monday 14 and Wednesday 16 are missed. On Friday the athlete does Monday's
    // and moves Friday's own to Saturday
    await athlete.move(2, 3, 19, 18)
    await athlete.train('W2D1', 18)
    expect(await shown(athlete, 18)).toMatchObject({
      board: 'W2D1 done',
      upNext: ['WED 16 W2D2', 'SAT 19 W2D3'],
    })
    expect(await shown(athlete, 19)).toMatchObject({ board: 'W2D3' })
  })

  it('is a rest day between workouts, naming the next one', async () => {
    const athlete = await setup(undefined)
    await athlete.train('W1D1', 7)
    expect(await shown(athlete, 8)).toMatchObject({
      board: 'Rest day',
      upNext: ['WED 9 W1D2', 'FRI 11 W1D3'],
      checkIn: null,
    })
    expect((await athlete.today(9))?.name).toBe('W1D2')
  })

  it("starts the copy a rest day names, not the phase's other one, and nothing else", async () => {
    const athlete = await setup(undefined, { weeksPerPhase: 5 })
    await athlete.train('W1D1', 7)
    await athlete.train('W1D2', 9)
    await athlete.train('W1D3', 11)
    // Weeks 2 and 3 repeat a workout. Week 2's first goes to Sunday, February 3
    await athlete.move(2, 1, 34, 12)
    await athlete.train('W2D2', 16)
    await athlete.train('W2D3', 18)
    const { board, upNext, slots } = await shown(athlete, 20)
    expect([board, upNext[0]]).toEqual(['Rest day', 'MON 21 W2D1'])
    expect(slots[0]).toEqual({ phase: 'GPP', week: 3, day: 1 })

    const before = await athlete.lines(20)
    const started = await athlete.me.mutation(api.gppWorkoutSessions.startSession, {
      ...dayOf(20),
      templateId: athlete.templates.W2D1,
      slot: slots[0],
    })
    expect(started.slot).toEqual(slots[0])
    expect(await athlete.lines(20)).toEqual(before)
    await athlete.finish(started.sessionId)
    const done = (await athlete.shown(20)).filter((w) => w.on === 20)
    expect(done).toEqual([expect.objectContaining({ week: 3, day: 1, isCompleted: true })])
    // Week 2's copy is still to do, on the day it was moved to
    expect((await athlete.shown(20)).find((w) => w.on === 34)).toMatchObject({
      week: 2,
      isCompleted: false,
    })
  })

  it('after an early check-in, rests until the next phase starts, with the check-in card gone', async () => {
    const athlete = await setup(undefined, { weeksPerPhase: 1, days: [1, 3, 5] })
    await athlete.train('W1D1', 7)
    await athlete.train('W1D2', 8)
    await athlete.train('W1D3', 9)
    // Build is finished two days early: the check-in waits, and nothing is left to start
    expect(await shown(athlete, 9)).toMatchObject({
      board: 'W1D3 done',
      upNext: [],
      checkIn: 'Train',
    })
    expect(await shown(athlete, 10)).toMatchObject({
      board: 'W1D3 done',
      upNext: [],
      checkIn: 'Train',
    })
    await athlete.checkIn(10)
    const train = {
      board: 'Rest day',
      upNext: ['MON 14 SPP W1D1', 'WED 16 SPP W1D2'],
      checkIn: null,
    }
    expect(await shown(athlete, 10)).toMatchObject(train)
    expect(await shown(athlete, 13)).toMatchObject(train)
    expect(await shown(athlete, 14)).toMatchObject({ board: 'SPP W1D1' })
  })

  it("never lists a finished phase's missed workouts, which Today won't offer again", async () => {
    const athlete = await setup(undefined)
    await athlete.endPhase('GPP')
    await athlete.checkIn(34)
    const { board, upNext } = await shown(athlete, 35)
    expect(
      [board, ...upNext].filter((line) => !line.includes('SPP') && line !== 'Rest day')
    ).toEqual([])
  })
})
