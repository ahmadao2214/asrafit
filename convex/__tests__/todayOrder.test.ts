import { api, internal } from '../_generated/api'
import type { WorkoutSlot } from '../trainingDays'
import { at, clock, dayOf, iso, setup, useClock } from '../../jest/trainingDaysFixture'

useClock()

/**
 * What Today shows, one test per rule in docs/training-calendar/SPEC.md. The
 * athlete trains Monday, Wednesday and Friday from January 7.
 */
type Athlete = Awaited<ReturnType<typeof setup>>

/** "W1D1", "W1D1 done", or "rest" when there is no workout. */
const says = async (s: Athlete, day: number) => {
  clock.now = at(day)
  const today = await s.today(day)
  return today ? `${today.name}${today.done ? ' done' : ''}` : 'rest'
}
const startSlot = (s: Athlete, name: string, slot: WorkoutSlot | undefined, day: number) => {
  clock.now = at(day)
  return s.me.mutation(api.gppWorkoutSessions.startSession, {
    templateId: s.templates[name],
    ...(slot && { slot }),
    ...dayOf(day),
  })
}
const build = (week: number, day: number) => ({ phase: 'GPP' as const, week, day })

describe('what Today shows, first match first', () => {
  it('1: the workout in progress, whatever else is there', async () => {
    const s = await setup(undefined)
    await s.train('W1D1', 7)
    await s.move(2, 1, 9, 7)
    await s.start('W1D3', 9)
    expect(await s.today(9)).toMatchObject({ name: 'W1D3', done: false, _isInProgress: true })
  })

  it('2: the workout an older app picked for today, before one moved onto it', async () => {
    const s = await setup(undefined)
    await s.train('W1D1', 7)
    await s.move(2, 1, 8, 7)
    clock.now = at(8)
    await s.me.mutation(api.scheduleOverrides.setTodayFocus, { templateId: s.templates.W1D3 })
    expect(await says(s, 8)).toBe('W1D3')
    // The pick lasts for that day
    expect(await says(s, 9)).toBe('W2D1')
  })

  it('3: a workout moved onto today, from any week, before a missed or a finished one', async () => {
    const s = await setup(undefined)
    await s.train('W1D1', 7)
    await s.move(3, 2, 10, 7)
    // Wednesday's was missed
    expect(await says(s, 10)).toBe('W3D2')
    await s.train('W3D2', 10)
    expect(await says(s, 10)).toBe('W3D2 done')
  })

  it('4: the workout finished today, not the next one, even when older ones are open', async () => {
    const s = await setup(undefined)
    await s.train('W1D1', 17)
    expect(await s.today(17)).toMatchObject({ name: 'W1D1', done: true, slot: build(1, 1) })
    expect(await says(s, 18)).toBe('W1D2')
  })

  it('4: the last of two finished today', async () => {
    const s = await setup(undefined)
    await s.train('W1D2', 9)
    clock.now = at(9, 15)
    const { sessionId } = await s.me.mutation(api.gppWorkoutSessions.startSession, {
      ...dayOf(9),
      templateId: s.templates.W1D1,
    })
    await s.finish(sessionId)
    expect(await s.today(9)).toMatchObject({ name: 'W1D1', done: true })
  })

  it("4: the last phase's workout, on the day its check-in opened the next one", async () => {
    const s = await setup(undefined, { weeksPerPhase: 1 })
    for (const [name, day] of [
      ['W1D1', 7],
      ['W1D2', 9],
      ['W1D3', 11],
    ] as const)
      await s.train(name, day)
    await s.checkIn(11)
    expect(await says(s, 11)).toBe('W1D3 done')
    // Train starts on its own first day
    expect([await says(s, 12), await says(s, 14)]).toEqual(['rest', 'SPP W1D1'])
  })

  it('4: doing a finished workout again is not the one for today', async () => {
    const s = await setup(undefined)
    await s.train('W1D1', 7)
    await s.train('W1D1', 9)
    expect(await says(s, 9)).toBe('W1D2')
  })

  it('5: the oldest unfinished one by its date, and the missed one before today’s', async () => {
    const s = await setup(undefined)
    await s.train('W1D1', 7)
    expect(await says(s, 9)).toBe('W1D2')
    expect(await says(s, 11)).toBe('W1D2')
    // Moved behind Friday's, it is no longer the oldest
    await s.move(1, 2, 12, 9)
    expect(await says(s, 11)).toBe('W1D3')
    // Both missed by Sunday, Friday's first
    expect(await says(s, 13)).toBe('W1D3')
  })

  it('5: an athlete two weeks behind gets the first one missed, then the next', async () => {
    const s = await setup(undefined)
    for (const [name, day] of [
      ['W1D1', 7],
      ['W1D2', 9],
    ] as const)
      await s.train(name, day)
    for (const [i, name] of ['W1D3', 'W2D1', 'W2D2'].entries()) {
      expect(await says(s, 25 + i)).toBe(name)
      await s.train(name, 25 + i)
      expect(await says(s, 25 + i)).toBe(`${name} done`)
    }
  })

  it('6: no workout on a rest day, or before the next one is due', async () => {
    const s = await setup(undefined)
    await s.train('W1D1', 7)
    expect(await says(s, 8)).toBe('rest')
    // Wednesday's done early on Tuesday leaves Wednesday free
    await s.train('W1D2', 8)
    expect(await says(s, 9)).toBe('rest')
    expect(await says(s, 11)).toBe('W1D3')
  })
})

