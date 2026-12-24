import { api, internal } from '../_generated/api'
import { SLOT_MOVED_MESSAGE } from '../blockCompletion'
import { PAUSED_SESSION_MESSAGE } from '../../lib/sessionTiming'
import { dateToDayNumber, plannedIn, weekOf } from '../../lib/weeksOnPlan'
import {
  at,
  clock,
  dayOf,
  FOUR_FROM_WEEK_3,
  iso,
  set,
  setup,
  useClock,
  WEEKS_1_AND_2,
  WEEKS_3_AND_4,
} from '../../jest/trainingDaysFixture'

useClock()

describe('a phase that goes from three to four workouts a week', () => {
  it('Today, Start and the calendar agree each day, up to a check-in after 14', async () => {
    const s = await setup([FOUR_FROM_WEEK_3])
    const plan = [...WEEKS_1_AND_2, ...WEEKS_3_AND_4]
    const cursors: string[] = []
    for (const [index, [name, day]] of plan.entries()) {
      clock.now = at(day)
      expect(await s.status()).toMatchObject({ reassessmentPending: false })
      cursors.push(await s.cursor())
      expect((await s.today(day))?.name).toBe(name)
      expect((await s.shown(day)).filter((w) => w.isToday).map((w) => w.name)).toEqual([name])
      const started = await s.start(name, day)
      expect(started.cascadeApplied).toBe(false)
      const session = await s.t.run((ctx) => ctx.db.get(started.sessionId))
      expect(session?.scalingSnapshot?.slotKey).toBe(`GPP-${name[1]}-${name[3]}`)
      const result = await s.me.mutation(api.gppWorkoutSessions.completeSession, {
        sessionId: started.sessionId,
        exercises: session!.exercises,
      })
      expect(result.triggerReassessment ?? false).toBe(index === plan.length - 1)
    }
    expect(cursors).toEqual(plan.map(([name]) => `GPP ${name[1]}.${name[3]}`))
    expect((await s.status())?.completionStats).toMatchObject({
      expected: 14,
      completed: 14,
      completionRate: 1,
    })
    expect(await s.lines(33)).toEqual(plan.map(([name, day]) => `${day} ${name} done`))
    // Nothing is left to offer: not the catalog's day 5
    expect((await s.today(33))?.name).toBe('W4D4')
    const { totalWorkouts, programEndDate, trainingDays } = await s.calendar(33)
    expect(totalWorkouts).toBe(14 + 16 + 16)
    expect(programEndDate).toBe(iso(33 + 56))
    expect(trainingDays).toEqual([1, 2, 4, 6])
    // Four full weeks, each by the days it had
    expect(await s.summary(33)).toMatchObject({
      weeksOnPlan: 4,
      fire: 'burning',
      weeksCompleted: 4,
    })
    expect(await s.me.query(api.workoutCalendar.getProgramCalendarMeta, {})).toMatchObject({
      totalWorkouts: 46,
      programEndDate: iso(89),
      trainingDays: [1, 2, 4, 6],
    })
  })

  it('shows the share done when workouts were skipped', async () => {
    const s = await setup([FOUR_FROM_WEEK_3])
    for (const [name, day] of [...WEEKS_1_AND_2, ['W3D4', 26] as const]) await s.train(name, day)
    await s.endPhase('GPP')
    expect((await s.status())?.completionStats).toMatchObject({
      expected: 14,
      completed: 7,
      completionRate: 0.5,
    })
  })

  it('an installed app’s second request moves the program by the same count', async () => {
    const s = await setup([FOUR_FROM_WEEK_3])
    const plan = [...WEEKS_1_AND_2, ...WEEKS_3_AND_4]
    for (const [name, day] of plan) await s.train(name, day)
    // As if the finished logs were saved and the cursor was not
    const replay = async (count: number) => {
      await s.t.run(async (ctx) => {
        const sessions = await ctx.db.query('gpp_workout_sessions').collect()
        for (const [i, x] of sessions.entries())
          await ctx.db.patch(x._id, { status: i < count ? 'completed' : 'abandoned' })
        await ctx.db.patch(s.programId, {
          currentWeek: 1,
          currentDay: 1,
          reassessmentPendingForPhase: undefined,
        })
      })
      return s.me.mutation(api.userPrograms.advanceToNextDay, { programId: s.programId })
    }
    expect(await replay(6)).toMatchObject({ currentWeek: 3, currentDay: 1, phaseComplete: false })
    expect(await replay(9)).toMatchObject({ currentWeek: 3, currentDay: 4, phaseComplete: false })
    expect(await replay(10)).toMatchObject({ currentWeek: 4, currentDay: 1, phaseComplete: false })
    expect(await replay(13)).toMatchObject({ currentWeek: 4, currentDay: 4, phaseComplete: false })
    expect(await replay(14)).toMatchObject({ currentWeek: 4, currentDay: 4, phaseComplete: true })
  })
})

describe('past weeks when the days change', () => {
  it.each([
    ['more days', [1, 2, 4, 6], ['21 W3D1', '22 W3D2', '24 W3D3', '26 W3D4']],
    ['fewer days', [2], ['22 W3D1']],
    ['different days', [0, 2, 4], ['22 W3D1', '24 W3D2', '27 W3D3']],
  ])('%s: finished workouts keep their dates', async (_, days, week3) => {
    const s = await setup(undefined)
    for (const [name, day] of WEEKS_1_AND_2) if (name !== 'W1D2') await s.train(name, day)
    await s.train('W1D2', 19)
    const before = (await s.lines(20)).filter((line) => parseInt(line) < 21)
    await s.t.run((ctx) =>
      ctx.db.patch(s.programId, { trainingDaySets: [set('GPP', 3, 21, days)] })
    )
    const after = await s.lines(20)
    expect(after.slice(0, 6)).toEqual(before)
    expect(after.slice(6, 6 + days.length)).toEqual(week3)
  })
})

