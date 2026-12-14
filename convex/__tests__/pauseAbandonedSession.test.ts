import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import { convexModules } from '../../jest/convexModules'
import { activeSeconds, ABANDONED_AFTER_MS, HEARTBEAT_MS } from '../../lib/sessionTiming'

const modules = convexModules()

const fresh = () => ({ completed: false, skipped: false })
const logged = () => ({ completed: true, skipped: false, repsCompleted: 10, weight: 35 })

/** A user with a program, two templates, and an in-progress session on the first. */
async function setup() {
  const t = convexTest(schema, modules)
  const ids = await t.run(async (ctx) => {
    const now = Date.now()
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
    const goblet = await ctx.db.insert('exercises', {
      name: 'Goblet Squat',
      slug: 'goblet_squat',
      tags: ['squat'],
    })
    const rdl = await ctx.db.insert('exercises', {
      name: 'Romanian Deadlift',
      slug: 'romanian_deadlift',
      tags: ['hinge'],
    })
    const template = (name: string, day: number) =>
      ctx.db.insert('program_templates', {
        gppCategoryId: 2,
        phase: 'GPP',
        skillLevel: 'Moderate',
        week: 1,
        day,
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
          {
            exerciseId: rdl,
            sets: 2,
            reps: '10',
            restSeconds: 60,
            orderIndex: 1,
            section: 'main' as const,
          },
        ],
      })
    const templateId = await template('Lower Body Foundation', 1)
    const otherTemplateId = await template('Upper Push/Pull', 2)
    const sessionId = await ctx.db.insert('gpp_workout_sessions', {
      userId,
      templateId,
      userProgramId,
      startedAt: now,
      status: 'in_progress',
      exercises: [
        { exerciseId: goblet, completed: false, skipped: false, sets: [fresh(), fresh(), fresh()] },
        { exerciseId: rdl, completed: false, skipped: false, sets: [fresh(), fresh()] },
      ],
    })
    return { goblet, rdl, templateId, otherTemplateId, sessionId }
  })
  const asAthlete = t.withIdentity({ subject: 'clerk_athlete', email: 'athlete@example.com' })
  return { t, ids, asAthlete }
}

const at = (h: number, m: number, s = 0) => new Date(2026, 10, 13, h, m, s).getTime()

/** Sets logged so far, as the device saves them. */
function progress(ids: { goblet: any; rdl: any }, done: number) {
  return [
    {
      exerciseId: ids.goblet,
      completed: false,
      skipped: false,
      sets: [0, 1, 2].map((i) => (i < done ? logged() : fresh())),
    },
    { exerciseId: ids.rdl, completed: false, skipped: false, sets: [fresh(), fresh()] },
  ]
}

