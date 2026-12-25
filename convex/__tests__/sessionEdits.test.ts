/**
 * Changing a workout after it started, against the real functions: the rows, the
 * log beside them, and a second phone that still has the old ones. The rules
 * themselves are in lib/__tests__/sessionEdit.test.ts.
 */
import { api } from '../_generated/api'
import type { Id } from '../_generated/dataModel'
import { athlete, finish, start, type Athlete } from '../../jest/athleteFixture'
import { edit, type Draft, type Edit } from '../../lib/workoutDraft'
import type { ExerciseCompletion } from '../../lib/workoutExecution'

type SessionId = Id<'gpp_workout_sessions'>
type Log = ExerciseCompletion<Id<'exercises'>>[]

const doc = (a: Athlete, id: SessionId) => a.t.run(async (ctx) => (await ctx.db.get(id))!)
const slugsOf = (a: Athlete) =>
  new Map(Object.entries(a.ids.exerciseIds).map(([slug, id]) => [id as string, slug]))
const rowOf = async (a: Athlete, id: SessionId, slug: string) =>
  (await doc(a, id)).rows!.findIndex((row) => row.exerciseId === a.ids.exerciseIds[slug])
const read = async (a: Athlete, sessionId: SessionId) =>
  (await a.me.query(api.sessionEdits.forSession, { sessionId }))!

/** The workout as one phone has it open, and what it saves. */
async function phone(a: Athlete, sessionId: SessionId) {
  const page = await read(a, sessionId)
  const session = (await a.me.query(api.gppWorkoutSessions.getById, { sessionId }))!
  const base = session.exercises as Log
  return {
    page,
    base,
    /** Saves these edits, made on the rows this phone has. */
    change: (...edits: Edit[]) => {
      const next = edits.reduce((now: Draft, one) => {
        // This phone knows of no log but its own
        const result = edit({ ...page.workout, logged: {} }, now, one)
        if ('refused' in result) throw new Error(result.refused)
        return result.draft
      }, page.draft as Draft)
      return a.me.mutation(api.sessionEdits.save, {
        sessionId,
        rowsVersion: page.rowsVersion,
        hand: next.hand as never,
      })
    },
    /** Logs sets of one row over what this phone opened with. */
    log: (position: number, ...reps: number[]) =>
      a.me.mutation(api.gppWorkoutSessions.updateProgress, {
        sessionId,
        baseExercises: base,
        exercises: base.map((record, i) =>
          i === position
            ? {
                ...record,
                sets: record.sets.map((set, n) =>
                  n < reps.length
                    ? { completed: true, skipped: false, repsCompleted: reps[n] }
                    : set
                ),
              }
            : record
        ),
      }),
  }
}

const logged = (record: { sets: { completed: boolean; repsCompleted?: number }[] }) =>
  record.sets.map((set) => (set.completed ? (set.repsCompleted ?? 'done') : null))

/** What Execute, the review and History all start from. */
async function shown(a: Athlete, id: SessionId) {
  const { rows, exercises, exerciseOrder } = await doc(a, id)
  const slug = slugsOf(a)
  return exerciseOrder!.map((position) => {
    const row = rows![position]
    expect(exercises[position].exerciseId).toBe(row.exerciseId)
    return [slug.get(row.exerciseId), row.sets, logged(exercises[position])]
  })
}