describe('starting a later workout with a record', () => {
  it('shifts the ones between across the change, and leaves the rest', async () => {
    const s = await setup([FOUR_FROM_WEEK_3])
    for (const [name, day] of WEEKS_1_AND_2.slice(0, 5)) await s.train(name, day)
    // On Friday the 18th, W3D2 instead of W2D3
    expect(await s.start('W3D2', 18)).toMatchObject({
      cascadeApplied: true,
      cascadeAffectedSlots: 3,
    })
    expect((await s.lines(18)).slice(5, 10)).toEqual([
      '18 W3D2',
      '21 W2D3',
      '22 W3D1',
      '24 W3D3',
      '26 W3D4',
    ])
  })

  it('finds today’s slot by the new days', async () => {
    const s = await setup([FOUR_FROM_WEEK_3])
    for (const [name, day] of [...WEEKS_1_AND_2, ...WEEKS_3_AND_4.slice(0, 1)])
      await s.train(name, day)
    // Tuesday the 22nd was a rest day before the change
    expect(await s.start('W3D4', 22)).toMatchObject({
      cascadeApplied: true,
      cascadeAffectedSlots: 3,
    })
    expect((await s.lines(22)).slice(7, 11)).toEqual(['22 W3D4', '24 W3D2', '26 W3D3', '28 W4D1'])
  })
})

describe('moves and swaps on both sides of the change', () => {
  it('moves within a week before and a week after', async () => {
    const s = await setup([FOUR_FROM_WEEK_3])
    // To a rest day in week 2; onto another workout's day in week 3
    expect((await s.move(2, 2, 17, 8)).moved?.swappedWith).toBeNull()
    expect((await s.move(3, 4, 21, 8)).moved?.swappedWith).toMatchObject({ week: 3, day: 1 })
    expect((await s.lines(8)).slice(3, 10)).toEqual([
      '14 W2D1',
      '17 W2D2',
      '18 W2D3',
      '21 W3D4',
      '22 W3D2',
      '24 W3D3',
      '26 W3D1',
    ])
  })

  it('refuses a workout the week does not have', async () => {
    const s = await setup([FOUR_FROM_WEEK_3])
    await expect(s.move(2, 4, 17, 8)).rejects.toThrow('Invalid source day')
    const fewer = await setup([set('GPP', 3, 21, [2])])
    await expect(fewer.move(3, 2, 23, 8)).rejects.toThrow('Invalid source day')
    // The 23rd was a training day before the change: nothing is there now
    expect((await fewer.move(3, 1, 23, 8)).moved?.swappedWith).toBeNull()
  })

  it('the chat connector swaps only slots a week has', async () => {
    const s = await setup([FOUR_FROM_WEEK_3])
    const preview = (week: number) =>
      s.t.query(internal.chatHands.previewSwap, {
        clerkId: 'clerk_d',
        slotA: { phase: 'GPP', week, day: 1 },
        slotB: { phase: 'GPP', week, day: 4 },
      })
    expect(await preview(2)).toMatchObject({ valid: false, reason: 'empty_slot' })
    expect(await preview(3)).toMatchObject({ valid: true })
  })

  it('keeps swaps in the weeks that still hold their slots', async () => {
    const s = await setup([set('GPP', 3, 21, [1, 5])])
    // Week 3's third slot is gone, so its swapped workout is too
    await s.swap({ W2D1: 'W2D3', W2D3: 'W2D1', W3D1: 'W3D2', W3D2: 'W3D3', W3D3: 'W3D1' })
    expect((await s.lines(8)).slice(3)).toEqual([
      '14 W2D3',
      '16 W2D2',
      '18 W2D1',
      '21 W3D2',
      '25 W3D3',
      '28 W4D1',
      '32 W4D2',
    ])
  })
})

