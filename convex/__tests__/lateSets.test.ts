/** Sets that reach the server after another phone finished the workout, or after the app was closed. */
import { api } from '../_generated/api'
import type { Doc } from '../_generated/dataModel'
import { athlete, finish, start } from '../../jest/athleteFixture'
import { takeKept } from '../../lib/lateSets'

type Log = Doc<'gpp_workout_sessions'>['exercises']
const set = (weight: number) => ({ weight, repsCompleted: 8, completed: true, skipped: false })
const { updateProgress } = api.gppWorkoutSessions

async function setup() {
  const a = await athlete()
  const id = await start(a, 0)
  const read = async () => (await a.t.run((ctx) => ctx.db.get(id)))!
  const program = () => a.t.run((ctx) => ctx.db.query('user_programs').first())
  const at = (await read()).exercises.findIndex(
    (row) => row.exerciseId === a.ids.exerciseIds.db_bench_press
  )
  /** The log with these sets on the bench press. */
  const withSets = (log: Log, sets: Log[number]['sets']) =>
    log.map((row, i) =>
      i === at ? { ...row, sets: [...sets, ...row.sets.slice(sets.length)] } : row
    )
  const opened = (await read()).exercises
  /** What a screen that opened on this log corrects from, once the kept one has landed beside it. */
  const landedBeside = async (log: Log, kept: { exercises: Log; base: Log }) => {
    const session = await a.me.query(api.gppWorkoutSessions.getById, { sessionId: id })
    return takeKept(log, kept, session!.template!.exercises).exercises
  }
  return { a, id, read, program, at, withSets, opened, landedBeside }
}

