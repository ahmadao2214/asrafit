/**
 * A started workout keeps the rows it showed (sessionRows.ts): the plan, the
 * maxes and the dose rules can all change under it, and every screen still
 * reads the same workout. Sessions from before rows were saved read as before.
 */
import { api, internal } from '../_generated/api'
import type { Doc, Id } from '../_generated/dataModel'
import { athlete, finish, start, type Athlete } from '../../jest/athleteFixture'

type SessionId = Id<'gpp_workout_sessions'>

const session = (a: Athlete, id: SessionId) => a.t.run(async (ctx) => (await ctx.db.get(id))!)

/** Everything a started workout came from, changed: another lineup, other sets, a new max, old dose rules. */
async function changeEverything(a: Athlete, id: SessionId) {
  await a.t.run(async (ctx) => {
    const template = (await ctx.db.get(a.ids.templates[0]))!
    const [warmup, , ...lifts] = template.exercises
    const exercises = [...lifts].reverse().concat(warmup)
    await ctx.db.patch(template._id, {
      exercises: exercises.map((row, orderIndex) => ({
        ...row,
        orderIndex,
        sets: 7,
        reps: '3',
        restSeconds: 200,
      })),
    })
    const { scalingSnapshot } = (await ctx.db.get(id))!
    await ctx.db.patch(id, { scalingSnapshot: { ...scalingSnapshot!, doseVersion: 1 } })
  })
  await setMax(a, 400)
}

const setMax = (a: Athlete, oneRepMax: number) =>
  a.me.mutation(api.userMaxes.setMaxBySlug, {
    exerciseSlug: 'bench_press',
    oneRepMax,
    source: 'user_input',
  })

/** The open workout as Execute, the workout page, Today, Program and the assistant show it. */
async function everyScreen(a: Athlete, sessionId: SessionId) {
  const execute = await a.me.query(api.gppWorkoutSessions.getById, { sessionId })
  const page = await a.me.query(api.programTemplates.getWorkoutWithScaling, {
    templateId: a.ids.templates[0],
  })
  const today = await a.me.query(api.scheduleOverrides.getTodayWorkout, {})
  const calendar = await a.me.query(api.workoutCalendar.getFullProgramCalendar, {})
  const card = Object.values(calendar!.calendarData)
    .flatMap((day) => day.workouts)
    .find((workout) => workout.templateId === a.ids.templates[0])!
  const assistant = await a.t.query(internal.chatHands.readToday, { clerkId: 'clerk_load' })
  return {
    execute: [execute!.template!.exercises, execute!.template!.estimatedDurationMinutes],
    log: execute!.exercises,
    page: [page!.exercises, page!.estimatedDurationMinutes],
    today: [today!.exercises, today!.estimatedDurationMinutes],
    program: [card.exerciseCount, card.estimatedDurationMinutes],
    assistant: [assistant.warmup, assistant.main],
  }
}

