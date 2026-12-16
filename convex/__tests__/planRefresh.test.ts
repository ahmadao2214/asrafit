import { convexTest } from 'convex-test'
import schema from '../schema'
import { internal } from '../_generated/api'
import type { Id } from '../_generated/dataModel'
import { convexModules } from '../../jest/convexModules'
import { generateTemplate, regenerateCategoryTemplates } from '../generateTemplates'
import { EXERCISES } from '../seedData'
import { mainTemplateIndices } from '../../lib/executionOrder'

const modules = convexModules()
const DAY = 24 * 60 * 60 * 1000

/** Power, SSP, Novice, day 3: the workout that held depth jumps before the gate. */
const SLOT = { gppCategoryId: 2, phase: 'SSP', skillLevel: 'Novice', week: 1, day: 3 } as const

async function setup() {
  const t = convexTest(schema, modules)
  const ids = await t.run(async (ctx) => {
    const now = Date.now()
    const exerciseIds: Record<string, Id<'exercises'>> = {}
    for (const { slug, name } of EXERCISES) {
      exerciseIds[`s_${slug}`] = await ctx.db.insert('exercises', { slug, name, tags: [] })
    }
    const userId = await ctx.db.insert('users', {
      email: 'athlete@example.com',
      name: 'Athlete',
      clerkId: 'clerk_athlete',
      role: 'client',
      createdAt: now,
    })
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId,
      sportId,
      yearsOfExperience: 1,
      preferredTrainingDaysPerWeek: 3,
      assignedGppCategoryId: 2,
      assignedSkillLevel: 'Novice',
      intakeType: 'initial',
      completedAt: now - 30 * DAY,
    })
    const programId = await ctx.db.insert('user_programs', {
      userId,
      intakeResponseId,
      gppCategoryId: 2,
      skillLevel: 'Novice',
      currentPhase: 'SSP',
      currentWeek: 1,
      currentDay: 3,
      phaseStartDate: now,
      createdAt: now,
      updatedAt: now,
    })
    return { exerciseIds, userId, programId }
  })
  const exercise = (slug: string) => ids.exerciseIds[`s_${slug}`]

  type Lift = {
    exerciseId: Id<'exercises'>
    section?: 'warmup' | 'main'
    sets?: number
    reps?: string
  }
  /** Save a workout as production has it today. */
  const addTemplate = (lifts: Lift[], slot: { day: number } = SLOT) =>
    t.run((ctx) =>
      ctx.db.insert('program_templates', {
        ...SLOT,
        day: slot.day,
        name: 'Power',
        estimatedDurationMinutes: 30,
        exercises: lifts.map(
          ({ exerciseId, section = 'main', sets = 3, reps = '5' }, orderIndex) => ({
            exerciseId,
            sets,
            reps,
            restSeconds: 60,
            orderIndex,
            section,
          })
        ),
      })
    )
  /** Leave a workout unfinished, with the first set of each lift done or not. */
  const openSession = (
    templateId: Id<'program_templates'>,
    records: { exerciseId: Id<'exercises'>; logged?: boolean }[]
  ) =>
    t.run((ctx) =>
      ctx.db.insert('gpp_workout_sessions', {
        userId: ids.userId,
        templateId,
        userProgramId: ids.programId,
        startedAt: Date.now(),
        status: 'in_progress',
        exercises: records.map(({ exerciseId, logged = true }) => ({
          exerciseId,
          completed: false,
          skipped: false,
          sets: [{ completed: logged, skipped: false }],
        })),
      })
    )
  const preflight = () => t.query(internal.planRefresh.preflight, {})
  return { t, ids, exercise, addTemplate, openSession, preflight }
}

const generated = generateTemplate(
  SLOT.gppCategoryId,
  SLOT.phase,
  SLOT.skillLevel,
  SLOT.week,
  SLOT.day
).exercises
const keptMain = generated.find((e) => e.section === 'main')!.exerciseSlug
const generatedMain = mainTemplateIndices(
  generated.map((e) => ({ exerciseId: e.exerciseSlug, section: e.section }))
).map((i) => generated[i].exerciseSlug)
const warmupOnly = generated.find(
  (e) =>
    e.section === 'warmup' &&
    !generated.some((m) => m.section === 'main' && m.exerciseSlug === e.exerciseSlug)
)!.exerciseSlug