describe('a phase longer than four weeks, whose weeks share templates', () => {
  // Weeks 2 and 3 of a five-week phase both use the week 2 workouts
  it('credits a workout only one of the two weeks plans to that week', async () => {
    const s = await setup([FOUR_FROM_WEEK_3], { weeksPerPhase: 5 })
    const plan = [
      ...WEEKS_1_AND_2,
      ['W2D1', 21],
      ['W2D2', 22],
      ['W2D3', 24],
      ['W2D4', 26],
      ['W3D1', 28],
      ['W3D2', 29],
      ['W3D3', 31],
      ['W3D4', 33],
      ['W4D1', 35],
      ['W4D2', 36],
      ['W4D3', 38],
      ['W4D4', 40],
    ] as const
    for (const [name, day] of plan) {
      clock.now = at(day)
      expect((await s.today(day))?.name).toBe(name)
      await s.train(name, day)
    }
    const fourth = (await s.shown(40)).filter((w) => w.name === 'W2D4')
    expect(fourth.map((w) => [w.on, w.week, w.isCompleted])).toEqual([[26, 3, true]])
    expect((await s.status())?.completionStats).toMatchObject({ expected: 18, completed: 18 })
  })

  it('doing that workout twice counts once', async () => {
    const s = await setup([FOUR_FROM_WEEK_3], { weeksPerPhase: 5 })
    for (const [name, day] of WEEKS_1_AND_2) await s.train(name, day)
    await s.train('W2D4', 26)
    await s.train('W2D4', 27)
    await s.endPhase('GPP')
    expect((await s.status())?.completionStats).toMatchObject({ expected: 18, completed: 7 })
  })

  it('counts a swapped workout once for each week that holds it', async () => {
    // Two a week from week 3, whose first workout is now week 2's third
    const s = await setup([set('GPP', 3, 21, [1, 4])], { weeksPerPhase: 5 })
    await s.swap({ W3D1: 'W2D3' })
    const plan = [
      ...WEEKS_1_AND_2,
      ['W2D3', 21],
      ['W2D2', 24],
      ['W3D1', 28],
      ['W3D2', 31],
      ['W4D1', 35],
      ['W4D2', 38],
    ] as const
    for (const [name, day] of plan) {
      clock.now = at(day)
      expect((await s.today(day))?.name).toBe(name)
      await s.train(name, day)
    }
    expect((await s.status())?.completionStats).toMatchObject({ expected: 12, completed: 12 })
  })

  it('an extra done before the change does not fill the week that plans it since', async () => {
    const s = await setup(undefined, { weeksPerPhase: 5 })
    await s.train('W2D4', 15)
    await s.change({ trainingDaySets: [FOUR_FROM_WEEK_3] })
    const fourth = (await s.shown(16)).filter((w) => w.name === 'W2D4')
    expect(fourth.map((w) => [w.on, w.isCompleted])).toEqual([
      [15, true],
      [26, false],
    ])
    const { sessionId } = await s.start('W2D4', 26)
    expect((await s.t.run((ctx) => ctx.db.get(sessionId)))?.redo).not.toBe(true)
  })

  it('an extra that saved no week size is judged by the first days', async () => {
    const s = await setup(undefined)
    await s.train('W4D4', 8)
    await s.t.run(async (ctx) => {
      const [session] = await ctx.db.query('gpp_workout_sessions').collect()
      const scalingSnapshot = { ...session.scalingSnapshot!, workoutsInWeek: undefined }
      await ctx.db.patch(session._id, { scalingSnapshot })
    })
    await s.change({ trainingDaySets: [FOUR_FROM_WEEK_3] })
    expect((await s.lines(8)).filter((line) => line.includes('W4D4'))).toEqual([
      '8 W4D4 done',
      '33 W4D4',
    ])
  })

  it('a workout planned in an earlier run does not fill another week once its slot is gone', async () => {
    const s = await setup(undefined, { weeksPerPhase: 5 })
    await s.train('W2D3', 8)
    // Done in week 3 of an earlier run, which had three workouts then
    await s.t.run(async (ctx) => {
      const [session] = await ctx.db.query('gpp_workout_sessions').collect()
      const scalingSnapshot = { ...session.scalingSnapshot!, slotKey: 'GPP-3-3' }
      await ctx.db.patch(session._id, { scalingSnapshot })
    })
    await s.change({ trainingDaySets: [set('GPP', 3, 21, [1, 4])] })
    const third = (await s.shown(8)).filter((w) => w.name === 'W2D3')
    expect(third.map((w) => [w.on, w.isCompleted])).toEqual([
      [8, true],
      [18, false],
    ])
  })

  it('an extra done again in its new slot counts both times, as the program moved on', async () => {
    const s = await setup(undefined, { weeksPerPhase: 5 })
    for (const [name, day] of WEEKS_1_AND_2.slice(0, 4)) await s.train(name, day)
    await s.train('W2D4', 15)
    await s.change({ trainingDaySets: [FOUR_FROM_WEEK_3] })
    const rest = [
      ...WEEKS_1_AND_2.slice(4),
      ['W2D1', 21],
      ['W2D2', 22],
      ['W2D3', 24],
      ['W2D4', 26],
      ...WEEKS_3_AND_4.map(([name, day]) => [name, day + 7] as const),
    ] as const
    // The extra stands for one workout, so the check-in comes one early
    for (const [name, day] of rest.slice(0, -1)) await s.train(name, day)
    expect((await s.status())?.completionStats).toMatchObject({ expected: 18, completed: 18 })
  })

  it('an extra from before sessions saved their slot stays history too', async () => {
    const s = await setup(undefined, { weeksPerPhase: 5 })
    for (const [name, day] of WEEKS_1_AND_2.slice(0, 4)) await s.train(name, day)
    await s.train('W2D4', 15)
    await s.forgetSlots()
    const before = await s.lines(16)
    expect(before.filter((line) => line.endsWith('done'))).toHaveLength(5)
    await s.change({ trainingDaySets: [FOUR_FROM_WEEK_3] })
    const after = await s.lines(16)
    expect(after.filter((line) => line.endsWith('done'))).toEqual(
      before.filter((line) => line.endsWith('done'))
    )
    expect(after).toContain('26 W2D4')
    const { sessionId } = await s.start('W2D4', 26)
    expect((await s.t.run((ctx) => ctx.db.get(sessionId)))?.redo).not.toBe(true)
  })

  it('and counts beside the new slot, as it does with its slot saved', async () => {
    const s = await setup(undefined, { weeksPerPhase: 5 })
    for (const [name, day] of WEEKS_1_AND_2.slice(0, 4)) await s.train(name, day)
    await s.train('W2D4', 15)
    await s.forgetSlots()
    await s.change({ trainingDaySets: [FOUR_FROM_WEEK_3] })
    for (const [name, day] of [
      ...WEEKS_1_AND_2.slice(4),
      ['W2D1', 21],
      ['W2D2', 22],
      ['W2D3', 24],
      ['W2D4', 26],
      ...WEEKS_3_AND_4.slice(0, -1).map(([name, day]) => [name, day + 7] as const),
    ] as const)
      await s.train(name, day)
    expect((await s.status())?.completionStats).toMatchObject({ expected: 18, completed: 18 })
  })

  it('a workout with no saved slot still counts no more often than it did before', async () => {
    const s = await setup(undefined)
    await s.train('W3D1', 8)
    await s.train('W3D1', 9)
    await s.train('W3D1', 10)
    await s.forgetSlots()
    await s.t.run(async (ctx) => {
      for (const session of await ctx.db.query('gpp_workout_sessions').collect())
        await ctx.db.patch(session._id, { redo: undefined })
    })
    await s.endPhase('GPP')
    expect((await s.status())?.completionStats).toMatchObject({ expected: 12, completed: 1 })
    await s.change({ trainingDaySets: [set('GPP', 4, 28, [1, 4])] })
    expect((await s.status())?.completionStats).toMatchObject({ expected: 11, completed: 1 })
  })

  it('choosing days for the next phase leaves this phase’s count alone', async () => {
    const s = await setup(undefined, { weeksPerPhase: 5 })
    // The fourth workout in place of the third, in both weeks that share it
    for (const [name, day] of [
      ...WEEKS_1_AND_2.slice(0, 5),
      ['W2D4', 18],
      ['W2D1', 21],
      ['W2D2', 23],
      ['W2D4', 25],
      ['W3D1', 28],
      ['W3D2', 30],
      ['W3D3', 32],
      ['W4D1', 35],
      ['W4D2', 37],
      ['W4D3', 39],
    ] as const)
      await s.train(name, day)
    const all = { expected: 15, completed: 15 }
    expect((await s.status())?.completionStats).toMatchObject(all)
    await s.change({ nextPhaseDays: [1, 4] })
    expect((await s.status())?.completionStats).toMatchObject(all)
  })

  it('a workout no week plans is a Redo the second time, as before', async () => {
    const s = await setup([FOUR_FROM_WEEK_3])
    await s.train('W1D5', 8)
    const again = await s.start('W1D5', 9)
    expect((await s.t.run((ctx) => ctx.db.get(again.sessionId)))?.redo).toBe(true)
  })
})