describe('a set that comes after the finish', () => {
  it.each(['updateProgress', 'completeSession', 'pauseSession'] as const)(
    '%s keeps it, and finishes nothing twice',
    async (name) => {
      const { a, id, read, program, at, withSets, opened } = await setup()
      const base = withSets(opened, [set(100)])
      await a.me.mutation(updateProgress, { sessionId: id, exercises: base, baseExercises: opened })
      await finish(a, id)
      const [finished, before] = [await read(), await program()]
      const answer = await a.me.mutation(api.gppWorkoutSessions[name], {
        sessionId: id,
        exercises: withSets(base, [set(100), set(105)]),
        baseExercises: base,
      })
      expect(answer).toMatchObject({ success: name === 'updateProgress', notKept: [] })
      const { exercises, ...rest } = await read()
      expect(exercises[at]).toEqual(withSets(opened, [set(100), set(105)])[at])
      const { exercises: _, ...was } = finished
      expect(rest).toEqual(was)
      expect(await program()).toEqual(before)
    }
  )

  it('keeps several, corrects one, and names the one the other phone logged', async () => {
    const { a, id, read, at, withSets, opened } = await setup()
    const base = withSets(opened, [set(100)])
    await a.me.mutation(updateProgress, { sessionId: id, exercises: base, baseExercises: opened })
    await finish(a, id, { goblet_squat: [[40, 8]] })
    const squat = opened.findIndex((row) => row.exerciseId === a.ids.exerciseIds.goblet_squat)
    const late = withSets(base, [set(110), set(105)]).map((row, i) =>
      i === squat ? { ...row, sets: [set(50), set(55)] } : row
    )
    const answer = await a.me.mutation(updateProgress, {
      sessionId: id,
      exercises: late,
      baseExercises: base,
    })
    expect(answer.notKept).toEqual([`${squat}.0`])
    const { exercises } = await read()
    expect(exercises[at].sets.slice(0, 2)).toEqual([set(110), set(105)])
    expect(exercises[squat].sets.slice(0, 2)).toEqual([set(40), set(55)])
  })

  it('counts for the next weight and for “heavier than ever”', async () => {
    const { a, id, withSets, opened } = await setup()
    await finish(a, id)
    await a.me.mutation(updateProgress, {
      sessionId: id,
      exercises: withSets(opened, [set(150), set(155)]),
      baseExercises: opened,
    })
    const next = await start(a, 1)
    const before = await a.me.query(api.workoutFinish.getBeforeFinish, { sessionId: next })
    expect(before?.heaviest).toEqual([
      expect.objectContaining({ exerciseId: a.ids.exerciseIds.db_bench_press, weight: 155 }),
    ])
    const session = await a.me.query(api.gppWorkoutSessions.getById, { sessionId: next })
    const bench = session?.template?.exercises.find(
      (row) => row.exerciseId === a.ids.exerciseIds.db_bench_press
    )
    expect(bench).toMatchObject({ loadSource: 'logged' })
  })

  it('can be a correction for 14 days, and fills an empty set at any time', async () => {
    const { a, id, read, at, withSets, opened } = await setup()
    const base = withSets(opened, [set(100)])
    await a.me.mutation(updateProgress, { sessionId: id, exercises: base, baseExercises: opened })
    await finish(a, id)
    const send = (first: number, second: number) =>
      a.me.mutation(updateProgress, {
        sessionId: id,
        exercises: withSets(base, [set(first), set(second)]),
        baseExercises: base,
      })
    const finishedHoursAgo = (hours: number) =>
      a.t.run((ctx) => ctx.db.patch(id, { completedAt: Date.now() - hours * 3_600_000 }))
    await finishedHoursAgo(14 * 24 + 1)
    const refused = { success: true, notKept: [`${at}.0`], tooLate: [`${at}.0`] }
    expect(await send(110, 105)).toEqual(refused)
    expect((await read()).exercises[at].sets.slice(0, 2)).toEqual([set(100), set(105)])
    // A set un-logged that late stays, and the phone hears of it
    expect(
      await a.me.mutation(updateProgress, {
        sessionId: id,
        exercises: opened,
        baseExercises: base,
      })
    ).toEqual(refused)
    await finishedHoursAgo(14 * 24 - 1)
    expect(await send(110, 105)).toEqual({ success: true, notKept: [] })
    expect((await read()).exercises[at].sets.slice(0, 2)).toEqual([set(110), set(105)])
  })

  it('can’t rewrite the workout with a made-up log', async () => {
    const { a, id, read, at, opened } = await setup()
    await finish(a, id)
    const shown = await a.me.query(api.gppWorkoutSessions.getById, { sessionId: id })
    const { mostSets } = shown!.template!.exercises[at] as { mostSets: number }
    const stored = (await read()).exercises
    const madeUp = stored.map((row, i) =>
      i === at ? { ...row, sets: Array.from({ length: 1000 }, (_, j) => set(j)) } : row
    )
    await a.me.mutation(updateProgress, { sessionId: id, exercises: madeUp, baseExercises: stored })
    expect((await read()).exercises[at].sets).toHaveLength(
      Math.max(mostSets, opened[at].sets.length)
    )
  })

  it('keeps what two phones did at 14–17, also past the sets the app lets them add in a day', async () => {
    const { a, id, read, opened } = await setup()
    await a.t.run(async (ctx) => {
      const { scalingSnapshot } = (await ctx.db.get(id))!
      await ctx.db.patch(id, { scalingSnapshot: { ...scalingSnapshot!, ageGroup: '14-17' } })
    })
    const shown = (await a.me.query(api.gppWorkoutSessions.getById, { sessionId: id }))!
    const rows = shown.template!.exercises as { mostSets: number; scaledSets: number }[]
    const roomIn = (at: number) => rows[at].mostSets - rows[at].scaledSets
    const free = rows.flatMap((_, at) => (at > 0 && roomIn(at) > 0 ? [at] : []))
    const room = 'setRoom' in shown ? shown.setRoom! : 0
    const added = (ats: number[]) => ats.reduce((sum, at) => sum + roomIn(at), 0)
    // Each adds as many as the app lets it
    const phones: number[][] = [[], []]
    for (const at of free) phones.find((ats) => added([...ats, at]) <= room)?.push(at)
    const all = phones.flat()
    expect(phones.map((ats) => ats.length > 0)).toEqual([true, true])
    expect(added(all)).toBeGreaterThan(room)
    for (const ats of phones)
      await a.me.mutation(api.gppWorkoutSessions.completeSession, {
        sessionId: id,
        exercises: opened.map((row, i) =>
          ats.includes(i)
            ? { ...row, sets: Array.from({ length: rows[i].mostSets }, () => set(20)) }
            : row
        ),
        baseExercises: opened,
      })
    const { exercises } = await read()
    expect(all.map((at) => exercises[at].sets.length)).toEqual(all.map((at) => rows[at].mostSets))
  })

  it('takes nothing into a discarded workout', async () => {
    const { a, id, read, withSets, opened } = await setup()
    await a.me.mutation(api.gppWorkoutSessions.abandonSession, { sessionId: id })
    const before = await read()
    const args = { sessionId: id, exercises: withSets(opened, [set(100)]) }
    await expect(a.me.mutation(updateProgress, args)).rejects.toThrow('completed or abandoned')
    // A phone that kept them is told to let go
    expect(await a.me.mutation(updateProgress, { ...args, late: true })).toEqual({ success: false })
    expect(await read()).toEqual(before)
  })

  it('refuses another athlete, so their phone doesn’t let go of them', async () => {
    const { a, id, opened } = await setup()
    await a.t.run(async (ctx) => {
      await ctx.db.insert('users', {
        email: 'b@example.com',
        name: 'B',
        clerkId: 'clerk_b',
        role: 'client',
        createdAt: 1,
      })
    })
    const b = a.t.withIdentity({ subject: 'clerk_b', email: 'b@example.com' })
    const args = { sessionId: id, exercises: opened, late: true }
    await expect(b.mutation(updateProgress, args)).rejects.toThrow('Not authorized')
    await expect(a.t.mutation(updateProgress, args)).rejects.toThrow('Not authenticated')
  })
})