describe('the two exceptions', () => {
  it('a new athlete gets the first workout before its day, unless they moved it', async () => {
    const signsUpOnSaturday = () => setup(undefined, { start: 5 })
    const s = await signsUpOnSaturday()
    expect(await s.lines(5)).toContain('7 W1D1')
    expect(await says(s, 5)).toBe('W1D1')
    await s.train('W1D1', 5)
    expect(await says(s, 6)).toBe('rest')

    const later = await signsUpOnSaturday()
    await later.move(1, 1, 8, 5)
    expect(await says(later, 5)).toBe('rest')
    expect(await says(later, 8)).toBe('W1D1')
  })

  it('is only for the first block: a repeat waits for its first day', async () => {
    const s = await setup(undefined)
    await s.endPhase('GPP')
    await s.checkIn(31, 'repeat')
    expect(await s.lines(31)).toContain('32 W1D1')
    expect(await says(s, 31)).toBe('rest')
    expect(await says(s, 32)).toBe('W1D1')
  })

  it('a finished phase keeps showing its last workout, done, with the check-in', async () => {
    const s = await setup(undefined, { weeksPerPhase: 1 })
    for (const [name, day] of [
      ['W1D1', 7],
      ['W1D2', 9],
      ['W1D3', 11],
    ] as const)
      await s.train(name, day)
    expect((await s.status())?.reassessmentPending).toBe(true)
    expect([await says(s, 11), await says(s, 12), await says(s, 20)]).toEqual(
      Array(3).fill('W1D3 done')
    )
  })
})

describe('Today follows a moved workout', () => {
  it("Monday's moved two weeks out: the next planned one, then the moved one on its day", async () => {
    const s = await setup(undefined)
    await s.move(1, 1, 22, 7)
    expect(await says(s, 7)).toBe('rest')
    for (const [name, day] of [
      ['W1D2', 9],
      ['W1D3', 11],
      ['W2D1', 14],
      ['W2D2', 16],
      ['W2D3', 18],
      ['W3D1', 21],
      ['W1D1', 22],
      ['W3D2', 23],
    ] as const) {
      expect(await says(s, day)).toBe(name)
      await s.train(name, day)
      expect(await says(s, day)).toBe(`${name} done`)
    }
  })

  it('left from the phase before, on the day it was moved to', async () => {
    const s = await setup(undefined)
    await s.endPhase('GPP')
    await s.move(4, 3, 36, 32)
    await s.checkIn(32)
    expect(await says(s, 35)).toBe('SPP W1D1')
    expect(await says(s, 36)).toBe('W4D3')
  })

  it('Today, the calendar and the assistant name the same workout, day by day', async () => {
    const s = await setup(undefined, { weeksPerPhase: 2 })
    await s.move(1, 1, 15, 7)
    await s.move(1, 2, 18, 7)
    await s.move(2, 2, 23, 7)
    const tool = (day: number) =>
      s.t.query(internal.chatHands.readToday, { clerkId: 'clerk_d', ...dayOf(day) })
    const wrong: string[] = []
    for (let day = 7; day <= 23; day++) {
      const here = (await s.shown(day)).find((w) => w.on === day && !w.isLocked)?.name
      const before = [await says(s, day), await tool(day)] as const
      if (before[0] !== (here ?? 'rest') || before[1].name !== (here ?? null))
        wrong.push(`${iso(day)}: ${here}, ${before[0]}, ${before[1].name}`)
      if (!here) continue
      await s.train(here, day)
      const after = [await says(s, day), await tool(day)] as const
      if (after[0] !== `${here} done` || after[1].name !== here || after[1].status !== 'finished')
        wrong.push(`${iso(day)}: ${here} done, ${after[0]}, ${after[1].status}`)
    }
    expect(wrong).toEqual([])
    expect((await s.status())?.reassessmentPending).toBe(true)
  })
})