describe('one copy of a repeated workout, with a record', () => {
  const gpp = (week: number, day: number) => ({ phase: 'GPP' as const, week, day })
  type Slot = ReturnType<typeof gpp>
  type Program = Awaited<ReturnType<typeof setup>>
  const open = (s: Program, name: string, slot: Slot | undefined, day: number) => {
    clock.now = at(day)
    return s.me.mutation(api.gppWorkoutSessions.startSession, {
      templateId: s.templates[name],
      ...(slot && { slot }),
      ...dayOf(day),
    })
  }
  const preview = (s: Program, name: string, slot: Slot | undefined, day: number) =>
    s.me.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: s.templates[name],
      ...(slot && { slot }),
      ...dayOf(day),
    })
  const review = async (s: Program, name: string, slot: Slot) =>
    (
      await s.me.query(api.gppWorkoutSessions.getLastCompletedSessionForTemplate, {
        templateId: s.templates[name],
        slot,
      })
    )?._id
  const doneWeeks = async (s: Program, name: string, day: number) =>
    (await s.shown(day)).filter((w) => w.name === name && w.isCompleted).map((w) => w.week)

  it('only a week whose days plan the workout has a copy of it', async () => {
    const s = await setup([FOUR_FROM_WEEK_3], { weeksPerPhase: 5 })
    for (const [name, day] of WEEKS_1_AND_2) await s.train(name, day)
    // Week 2 has three workouts and week 3 four, from the same week 2 templates
    await expect(open(s, 'W2D4', gpp(2, 4), 26)).rejects.toThrow(SLOT_MOVED_MESSAGE)
    expect((await preview(s, 'W2D4', gpp(2, 4), 26))?.slot).toBeNull()
    expect((await preview(s, 'W2D4', gpp(3, 4), 26))?.slot).toEqual(gpp(3, 4))
    await s.finish((await open(s, 'W2D4', gpp(3, 4), 26)).sessionId)
    expect(await doneWeeks(s, 'W2D4', 26)).toEqual([3])
  })

  it("shifts the weeks on both sides of the change when a later week's copy starts", async () => {
    const s = await setup([FOUR_FROM_WEEK_3], { weeksPerPhase: 5 })
    for (const [name, day] of WEEKS_1_AND_2.slice(0, 3)) await s.train(name, day)
    // Week 3's second workout, on the day of week 2's first
    const { sessionId, slot } = await open(s, 'W2D2', gpp(3, 2), 14)
    expect(slot).toEqual(gpp(2, 1))
    expect((await s.lines(14)).slice(3, 9)).toEqual([
      '14 W2D2',
      '16 W2D1',
      '18 W2D2',
      '21 W2D3',
      '22 W2D1',
      '24 W2D3',
    ])
    await s.finish(sessionId)
    expect(await doneWeeks(s, 'W2D2', 14)).toEqual([2])
  })

  it.each([
    ['Train', 2],
    ['Build', 3],
  ])('a redo with no slot, begun in %s, is of week %i', async (begun, week) => {
    const s = await setup([FOUR_FROM_WEEK_3], { weeksPerPhase: 5 })
    for (const [name, day] of WEEKS_1_AND_2) await s.train(name, day)
    await s.train('W2D1', 21)
    const own = { 2: await review(s, 'W2D1', gpp(2, 1)), 3: await review(s, 'W2D1', gpp(3, 1)) }
    const moveOn = async () => {
      await s.endPhase('GPP')
      await s.checkIn(41)
    }
    if (begun === 'Train') await moveOn()
    const { sessionId } = await open(s, 'W2D1', undefined, begun === 'Train' ? 42 : 22)
    await s.t.run(async (ctx) => {
      const { scalingSnapshot } = (await ctx.db.get(sessionId))!
      await ctx.db.patch(sessionId, {
        scalingSnapshot: { ...scalingSnapshot!, slotKey: undefined },
      })
    })
    if (begun === 'Build') await moveOn()
    expect((await s.today(42))?.slot).toEqual(gpp(week, 1))
    expect((await preview(s, 'W2D1', undefined, 42))?.scheduledWeek).toBe(week)
    await s.finish(sessionId)
    expect({
      2: await review(s, 'W2D1', gpp(2, 1)),
      3: await review(s, 'W2D1', gpp(3, 1)),
    }).toEqual({ ...own, [week]: sessionId })
  })

  it('an extra stays history when a start names the slot planned since', async () => {
    const s = await setup(undefined)
    await s.train('W4D4', 8)
    await s.change({ trainingDaySets: [FOUR_FROM_WEEK_3] })
    const { sessionId, slot } = await open(s, 'W4D4', gpp(4, 4), 33)
    expect(slot).toEqual(gpp(4, 4))
    expect(await s.t.run((ctx) => ctx.db.get(sessionId))).toMatchObject({
      scalingSnapshot: { slotKey: 'GPP-4-4', workoutsInWeek: 4 },
    })
    await s.finish(sessionId)
    expect((await s.t.run((ctx) => ctx.db.get(sessionId)))?.redo).not.toBe(true)
    expect(await doneWeeks(s, 'W4D4', 33)).toEqual([4, 4])
    // It moved the athlete on both times, so it counts both times
    await s.endPhase('GPP')
    expect((await s.status())?.completionStats).toMatchObject({ expected: 14, completed: 2 })
  })

  it('a named slot saves how many workouts its own week plans, for a redo too', async () => {
    const s = await setup([FOUR_FROM_WEEK_3], { weeksPerPhase: 5 })
    for (const [name, day] of WEEKS_1_AND_2) await s.train(name, day)
    const saved = async (slot: Slot, day: number) => {
      const { sessionId } = await open(s, 'W2D1', slot, day)
      await s.finish(sessionId)
      const session = (await s.t.run((ctx) => ctx.db.get(sessionId)))!
      const { slotKey, workoutsInWeek } = session.scalingSnapshot!
      return [slotKey, workoutsInWeek, !!session.redo]
    }
    expect(await saved(gpp(3, 1), 21)).toEqual(['GPP-3-1', 4, false])
    expect(await saved(gpp(2, 1), 23)).toEqual(['GPP-2-1', 3, true])
  })

  it('a redo never stands for a skipped workout at the check-in', async () => {
    const s = await setup(undefined)
    await s.train('W1D1', 7)
    await s.forgetSlots()
    await s.change({ trainingDaySets: [FOUR_FROM_WEEK_3] })
    await s.finish((await open(s, 'W1D1', gpp(1, 1), 8)).sessionId)
    await s.endPhase('GPP')
    expect((await s.status())?.completionStats).toMatchObject({ expected: 14, completed: 1 })
  })

  it("an extra still open when the days change isn't the new week's copy", async () => {
    const s = await setup(undefined, { weeksPerPhase: 5 })
    const { sessionId } = await s.start('W2D4', 15)
    await s.change({ trainingDaySets: [FOUR_FROM_WEEK_3] })
    const shown = await preview(s, 'W2D4', undefined, 15)
    expect([shown?.scheduledWeek, shown?.slot]).toEqual([2, null])
    expect((await s.today(15))?.slot).toBeNull()
    await expect(open(s, 'W2D4', gpp(3, 4), 15)).rejects.toThrow(PAUSED_SESSION_MESSAGE)
    // Today names no slot, and that resumes it
    expect((await open(s, 'W2D4', undefined, 15)).sessionId).toBe(sessionId)
    await s.finish(sessionId)
    const planned = (await s.shown(16)).filter((w) => w.name === 'W2D4' && !w.loggedOnly)
    expect(planned.map((w) => [w.week, w.isCompleted])).toEqual([[3, false]])
  })
})