describe('a started workout', () => {
  it('reads the same on every screen after its plan, a max and the dose rules change', async () => {
    const a = await athlete()
    await setMax(a, 180)
    const id = await start(a, 0)
    const before = await everyScreen(a, id)
    expect(before.program[0]).toBe(7)
    await changeEverything(a, id)
    expect(await everyScreen(a, id)).toEqual(before)
  })

  it('saves its log, a new order and its review against its own rows', async () => {
    const a = await athlete()
    const id = await start(a, 0)
    const { rows, exercises } = await session(a, id)
    await changeEverything(a, id)
    // Bench press leads the workout; the changed plan no longer has it
    const bench = exercises.findIndex((r) => r.exerciseId === a.ids.exerciseIds.bench_press)
    const order = [3, 1, 2, 4, 5, 6, 7]
    const extra = { weight: 100, repsCompleted: 5, completed: true, skipped: false }
    const planned = rows![bench].sets
    const logged = exercises.map((record, i) =>
      i === bench ? { ...record, sets: Array.from({ length: planned + 1 }, () => extra) } : record
    )
    await a.me.mutation(api.gppWorkoutSessions.updateProgress, {
      sessionId: id,
      exercises: logged,
      baseExercises: exercises,
      exerciseOrder: order,
    })
    const saved = await session(a, id)
    expect(saved.exerciseOrder).toEqual(order)
    expect(saved.exercises[bench]).toMatchObject({ completed: true })
    expect(saved.exercises[bench].sets).toHaveLength(planned + 1)

    await a.me.mutation(api.gppWorkoutSessions.completeSession, {
      sessionId: id,
      // Execute saves every warm-up as done
      exercises: saved.exercises.map((record, i) =>
        i === 0 ? { ...record, completed: true, skipped: true } : record
      ),
    })
    // Even with the workout gone from the plan
    await a.t.run((ctx) => ctx.db.delete(a.ids.templates[0]))
    const review = await a.me.query(api.gppWorkoutSessions.getCompletedSessionReview, {
      sessionId: id,
    })
    const lifts = rows!.slice(1)
    expect(review!.exercises.map((lift) => [lift.exerciseId, lift.prescribedReps])).toEqual(
      lifts.map((row) => [row.exerciseId, row.reps])
    )
  })

  it("takes an assistant's new order by its own rows", async () => {
    const a = await athlete()
    const id = await start(a, 0)
    await changeEverything(a, id)
    // The changed plan has six lifts, at other positions
    const exerciseOrder = [7, 6, 5, 4, 3, 2, 1]
    const preview = await a.t.query(internal.chatHands.previewReorder, {
      clerkId: 'clerk_load',
      sessionId: id,
      exerciseOrder,
    })
    expect(preview).toMatchObject({ valid: true, reason: 'ok' })
    const { rows } = await session(a, id)
    expect(preview.main!.map((row) => [row.exerciseId, row.sets])).toEqual(
      exerciseOrder.map((index) => [rows![index].exerciseId, rows![index].sets])
    )
  })

  it('is no reason to hold back a plan refresh, unless its workout is deleted', async () => {
    const a = await athlete()
    const id = await start(a, 0)
    const risk = async () =>
      (await a.t.query(internal.planRefresh.preflight, {})).openWorkoutsAtRisk.map((w) => [
        w.sessionId,
        w.workoutDeleted,
      ])
    // The fixture's plan isn't what the generator makes, so a refresh changes it
    expect(await risk()).toEqual([])
    await a.t.run((ctx) => ctx.db.patch(id, { rows: undefined }))
    expect(await risk()).toEqual([[id, false]])
    await a.t.run(async (ctx) => {
      const { _id, _creationTime, ...copy } = (await ctx.db.get(a.ids.templates[0]))!
      const templateId = await ctx.db.insert('program_templates', { ...copy, day: 9 })
      await ctx.db.patch(id, { templateId })
    })
    expect(await risk()).toEqual([[id, true]])
  })

  it('keeps its rows out of the session queries: the app reads them as exercises', async () => {
    const a = await athlete()
    const id = await start(a, 0)
    const templateId = a.ids.templates[0]
    for (const found of [
      await a.me.query(api.gppWorkoutSessions.getById, { sessionId: id }),
      await a.me.query(api.gppWorkoutSessions.getCurrentSession, {}),
      await a.me.query(api.gppWorkoutSessions.getSessionForTemplate, { templateId }),
      (await a.me.query(api.gppWorkoutSessions.getHistory, {}))[0],
    ]) {
      expect(found!._id).toBe(id)
      expect(found).not.toHaveProperty('rows')
    }
  })
})

describe('a session from before rows were saved', () => {
  it.each([
    ['at the gym', undefined],
    ['with only dumbbells', { mode: 'home' as const, gear: ['dumbbell'] }],
  ])('shows the same workout from its template, %s', async (_, equipmentSetup) => {
    const a = await athlete()
    await setMax(a, 180)
    const templateId = a.ids.templates[0]
    const preview = await a.me.query(api.programTemplates.getWorkoutWithScaling, {
      templateId,
      equipmentSetup,
    })
    const rows = preview!.exercises as { exerciseId: Id<'exercises'>; equipmentChange?: object }[]
    const missing = rows.findIndex(
      ({ equipmentChange: change }) =>
        change && !(change as { replacementName?: string }).replacementName
    )
    const { sessionId: id } = await a.me.mutation(api.gppWorkoutSessions.startSession, {
      templateId,
      equipmentSetup,
      previewExerciseIds: rows.map((row) => row.exerciseId),
      skipEquipmentIndices: missing === -1 ? [] : [missing],
      skipCascade: true,
    })
    const saved = await everyScreen(a, id)
    await finish(a, id, { db_bench_press: [[50, 10]] })
    const done = () =>
      a.me.query(api.gppWorkoutSessions.getCompletedSessionReview, { sessionId: id })
    const reviewed = await done()

    await a.t.run((ctx) => ctx.db.patch(id, { rows: undefined, status: 'in_progress' }))
    // Same exercises, doses, weights and minutes, worked out the old way
    const old = await a.t.run((ctx) => ctx.db.get(id) as Promise<Doc<'gpp_workout_sessions'>>)
    expect(old.rows).toBeUndefined()
    const again = await everyScreen(a, id)
    const compared = (screens: typeof saved) => ({
      execute: comparable(screens.execute[0]),
      today: comparable(screens.today[0]),
      minutes: [screens.execute[1], screens.page[1], screens.today[1], screens.program],
      assistant: screens.assistant,
    })
    expect(compared(again)).toEqual(compared(saved))

    await a.t.run((ctx) => ctx.db.patch(id, { status: 'completed' }))
    expect(await done()).toEqual(reviewed)
  })
})

/** The fields a screen shows: the template's own numbers are never shown beside the dose. */
function comparable(rows: unknown) {
  return (rows as Record<string, unknown>[]).map(
    ({ sets: _sets, reps: _reps, restSeconds: _rest, exerciseFocus: _focus, ...row }) => row
  )
}
