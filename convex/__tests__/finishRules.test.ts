import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import { convexModules } from '../../jest/convexModules'
import type { Doc, Id } from '../_generated/dataModel'

const modules = convexModules()

/**
 * The finish rules from #284 on a two-week phase of two workouts a week. `it.failing`
 * marks a confirmed bug: the test states the rule, and starts failing once
 * the rule holds. Then change it to `it`. Every order of these calls runs on
 * a real Convex database in scripts/progression.
 */
async function setup() {
  const t = convexTest(schema, modules)
  const ids = await t.run(async (ctx) => {
    const now = Date.now()
    const userId = await ctx.db.insert('users', {
      email: 'a@example.com',
      name: 'A',
      clerkId: 'clerk_a',
      role: 'client',
      createdAt: now,
      intakeCompletedAt: now,
    })
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId,
      sportId,
      yearsOfExperience: 2,
      preferredTrainingDaysPerWeek: 2,
      assignedGppCategoryId: 2,
      assignedSkillLevel: 'Moderate',
      ageGroup: '18-35',
      intakeType: 'initial',
      completedAt: now,
    })
    const programId = await ctx.db.insert('user_programs', {
      userId,
      intakeResponseId,
      gppCategoryId: 2,
      skillLevel: 'Moderate',
      ageGroup: '18-35',
      currentPhase: 'GPP',
      currentWeek: 1,
      currentDay: 1,
      weeksPerPhase: 2,
      phaseStartDate: now - 1000,
      createdAt: now - 1000,
      updatedAt: now,
    })
    const exerciseId = await ctx.db.insert('exercises', {
      name: 'Goblet Squat',
      slug: 'goblet_squat',
      tags: ['squat'],
    })
    // A two-week phase uses template weeks 1 and 4
    const templates: Id<'program_templates'>[] = []
    for (const week of [1, 4]) {
      for (const day of [1, 2]) {
        templates.push(
          await ctx.db.insert('program_templates', {
            gppCategoryId: 2,
            phase: 'GPP',
            skillLevel: 'Moderate',
            week,
            day,
            name: `W${week}D${day}`,
            estimatedDurationMinutes: 30,
            exercises: [
              { exerciseId, sets: 3, reps: '10', restSeconds: 60, orderIndex: 0, section: 'main' },
            ],
          })
        )
      }
    }
    return { programId, templates }
  })
  const athlete = t.withIdentity({ subject: 'clerk_a', email: 'a@example.com' })
  const program = async () => (await t.run((ctx) => ctx.db.get(ids.programId)))!
  const start = async (index: number) => {
    const { sessionId } = await athlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.templates[index],
      skipCascade: true,
    })
    const read = async () => (await t.run((ctx) => ctx.db.get(sessionId)))!
    return { sessionId, read, exercises: (await read()).exercises }
  }
  const finish = async (index: number) => {
    const { sessionId, exercises } = await start(index)
    const sets = withSets(exercises, [0])
    await athlete.mutation(api.gppWorkoutSessions.completeSession, { sessionId, exercises: sets })
    return sessionId
  }
  return { ...ids, athlete, program, start, finish }
}

type Exercises = Doc<'gpp_workout_sessions'>['exercises']
const withSets = (exercises: Exercises, done: number[]): Exercises =>
  exercises.map((exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set, index) =>
      done.includes(index) ? { completed: true, skipped: false, repsCompleted: 10 } : set
    ),
  }))
const logged = (session: Doc<'gpp_workout_sessions'>) =>
  session.exercises[0].sets.flatMap((set, index) => (set.completed ? [index] : []))

describe('finishing a workout', () => {
  it('refuses a second finish and a late save, and keeps the first one’s sets', async () => {
    const { athlete, start } = await setup()
    const { sessionId, exercises, read } = await start(0)
    const { completeSession, updateProgress } = api.gppWorkoutSessions
    await athlete.mutation(completeSession, { sessionId, exercises: withSets(exercises, [0, 1]) })
    await expect(athlete.mutation(completeSession, { sessionId, exercises })).rejects.toThrow(
      'Session is not in progress'
    )
    await expect(athlete.mutation(updateProgress, { sessionId, exercises })).rejects.toThrow(
      'completed or abandoned'
    )
    expect(logged(await read())).toEqual([0, 1])
  })

  it('opens the check-in after the last workout when every advance arrives', async () => {
    const { athlete, program, programId, templates, finish } = await setup()
    for (const index of templates.keys()) {
      const sessionId = await finish(index)
      await athlete.mutation(api.userPrograms.advanceToNextDay, { programId, sessionId })
    }
    expect((await program()).reassessmentPendingForPhase).toBe('GPP')
  })
})

describe('known bugs (#284)', () => {
  it.failing('a repeated advance for one workout moves the program once', async () => {
    const { athlete, program, programId, finish } = await setup()
    const sessionId = await finish(0)
    await athlete.mutation(api.userPrograms.advanceToNextDay, { programId, sessionId })
    await athlete.mutation(api.userPrograms.advanceToNextDay, { programId, sessionId })
    const { currentWeek, currentDay } = await program()
    expect({ currentWeek, currentDay }).toEqual({ currentWeek: 1, currentDay: 2 })
  })

  it.failing('a save from a second device keeps the set the first one saved', async () => {
    const { athlete, start } = await setup()
    const { sessionId, exercises, read } = await start(0)
    // Both devices loaded the empty workout before either saved
    for (const set of [0, 1]) {
      await athlete.mutation(api.gppWorkoutSessions.updateProgress, {
        sessionId,
        exercises: withSets(exercises, [set]),
      })
    }
    expect(logged(await read())).toEqual([0, 1])
  })

  it.failing('a finished phase opens its check-in when one advance was lost', async () => {
    const { athlete, program, programId, templates, finish } = await setup()
    for (const index of templates.keys()) {
      const sessionId = await finish(index)
      if (index === 1) continue
      await athlete.mutation(api.userPrograms.advanceToNextDay, { programId, sessionId })
    }
    expect((await program()).reassessmentPendingForPhase).toBe('GPP')
  })
})