describe('check-ins with a record', () => {
  it('a late one starts the next phase from its date with the new days', async () => {
    const s = await setup([FOUR_FROM_WEEK_3])
    for (const [name, day] of [...WEEKS_1_AND_2, ...WEEKS_3_AND_4]) await s.train(name, day)
    const build = await s.lines(33)
    // Conditioning was due on February 4 (35); the check-in is on the 13th (44)
    await s.checkIn(44)
    expect(await s.lines(45)).toEqual(build)
    expect((await s.lines(45, 'SPP')).slice(0, 5)).toEqual([
      '45 SPP W1D1',
      '47 SPP W1D2',
      '49 SPP W1D3',
      '50 SPP W1D4',
      '52 SPP W2D1',
    ])
    clock.now = at(45)
    expect((await s.today(45))?.name).toBe('SPP W1D1')
    expect(await s.start('SPP W1D1', 45)).toMatchObject({ cascadeApplied: false })
  })

  it('copies the first days to the new intake, and the record still decides', async () => {
    const s = await setup([FOUR_FROM_WEEK_3])
    await s.endPhase('GPP')
    await s.checkIn(34)
    const { intakeResponseId, trainingDaySets } = await s.program()
    const intake = await s.t.run((ctx) => ctx.db.get(intakeResponseId))
    expect(intake).toMatchObject({ intakeType: 'reassessment', selectedTrainingDays: [1, 3, 5] })
    expect(trainingDaySets).toEqual([FOUR_FROM_WEEK_3])
    const lines = await s.lines(35)
    expect(lines.slice(0, 7)).toEqual([
      '7 W1D1',
      '9 W1D2',
      '11 W1D3',
      '14 W2D1',
      '16 W2D2',
      '18 W2D3',
      '21 W3D1',
    ])
    await s.endPhase('SPP')
    expect((await s.status())?.completionStats?.expected).toBe(16)
  })

  it('a repeat has the new days from week 1 and counts to 16', async () => {
    const s = await setup([FOUR_FROM_WEEK_3])
    for (const [name, day] of [...WEEKS_1_AND_2, ...WEEKS_3_AND_4]) await s.train(name, day)
    await s.checkIn(34, 'repeat')
    expect(await s.cursor()).toBe('GPP 1.1')
    const open = (await s.lines(35)).filter((line) => !line.endsWith('done'))
    expect(open).toHaveLength(16)
    expect(open.slice(0, 5)).toEqual(['35 W1D1', '36 W1D2', '38 W1D3', '40 W1D4', '42 W2D1'])
    clock.now = at(35)
    expect((await s.today(35))?.name).toBe('W1D1')
    // Three workouts no longer fill week 1
    for (const [name, day] of [
      ['W1D1', 35],
      ['W1D2', 36],
      ['W1D3', 38],
    ] as const)
      await s.train(name, day)
    expect(await s.cursor()).toBe('GPP 1.4')
    // The earlier run's weeks still count by the days they had
    await s.train('W1D4', 40)
    expect(await s.summary(41)).toMatchObject({ weeksOnPlan: 5, fire: 'burning' })
    await s.endPhase('GPP')
    expect((await s.status())?.completionStats).toMatchObject({ expected: 16, completed: 4 })
  })

  it('a new cycle after Sharpen starts with the latest days', async () => {
    const s = await setup([FOUR_FROM_WEEK_3, set('SSP', 2, 70, [2, 5])])
    await s.endPhase('SSP')
    await s.checkIn(95)
    const open = (await s.lines(98)).filter((line) => !line.endsWith('done'))
    expect(open.slice(0, 3)).toEqual(['95 W1D1', '99 W1D2', '102 W2D1'])
    expect(open).toHaveLength(8)
    expect((await s.calendar(98)).totalWorkouts).toBe(24)
  })

  it('days chosen in the last phase wait for the new cycle', async () => {
    const s = await setup(undefined)
    await s.endPhase('SSP')
    const before = await s.lines(80, 'SSP')
    await s.change({ nextPhaseDays: [2] })
    expect(await s.lines(80, 'SSP')).toEqual(before)
    expect((await s.status())?.completionStats?.expected).toBe(12)
    await s.checkIn(95)
    expect(await s.program()).not.toHaveProperty('nextPhaseDays')
    expect((await s.status())?.completionStats?.expected).toBeUndefined()
    expect((await s.calendar(98)).totalWorkouts).toBe(12)
  })

  it('changing a choice for the next phase, then checking in late, keeps the streak', async () => {
    const s = await setup(undefined, { nextPhaseDays: [1, 2, 4, 6] })
    for (const [name, day] of WEEKS_1_AND_2) await s.train(name, day + 7)
    for (const [name, day] of [
      ['W3D1', 28],
      ['W3D2', 30],
      ['W3D3', 32],
      ['W4D1', 35],
      ['W4D2', 37],
      ['W4D3', 39],
    ] as const)
      await s.train(name, day)
    await s.change({ nextPhaseDays: [2, 5] })
    expect(await s.summary(39)).toMatchObject({ weeksOnPlan: 4, fire: 'burning' })
    await s.checkIn(44)
    expect((await s.program()).trainingDaySets).toEqual([
      { ...set('SPP', 1, 44, [2, 5]), checkInAt: at(44, 18) },
    ])
    expect(await s.summary(44)).toMatchObject({ weeksOnPlan: 4, fire: 'burning' })
  })

  it('a repeat adds no finished weeks to the summary', async () => {
    const s = await setup([set('GPP', 4, 28, [1])])
    for (const [name, day] of [
      ...WEEKS_1_AND_2,
      ['W3D1', 21],
      ['W3D2', 23],
      ['W3D3', 25],
      ['W4D1', 28],
    ] as const)
      await s.train(name, day)
    const done = { weeksCompleted: 4, blocksCompleted: 1 }
    expect(await s.summary(34)).toMatchObject(done)
    await s.checkIn(34, 'repeat')
    expect(await s.summary(34)).toMatchObject(done)
  })

  it.each([
    ['Monday, Wednesday and Friday to Friday, Saturday and Sunday', [1, 3, 5], [5, 6, 0]],
    ['Monday and Friday to Monday', [1, 5], [1]],
    ['Friday to Monday', [5], [1]],
  ])('a repeat on the last day leaves the finished weeks alone: %s', async (_, days, next) => {
    const s = await setup(undefined, { days })
    for (let week = 1; week <= 4; week++)
      for (const [i, weekday] of days.entries())
        await s.train(`W${week}D${i + 1}`, weekday + 7 * week - 1)
    const done = { weeksCompleted: 4, blocksCompleted: 1, weeksOnPlan: 4, fire: 'burning' }
    expect(await s.summary(32)).toMatchObject(done)
    await s.change({ nextPhaseDays: next })
    await s.checkIn(32, 'repeat')
    expect(await s.summary(32)).toMatchObject(done)
    expect(await s.summary(35)).toMatchObject(done)
  })

  it('a repeat right after a Monday workout keeps that week and its streak', async () => {
    const s = await setup(undefined, { days: [1] })
    for (const [week, day] of [7, 14, 21, 28].entries()) await s.train(`W${week + 1}D1`, day)
    const done = { weeksCompleted: 4, blocksCompleted: 1, weeksOnPlan: 4, fire: 'burning' }
    expect(await s.summary(28)).toMatchObject(done)
    await s.change({ nextPhaseDays: [1, 3, 5] })
    await s.checkIn(28, 'repeat')
    expect((await s.program()).trainingDaySets).toEqual([
      { ...set('GPP', 1, 28, [1, 3, 5]), checkInAt: at(28, 18) },
    ])
    expect(await s.summary(28)).toMatchObject(done)
    expect(await s.summary(35)).toMatchObject(done)
    // The week after it is judged by all three: one of them is short
    await s.train('W1D1', 35)
    expect(await s.summary(42)).toMatchObject({ weeksOnPlan: 4, fire: 'low' })
  })

  it('History keeps it too in an app that sends no offset, and for a finish without a time', async () => {
    const s = await setup(undefined, { days: [1] })
    for (const [week, day] of [7, 14, 21, 28].entries()) await s.train(`W${week + 1}D1`, day)
    await s.change({ nextPhaseDays: [1, 3, 5] })
    await s.checkIn(28, 'repeat')
    const target = async (args: { timezoneOffsetMinutes?: number }) => {
      const { plannedWeeks } = (await s.me.query(api.gppWorkoutSessions.getHistoryOutline, args))!
      return plannedIn(plannedWeeks!, weekOf(dateToDayNumber(iso(28))))
    }
    const { timezoneOffsetMinutes } = dayOf(28)
    expect(await target({})).toBe(1)
    await s.t.run(async (ctx) => {
      const last = (await ctx.db.query('gpp_workout_sessions').order('desc').first())!
      await ctx.db.patch(last._id, { completedAt: undefined })
    })
    expect(await target({ timezoneOffsetMinutes })).toBe(1)
  })

  // The first day of a Sunday-to-Saturday week, and the last of a Monday one
  it('a repeat right after a Sunday workout keeps that week and its streak', async () => {
    const s = await setup(undefined, { days: [0], start: 6 })
    for (const [week, day] of [6, 13, 20, 27].entries()) await s.train(`W${week + 1}D1`, day)
    const done = { weeksCompleted: 4, blocksCompleted: 1, weeksOnPlan: 4, fire: 'burning' }
    expect(await s.summary(27)).toMatchObject(done)
    await s.change({ nextPhaseDays: [1, 3, 5] })
    await s.checkIn(27, 'repeat')
    expect(await s.summary(27)).toMatchObject(done)
    expect(await s.summary(28)).toMatchObject(done)
  })

  it('a change midway through a later week leaves the check-in’s days for its start', async () => {
    // Two a week, a check-in to three, then one a week from Friday the 25th
    const s = await setup([set('GPP', 1, 11, [1, 3, 5]), set('GPP', 3, 25, [5])], {
      days: [1, 4],
      start: 11,
    })
    for (const [name, day] of [
      ['W1D1', 11],
      ['W1D2', 14],
      ['W1D3', 16],
      ['W2D1', 18],
      ['W3D1', 25],
    ] as const)
      await s.train(name, day)
    // Monday, Wednesday and Friday were due that week, so one is short
    expect(await s.summary(25)).toMatchObject({ weeksOnPlan: 2, fire: 'burning' })
    expect(await s.summary(29)).toMatchObject({ weeksOnPlan: 2, fire: 'low' })
  })

  it('a check-in on a Monday before any workout asks for the new days that week', async () => {
    const s = await setup(undefined, { days: [1] })
    for (const [week, day] of [7, 14, 21, 28].entries()) await s.train(`W${week + 1}D1`, day)
    await s.change({ nextPhaseDays: [1, 3, 5] })
    await s.checkIn(35)
    await s.train('SPP W1D1', 37)
    expect(await s.summary(37)).toMatchObject({ weeksOnPlan: 4, fire: 'burning' })
    expect(await s.summary(42)).toMatchObject({ weeksOnPlan: 4, fire: 'low' })
  })

  it('a last workout of the old days on a Sunday does not measure the new ones', async () => {
    // Sunday to Friday, then two a week from Monday the 14th
    const s = await setup([set('GPP', 2, 14, [1, 4])], { days: [0, 1, 3, 5] })
    for (const [name, day] of [
      ['W1D1', 7],
      ['W1D2', 9],
      ['W1D3', 11],
      ['W1D4', 13],
      ['W2D1', 14],
      ['W2D2', 17],
      ['W3D1', 21],
      ['W3D2', 24],
      ['W4D1', 28],
      ['W4D2', 31],
    ] as const)
      await s.train(name, day)
    expect((await s.status())?.reassessmentPending).toBe(true)
    expect(await s.summary(31)).toMatchObject({
      daysCompleted: 10,
      weeksCompleted: 4,
      blocksCompleted: 1,
    })
  })

  it('leaves a program with no record without one', async () => {
    const s = await setup(undefined)
    await s.endPhase('GPP')
    await s.checkIn(34, 'repeat')
    expect(await s.program()).not.toHaveProperty('trainingDaySets')
  })
})