describe('planRefresh preflight: unfinished workouts', () => {
  it('counts logged substitutions by their saved movement when a slot disappears', async () => {
    const { t, exercise, addTemplate, openSession, preflight } = await setup()
    const sourceId = exercise('plank')
    const exerciseId = exercise('knee_plank')
    const sessionId = await openSession(await addTemplate([{ exerciseId: sourceId }]), [
      { exerciseId },
    ])
    await t.run((ctx) =>
      ctx.db.patch(sessionId, {
        scalingSnapshot: {
          categoryId: 2,
          ageGroup: '14-17',
          phase: 'SSP',
          yearsOfExperience: 1,
          doseVersion: 2,
          prescriptions: [{ sourceId, exerciseId }],
        },
      })
    )
    expect((await preflight()).openWorkoutsAtRisk[0].hiddenExercises).toEqual(['knee_plank'])
  })

  it('lists sets logged on a lift the new plan drops, and only those', async () => {
    const { exercise, addTemplate, openSession, preflight } = await setup()
    const lifts = [{ exerciseId: exercise('depth_jump') }, { exerciseId: exercise(keptMain) }]
    const sessionId = await openSession(await addTemplate(lifts), lifts)
    expect((await preflight()).openWorkoutsAtRisk).toEqual([
      { sessionId, workoutDeleted: false, hiddenExercises: ['depth_jump'] },
    ])
  })

  it('lists a workout whose lifts change before anything is logged', async () => {
    const { exercise, addTemplate, openSession, preflight } = await setup()
    const lifts = [{ exerciseId: exercise('depth_jump'), logged: false }]
    const sessionId = await openSession(await addTemplate(lifts), lifts)
    expect((await preflight()).openWorkoutsAtRisk).toEqual([
      { sessionId, workoutDeleted: false, hiddenExercises: [] },
    ])
  })

  it('lists a workout whose lifts only change order', async () => {
    const { exercise, addTemplate, openSession, preflight } = await setup()
    const lifts = generatedMain.map((slug) => ({ exerciseId: exercise(slug) })).reverse()
    await openSession(await addTemplate(lifts), lifts)
    expect((await preflight()).openWorkoutsAtRisk).toHaveLength(1)
  })

  /** The slot's workout exactly as a refresh makes it, warm-up included. */
  const sameAsGenerated = (exercise: (slug: string) => Id<'exercises'>) =>
    generated.map((e) => ({
      exerciseId: exercise(e.exerciseSlug),
      section: e.section === 'warmup' ? ('warmup' as const) : ('main' as const),
      sets: e.sets,
      reps: e.reps,
    }))

  it('leaves out a workout whose exercises stay the same', async () => {
    const { exercise, addTemplate, openSession, preflight } = await setup()
    const lineup = sameAsGenerated(exercise)
    await openSession(await addTemplate(lineup), lineup)
    expect((await preflight()).openWorkoutsAtRisk).toEqual([])
  })

  it('lists a workout when only its sets change: older sessions show the template sets', async () => {
    const { exercise, addTemplate, openSession, preflight } = await setup()
    const lineup = sameAsGenerated(exercise)
    lineup[lineup.length - 1].sets += 2
    await openSession(await addTemplate(lineup), lineup)
    expect((await preflight()).openWorkoutsAtRisk).toHaveLength(1)
  })

  it('lists a workout when only its warm-up changes: saved orders go by place', async () => {
    const { exercise, addTemplate, openSession, preflight } = await setup()
    const lineup = sameAsGenerated(exercise).slice(1)
    await openSession(await addTemplate(lineup), lineup)
    expect((await preflight()).openWorkoutsAtRisk).toHaveLength(1)
  })

  it('lists a lift the new plan only has in the warm-up', async () => {
    const { exercise, addTemplate, openSession, preflight } = await setup()
    const lifts = [{ exerciseId: exercise(warmupOnly) }]
    await openSession(await addTemplate(lifts), lifts)
    const [risk] = (await preflight()).openWorkoutsAtRisk
    expect(risk?.hiddenExercises).toEqual([warmupOnly])
  })

  it('lists a lift saved under a second exercise with the same slug', async () => {
    const { t, exercise, addTemplate, openSession, preflight } = await setup()
    // The refresh uses the newest exercise for a slug, so the older ID goes
    const older = exercise(keptMain)
    await t.run((ctx) =>
      ctx.db.insert('exercises', { slug: keptMain, name: 'Imported again', tags: [] })
    )
    await openSession(await addTemplate([{ exerciseId: older }]), [{ exerciseId: older }])
    const [risk] = (await preflight()).openWorkoutsAtRisk
    expect(risk?.hiddenExercises).toEqual([keptMain])
  })

  it('lists a workout the refresh deletes: a duplicate, or a slot no longer made', async () => {
    const { exercise, addTemplate, openSession, preflight } = await setup()
    const lifts = [{ exerciseId: exercise(keptMain) }]
    const unchanged = sameAsGenerated(exercise)
    const first = await addTemplate(unchanged)
    const duplicate = await addTemplate(lifts)
    const obsolete = await addTemplate(lifts, { day: 9 })
    await openSession(first, unchanged)
    const onDuplicate = await openSession(duplicate, lifts)
    const onObsolete = await openSession(obsolete, [{ ...lifts[0], logged: false }])
    expect((await preflight()).openWorkoutsAtRisk).toEqual([
      { sessionId: onDuplicate, workoutDeleted: true, hiddenExercises: [keptMain] },
      { sessionId: onObsolete, workoutDeleted: true, hiddenExercises: [] },
    ])
  })

  it('lists one left open when the athlete started intake over', async () => {
    const { t, ids, exercise, addTemplate, openSession, preflight } = await setup()
    const lifts = [{ exerciseId: exercise('depth_jump') }]
    const sessionId = await openSession(await addTemplate(lifts), lifts)
    await t.run((ctx) => ctx.db.delete(ids.programId))
    expect((await preflight()).openWorkoutsAtRisk.map((w) => w.sessionId)).toEqual([sessionId])
  })

  it('agrees with what the refresh then does', async () => {
    const { t, exercise, addTemplate, openSession, preflight } = await setup()
    const lifts = [{ exerciseId: exercise(keptMain) }, { exerciseId: exercise('depth_jump') }]
    const kept = await addTemplate(lifts)
    const duplicate = await addTemplate(lifts)
    const onKept = await openSession(kept, lifts)
    const onDuplicate = await openSession(duplicate, lifts)
    const before = (await preflight()).openWorkoutsAtRisk
    const result = await t.mutation(internal.generateTemplates.regenerateCategoryTemplates, {
      categoryId: 2,
      failOnErrors: true,
      allowOpenWorkouts: 'all',
    })
    expect([result.deleted, result.updated]).toEqual([1, 1])
    const after = await t.run(async (ctx) => ({
      kept: (await ctx.db.get(kept))?.exercises.map((e) => e.exerciseId),
      duplicate: await ctx.db.get(duplicate),
    }))
    expect(before.map((w) => [w.sessionId, w.workoutDeleted])).toEqual([
      [onDuplicate, true],
      [onKept, false],
    ])
    expect(after.duplicate).toBeNull()
    expect(after.kept).toContain(exercise(keptMain))
    expect(after.kept).not.toContain(exercise('depth_jump'))
    // Refreshed: the lift is already out of the plan, so nothing is left to hide
    expect((await preflight()).openWorkoutsAtRisk).toEqual([])
  })
})

