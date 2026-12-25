import { convexTest } from 'convex-test'
import { convexModules } from '../../jest/convexModules'
import { mainTemplateIndices } from '../../lib/executionOrder'
import { logSet, startExecution, withWarmupRecords } from '../../lib/workoutExecution'
import {
  editedSet,
  quickLog,
  setEditData,
  sheetLoggedSet,
  workoutReviewData,
  type PrescribedExercise,
} from '../../lib/workoutScreens'
import { api, internal } from '../_generated/api'
import { CURRENT_DOSE_VERSION, prescribeTemplateExercise } from '../intensityScaling'
import schema from '../schema'

const modules = convexModules()
const sessions = api.gppWorkoutSessions

describe('Box Jump without a load (#390)', () => {
  it.each(['Moderate', 'Novice'] as const)(
    'saves a %s Basketball set through to History',
    async (skill) => {
      const t = convexTest(schema, modules)
      await t.mutation(internal.seed.seedAll, {})
      const generated = await t.mutation(internal.generateTemplates.generateCategoryTemplates, {
        categoryId: 2,
      })
      expect(generated.errors).toEqual([])
      // Moderate gets Box Jump in Build, Novice in Train.
      const phase = skill === 'Moderate' ? 'GPP' : 'SPP'
      const subject = 'athlete'
      const { sportId, templateId } = await t.run(async (ctx) => {
        await ctx.db.insert('users', {
          clerkId: subject,
          email: 'athlete@example.com',
          name: 'Athlete',
          createdAt: Date.now(),
        })
        const sport = await ctx.db
          .query('sports')
          .withIndex('by_name', (q) => q.eq('name', 'Basketball'))
          .unique()
        const workout = await ctx.db
          .query('program_templates')
          .withIndex('by_assignment', (q) =>
            q
              .eq('gppCategoryId', 2)
              .eq('phase', phase)
              .eq('skillLevel', skill)
              .eq('week', 1)
              .eq('day', 3)
          )
          .unique()
        return { sportId: sport!._id, templateId: workout!._id }
      })
      const athlete = t.withIdentity({ subject })
      const { programId } = await athlete.mutation(api.userPrograms.completeIntake, {
        sportId,
        ageGroup: '18-35',
        yearsOfExperience: skill === 'Moderate' ? 1 : 0,
        preferredTrainingDaysPerWeek: 3,
        selectedTrainingDays: [1, 3, 5],
      })
      if (phase === 'SPP')
        await t.run((ctx) =>
          ctx.db.patch(programId, { currentPhase: phase, sppUnlockedAt: Date.now() })
        )
      const { sessionId } = await athlete.mutation(sessions.startSession, {
        templateId,
        skipCascade: true,
      })
      const session = await athlete.query(sessions.getById, { sessionId })
      const rows = session!.template!.exercises
      const index = rows.findIndex((row) => row.exercise?.slug === 'box_jump')
      expect(index).toBeGreaterThanOrEqual(0)
      const exercise = rows[index]
      const start = startExecution(rows, session!.exercises, session!.exerciseOrder)
      const slot = mainTemplateIndices(rows).indexOf(index)
      const sets = start.completions[slot].sets
      const sheet = setEditData({ exercise, sets, setIndex: 0 })
      expect(sheet).toMatchObject({ load: 0, primaryLabel: 'Log Set' })
      const logged = sheetLoggedSet(sets[0], { ...sheet, reps: 5, rpe: null })
      const main = logSet(start.completions, slot, 0, logged)
      const exercises = withWarmupRecords(
        rows,
        start.warmup && { ...start.warmup, done: true, skipped: true },
        main
      )
      await athlete.mutation(sessions.updateProgress, { sessionId, exercises })
      const restored = await athlete.query(sessions.getById, { sessionId })
      const saved = restored!.exercises[index].sets[0]
      expect(saved).toMatchObject({ completed: true, skipped: false, repsCompleted: 5 })
      expect(saved.weight).toBeUndefined()

      await athlete.mutation(sessions.completeSession, {
        sessionId,
        exercises: restored!.exercises,
      })
      const history = await athlete.query(sessions.getHistory, {})
      expect(history).toMatchObject([{ _id: sessionId, status: 'completed' }])
      const review = await athlete.query(sessions.getCompletedSessionReview, {
        sessionId: history[0]._id,
      })
      const latest = await athlete.query(sessions.getLastCompletedSessionForTemplate, {
        templateId,
      })
      expect(review?.exercises).toEqual(latest?.exercises)
      const data = workoutReviewData({
        name: session!.template!.name,
        plan: rows,
        exercises: review!.exercises,
      })
      expect(data.lifts.find((lift) => lift.name === 'Box Jump')?.logged).toBe('5')
    }
  )
})