describe('the streak across a change', () => {
  /** Three a week, then five from week 3: two days keep the first, three the second. */
  const FIVE_FROM_WEEK_3 = set('GPP', 3, 21, [1, 2, 3, 4, 6])

  it('judges each week by the days it had', async () => {
    const s = await setup([FIVE_FROM_WEEK_3])
    for (const [name, day] of [
      ['W1D1', 7],
      ['W1D2', 9],
      ['W2D1', 14],
      ['W2D2', 16],
      ['W3D1', 21],
      ['W3D2', 22],
    ] as const)
      await s.train(name, day)
    expect(await s.summary(26)).toMatchObject({ weeksOnPlan: 2, fire: 'burning' })
    // Two in week 3 would have kept it before the change
    expect(await s.summary(28)).toMatchObject({ weeksOnPlan: 2, fire: 'low' })
    await s.train('W3D3', 28)
    await s.train('W3D4', 29)
    // The second short week in a row
    expect(await s.summary(35)).toMatchObject({ weeksOnPlan: 0, fire: 'out' })
  })

  it('a change that starts on a Monday counts, even with last week’s workout done that day', async () => {
    const s = await setup([FIVE_FROM_WEEK_3])
    for (const [name, day] of WEEKS_1_AND_2.slice(0, 5)) await s.train(name, day)
    await s.train('W2D3', 21)
    await s.train('W3D1', 22)
    // Two of the five that week asks for
    expect(await s.summary(28)).toMatchObject({ weeksOnPlan: 2, fire: 'low' })
  })

  it('fewer days: one a week is enough only after the change', async () => {
    const s = await setup([set('GPP', 3, 21, [1, 4])])
    for (const [name, day] of [...WEEKS_1_AND_2, ['W3D1', 21], ['W4D1', 28]] as const)
      await s.train(name, day)
    expect(await s.summary(35)).toMatchObject({ weeksOnPlan: 4, fire: 'burning' })
  })
})