describe('sets kept on the phone while the app was closed', () => {
  it('go into the running workout without counting the time since as training', async () => {
    const { a, id, read, at, withSets, opened } = await setup()
    await a.t.run((ctx) => ctx.db.patch(id, { lastActiveAt: 1000 }))
    const exercises = withSets(opened, [set(100), set(105)])
    const send = () =>
      a.me.mutation(updateProgress, {
        sessionId: id,
        exercises,
        baseExercises: opened,
        late: true,
      })
    expect(await send()).toEqual({ success: true, notKept: [] })
    const once = await read()
    expect(once).toMatchObject({ status: 'in_progress', lastActiveAt: 1000 })
    expect(once.exercises[at].sets.slice(0, 2)).toEqual([set(100), set(105)])
    await send()
    expect(await read()).toEqual(once)
  })

  it.each(['running', 'finished'])('correct what landed without an answer (%s)', async (is) => {
    const { a, id, read, at, withSets, opened } = await setup()
    const count = opened[at].sets.length
    const mine = Array.from({ length: count }, (_, i) => set(100 + i))
    const sent = withSets(opened, [...mine, set(200)])
    await a.me.mutation(updateProgress, { sessionId: id, exercises: sent, baseExercises: opened })
    if (is === 'finished') await finish(a, id)
    // One corrected, one un-logged, and the added one corrected
    const open = { completed: false, skipped: false }
    const now = [set(105), open, ...mine.slice(2), set(205)]
    const args = {
      sessionId: id,
      exercises: withSets(opened, now),
      baseExercises: opened,
      sentExercises: [sent],
      late: true,
    }
    expect(await a.me.mutation(updateProgress, args)).toEqual({ success: true, notKept: [] })
    expect((await read()).exercises[at].sets).toMatchObject(now)
    await a.me.mutation(updateProgress, args)
    expect((await read()).exercises[at].sets).toHaveLength(count + 1)
  })

  it.each(['running', 'finished'])('are corrected, not doubled, by the screen (%s)', async (is) => {
    const { a, id, read, at, withSets, opened, landedBeside } = await setup()
    if (is === 'finished') await finish(a, id)
    const kept = withSets(opened, [set(100), set(105), set(110), set(115)])
    const args = { sessionId: id, exercises: kept, baseExercises: opened }
    await a.me.mutation(updateProgress, { ...args, late: true })
    await a.me.mutation(updateProgress, { ...args, late: true })
    expect((await read()).exercises[at].sets).toEqual([set(100), set(105), set(110), set(115)])
    // The screen started from the workout before they landed
    await a.me.mutation(api.gppWorkoutSessions.pauseSession, {
      sessionId: id,
      exercises: withSets(opened, [set(101), set(105), set(110), set(116)]),
      baseExercises: await landedBeside(opened, { exercises: kept, base: opened }),
    })
    expect((await read()).exercises[at].sets).toEqual([set(101), set(105), set(110), set(116)])
  })

  it.each(['running', 'finished'])('stay beside the other phone’s, once each (%s)', async (is) => {
    const { a, id, read, at, withSets, opened, landedBeside } = await setup()
    const count = opened[at].sets.length
    const mine = Array.from({ length: count }, (_, i) => set(100 + i))
    // The other phone has another first set, and an added set of its own
    const there = withSets(opened, [set(90), ...mine.slice(1), set(80)])
    await a.me.mutation(updateProgress, { sessionId: id, exercises: there, baseExercises: opened })
    if (is === 'finished') await finish(a, id)
    const kept = { exercises: withSets(opened, [...mine, set(85)]), base: opened }
    const answer = await a.me.mutation(updateProgress, {
      sessionId: id,
      exercises: kept.exercises,
      baseExercises: kept.base,
      late: true,
    })
    expect(answer.notKept).toEqual([`${at}.0`])
    const both = [set(90), ...mine.slice(1), set(80), set(85)]
    expect((await read()).exercises[at].sets).toEqual(both)
    // The screen opened on the other phone's sets, before the kept ones landed
    const corrected = [set(95), ...both.slice(1)]
    const saved = await a.me.mutation(updateProgress, {
      sessionId: id,
      exercises: withSets(there, corrected),
      baseExercises: await landedBeside(there, kept),
    })
    expect(saved.notKept ?? []).toEqual([])
    expect((await read()).exercises[at].sets).toEqual(corrected)
  })
})
