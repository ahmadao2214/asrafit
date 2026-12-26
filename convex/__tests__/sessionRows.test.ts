/**
 * A started workout keeps the rows it showed (sessionRows.ts): the plan, the
 * maxes and the dose rules can all change under it, and every screen still
 * reads the same workout. Sessions from before rows were saved read as before.
 */
import { api, internal } from '../_generated/api'
import type { Doc, Id } from '../_generated/dataModel'
import { athlete as plainAthlete, finish, start, type Athlete } from '../../jest/athleteFixture'
import { mainTemplateIndices, normalizeExerciseOrder } from '../../lib/executionOrder'
import { savedRowsByRecord } from '../sessionRows'

type SessionId = Id<'gpp_workout_sessions'>
type PlanRow = Doc<'program_templates'>['exercises'][number]

/**
 * A plan with one of each kind of row: two warm-up phases, a lift with its own
 * max, one nothing replaces at home, a hold that is also a warm-up drill, a
 * carry, conditioning and the cooldown.
 */
const PLAN: [slug: string, reps: string, rest: Partial<PlanRow>][] = [
  ['cat_cow', '10', { section: 'warmup', warmupPhase: 'mobility' }],
  ['plank', '30s', { section: 'warmup', warmupPhase: 'core_isometric' }],
  ['bench_press', '8', {}],
  ['db_bench_press', '8', {}],
  ['close_grip_bench_press', '8', {}],
  ['plank', '30s', {}],
  ['farmers_carry', '40m', {}],
  ['air_bike', '30s', { notes: 'Conditioning' }],
  ['cat_cow', '30s each side', { notes: 'Cooldown', restSeconds: 0 }],
]
const MAIN = [2, 3, 4, 5, 6, 7, 8]
const BENCH = 2
const CARRY = 6

async function athlete() {
  const a = await plainAthlete()
  await a.t.run((ctx) =>
    ctx.db.patch(a.ids.templates[0], {
      exercises: PLAN.map(([slug, reps, rest], orderIndex) => ({
        exerciseId: a.ids.exerciseIds[slug],
        sets: 2,
        reps,
        restSeconds: 60,
        orderIndex,
        section: 'main' as const,
        ...rest,
      })),
    })
  )
  return a
}

const session = (a: Athlete, id: SessionId) => a.t.run(async (ctx) => (await ctx.db.get(id))!)