describe('changing a started workout', () => {
  it('writes the rows and their log, and keeps every set logged before', async () => {
    const a = await athlete()
    const id = await start(a, 0)
    const [bench, squat, pull] = await Promise.all(
      ['bench_press', 'goblet_squat', 'pull_up'].map((slug) => rowOf(a, id, slug))
    )
    const before = await doc(a, id)
    await (await phone(a, id)).log(bench, 8)

    const here = await phone(a, id)
    expect(here.page.workout.logged).toEqual({ [bench]: 1 })
    expect(
      await here.change(
        { type: 'SETS', id: String(bench), by: 1 },
        { type: 'SWAP', id: String(squat), slug: 'step_up' },
        { type: 'REMOVE', id: String(pull) },
        { type: 'ADD', slug: 'side_plank' }
      )
    ).toEqual({ saved: true })

    const rows = await shown(a, id)
    const sets = before.rows![bench].sets
    expect(rows[0]).toEqual([
      'bench_press',
      sets + 1,
      [8, ...Array.from({ length: sets }, () => null)],
    ])
    const names = rows.map(([slug]) => slug)
    expect(names).toContain('step_up')
    expect(names.at(-1)).toBe('side_plank')
    expect(names).not.toContain('pull_up')
    expect(names).not.toContain('goblet_squat')

    const now = await doc(a, id)
    expect(now.rowsVersion).toBe(1)
    // Nothing moved: the old rows are where they were, and the plan's numbers are kept
    expect(now.rows!.slice(0, before.rows!.length).map((row) => row.sourceId)).toEqual(
      before.rows!.map((row) => row.sourceId)
    )
    expect(now.rows![bench]).toMatchObject({ plannedSets: sets })
    expect(now.rows![pull]).toMatchObject({ dropped: true })
    expect(now.rows!.at(-1)).toMatchObject({ joined: true })
    const prescribed = now.scalingSnapshot!.prescriptions!.map((one) => one.exerciseId)
    expect(prescribed).toContain(a.ids.exerciseIds.step_up)
    expect(prescribed).toContain(a.ids.exerciseIds.side_plank)

    // It opens again the way it was left, with nothing left to change
    const again = await phone(a, id)
    expect(await again.change()).toEqual({ saved: true })
    expect((await doc(a, id)).rowsVersion).toBe(1)

    await finish(a, id)
    const review = await a.me.query(api.gppWorkoutSessions.getCompletedSessionReview, {
      sessionId: id,
    })
    const text = JSON.stringify(review)
    expect(text).toContain('step_up')
    expect(text).not.toContain('pull_up')
  })

  it('brings back what was taken out, with its own dose', async () => {
    const a = await athlete()
    const id = await start(a, 0)
    const before = await doc(a, id)
    const pull = await rowOf(a, id, 'pull_up')
    await (await phone(a, id)).change({ type: 'REMOVE', id: String(pull) })
    await (await phone(a, id)).change({ type: 'ADD', slug: 'pull_up' })
    const now = await doc(a, id)
    expect(now.rows).toEqual(before.rows)
    expect(now.exercises[pull]).toMatchObject({ completed: false, skipped: false })
    expect(now.exerciseOrder).toContain(pull)
  })

  it('shows the weight of a swapped-in lift, from the same max as before Start', async () => {
    const a = await athlete()
    await a.me.mutation(api.userMaxes.setMaxBySlug, {
      exerciseSlug: 'back_squat',
      oneRepMax: 200,
      source: 'user_input',
    })
    const id = await start(a, 0)
    const squat = await rowOf(a, id, 'goblet_squat')
    const here = await phone(a, id)
    const plan = Object.values(here.page.workout.places)[0]
    const at = plan.choices.findIndex((one) => one.slug === 'back_squat')
    await here.change({ type: 'SWAP', id: String(squat), slug: 'back_squat' })
    const row = (await doc(a, id)).rows![squat]
    expect(row.targetWeight).toBeGreaterThan(0)
    expect(row.targetWeight).toBe(here.page.details.choices[at].targetWeight)
  })
})