describe('regenerateCategoryTemplates', () => {
  const regenerate = internal.generateTemplates.regenerateCategoryTemplates

  it('refuses while a workout it would change is open, and writes nothing', async () => {
    const { t, exercise, addTemplate, openSession } = await setup()
    const lifts = [{ exerciseId: exercise('depth_jump'), logged: false }]
    const templateId = await addTemplate(lifts)
    const sessionId = await openSession(templateId, lifts)
    await expect(t.mutation(regenerate, { categoryId: 2 })).rejects.toThrow(sessionId)
    const templates = await t.run((ctx) => ctx.db.query('program_templates').collect())
    expect(templates.map((row) => row._id)).toEqual([templateId])
    // Another category has nothing open, and this one goes ahead once the workout ends
    await t.mutation(regenerate, { categoryId: 1 })
    await t.run((ctx) => ctx.db.patch(sessionId, { status: 'completed' }))
    expect((await t.mutation(regenerate, { categoryId: 2 })).updated).toBe(1)
  })

  it('goes past the open workouts it was given, and no others', async () => {
    const { t, exercise, addTemplate, openSession } = await setup()
    const lifts = [{ exerciseId: exercise('depth_jump'), logged: false }]
    const templateId = await addTemplate(lifts)
    const abandoned = await openSession(templateId, lifts)
    const justStarted = await openSession(templateId, lifts)
    const allowing = (allowOpenWorkouts: Id<'gpp_workout_sessions'>[]) =>
      t.mutation(regenerate, { categoryId: 2, allowOpenWorkouts })
    await expect(allowing([abandoned])).rejects.toThrow(`change: ${justStarted}.`)
    expect((await allowing([abandoned, justStarted])).updated).toBe(1)
  })

  /** Run it with the first insert refused. */
  async function withOneFailedWrite(failOnErrors: boolean) {
    const { t } = await setup()
    return t.run(async (ctx) => {
      let failed = false
      const insert: typeof ctx.db.insert = async (table, value) => {
        if (!failed) {
          failed = true
          throw new Error('write refused')
        }
        return ctx.db.insert(table, value)
      }
      const db = new Proxy(ctx.db, {
        get: (target, key) => (key === 'insert' ? insert : Reflect.get(target, key)),
      })
      const { _handler } = regenerateCategoryTemplates as unknown as {
        _handler: (
          ctx: unknown,
          args: { categoryId: number; failOnErrors: boolean }
        ) => Promise<{ created: number; errors?: string[] }>
      }
      const { created, errors } = await _handler({ ...ctx, db }, { categoryId: 2, failOnErrors })
      return { created, errors }
    })
  }

  it('reports a workout that failed to save and still saves the rest', async () => {
    const result = await withOneFailedWrite(false)
    expect(result.created).toBe(251)
    expect(result.errors).toEqual([expect.stringContaining('write refused')])
  })

  it('stops on a failed save when asked to', async () => {
    await expect(withOneFailedWrite(true)).rejects.toThrow('1 templates failed')
  })
})

describe('planRefresh preflight: Advanced programs', () => {
  it('lists the ones under the minimum years', async () => {
    const { t, ids, preflight } = await setup()
    expect((await preflight()).advancedBelowMinimum).toEqual([])
    await t.run((ctx) => ctx.db.patch(ids.programId, { skillLevel: 'Advanced' }))
    expect((await preflight()).advancedBelowMinimum).toEqual([
      { programId: ids.programId, trainingYears: 1 },
    ])
  })
})