/** Everything a started workout came from, changed: another lineup, other sets, a new max, old dose rules. */
async function changeEverything(a: Athlete, id: SessionId) {
  await a.t.run(async (ctx) => {
    const template = (await ctx.db.get(a.ids.templates[0]))!
    // No bench press, a third warm-up drill, and every other row elsewhere
    const [first, second, , ...lifts] = template.exercises
    const drill = { ...lifts[0], section: 'warmup' as const }
    const exercises = [second, drill, first, ...lifts.slice(1).reverse()]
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
    const order = [5, ...MAIN.filter((index) => index !== 5)]
    const set = { weight: 100, repsCompleted: 5, completed: true, skipped: false }
    // The planned sets, and an extra one added and left empty: the lift is done
    const planned = Array.from({ length: rows![BENCH].sets }, () => set)
    const sets = [...planned, { completed: false, skipped: false }]
    await a.me.mutation(api.gppWorkoutSessions.updateProgress, {
      sessionId: id,
      exercises: exercises.map((record, i) => (i === BENCH ? { ...record, sets } : record)),
      baseExercises: exercises,
      exerciseOrder: order,
    })
    const saved = await session(a, id)
    expect(saved.exerciseOrder).toEqual(order)
    expect(saved.exercises[BENCH]).toMatchObject({ completed: true, sets: planned })

    await a.me.mutation(api.gppWorkoutSessions.completeSession, {
      sessionId: id,
      // Execute saves every warm-up as done
      exercises: saved.exercises.map((record, i) =>
        i < BENCH ? { ...record, completed: true, skipped: true } : record
      ),
    })
    // Even with the workout gone from the plan
    await a.t.run((ctx) => ctx.db.delete(a.ids.templates[0]))
    const review = await a.me.query(api.gppWorkoutSessions.getCompletedSessionReview, {
      sessionId: id,
    })
    expect(review!.exercises.map((lift) => [lift.exerciseId, lift.prescribedReps])).toEqual(
      MAIN.map((index) => [rows![index].exerciseId, rows![index].reps])
    )
  })

  it('puts a log of lifts only, as older apps send it, on its own lifts', async () => {
    const a = await athlete()
    const id = await start(a, 0)
    const { exercises } = await session(a, id)
    await changeEverything(a, id)
    const done = [{ repsCompleted: 30, completed: true, skipped: false }]
    await a.me.mutation(api.gppWorkoutSessions.updateProgress, {
      sessionId: id,
      exercises: MAIN.map((index) => ({
        ...exercises[index],
        ...(index === 5 && { sets: done }),
      })),
    })
    const saved = await session(a, id)
    expect(saved.exercises.map((record) => record.exerciseId)).toEqual(
      exercises.map((record) => record.exerciseId)
    )
    // The plank in the lifts, not the one in the warm-up
    expect(
      saved.exercises.flatMap((record, i) => (record.sets.some((x) => x.completed) ? [i] : []))
    ).toEqual([5])
  })

  it("counts a carry in its own row's unit in History", async () => {
    const a = await athlete()
    const id = await start(a, 0)
    await a.t.run(async (ctx) => {
      const { rows } = (await ctx.db.get(id))!
      const inSeconds = rows!.map((row, i) => (i === CARRY ? { ...row, reps: '45s' } : row))
      await ctx.db.patch(id, { rows: inSeconds })
    })
    await finish(a, id, { farmers_carry: [[70, 45]] })
    const now = Date.now()
    const history = await a.me.query(api.gppWorkoutSessions.getHistoryRange, {
      from: now - 1e9,
      to: now + 1e9,
    })
    expect(history.flatMap((workout) => workout.lifts)).toMatchObject([
      { slug: 'farmers_carry', weight: 70, unit: 'seconds' },
    ])
  })

  it("takes an assistant's new order by its own rows", async () => {
    const a = await athlete()
    const id = await start(a, 0)
    await changeEverything(a, id)
    // The changed plan has five lifts, at other positions
    const exerciseOrder = [...MAIN].reverse()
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
      (await a.t.query(internal.planRefresh.preflight, {})).openWorkoutsAtRisk
    // The fixture's plan isn't what the generator makes, so a refresh changes it
    expect(await risk()).toEqual([])
    const { rows } = await session(a, id)
    await a.t.run((ctx) => ctx.db.patch(id, { rows: undefined }))
    expect(await risk()).toMatchObject([{ sessionId: id, workoutDeleted: false }])

    await a.t.run(async (ctx) => {
      const { exercises } = (await ctx.db.get(id))!
      exercises[BENCH].sets[0].completed = true
      await ctx.db.patch(id, { rows, exercises })
    })
    await changeEverything(a, id)
    await a.t.run(async (ctx) => {
      const { _id, _creationTime, ...copy } = (await ctx.db.get(a.ids.templates[0]))!
      const templateId = await ctx.db.insert('program_templates', { ...copy, day: 9 })
      await ctx.db.patch(id, { templateId })
    })
    expect(await risk()).toEqual([
      { sessionId: id, workoutDeleted: true, hiddenExercises: ['bench_press'] },
    ])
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

describe('after a workout is over and its plan changed', () => {
  const order = [3, 2, 4, 5, 6, 7, 8]
  const reordered = async () => {
    const a = await athlete()
    const { sessionId } = await a.me.mutation(api.gppWorkoutSessions.startSession, {
      templateId: a.ids.templates[0],
      exerciseOrder: order,
      skipCascade: true,
    })
    return { a, sessionId }
  }
  const latest = (a: Athlete) =>
    a.me.query(api.gppWorkoutSessions.getSessionForTemplate, { templateId: a.ids.templates[0] })

  it.each(['completed', 'abandoned'] as const)('drops the order of one %s', async (status) => {
    const { a, sessionId } = await reordered()
    await a.t.run((ctx) => ctx.db.patch(sessionId, { status, completedAt: Date.now() }))
    expect((await latest(a))!.exerciseOrder).toEqual(order)
    await changeEverything(a, sessionId)
    expect((await latest(a))!._id).toBe(sessionId)
    expect((await latest(a))!.exerciseOrder).toBeUndefined()
  })

  it('is still read to the assistant in the order it was done', async () => {
    const { a, sessionId } = await reordered()
    await a.me.mutation(api.scheduleOverrides.setTodayFocus, { templateId: a.ids.templates[0] })
    await finish(a, sessionId)
    await changeEverything(a, sessionId)
    const clerkId = 'clerk_load'
    const slot = { phase: 'GPP' as const, week: 1, day: 1 }
    const day = await a.t.query(internal.chatHands.readDay, { clerkId, slot })
    const today = await a.t.query(internal.chatHands.readToday, { clerkId })
    for (const read of [day, today]) {
      expect(read.status).toBe('finished')
      expect(read.main.map((row) => row.index)).toEqual(order)
    }
  })

  it('starts it again with an order made of the lifts it has now', async () => {
    const { a, sessionId } = await reordered()
    await finish(a, sessionId)
    await changeEverything(a, sessionId)
    // An installed app can still hold the old order
    const again = await a.me.mutation(api.gppWorkoutSessions.startSession, {
      templateId: a.ids.templates[0],
      exerciseOrder: order,
      skipCascade: true,
    })
    const { rows, exerciseOrder } = await session(a, again.sessionId)
    expect([...exerciseOrder!].sort()).toEqual(mainTemplateIndices(rows!))
    expect(exerciseOrder).toEqual(normalizeExerciseOrder(order, rows!))
  })

  it('counts the lifts that were done on Today', async () => {
    const { a, sessionId } = await reordered()
    const { rows } = await session(a, sessionId)
    const setup = { mode: 'home' as const, gear: ['dumbbell'] }
    await a.t.run((ctx) => ctx.db.patch(sessionId, { equipmentSetup: setup }))
    await a.me.mutation(api.scheduleOverrides.setTodayFocus, { templateId: a.ids.templates[0] })
    await finish(a, sessionId)
    await changeEverything(a, sessionId)
    const today = await a.me.query(api.scheduleOverrides.getTodayWorkout, {})
    expect(today!.done).toBe(true)
    expect(today!.equipmentSetup).toEqual(setup)
    expect(today!.exercises.map((row) => [row.exerciseId, row.scaledSets])).toEqual(
      rows!.map((row) => [row.exerciseId, row.sets])
    )
  })

  it('counts the lifts of a repeat on its own day in Program', async () => {
    const { a, sessionId } = await reordered()
    await finish(a, sessionId)
    const redo = await start(a, 0)
    await finish(a, redo)
    // Done the next day, where the plan has nothing
    const completedAt = Date.now() + 24 * 60 * 60 * 1000
    await a.t.run((ctx) => ctx.db.patch(redo, { completedAt }))
    await changeEverything(a, redo)
    const { calendarData } = (await a.me.query(api.workoutCalendar.getFullProgramCalendar, {}))!
    const counts = Object.values(calendarData).flatMap((day) =>
      day.workouts.filter((workout) => workout.isCompleted).map((w) => w.exerciseCount)
    )
    expect(counts).toEqual([MAIN.length, MAIN.length])
  })
})

it('gives each record of a repeated lift its own row', () => {
  const row = (exerciseId: string, reps: string) => ({ exerciseId, reps, section: 'main' })
  const record = (exerciseId: string) => ({ exerciseId, sets: [] })
  const rows = [row('plank', '30s'), row('squat', '5'), row('plank', '45s')]
  // Sent in another order by an older app
  const exercises = [record('squat'), record('plank'), record('plank')]
  const found = savedRowsByRecord({ rows, exercises } as never) as Map<unknown, { reps: string }>
  expect(exercises.map((r) => found.get(r)!.reps).sort()).toEqual(['30s', '45s', '5'])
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
    // The close-grip bench press: nothing replaces it at home
    expect(missing === -1).toBe(equipmentSetup === undefined)
    const saved = await everyScreen(a, id)
    // Execute saves every warm-up as done
    const { exercises } = await session(a, id)
    const warmedUp = exercises.map((record, i) =>
      i < BENCH ? { ...record, completed: true, skipped: true } : record
    )
    await a.t.run((ctx) => ctx.db.patch(id, { exercises: warmedUp }))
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
      // Nor did a session keep a range of reps then
      assistant: JSON.parse(JSON.stringify(screens.assistant), (key, value) =>
        key === 'repsRange' ? undefined : value
      ) as unknown,
    })
    expect(compared(again)).toEqual(compared(saved))

    await a.t.run((ctx) => ctx.db.patch(id, { status: 'completed' }))
    expect(await done()).toEqual(reviewed)
  })
})

/**
 * The fields a screen shows: the template's own numbers are never shown beside the dose. Apps
 * from before rows were saved asked for one number of reps.
 */
function comparable(rows: unknown) {
  return (rows as Record<string, unknown>[]).map(
    ({
      sets: _sets,
      reps: _reps,
      repsTo: _repsTo,
      restSeconds: _rest,
      exerciseFocus: _focus,
      ...row
    }) => row
  )
}