describe('with a second phone', () => {
  it('refuses a change made on older rows, and one that would lose a logged set', async () => {
    const a = await athlete()
    const id = await start(a, 0)
    const [bench, squat] = await Promise.all(
      ['bench_press', 'goblet_squat'].map((slug) => rowOf(a, id, slug))
    )
    const [here, there] = [await phone(a, id), await phone(a, id)]
    // Logged there after this phone opened the workout
    await there.log(bench, 8)
    expect(await here.change({ type: 'REMOVE', id: String(bench) })).toEqual({ saved: false })
    expect(await here.change({ type: 'SWAP', id: String(bench), slug: 'step_up' })).toEqual({
      saved: false,
    })
    expect((await doc(a, id)).rowsVersion).toBeUndefined()

    expect(await here.change({ type: 'REMOVE', id: String(squat) })).toEqual({ saved: true })
    const before = await doc(a, id)
    expect(await there.change({ type: 'ADD', slug: 'side_plank' })).toEqual({ saved: false })
    expect(await doc(a, id)).toEqual(before)
  })

  it('keeps logging from the phone with the old rows, and what was removed stays gone', async () => {
    const a = await athlete()
    const id = await start(a, 0)
    const [bench, squat, pull] = await Promise.all(
      ['bench_press', 'goblet_squat', 'pull_up'].map((slug) => rowOf(a, id, slug))
    )
    const [here, there] = [await phone(a, id), await phone(a, id)]
    await here.change(
      { type: 'REMOVE', id: String(pull) },
      { type: 'SWAP', id: String(squat), slug: 'step_up' },
      { type: 'ADD', slug: 'side_plank' }
    )
    const rows = await shown(a, id)
    await there.log(bench, 8)
    const after = await shown(a, id)
    expect(after.map(([slug]) => slug)).toEqual(rows.map(([slug]) => slug))
    expect(after.find(([slug]) => slug === 'bench_press')![2]![0]).toBe(8)
    expect((await doc(a, id)).exercises).toHaveLength((await doc(a, id)).rows!.length)
  })

  it('says so when a set was logged there for an exercise that is gone', async () => {
    const a = await athlete()
    const id = await start(a, 0)
    const [squat, pull] = await Promise.all(
      ['goblet_squat', 'pull_up'].map((slug) => rowOf(a, id, slug))
    )
    const [here, there] = [await phone(a, id), await phone(a, id)]
    await here.change(
      { type: 'SWAP', id: String(squat), slug: 'step_up' },
      { type: 'REMOVE', id: String(pull) }
    )
    const before = await doc(a, id)
    await expect(there.log(squat, 8)).rejects.toThrow('WORKOUT_SET_CONFLICT')
    await expect(there.log(pull, 8)).rejects.toThrow('WORKOUT_SET_CONFLICT')
    expect(await doc(a, id)).toEqual(before)
  })

  it('takes a set this phone logs right after its own change', async () => {
    const a = await athlete()
    const id = await start(a, 0)
    const squat = await rowOf(a, id, 'goblet_squat')
    await (await phone(a, id)).change({ type: 'SWAP', id: String(squat), slug: 'step_up' })
    await (await phone(a, id)).log(squat, 10)
    expect((await shown(a, id)).find(([slug]) => slug === 'step_up')![2]![0]).toBe(10)
  })
})

describe('who may change it', () => {
  it('is only the athlete, only while it runs, and only within the rules', async () => {
    const a = await athlete()
    const id = await start(a, 0)
    const page = await read(a, id)
    const send = (hand: unknown) =>
      a.me.mutation(api.sessionEdits.save, {
        sessionId: id,
        rowsVersion: 0,
        hand: hand as never,
      })
    const tooMany = { rows: { '1': { sets: { n: 9, held: true } } }, added: [], never: [] }
    await expect(send(tooMany)).rejects.toThrow('most sets')
    const unknown = {
      rows: {},
      added: [{ id: 'x', slug: 'nope', sets: 2, restSeconds: 60 }],
      never: [],
    }
    await expect(send(unknown)).rejects.toThrow('not allowed')

    const other = a.t.withIdentity({ subject: 'someone', email: 'else@example.com' })
    expect(await other.query(api.sessionEdits.forSession, { sessionId: id })).toBeNull()

    await finish(a, id)
    expect(await a.me.query(api.sessionEdits.forSession, { sessionId: id })).toBeNull()
    await expect(send(page.draft.hand)).rejects.toThrow()
  })

  it('is nobody for a session from before rows were saved', async () => {
    const a = await athlete()
    const id = await start(a, 0)
    await a.t.run((ctx) => ctx.db.patch(id, { rows: undefined }))
    expect(await a.me.query(api.sessionEdits.forSession, { sessionId: id })).toBeNull()
    const session = await a.me.query(api.gppWorkoutSessions.getById, { sessionId: id })
    expect(session).toMatchObject({ canChangeRows: false })
  })
})

describe('the sets a started workout takes', () => {
  it('follow the athlete’s limits', async () => {
    const a = await athlete()
    const id = await start(a, 0)
    const adult = await a.me.query(api.gppWorkoutSessions.getById, { sessionId: id })
    expect(adult).toMatchObject({ canChangeRows: true, setRoom: null })
    await a.t.run(async (ctx) => {
      const { scalingSnapshot } = (await ctx.db.get(id))!
      await ctx.db.patch(id, { scalingSnapshot: { ...scalingSnapshot!, ageGroup: '14-17' } })
    })
    const teen = (await a.me.query(api.gppWorkoutSessions.getById, { sessionId: id }))!
    if (!('setRoom' in teen)) throw new Error('No limits')
    const total = (await doc(a, id)).rows!.slice(1).reduce((sum, row) => sum + row.sets, 0)
    expect(teen.setRoom).toBe(Math.ceil(total * 1.25) - total)
  })
})