describe('weeks completed across a change', () => {
  /** Every workout of a phase, done on its planned date. */
  const trainPhase = async (s: Awaited<ReturnType<typeof setup>>) => {
    for (const { name, on } of (await s.shown(7)).filter((w) => w.phase === 'GPP'))
      await s.train(name, on)
  }

  // Weeks that don't start on a Monday put a change in the middle of a calendar week
  it.each([
    ['Monday, Wednesday and Friday to Friday', [1, 3, 5], 25, [5], 8],
    ['Thursday to every day', [4], 24, [0, 1, 2, 3, 4, 5, 6], 16],
  ])('a Thursday start, %s: four program weeks are four', async (_, days, from, next, total) => {
    const s = await setup([set('GPP', 3, from, next)], { days, start: 10 })
    await trainPhase(s)
    expect((await s.status())?.completionStats).toMatchObject({ expected: total, completed: total })
    expect(await s.summary(39)).toMatchObject({ weeksCompleted: 4, blocksCompleted: 1 })
  })

  it('counts workouts from before the change by the first days', async () => {
    const s = await setup(undefined, { days: [4], start: 10 })
    await s.train('W1D1', 10)
    await s.train('W2D1', 17)
    // Sessions saved by the app before it recorded their week
    await s.forgetSlots()
    await s.change({ trainingDaySets: [set('GPP', 3, 24, [0, 1, 2, 3, 4, 5, 6])] })
    expect(await s.summary(18)).toMatchObject({ weeksCompleted: 2 })
    for (let day = 1; day <= 6; day++) await s.train(`W3D${day}`, 23 + day)
    expect(await s.summary(29)).toMatchObject({ weeksCompleted: 2 })
    await s.train('W3D7', 30)
    expect(await s.summary(30)).toMatchObject({ weeksCompleted: 3 })
  })

  it('a workout swapped to a changed week while open counts by that week', async () => {
    // Three a week, then one from week 3
    const s = await setup([set('GPP', 3, 21, [1])])
    const { sessionId } = await s.start('W1D1', 7)
    const slots = {
      clerkId: 'clerk_d',
      slotA: { phase: 'GPP' as const, week: 1, day: 1 },
      slotB: { phase: 'GPP' as const, week: 3, day: 1 },
    }
    const { version } = await s.t.query(internal.chatHands.previewSwap, slots)
    expect(
      await s.t.mutation(internal.chatHands.commitSwap, {
        ...slots,
        version: version!,
        accepted: true,
      })
    ).toMatchObject({ written: true })
    const session = (await s.t.run((ctx) => ctx.db.get(sessionId)))!
    expect(session.scalingSnapshot?.slotKey).toBe('GPP-3-1')
    clock.now = at(7, 13)
    await s.me.mutation(api.gppWorkoutSessions.completeSession, {
      sessionId,
      exercises: session.exercises,
    })
    expect(await s.summary(8)).toMatchObject({ weeksCompleted: 1 })
  })
})
