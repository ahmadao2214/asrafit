/** What the end of a workout celebrates: a finished week, and more weight than ever. */
import { api } from '../_generated/api'
import type { Doc, Id } from '../_generated/dataModel'
import { athlete, finish, start, train, type Athlete } from '../../jest/athleteFixture'

type SessionId = Id<'gpp_workout_sessions'>

const before = (a: Athlete, sessionId: SessionId) =>
  a.me.query(api.workoutFinish.getBeforeFinish, { sessionId })
const heaviest = async (a: Athlete, sessionId: SessionId) => {
  const slugOf = new Map(Object.entries(a.ids.exerciseIds).map(([slug, id]) => [id, slug]))
  const found = (await before(a, sessionId))!.heaviest
  return Object.fromEntries(found.map((lift) => [slugOf.get(lift.exerciseId), lift.weight]))
}
const patch = (a: Athlete, id: SessionId, change: (was: Doc<'gpp_workout_sessions'>) => object) =>
  a.t.run(async (ctx) => ctx.db.patch(id, change((await ctx.db.get(id))!)))

describe('the week a workout completes', () => {
  it('is named only by its last open workout, whatever order they are done in', async () => {
    const a = await athlete()
    const second = await start(a, 1)
    expect((await before(a, second))!.week).toBeNull()
    await finish(a, second)
    const first = await start(a, 0)
    expect((await before(a, first))!.week).toEqual({ week: 1, workouts: 2 })
  })

  it('is not completed again by repeating a workout', async () => {
    const a = await athlete()
    await train(a, 0, {})
    const again = await start(a, 0)
    expect((await a.t.run((ctx) => ctx.db.get(again)))!.redo).toBe(true)
    expect((await before(a, again))!.week).toBeNull()
  })

  it('does not count a workout the athlete started and discarded', async () => {
    const a = await athlete()
    const dropped = await start(a, 0)
    await a.me.mutation(api.gppWorkoutSessions.abandonSession, { sessionId: dropped })
    expect((await before(a, await start(a, 1)))!.week).toBeNull()
  })
})

describe('the most weight logged before', () => {
  it('is the heaviest logged set of any earlier workout, not the last one', async () => {
    const a = await athlete()
    await train(a, 0, {
      goblet_squat: [
        [50, 8],
        [60, 5],
      ],
    })
    await train(a, 1, { goblet_squat: [[45, 10]], bench_press: [[135, 8]] })
    expect(await heaviest(a, await start(a, 0))).toEqual({ goblet_squat: 60, bench_press: 135 })
  })

  it('leaves out skipped sets, planned weights and unfinished workouts', async () => {
    const a = await athlete()
    const done = await train(a, 0, { goblet_squat: [[50, 8]], bench_press: [[135, 8]] })
    await patch(a, done, ({ exercises }) => ({
      exercises: exercises.map((record) => ({
        ...record,
        sets: record.sets.flatMap((set) => [
          set,
          { ...set, weight: 300, skipped: true },
          { ...set, weight: 300, completed: false },
        ]),
      })),
    }))
    const dropped = await start(a, 1)
    await patch(a, dropped, ({ exercises }) => ({
      status: 'abandoned',
      exercises: exercises.map((record) => ({
        ...record,
        sets: [{ weight: 400, repsCompleted: 5, completed: true, skipped: false }],
      })),
    }))
    expect(await heaviest(a, await start(a, 1))).toEqual({ goblet_squat: 50, bench_press: 135 })
  })

  it('never calls a pair of dumbbells heavier than one logged before the app said "each hand"', async () => {
    const a = await athlete()
    const old = await train(a, 0, { db_bench_press: [[100, 8]], goblet_squat: [[50, 8]] })
    await patch(a, old, ({ scalingSnapshot }) => ({
      scalingSnapshot: {
        ...scalingSnapshot,
        prescriptions: scalingSnapshot!.prescriptions!.map(({ eachHand: _, ...row }) => row),
      },
    }))
    expect(await heaviest(a, await start(a, 1))).toEqual({ goblet_squat: 50 })
    await a.t.run(async (ctx) => {
      for (const s of await ctx.db.query('gpp_workout_sessions').collect())
        if (s.status === 'in_progress') await ctx.db.patch(s._id, { status: 'abandoned' })
    })
    await train(a, 1, { db_bench_press: [[45, 8]] })
    // The 100 may have been two 50s: 45 is the most for sure, and 100 has to be beaten
    const now = await start(a, 0)
    expect(await heaviest(a, now)).toEqual({ goblet_squat: 50, db_bench_press: 45 })
    expect((await before(a, now))!.heaviest).toContainEqual({
      exerciseId: a.ids.exerciseIds.db_bench_press,
      weight: 45,
      unsure: 100,
    })
  })

  it('never compares a bar with a dumbbell in each hand', async () => {
    const a = await athlete()
    const home = await train(a, 0, { romanian_deadlift: [[40, 8]] })
    await patch(a, home, ({ scalingSnapshot }) => ({
      scalingSnapshot: {
        ...scalingSnapshot,
        prescriptions: scalingSnapshot!.prescriptions!.map((row) =>
          row.exerciseId === a.ids.exerciseIds.romanian_deadlift ? { ...row, eachHand: true } : row
        ),
      },
    }))
    expect(await heaviest(a, await start(a, 1))).toEqual({})
  })

  it('leaves out assisted lifts, where more weight is more help', async () => {
    const a = await athlete()
    const done = await train(a, 0, { pull_up: [[30, 8]] })
    const swap = ({ exercises }: Doc<'gpp_workout_sessions'>) => ({
      exercises: exercises.map((record) =>
        record.exerciseId === a.ids.exerciseIds.pull_up
          ? { ...record, exerciseId: a.ids.exerciseIds.assisted_pull_up }
          : record
      ),
    })
    await patch(a, done, swap)
    const now = await start(a, 1)
    await patch(a, now, swap)
    expect(await heaviest(a, now)).toEqual({})
  })
})

it('tells nothing about a finished workout, or to anyone but its athlete', async () => {
  const a = await athlete()
  const open = await start(a, 0)
  await a.t.run((ctx) =>
    ctx.db.insert('users', {
      email: 'other@example.com',
      name: 'Other',
      clerkId: 'clerk_other',
      role: 'client',
      createdAt: 0,
    })
  )
  const other = a.t.withIdentity({ subject: 'clerk_other', email: 'other@example.com' })
  const args = { sessionId: open }
  expect(await other.query(api.workoutFinish.getBeforeFinish, args)).toBeNull()
  expect(await a.t.query(api.workoutFinish.getBeforeFinish, args)).toBeNull()
  await finish(a, open)
  expect(await before(a, open)).toBeNull()
})