it("the assistant's equipment preview names the oldest one missed, from any week", async () => {
  const s = await setup(undefined)
  await s.train('W1D1', 7)
  // Week 1's Wednesday was missed, and the plan has moved on to week 2
  await s.train('W1D3', 11)
  await s.train('W2D1', 14)
  await s.t.run((ctx) => ctx.db.patch(s.programId, { currentWeek: 2, currentDay: 2 }))
  clock.now = at(15)
  const preview = await s.t.query(internal.chatChanges.previewEquipment, {
    clerkId: 'clerk_d',
    setup: 'bodyweight',
  })
  expect(preview).toMatchObject({ valid: true, nextWorkout: { name: 'W1D2' } })
})

describe('a workout that repeats: weeks 2 and 3 of a five-week phase', () => {
  /** Week 1 done, and week 2's first workout moved behind week 3's copy of it. */
  const moved = async () => {
    const s = await setup(undefined, { weeksPerPhase: 5 })
    for (const [name, day] of [
      ['W1D1', 7],
      ['W1D2', 9],
      ['W1D3', 11],
    ] as const)
      await s.train(name, day)
    await s.move(2, 1, 40, 14)
    for (const [day, on] of [
      [2, 16],
      [3, 18],
    ])
      await s.finish((await startSlot(s, `W2D${day}`, build(2, day), on)).sessionId)
    return s
  }
  const openCopies = async (s: Athlete, day: number) =>
    (await s.shown(day)).flatMap((w) =>
      w.name === 'W2D1' && !w.isCompleted ? [`${w.on} week ${w.week}`] : []
    )

  it("Today names week 3's copy, and starting it finishes that one", async () => {
    const s = await moved()
    const today = await s.today(21)
    expect(today).toMatchObject({ name: 'W2D1', slot: build(3, 1), done: false })
    await s.finish((await startSlot(s, 'W2D1', today!.slot!, 21)).sessionId)
    expect(await s.today(21)).toMatchObject({ name: 'W2D1', slot: build(3, 1), done: true })
    expect(await openCopies(s, 21)).toEqual(['40 week 2'])
    expect(await s.today(40)).not.toMatchObject({ done: true })
  })

  it("starting week 2's copy leaves week 3's open", async () => {
    const s = await moved()
    await s.finish((await startSlot(s, 'W2D1', build(2, 1), 20)).sessionId)
    expect(await s.today(20)).toMatchObject({ slot: build(2, 1), done: true })
    expect(await openCopies(s, 20)).toEqual(['21 week 3'])
  })

  it("a workout picked and finished today stays done: the pick isn't the next week's copy", async () => {
    const s = await setup(undefined, { weeksPerPhase: 5 })
    for (const [name, day] of [
      ['W1D1', 7],
      ['W1D2', 9],
      ['W1D3', 11],
      ['W2D1', 14],
      // Wednesday's, on Friday
      ['W2D2', 18],
    ] as const)
      await s.train(name, day)
    // Then Friday's own, from Program: the app also picks it for today
    await s.me.mutation(api.scheduleOverrides.setTodayFocus, { templateId: s.templates.W2D3 })
    const pickedAt = clock.now
    const { sessionId } = await s.me.mutation(api.gppWorkoutSessions.startSession, {
      ...dayOf(18),
      templateId: s.templates.W2D3,
      slot: build(2, 3),
    })
    await s.finish(sessionId)
    expect(clock.now).toBeGreaterThan(pickedAt)
    expect(await s.today(18)).toMatchObject({ name: 'W2D3', slot: build(2, 3), done: true })
    expect(await says(s, 21)).toBe('W2D1')
  })

  it("doing week 2's copy again leaves week 3's picked", async () => {
    const s = await setup(undefined, { weeksPerPhase: 5 })
    for (const [name, day] of [
      ['W1D1', 7],
      ['W1D2', 9],
      ['W1D3', 11],
      ['W2D1', 14],
      ['W2D2', 16],
      ['W2D3', 18],
    ] as const)
      await s.train(name, day)
    clock.now = at(19)
    await s.me.mutation(api.scheduleOverrides.setTodayFocus, { templateId: s.templates.W2D3 })
    expect(await s.today(19)).toMatchObject({ slot: build(3, 3), done: false })
    await s.finish((await startSlot(s, 'W2D3', build(2, 3), 19)).sessionId)
    expect(await s.today(19)).toMatchObject({ slot: build(3, 3), done: false })
  })

  it('an older app that names no slot still starts and finishes it', async () => {
    const s = await moved()
    const today = await s.today(21)
    const started = await startSlot(s, today!.name, undefined, 21)
    expect(started.sessionId).toBeDefined()
    await s.finish(started.sessionId)
    // As before, it fills the earliest open copy
    expect(await openCopies(s, 21)).toEqual(['21 week 3'])
    expect(await says(s, 21)).toBe('W2D1 done')
  })
})