describe('a workout left without Exit', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: at(9, 0), doNotFake: ['nextTick', 'setImmediate'] })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  describe('lastActiveAt: the last time the device saved anything', () => {
    it('is set when a session starts', async () => {
      const { asAthlete, ids, t } = await setup()
      await asAthlete.mutation(api.gppWorkoutSessions.abandonSession, { sessionId: ids.sessionId })
      jest.setSystemTime(at(9, 5))
      const { sessionId } = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
        templateId: ids.otherTemplateId,
        skipCascade: true,
      })
      const stored = await t.run((ctx) => ctx.db.get(sessionId))
      expect(stored?.startedAt).toBe(at(9, 5))
      expect(stored?.lastActiveAt).toBe(at(9, 5))
    })

    it('is set when the same workout is opened again', async () => {
      const { asAthlete, ids, t } = await setup()
      jest.setSystemTime(at(9, 7))
      await asAthlete.mutation(api.gppWorkoutSessions.startSession, { templateId: ids.templateId })
      expect((await t.run((ctx) => ctx.db.get(ids.sessionId)))?.lastActiveAt).toBe(at(9, 7))
    })

    it('is set on every progress save', async () => {
      const { asAthlete, ids, t } = await setup()
      jest.setSystemTime(at(9, 10))
      await asAthlete.mutation(api.gppWorkoutSessions.updateProgress, {
        sessionId: ids.sessionId,
        exercises: progress(ids, 1),
      })
      expect((await t.run((ctx) => ctx.db.get(ids.sessionId)))?.lastActiveAt).toBe(at(9, 10))
      jest.setSystemTime(at(9, 12))
      await asAthlete.mutation(api.gppWorkoutSessions.updateProgress, {
        sessionId: ids.sessionId,
        exercises: progress(ids, 2),
        exerciseOrder: [0, 1],
      })
      expect((await t.run((ctx) => ctx.db.get(ids.sessionId)))?.lastActiveAt).toBe(at(9, 12))
    })

    it('is set when the workout is marked started, the first time and after', async () => {
      const { asAthlete, ids, t } = await setup()
      jest.setSystemTime(at(9, 3))
      await asAthlete.mutation(api.gppWorkoutSessions.markWorkoutStarted, {
        sessionId: ids.sessionId,
      })
      const first = await t.run((ctx) => ctx.db.get(ids.sessionId))
      expect(first?.workoutStartedAt).toBe(at(9, 3))
      expect(first?.lastActiveAt).toBe(at(9, 3))
      jest.setSystemTime(at(9, 4))
      await asAthlete.mutation(api.gppWorkoutSessions.markWorkoutStarted, {
        sessionId: ids.sessionId,
      })
      const again = await t.run((ctx) => ctx.db.get(ids.sessionId))
      expect(again?.workoutStartedAt).toBe(at(9, 3))
      expect(again?.lastActiveAt).toBe(at(9, 4))
    })

    it('is set on pause and on resume', async () => {
      const { asAthlete, ids, t } = await setup()
      jest.setSystemTime(at(9, 20))
      await asAthlete.mutation(api.gppWorkoutSessions.pauseSession, { sessionId: ids.sessionId })
      expect((await t.run((ctx) => ctx.db.get(ids.sessionId)))?.lastActiveAt).toBe(at(9, 20))
      jest.setSystemTime(at(9, 30))
      await asAthlete.mutation(api.gppWorkoutSessions.resumeSession, { sessionId: ids.sessionId })
      expect((await t.run((ctx) => ctx.db.get(ids.sessionId)))?.lastActiveAt).toBe(at(9, 30))
    })
  })

  describe('pauseAbandonedSession', () => {
    /** The athlete logs a set at 9:20, then the app closes. */
    async function leftAfterASave() {
      const env = await setup()
      jest.setSystemTime(at(9, 20))
      await env.asAthlete.mutation(api.gppWorkoutSessions.updateProgress, {
        sessionId: env.ids.sessionId,
        exercises: progress(env.ids, 1),
      })
      return env
    }

    it('pauses the session as of its last save', async () => {
      const { asAthlete, ids, t } = await leftAfterASave()
      jest.setSystemTime(at(11, 0)) // Today opened hours later
      const result = await asAthlete.mutation(api.gppWorkoutSessions.pauseAbandonedSession, {
        sessionId: ids.sessionId,
      })
      expect(result).toEqual({ paused: true })
      const stored = await t.run((ctx) => ctx.db.get(ids.sessionId))
      expect(stored?.status).toBe('in_progress')
      expect(stored?.pausedAt).toBe(at(9, 20))
      expect(stored?.pausedSeconds).toBeUndefined()
      // The clock stands at the last save: 20 minutes, not two hours
      expect(activeSeconds(stored!, at(11, 0))).toBe(20 * 60)
      expect(activeSeconds(stored!, at(15, 0))).toBe(20 * 60)
    })

    it('leaves the gap out once the athlete resumes and finishes', async () => {
      const { asAthlete, ids, t } = await leftAfterASave()
      jest.setSystemTime(at(11, 0))
      await asAthlete.mutation(api.gppWorkoutSessions.pauseAbandonedSession, {
        sessionId: ids.sessionId,
      })
      jest.setSystemTime(at(11, 5)) // Resume Workout
      await asAthlete.mutation(api.gppWorkoutSessions.resumeSession, { sessionId: ids.sessionId })
      const resumed = await t.run((ctx) => ctx.db.get(ids.sessionId))
      expect(resumed?.pausedAt).toBeUndefined()
      expect(activeSeconds(resumed!, at(11, 5))).toBe(20 * 60)
      jest.setSystemTime(at(11, 15)) // ten more minutes
      const done = await asAthlete.mutation(api.gppWorkoutSessions.completeSession, {
        sessionId: ids.sessionId,
        exercises: progress(ids, 3),
      })
      expect(done.totalDurationSeconds).toBe(30 * 60)
    })

    it('pauses a session from before lastActiveAt at now, which stops the clock', async () => {
      const { asAthlete, ids, t } = await setup()
      const before = await t.run((ctx) => ctx.db.get(ids.sessionId))
      expect(before?.lastActiveAt).toBeUndefined()
      jest.setSystemTime(at(10, 30))
      const result = await asAthlete.mutation(api.gppWorkoutSessions.pauseAbandonedSession, {
        sessionId: ids.sessionId,
      })
      expect(result).toEqual({ paused: true })
      const stored = await t.run((ctx) => ctx.db.get(ids.sessionId))
      expect(stored?.pausedAt).toBe(at(10, 30))
      expect(activeSeconds(stored!, at(12, 0))).toBe(90 * 60)
    })

    it('is safe to call again: the first pausedAt stands', async () => {
      const { asAthlete, ids, t } = await leftAfterASave()
      jest.setSystemTime(at(11, 0))
      await asAthlete.mutation(api.gppWorkoutSessions.pauseAbandonedSession, {
        sessionId: ids.sessionId,
      })
      jest.setSystemTime(at(12, 0))
      const again = await asAthlete.mutation(api.gppWorkoutSessions.pauseAbandonedSession, {
        sessionId: ids.sessionId,
      })
      expect(again).toEqual({ paused: false })
      expect((await t.run((ctx) => ctx.db.get(ids.sessionId)))?.pausedAt).toBe(at(9, 20))
    })

    it("never moves the athlete's own pause", async () => {
      const { asAthlete, ids, t } = await leftAfterASave()
      jest.setSystemTime(at(9, 25))
      await asAthlete.mutation(api.gppWorkoutSessions.pauseSession, { sessionId: ids.sessionId })
      jest.setSystemTime(at(11, 0))
      const result = await asAthlete.mutation(api.gppWorkoutSessions.pauseAbandonedSession, {
        sessionId: ids.sessionId,
      })
      expect(result).toEqual({ paused: false })
      expect((await t.run((ctx) => ctx.db.get(ids.sessionId)))?.pausedAt).toBe(at(9, 25))
    })

    it('waits 15 minutes of silence before it calls a session left', async () => {
      expect(ABANDONED_AFTER_MS).toBe(15 * 60_000)
      const { asAthlete, ids, t } = await leftAfterASave()
      jest.setSystemTime(at(9, 20) + ABANDONED_AFTER_MS - 1000)
      const almost = await asAthlete.mutation(api.gppWorkoutSessions.pauseAbandonedSession, {
        sessionId: ids.sessionId,
      })
      expect(almost).toEqual({ paused: false })
      expect((await t.run((ctx) => ctx.db.get(ids.sessionId)))?.pausedAt).toBeUndefined()
      jest.setSystemTime(at(9, 20) + ABANDONED_AFTER_MS)
      const later = await asAthlete.mutation(api.gppWorkoutSessions.pauseAbandonedSession, {
        sessionId: ids.sessionId,
      })
      expect(later).toEqual({ paused: true })
      // Cut at the last save, however long the silence was
      expect((await t.run((ctx) => ctx.db.get(ids.sessionId)))?.pausedAt).toBe(at(9, 20))
    })

    it('a 5-minute rest with the phone locked, then the app relaunched on Today: nothing pauses and the rest counts', async () => {
      const { asAthlete, ids, t } = await leftAfterASave()
      // Beats while the screen is on, then the phone locks at 9:22
      for (let beat = 1; beat <= 4; beat++) {
        jest.setSystemTime(at(9, 20) + beat * HEARTBEAT_MS)
        await asAthlete.mutation(api.gppWorkoutSessions.touchSession, { sessionId: ids.sessionId })
      }
      // The OS killed the app while locked; it relaunches on Today at 9:27
      jest.setSystemTime(at(9, 27))
      const result = await asAthlete.mutation(api.gppWorkoutSessions.pauseAbandonedSession, {
        sessionId: ids.sessionId,
      })
      expect(result).toEqual({ paused: false })
      expect((await t.run((ctx) => ctx.db.get(ids.sessionId)))?.pausedAt).toBeUndefined()
      // Back on the workout: the next set, then Finish at 9:30
      jest.setSystemTime(at(9, 28))
      await asAthlete.mutation(api.gppWorkoutSessions.updateProgress, {
        sessionId: ids.sessionId,
        exercises: progress(ids, 2),
      })
      jest.setSystemTime(at(9, 30))
      const done = await asAthlete.mutation(api.gppWorkoutSessions.completeSession, {
        sessionId: ids.sessionId,
        exercises: progress(ids, 3),
      })
      expect(done.totalDurationSeconds).toBe(30 * 60)
    })

    it("a workout reopened by a reload after the limit: its screen's check pauses it at the last beat", async () => {
      const { asAthlete, ids, t } = await leftAfterASave()
      jest.setSystemTime(at(9, 20, 30))
      await asAthlete.mutation(api.gppWorkoutSessions.touchSession, { sessionId: ids.sessionId })
      jest.setSystemTime(at(10, 0))
      expect(
        await asAthlete.mutation(api.gppWorkoutSessions.pauseAbandonedSession, {
          sessionId: ids.sessionId,
        })
      ).toEqual({ paused: true })
      expect((await t.run((ctx) => ctx.db.get(ids.sessionId)))?.pausedAt).toBe(at(9, 20, 30))
    })

    it("leaves a workout alone through a long rest while its screen's heartbeat runs", async () => {
      const { asAthlete, ids, t } = await leftAfterASave()
      // A three-minute rest: no saves, a beat every 30 seconds
      for (let beat = 1; beat <= 6; beat++) {
        jest.setSystemTime(at(9, 20) + beat * HEARTBEAT_MS)
        await asAthlete.mutation(api.gppWorkoutSessions.touchSession, { sessionId: ids.sessionId })
      }
      // Today on a second device looks in mid-rest
      jest.setSystemTime(at(9, 23, 10))
      const result = await asAthlete.mutation(api.gppWorkoutSessions.pauseAbandonedSession, {
        sessionId: ids.sessionId,
      })
      expect(result.paused).toBe(false)
      expect((await t.run((ctx) => ctx.db.get(ids.sessionId)))?.pausedAt).toBeUndefined()
    })

    it('never pauses before the session started or after now', async () => {
      const { asAthlete, ids, t } = await setup()
      // A lastActiveAt out of range, as a bad clock or a hand-edited row might leave
      await t.run((ctx) => ctx.db.patch(ids.sessionId, { lastActiveAt: at(8, 0) }))
      jest.setSystemTime(at(10, 0))
      await asAthlete.mutation(api.gppWorkoutSessions.pauseAbandonedSession, {
        sessionId: ids.sessionId,
      })
      expect((await t.run((ctx) => ctx.db.get(ids.sessionId)))?.pausedAt).toBe(at(9, 0))
    })

    it('does nothing for a finished or discarded session', async () => {
      const { asAthlete, ids, t } = await leftAfterASave()
      jest.setSystemTime(at(9, 40))
      await asAthlete.mutation(api.gppWorkoutSessions.completeSession, {
        sessionId: ids.sessionId,
        exercises: progress(ids, 3),
      })
      jest.setSystemTime(at(11, 0))
      expect(
        await asAthlete.mutation(api.gppWorkoutSessions.pauseAbandonedSession, {
          sessionId: ids.sessionId,
        })
      ).toEqual({ paused: false })
      const stored = await t.run((ctx) => ctx.db.get(ids.sessionId))
      expect(stored?.status).toBe('completed')
      expect(stored?.pausedAt).toBeUndefined()
    })

    it("won't touch another athlete's session", async () => {
      const { t, ids } = await leftAfterASave()
      await t.run((ctx) =>
        ctx.db.insert('users', {
          email: 'other@example.com',
          name: 'Other',
          clerkId: 'clerk_other',
          role: 'client',
          createdAt: Date.now(),
        })
      )
      const asOther = t.withIdentity({ subject: 'clerk_other', email: 'other@example.com' })
      jest.setSystemTime(at(11, 0))
      await expect(
        asOther.mutation(api.gppWorkoutSessions.pauseAbandonedSession, {
          sessionId: ids.sessionId,
        })
      ).rejects.toThrow(/Not authorized/)
      expect((await t.run((ctx) => ctx.db.get(ids.sessionId)))?.pausedAt).toBeUndefined()
    })

    it('needs a signed-in athlete', async () => {
      const { t, ids } = await leftAfterASave()
      await expect(
        t.mutation(api.gppWorkoutSessions.pauseAbandonedSession, { sessionId: ids.sessionId })
      ).rejects.toThrow(/Not authenticated/)
    })
  })

  describe('touchSession: the open workout screen says the session is live', () => {
    it('stamps lastActiveAt on a running session', async () => {
      const { asAthlete, ids, t } = await setup()
      jest.setSystemTime(at(9, 30))
      expect(
        await asAthlete.mutation(api.gppWorkoutSessions.touchSession, { sessionId: ids.sessionId })
      ).toEqual({ touched: true })
      const stored = await t.run((ctx) => ctx.db.get(ids.sessionId))
      expect(stored?.lastActiveAt).toBe(at(9, 30))
      expect(stored?.pausedAt).toBeUndefined()
    })

    it('leaves a paused session alone', async () => {
      const { asAthlete, ids, t } = await setup()
      jest.setSystemTime(at(9, 10))
      await asAthlete.mutation(api.gppWorkoutSessions.pauseSession, { sessionId: ids.sessionId })
      jest.setSystemTime(at(9, 30))
      expect(
        await asAthlete.mutation(api.gppWorkoutSessions.touchSession, { sessionId: ids.sessionId })
      ).toEqual({ touched: false })
      const stored = await t.run((ctx) => ctx.db.get(ids.sessionId))
      expect(stored?.lastActiveAt).toBe(at(9, 10))
      expect(stored?.pausedAt).toBe(at(9, 10))
    })

    it('leaves a finished session alone', async () => {
      const { asAthlete, ids, t } = await setup()
      jest.setSystemTime(at(9, 40))
      await asAthlete.mutation(api.gppWorkoutSessions.completeSession, {
        sessionId: ids.sessionId,
        exercises: progress(ids, 3),
      })
      jest.setSystemTime(at(9, 41))
      expect(
        await asAthlete.mutation(api.gppWorkoutSessions.touchSession, { sessionId: ids.sessionId })
      ).toEqual({ touched: false })
      expect((await t.run((ctx) => ctx.db.get(ids.sessionId)))?.lastActiveAt).toBeUndefined()
    })

    it("won't touch another athlete's session", async () => {
      const { t, ids } = await setup()
      await t.run((ctx) =>
        ctx.db.insert('users', {
          email: 'other@example.com',
          name: 'Other',
          clerkId: 'clerk_other',
          role: 'client',
          createdAt: Date.now(),
        })
      )
      const asOther = t.withIdentity({ subject: 'clerk_other', email: 'other@example.com' })
      await expect(
        asOther.mutation(api.gppWorkoutSessions.touchSession, { sessionId: ids.sessionId })
      ).rejects.toThrow(/Not authorized/)
    })
  })

  describe('starting the same workout again', () => {
    it('pauses a session left open at its last save before marking the new activity', async () => {
      const { asAthlete, ids, t } = await setup()
      jest.setSystemTime(at(9, 20))
      await asAthlete.mutation(api.gppWorkoutSessions.updateProgress, {
        sessionId: ids.sessionId,
        exercises: progress(ids, 1),
      })
      // The next morning, Start on the same workout's detail (Today never showed it)
      jest.setSystemTime(at(9, 20) + 24 * 3_600_000)
      const started = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
        templateId: ids.templateId,
      })
      expect(started).toMatchObject({ sessionId: ids.sessionId, isExisting: true })
      const reopened = await t.run((ctx) => ctx.db.get(ids.sessionId))
      expect(reopened?.pausedAt).toBe(at(9, 20))
      expect(reopened?.lastActiveAt).toBe(at(9, 20) + 24 * 3_600_000)
      // Execute resumes it as after any pause: the night stays out of the clock
      jest.setSystemTime(at(9, 21) + 24 * 3_600_000)
      await asAthlete.mutation(api.gppWorkoutSessions.resumeSession, { sessionId: ids.sessionId })
      const resumed = await t.run((ctx) => ctx.db.get(ids.sessionId))
      expect(resumed?.pausedAt).toBeUndefined()
      expect(activeSeconds(resumed!, at(9, 21) + 24 * 3_600_000)).toBe(20 * 60)
    })

    it('leaves a session silent for less than the limit running (a locked-phone rest)', async () => {
      const { asAthlete, ids, t } = await setup()
      jest.setSystemTime(at(9, 20))
      await asAthlete.mutation(api.gppWorkoutSessions.touchSession, { sessionId: ids.sessionId })
      jest.setSystemTime(at(9, 20) + ABANDONED_AFTER_MS - 60_000)
      await asAthlete.mutation(api.gppWorkoutSessions.startSession, { templateId: ids.templateId })
      expect((await t.run((ctx) => ctx.db.get(ids.sessionId)))?.pausedAt).toBeUndefined()
    })

    it('leaves a live session running', async () => {
      const { asAthlete, ids, t } = await setup()
      jest.setSystemTime(at(9, 20))
      await asAthlete.mutation(api.gppWorkoutSessions.touchSession, { sessionId: ids.sessionId })
      jest.setSystemTime(at(9, 20, 40))
      await asAthlete.mutation(api.gppWorkoutSessions.startSession, { templateId: ids.templateId })
      const stored = await t.run((ctx) => ctx.db.get(ids.sessionId))
      expect(stored?.pausedAt).toBeUndefined()
      expect(stored?.lastActiveAt).toBe(at(9, 20, 40))
    })

    it("keeps the athlete's own pause where it was", async () => {
      const { asAthlete, ids, t } = await setup()
      jest.setSystemTime(at(9, 15))
      await asAthlete.mutation(api.gppWorkoutSessions.pauseSession, { sessionId: ids.sessionId })
      jest.setSystemTime(at(12, 0))
      await asAthlete.mutation(api.gppWorkoutSessions.startSession, { templateId: ids.templateId })
      const stored = await t.run((ctx) => ctx.db.get(ids.sessionId))
      expect(stored?.pausedAt).toBe(at(9, 15))
      expect(stored?.lastActiveAt).toBe(at(12, 0))
    })
  })

  describe("a heartbeat doesn't change what the screens read", () => {
    it('leaves every query that returns the session deep-equal', async () => {
      const { asAthlete, ids } = await setup()
      jest.setSystemTime(at(9, 10))
      await asAthlete.mutation(api.gppWorkoutSessions.updateProgress, {
        sessionId: ids.sessionId,
        exercises: progress(ids, 1),
      })
      const read = () =>
        Promise.all([
          asAthlete.query(api.gppWorkoutSessions.getById, { sessionId: ids.sessionId }),
          asAthlete.query(api.gppWorkoutSessions.getCurrentSession, {}),
          asAthlete.query(api.gppWorkoutSessions.getSessionForTemplate, {
            templateId: ids.templateId,
          }),
          asAthlete.query(api.gppWorkoutSessions.getHistory, {}),
        ])
      const before = await read()
      expect(before[0]).not.toBeNull()
      expect(before[1]).not.toBeNull()
      expect(before[2]).not.toBeNull()
      expect(before[0]).not.toHaveProperty('lastActiveAt')
      jest.setSystemTime(at(9, 10, 30))
      await asAthlete.mutation(api.gppWorkoutSessions.touchSession, { sessionId: ids.sessionId })
      jest.setSystemTime(at(9, 11))
      await asAthlete.mutation(api.gppWorkoutSessions.touchSession, { sessionId: ids.sessionId })
      expect(await read()).toEqual(before)
    })
  })

  describe('pauseReason: why the session is paused', () => {
    const stored = (t: any, id: any) => t.run((ctx: any) => ctx.db.get(id))

    it("Exit sets 'exit', and a second Exit keeps the first pausedAt and reason", async () => {
      const { asAthlete, ids, t } = await setup()
      jest.setSystemTime(at(9, 10))
      await asAthlete.mutation(api.gppWorkoutSessions.pauseSession, { sessionId: ids.sessionId })
      expect(await stored(t, ids.sessionId)).toMatchObject({
        pausedAt: at(9, 10),
        pauseReason: 'exit',
      })
      jest.setSystemTime(at(9, 12))
      await asAthlete.mutation(api.gppWorkoutSessions.pauseSession, { sessionId: ids.sessionId })
      expect(await stored(t, ids.sessionId)).toMatchObject({
        pausedAt: at(9, 10),
        pauseReason: 'exit',
      })
    })

    it('Exit returns the pausedAt it wrote, the first one on a second Exit', async () => {
      const { asAthlete, ids } = await setup()
      jest.setSystemTime(at(9, 10))
      expect(
        await asAthlete.mutation(api.gppWorkoutSessions.pauseSession, { sessionId: ids.sessionId })
      ).toEqual({ success: true, pausedAt: at(9, 10) })
      jest.setSystemTime(at(9, 12))
      expect(
        await asAthlete.mutation(api.gppWorkoutSessions.pauseSession, { sessionId: ids.sessionId })
      ).toEqual({ success: true, pausedAt: at(9, 10) })
    })

    it("Today's pause of a session left open sets 'left_open'", async () => {
      const { asAthlete, ids, t } = await setup()
      jest.setSystemTime(at(9, 20))
      await asAthlete.mutation(api.gppWorkoutSessions.updateProgress, {
        sessionId: ids.sessionId,
        exercises: progress(ids, 1),
      })
      jest.setSystemTime(at(11, 0))
      await asAthlete.mutation(api.gppWorkoutSessions.pauseAbandonedSession, {
        sessionId: ids.sessionId,
      })
      expect(await stored(t, ids.sessionId)).toMatchObject({
        pausedAt: at(9, 20),
        pauseReason: 'left_open',
      })
    })

    it("Start on the same workout, left open, sets 'left_open'", async () => {
      const { asAthlete, ids, t } = await setup()
      jest.setSystemTime(at(9, 20))
      await asAthlete.mutation(api.gppWorkoutSessions.touchSession, { sessionId: ids.sessionId })
      jest.setSystemTime(at(12, 0))
      await asAthlete.mutation(api.gppWorkoutSessions.startSession, { templateId: ids.templateId })
      expect(await stored(t, ids.sessionId)).toMatchObject({
        pausedAt: at(9, 20),
        pauseReason: 'left_open',
      })
    })

    it('an Exit on a session already taken for left open keeps when it stopped, but becomes an Exit', async () => {
      const { asAthlete, ids, t } = await setup()
      await t.run((ctx) => ctx.db.patch(ids.sessionId, { lastActiveAt: at(9, 0) }))
      jest.setSystemTime(at(10, 0))
      await asAthlete.mutation(api.gppWorkoutSessions.pauseAbandonedSession, {
        sessionId: ids.sessionId,
      })
      jest.setSystemTime(at(10, 1))
      await asAthlete.mutation(api.gppWorkoutSessions.pauseSession, { sessionId: ids.sessionId })
      // The clock still stopped at the last save; the athlete's own Exit outranks
      // the left-open guess, so another device's open workout screen leaves it alone
      expect(await stored(t, ids.sessionId)).toMatchObject({
        pausedAt: at(9, 0),
        pauseReason: 'exit',
      })
    })

    it('resume clears the reason with the pause', async () => {
      const { asAthlete, ids, t } = await setup()
      jest.setSystemTime(at(9, 10))
      await asAthlete.mutation(api.gppWorkoutSessions.pauseSession, { sessionId: ids.sessionId })
      jest.setSystemTime(at(9, 30))
      await asAthlete.mutation(api.gppWorkoutSessions.resumeSession, { sessionId: ids.sessionId })
      const after = await stored(t, ids.sessionId)
      expect(after?.pausedAt).toBeUndefined()
      expect(after?.pauseReason).toBeUndefined()
    })

    it('finishing a paused session clears the reason with the pause', async () => {
      const { asAthlete, ids, t } = await setup()
      jest.setSystemTime(at(9, 10))
      await asAthlete.mutation(api.gppWorkoutSessions.pauseSession, { sessionId: ids.sessionId })
      jest.setSystemTime(at(9, 30))
      await asAthlete.mutation(api.gppWorkoutSessions.completeSession, {
        sessionId: ids.sessionId,
        exercises: progress(ids, 3),
      })
      const after = await stored(t, ids.sessionId)
      expect(after?.pausedAt).toBeUndefined()
      expect(after?.pauseReason).toBeUndefined()
    })

    it('the screens read the reason (unlike lastActiveAt)', async () => {
      const { asAthlete, ids } = await setup()
      jest.setSystemTime(at(9, 10))
      await asAthlete.mutation(api.gppWorkoutSessions.pauseSession, { sessionId: ids.sessionId })
      const byId = await asAthlete.query(api.gppWorkoutSessions.getById, {
        sessionId: ids.sessionId,
      })
      expect(byId?.pauseReason).toBe('exit')
      expect(byId).not.toHaveProperty('lastActiveAt')
      const current = await asAthlete.query(api.gppWorkoutSessions.getCurrentSession, {})
      expect(current?.pauseReason).toBe('exit')
    })
  })
})
