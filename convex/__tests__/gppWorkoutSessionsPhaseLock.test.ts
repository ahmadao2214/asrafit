import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import { convexModules } from '../../jest/convexModules'

const modules = convexModules()

/**
 * One athlete in GPP week 1 with a GPP workout and an SPP workout. SPP is
 * locked until the program has sppUnlockedAt.
 */
async function setup() {
  const t = convexTest(schema, modules)
  const ids = await t.run(async (ctx) => {
    const now = Date.now()
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const goblet = await ctx.db.insert('exercises', {
      name: 'Goblet Squat',
      slug: 'goblet_squat',
      tags: ['squat'],
    })
    const template = (phase: 'GPP' | 'SPP', name: string) =>
      ctx.db.insert('program_templates', {
        gppCategoryId: 2,
        phase,
        skillLevel: 'Moderate',
        week: 1,
        day: 1,
        name,
        estimatedDurationMinutes: 40,
        exercises: [
          {
            exerciseId: goblet,
            sets: 3,
            reps: '10',
            restSeconds: 60,
            orderIndex: 0,
            section: 'main' as const,
          },
        ],
      })
    const gppTemplate = await template('GPP', 'Lower Body Foundation')
    const sppTemplate = await template('SPP', 'Power & Conditioning')

    const userId = await ctx.db.insert('users', {
      email: 'athlete0@example.com',
      name: 'Athlete 0',
      clerkId: 'clerk_0',
      role: 'client',
      createdAt: now,
      intakeCompletedAt: now,
    })
    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId,
      sportId,
      yearsOfExperience: 2,
      preferredTrainingDaysPerWeek: 3,
      assignedGppCategoryId: 2,
      assignedSkillLevel: 'Moderate',
      intakeType: 'initial',
      completedAt: now,
    })
    const userProgramId = await ctx.db.insert('user_programs', {
      userId,
      intakeResponseId,
      gppCategoryId: 2,
      skillLevel: 'Moderate',
      currentPhase: 'GPP',
      currentWeek: 1,
      currentDay: 1,
      phaseStartDate: now,
      createdAt: now,
      updatedAt: now,
    })
    return { userId, userProgramId, gppTemplate, sppTemplate }
  })
  const unlockSpp = () =>
    t.run(async (ctx) => {
      await ctx.db.patch(ids.userProgramId, { sppUnlockedAt: Date.now() })
    })
  return {
    t,
    ids,
    unlockSpp,
    asMe: t.withIdentity({ subject: 'clerk_0', email: 'athlete0@example.com' }),
  }
}

const sessionsOf = (t: ReturnType<typeof convexTest>) =>
  t.run(async (ctx) => ctx.db.query('gpp_workout_sessions').collect())

describe('startSession: locked phases', () => {
  it('refuses a workout in a phase the athlete has not unlocked, and starts nothing', async () => {
    const { t, ids, asMe } = await setup()
    await expect(
      asMe.mutation(api.gppWorkoutSessions.startSession, {
        templateId: ids.sppTemplate,
        skipCascade: true,
      })
    ).rejects.toThrow('This phase is locked.')
    expect(await sessionsOf(t)).toEqual([])
  })

  it('starts the same workout once its phase is unlocked', async () => {
    const { ids, asMe, unlockSpp } = await setup()
    await unlockSpp()
    const started = await asMe.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.sppTemplate,
      skipCascade: true,
    })
    expect(started.isExisting).toBe(false)
  })

  it('starts a GPP workout, which is always open', async () => {
    const { ids, asMe } = await setup()
    const started = await asMe.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.gppTemplate,
      skipCascade: true,
    })
    expect(started.isExisting).toBe(false)
  })
})

describe("Today's focus: locked phases", () => {
  it("refuses to make a locked phase's workout today's focus", async () => {
    const { t, ids, asMe } = await setup()
    await expect(
      asMe.mutation(api.scheduleOverrides.setTodayFocus, { templateId: ids.sppTemplate })
    ).rejects.toThrow('This phase is locked.')
    const overrides = await t.run(async (ctx) => ctx.db.query('user_schedule_overrides').collect())
    expect(overrides.map((o) => o.todayFocusTemplateId)).toEqual([])
  })

  it('sets the focus once the phase is unlocked', async () => {
    const { ids, asMe, unlockSpp } = await setup()
    await unlockSpp()
    expect(
      await asMe.mutation(api.scheduleOverrides.setTodayFocus, { templateId: ids.sppTemplate })
    ).toEqual({
      success: true,
      templateId: ids.sppTemplate,
    })
  })

  it('skips a stale focus on a locked workout: Today falls back to the program', async () => {
    const { t, ids, asMe } = await setup()
    // A focus saved before the server checked the phase
    await t.run(async (ctx) => {
      const now = Date.now()
      await ctx.db.insert('user_schedule_overrides', {
        userId: ids.userId,
        userProgramId: ids.userProgramId,
        todayFocusTemplateId: ids.sppTemplate,
        todayFocusSetAt: now,
        slotOverrides: [],
        createdAt: now,
        updatedAt: now,
      })
    })
    const today = await asMe.query(api.scheduleOverrides.getTodayWorkout, {})
    expect(today?._id).not.toBe(ids.sppTemplate)
    expect(today?._isFocusOverride).toBe(false)
  })
})