// Exercise both Log Set paths and a correction for each distinct exercise and
// count. Even lifts that can be weighted must work when no load is prescribed.
function checkUnloadedSets(rows: PrescribedExercise[]) {
  const variants = new Map(
    rows.map((row) => [`${row.exercise?.slug} / ${row.scaledReps ?? row.reps}`, row])
  )
  for (const [variant, exercise] of variants) {
    const sets = [{ completed: false, skipped: false }]
    const sheet = setEditData({ exercise, sets, setIndex: 0 })
    const quick = quickLog(sets, exercise)
    const logged = sheetLoggedSet(sets[0], { ...sheet, rpe: null })
    const corrected = editedSet(logged, { ...sheet, reps: sheet.reps + 1, rpe: null })
    expect({ variant, sheet }).toMatchObject({
      variant,
      sheet: { load: 0, primaryLabel: 'Log Set' },
    })
    expect(sheet.reps).toBeGreaterThan(0)
    const expected = { completed: true, skipped: false, repsCompleted: sheet.reps }
    expect({ variant, quick: quick?.data, logged, corrected }).toMatchObject({
      variant,
      quick: expected,
      logged: expected,
      corrected: { ...expected, repsCompleted: sheet.reps + 1 },
    })
    expect([quick?.data.weight, logged.weight, corrected.weight]).toEqual([
      undefined,
      undefined,
      undefined,
    ])
  }
  expect(variants.size).toBeGreaterThan(0)
}

it.each([
  'generateAllTemplates',
  'seedSampleTemplate',
  'seedAllSkillLevelTemplates',
  'seedBasketballProgram',
] as const)(
  'logs every main exercise from %s without a load',
  async (source) => {
    // These seeders share assignment keys and would skip each other's rows.
    const t = convexTest(schema, modules)
    await t.mutation(internal.seed.seedExercises, {})
    if (source === 'generateAllTemplates') {
      const result = await t.mutation(internal.generateTemplates.generateAllTemplates, {})
      expect(result.errors).toEqual([])
      expect(result.created).toBe(result.total)
    } else {
      await t.mutation(internal.seed[source], {})
    }
    const { templates, exercises } = await t.run(async (ctx) => ({
      templates: await ctx.db.query('program_templates').collect(),
      exercises: await ctx.db.query('exercises').collect(),
    }))
    const byId = new Map(exercises.map((e) => [e._id, e]))
    const bySlug = new Map(exercises.map((e) => [e.slug, e]))
    const rows: PrescribedExercise[] = []
    for (const template of templates) {
      const profile = {
        categoryId: template.gppCategoryId,
        phase: template.phase,
        templateWeek: template.week,
        ageGroup: '18-35',
        yearsOfExperience: { Novice: 0, Moderate: 1, Advanced: 3 }[template.skillLevel],
        doseVersion: CURRENT_DOSE_VERSION,
      }
      for (const index of mainTemplateIndices(template.exercises)) {
        const row = template.exercises[index]
        const exercise = byId.get(row.exerciseId)!
        // Cover the stored prescription as well as the count and variant Execute sees.
        rows.push({ ...row, exercise })
        const dose = prescribeTemplateExercise({ row, exercise, profile })
        const shown = bySlug.get(dose.substitutedExerciseSlug ?? exercise.slug)!
        rows.push({ ...row, ...dose, exerciseId: shown._id, exercise: shown })
      }
    }
    checkUnloadedSets(rows)
    // All 1,764 generated workouts take a CI runner over five seconds.
  },
  30_000
)
