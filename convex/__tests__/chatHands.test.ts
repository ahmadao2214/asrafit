import { convexTest } from 'convex-test'
import schema from '../schema'
import { api, internal } from '../_generated/api'
import type { Id } from '../_generated/dataModel'
import { ALLOWED, fixture, modules } from '../../jest/chatHandsFixture'
import { shownMinutes } from '../../lib/workoutMinutes'

describe('chat hands', () => {
  it("reads today as the app's Today screen, warm-up apart from the main exercises", async () => {
    const { t, asAthlete, dayOne, sessionId, stretch, squat, hinge } = await fixture()
    // Not started, so the sets are the ones a start now would give
    await t.run((ctx) => ctx.db.patch(sessionId, { status: 'abandoned' }))
    const screen = await asAthlete.query(api.scheduleOverrides.getTodayWorkout, {
      namesSlot: true,
    })
    const tool = await t.query(internal.chatHands.readToday, { clerkId: 'clerk_athlete' })

    expect(screen?._id).toBe(dayOne)
    expect({ slot: tool.slot, status: tool.status, minutes: tool.minutes }).toEqual({
      slot: screen?.slot,
      status: 'not_started',
      // The same rounding the screen shows
      minutes: shownMinutes(screen!.estimatedDurationMinutes),
    })
    expect(tool.templateId).toBe(screen?._id)
    expect(tool.warmup).toMatchObject([{ exerciseId: stretch, name: "World's Greatest Stretch" }])
    expect(tool.main).toMatchObject([
      { index: 1, exerciseId: squat, name: 'Goblet Squat' },
      { index: 2, exerciseId: hinge, name: 'Hip Hinge' },
    ])
    // Every exercise on the screen is in exactly one group, in the screen's order.
    const shown = [...tool.warmup, ...tool.main]
    expect(shown.map(({ exerciseId, sets, reps }) => [exerciseId, sets, reps])).toEqual(
      screen?.exercises.map((row) => [row.exerciseId, row.scaledSets, row.scaledReps])
    )
  })

  it('shows an order the athlete set in the app', async () => {
    const { t, asAthlete, sessionId, squat, hinge } = await fixture()
    // The workout screen saves main exercises' template indices only.
    await asAthlete.mutation(api.gppWorkoutSessions.updateProgress, {
      sessionId,
      exercises: (await t.run((ctx) => ctx.db.get(sessionId)))!.exercises,
      exerciseOrder: [2, 1],
    })
    const tool = await t.query(internal.chatHands.readToday, { clerkId: 'clerk_athlete' })
    expect(tool.main.map((row) => row.exerciseId)).toEqual([hinge, squat])
    expect(tool.warmup).toHaveLength(1)
  })

  it('writes a reorder only after acceptance, in the shape the app saves, and refuses a stale one', async () => {
    const { t, asAthlete, sessionId, squat, hinge } = await fixture()
    const read = await t.query(internal.chatHands.readToday, { clerkId: 'clerk_athlete' })
    const preview = await t.query(internal.chatHands.previewReorder, {
      clerkId: 'clerk_athlete',
      sessionId,
      exerciseOrder: [2, 1],
    })
    expect(preview.valid).toBe(true)
    expect(preview.main?.map((row) => row.exerciseId)).toEqual([hinge, squat])
    expect(preview.warmup).toEqual(read.warmup)

    const todayId = (await asAthlete.query(api.scheduleOverrides.getTodayWorkout, {}))!._id
    const before = await asAthlete.query(api.gppWorkoutSessions.getSessionForTemplate, {
      templateId: todayId,
    })
    expect(before?.exerciseOrder).toBeUndefined()

    const declined = await t.mutation(internal.chatHands.commitReorder, {
      clerkId: 'clerk_athlete',
      sessionId,
      exerciseOrder: [2, 1],
      version: preview.version!,
      accepted: false,
    })
    expect(declined).toEqual({ written: false, reason: 'not_accepted' })

    const accepted = await t.mutation(internal.chatHands.commitReorder, {
      clerkId: 'clerk_athlete',
      sessionId,
      exerciseOrder: [2, 1],
      version: preview.version!,
      accepted: true,
    })
    expect(accepted).toEqual({ written: true, reason: 'ok' })

    const screen = await asAthlete.query(api.gppWorkoutSessions.getSessionForTemplate, {
      templateId: todayId,
    })
    expect(screen?.exerciseOrder).toEqual([2, 1])

    const stale = await t.mutation(internal.chatHands.commitReorder, {
      clerkId: 'clerk_athlete',
      sessionId,
      exerciseOrder: [1, 2],
      version: preview.version!,
      accepted: true,
    })
    expect(stale).toEqual({ written: false, reason: 'stale' })
    const after = await asAthlete.query(api.gppWorkoutSessions.getSessionForTemplate, {
      templateId: todayId,
    })
    expect(after?.exerciseOrder).toEqual([2, 1])
  })

  it('refuses an order that moves the warm-up, drops or repeats an exercise', async () => {
    const { t, sessionId } = await fixture()
    for (const exerciseOrder of [[0, 1, 2], [2], [2, 2], [2, 9], [1, 0]]) {
      const preview = await t.query(internal.chatHands.previewReorder, {
        clerkId: 'clerk_athlete',
        sessionId,
        exerciseOrder,
      })
      expect({ exerciseOrder, valid: preview.valid, expected: preview.expectedIndexes }).toEqual({
        exerciseOrder,
        valid: false,
        expected: [1, 2],
      })
      const write = await t.mutation(internal.chatHands.commitReorder, {
        clerkId: 'clerk_athlete',
        sessionId,
        exerciseOrder,
        version: preview.version ?? '',
        accepted: true,
      })
      expect({ exerciseOrder, write }).toEqual({
        exerciseOrder,
        write: { written: false, reason: 'bad_order' },
      })
    }
  })

  it('swaps two days only after acceptance, and refuses a stale swap', async () => {
    const { t, asAthlete } = await fixture()
    const slotA = { phase: 'GPP' as const, week: 1, day: 1 }
    const slotB = { phase: 'GPP' as const, week: 1, day: 2 }
    const preview = await t.query(internal.chatHands.previewSwap, {
      clerkId: 'clerk_athlete',
      slotA,
      slotB,
    })
    expect(preview).toMatchObject({
      valid: true,
      reason: 'ok',
      slotA: { ...slotA, before: 'Lower Body', after: 'Upper Body' },
      slotB: { ...slotB, before: 'Upper Body', after: 'Lower Body' },
      // The fixture's Lower Body workout is already started.
      inProgressWorkout: 'Lower Body',
    })

    const declined = await t.mutation(internal.chatHands.commitSwap, {
      clerkId: 'clerk_athlete',
      slotA,
      slotB,
      version: preview.version!,
      accepted: false,
    })
    expect(declined.written).toBe(false)

    const dayBefore = await t.query(internal.chatHands.readDay, {
      clerkId: 'clerk_athlete',
      slot: slotA,
    })
    expect(dayBefore.name).toBe('Lower Body')

    const accepted = await t.mutation(internal.chatHands.commitSwap, {
      clerkId: 'clerk_athlete',
      slotA,
      slotB,
      version: preview.version!,
      accepted: true,
    })
    expect(accepted).toEqual({ written: true, reason: 'ok' })

    const dayAfter = await t.query(internal.chatHands.readDay, {
      clerkId: 'clerk_athlete',
      slot: slotA,
    })
    expect(dayAfter.name).toBe('Upper Body')
    // The started workout stays today's workout; only the calendar moved.
    const today = await t.query(internal.chatHands.readToday, { clerkId: 'clerk_athlete' })
    expect({ name: today.name, status: today.status }).toEqual({
      name: 'Lower Body',
      status: 'in_progress',
    })

    const stale = await t.mutation(internal.chatHands.commitSwap, {
      clerkId: 'clerk_athlete',
      slotA,
      slotB,
      version: preview.version!,
      accepted: true,
    })
    expect(stale).toEqual({ written: false, reason: 'stale' })
    const still = await t.query(internal.chatHands.readDay, {
      clerkId: 'clerk_athlete',
      slot: slotA,
    })
    expect(still.name).toBe('Upper Body')
  })

  it('says why a swap is not possible, and refuses the write the same way', async () => {
    const { t } = await fixture()
    const cases = [
      [
        { phase: 'GPP' as const, week: 1, day: 1 },
        { phase: 'GPP' as const, week: 1, day: 1 },
        'same_slot',
      ],
      [
        { phase: 'GPP' as const, week: 1, day: 1 },
        { phase: 'SPP' as const, week: 1, day: 1 },
        'different_phases',
      ],
      [
        { phase: 'SPP' as const, week: 1, day: 1 },
        { phase: 'SPP' as const, week: 1, day: 2 },
        'locked',
      ],
      [
        { phase: 'GPP' as const, week: 1, day: 1 },
        { phase: 'GPP' as const, week: 1, day: 3 },
        'empty_slot',
      ],
    ] as const
    for (const [slotA, slotB, reason] of cases) {
      const preview = await t.query(internal.chatHands.previewSwap, {
        clerkId: 'clerk_athlete',
        slotA,
        slotB,
      })
      expect({
        reason,
        got: [preview.valid, preview.reason, preview.version],
      }).toEqual({
        reason,
        got: [false, reason, null],
      })
    }
    for (const [slotA, slotB, reason] of cases.slice(0, 3)) {
      const write = await t.mutation(internal.chatHands.commitSwap, {
        clerkId: 'clerk_athlete',
        slotA,
        slotB,
        version: 'x',
        accepted: true,
      })
      expect({ reason, write }).toEqual({ reason, write: { written: false, reason } })
    }
  })

  it('refuses to preview a swap of a workout already done in this block', async () => {
    const { t, dayTwo } = await fixture()
    await t.run(async (ctx) => {
      const user = (await ctx.db.query('users').first())!
      const program = (await ctx.db.query('user_programs').first())!
      await ctx.db.insert('gpp_workout_sessions', {
        userId: user._id,
        templateId: dayTwo,
        userProgramId: program._id,
        startedAt: Date.now(),
        completedAt: Date.now(),
        status: 'completed',
        exercises: [],
      })
    })
    const preview = await t.query(internal.chatHands.previewSwap, {
      clerkId: 'clerk_athlete',
      slotA: { phase: 'GPP', week: 1, day: 1 },
      slotB: { phase: 'GPP', week: 1, day: 2 },
    })
    expect({ valid: preview.valid, reason: preview.reason }).toEqual({
      valid: false,
      reason: 'completed',
    })
  })

  it("finds the athlete's started workout however many others share the template", async () => {
    const { t, dayOne, sessionId } = await fixture()
    await t.run(async (ctx) => {
      const program = (await ctx.db.query('user_programs').first())!
      for (let i = 0; i < 12; i++) {
        const other = await ctx.db.insert('users', {
          email: `other${i}@example.com`,
          name: 'Other',
          clerkId: `clerk_other_${i}`,
          createdAt: 1,
        })
        await ctx.db.insert('gpp_workout_sessions', {
          userId: other,
          templateId: dayOne,
          userProgramId: program._id,
          startedAt: Date.now() + i + 1,
          status: 'in_progress',
          exercises: [],
        })
      }
    })
    const today = await t.query(internal.chatHands.readToday, { clerkId: 'clerk_athlete' })
    expect({ status: today.status, sessionId: today.sessionId }).toEqual({
      status: 'in_progress',
      sessionId,
    })
  })

  it('refuses a week past the end of the phase instead of mapping it onto a real one', async () => {
    const { t } = await fixture()
    const slotA = { phase: 'GPP' as const, week: 1, day: 1 }
    const far = { phase: 'GPP' as const, week: 99, day: 2 }
    const preview = await t.query(internal.chatHands.previewSwap, {
      clerkId: 'clerk_athlete',
      slotA,
      slotB: far,
    })
    expect({ valid: preview.valid, reason: preview.reason }).toEqual({
      valid: false,
      reason: 'out_of_range',
    })
    const write = await t.mutation(internal.chatHands.commitSwap, {
      clerkId: 'clerk_athlete',
      slotA,
      slotB: far,
      version: 'x',
      accepted: true,
    })
    expect(write).toEqual({ written: false, reason: 'out_of_range' })
    const day = await t.query(internal.chatHands.readDay, { clerkId: 'clerk_athlete', slot: far })
    expect(day.templateId).toBeNull()
  })

  it('leaves a started workout alone once its phase is locked again', async () => {
    const { t, dayOne, dayTwo, sessionId } = await fixture()
    // The started workout belongs to SPP, which this athlete has not unlocked.
    await t.run((ctx) => ctx.db.patch(dayOne, { phase: 'SPP' }))
    const today = await t.query(internal.chatHands.readToday, { clerkId: 'clerk_athlete' })
    expect({ status: today.status, sessionId: today.sessionId }).toEqual({
      status: 'none',
      sessionId: null,
    })
    const preview = await t.query(internal.chatHands.previewReorder, {
      clerkId: 'clerk_athlete',
      sessionId,
      exerciseOrder: [2, 1],
    })
    expect(preview.valid).toBe(false)
    const write = await t.mutation(internal.chatHands.commitReorder, {
      clerkId: 'clerk_athlete',
      sessionId,
      exerciseOrder: [2, 1],
      version: 'x',
      accepted: true,
    })
    expect(write).toEqual({ written: false, reason: 'locked' })

    // A swap in the open phase doesn't name it either
    await t.run(async (ctx) => {
      const { _id, _creationTime, ...template } = (await ctx.db.get(dayTwo))!
      await ctx.db.insert('program_templates', { ...template, day: 3, name: 'Third' })
    })
    const swap = await t.query(internal.chatHands.previewSwap, {
      clerkId: 'clerk_athlete',
      slotA: { phase: 'GPP', week: 1, day: 2 },
      slotB: { phase: 'GPP', week: 1, day: 3 },
    })
    expect(swap).toMatchObject({ valid: true, inProgressWorkout: null })
  })

  it('reads a scheduled workout as scheduled, with no session to reorder', async () => {
    const { t, sessionId } = await fixture()
    await t.run((ctx) => ctx.db.patch(sessionId, { status: 'abandoned' }))
    const today = await t.query(internal.chatHands.readToday, { clerkId: 'clerk_athlete' })
    expect({ status: today.status, sessionId: today.sessionId }).toEqual({
      status: 'not_started',
      sessionId: null,
    })
  })

  describe('a finished workout (regression: offered again as scheduled)', () => {
    const finish = (
      { t }: Awaited<ReturnType<typeof fixture>>,
      templateId: Id<'program_templates'>,
      completedAt = Date.now()
    ) =>
      t.run(async (ctx) => {
        const program = (await ctx.db.query('user_programs').first())!
        await ctx.db.insert('gpp_workout_sessions', {
          userId: program.userId,
          templateId,
          userProgramId: program._id,
          startedAt: completedAt,
          completedAt,
          status: 'completed',
          exercises: [],
        })
      })
    const today = async ({ t }: Awaited<ReturnType<typeof fixture>>) => {
      const read = await t.query(internal.chatHands.readToday, { clerkId: 'clerk_athlete' })
      return { templateId: read.templateId, status: read.status }
    }

    it('reads as finished when it was picked for today', async () => {
      const f = await fixture()
      await f.t.run((ctx) => ctx.db.patch(f.sessionId, { status: 'abandoned' }))
      await f.asAthlete.mutation(api.scheduleOverrides.setTodayFocus, { templateId: f.dayTwo })
      await finish(f, f.dayTwo)
      expect(await today(f)).toEqual({ templateId: f.dayTwo, status: 'finished' })
    })

    it('reads as finished when nothing is left before the check-in', async () => {
      const f = await fixture()
      await f.t.run((ctx) => ctx.db.patch(f.sessionId, { status: 'abandoned' }))
      const now = Date.now()
      await finish(f, f.dayOne, now)
      await finish(f, f.dayTwo, now + 1)
      expect(await today(f)).toEqual({ templateId: f.dayTwo, status: 'finished' })
    })
  })

  it('says Running for an athlete who picked Cross Country before the rename', async () => {
    const { t } = await fixture()
    await t.run(async (ctx) => {
      const program = (await ctx.db.query('user_programs').first())!
      const sportId = await ctx.db.insert('sports', { name: 'Cross Country', gppCategoryId: 1 })
      await ctx.db.patch(program.intakeResponseId, { sportId })
    })
    const read = await t.query(internal.chatHands.readProgram, { clerkId: 'clerk_athlete' })
    expect(read?.sport).toBe('Running')
  })

  it('reads the status of the exact week, and the sets the app shows for it, when a phase repeats a workout', async () => {
    const { t, asAthlete, sessionId, dayOne } = await fixture()
    const lastWeek = await t.run(async (ctx) => {
      const program = (await ctx.db.query('user_programs').first())!
      // Eight weeks: weeks 2 and 3 hold the same workout, and week 8 is the easier one
      await ctx.db.patch(program._id, { weeksPerPhase: 8 })
      const { _id, _creationTime, ...template } = (await ctx.db.get(dayOne))!
      await ctx.db.patch(dayOne, { week: 2 })
      await ctx.db.patch(sessionId, {
        scalingSnapshot: {
          categoryId: 2,
          phase: 'GPP',
          ageGroup: '18-35',
          yearsOfExperience: 2,
          slotKey: 'GPP-2-1',
        },
      })
      return ctx.db.insert('program_templates', { ...template, week: 4 })
    })
    const read = (week: number) =>
      t.query(internal.chatHands.readDay, {
        clerkId: 'clerk_athlete',
        slot: { phase: 'GPP', week, day: 1 },
      })
    const [open, repeat, easier] = [await read(2), await read(3), await read(8)]
    expect([open.status, repeat.status]).toEqual(['in_progress', 'not_started'])
    // Started today, it gets today's sets: the workout page says so too
    const page = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: lastWeek,
      slot: { phase: 'GPP', week: 8, day: 1 },
    })
    expect(easier.main[0].sets).toBe(page!.exercises[1].scaledSets)
  })

  describe('a restricted lift the app substitutes', () => {
    /** Day one's hinge slot still says Depth Jump, a catalog row too old to carry its difficulty. */
    async function withDepthJump() {
      const base = await fixture()
      const { t, dayOne, stretch, squat } = base
      const ids = await t.run(async (ctx) => {
        const depthJump = await ctx.db.insert('exercises', {
          name: 'Depth Jump',
          slug: 'depth_jump',
          tags: ['lower_body', 'plyometric'],
        })
        const boxJump = await ctx.db.insert('exercises', {
          name: 'Box Jump',
          slug: 'box_jump',
          tags: ['lower_body', 'plyometric'],
          difficulty: 'intermediate',
        })
        const template = (await ctx.db.get(dayOne))!
        await ctx.db.patch(dayOne, {
          exercises: template.exercises.map((row, index) =>
            index === 2 ? { ...row, exerciseId: depthJump } : row
          ),
        })
        return { depthJump, boxJump }
      })
      return { ...base, ...ids, stretch, squat }
    }

    it('reads the substitute a Novice will be given, not the stale template lift', async () => {
      const { t, sessionId, squat, boxJump, depthJump } = await withDepthJump()
      await t.run((ctx) => ctx.db.patch(sessionId, { status: 'abandoned' }))

      const today = await t.query(internal.chatHands.readToday, { clerkId: 'clerk_athlete' })
      const day = await t.query(internal.chatHands.readDay, {
        clerkId: 'clerk_athlete',
        slot: { phase: 'GPP', week: 1, day: 1 },
      })
      for (const read of [today, day]) {
        expect(read.main).toMatchObject([
          { index: 1, exerciseId: squat, name: 'Goblet Squat' },
          { index: 2, exerciseId: boxJump, name: 'Box Jump' },
        ])
        expect(JSON.stringify(read)).not.toContain(depthJump)
      }
    })

    it("reads and reorders a started workout by the lifts it saved, in the app's template indices", async () => {
      const { t, sessionId, stretch, squat, boxJump, depthJump } = await withDepthJump()
      await t.run((ctx) =>
        ctx.db.patch(sessionId, {
          scalingSnapshot: {
            categoryId: 2,
            phase: 'GPP',
            ageGroup: '14-17',
            yearsOfExperience: 2,
            prescriptions: [
              { sourceId: squat, exerciseId: squat },
              { sourceId: depthJump, exerciseId: boxJump },
            ],
          },
        })
      )

      const today = await t.query(internal.chatHands.readToday, { clerkId: 'clerk_athlete' })
      const day = await t.query(internal.chatHands.readDay, {
        clerkId: 'clerk_athlete',
        slot: { phase: 'GPP', week: 1, day: 1 },
      })
      const preview = await t.query(internal.chatHands.previewReorder, {
        clerkId: 'clerk_athlete',
        sessionId,
        exerciseOrder: [2, 1],
      })
      expect(today.status).toBe('in_progress')
      expect(today.warmup).toMatchObject([
        { exerciseId: stretch, name: "World's Greatest Stretch" },
      ])
      for (const read of [today, day]) {
        expect(read.main.map((row) => row.name)).toEqual(['Goblet Squat', 'Box Jump'])
      }
      expect(preview.valid).toBe(true)
      expect(preview.main).toMatchObject([
        { index: 2, exerciseId: boxJump, name: 'Box Jump' },
        { index: 1, exerciseId: squat, name: 'Goblet Squat' },
      ])
      for (const read of [today, day, preview]) {
        expect(JSON.stringify(read)).not.toContain(depthJump)
      }

      const write = await t.mutation(internal.chatHands.commitReorder, {
        clerkId: 'clerk_athlete',
        sessionId,
        exerciseOrder: [2, 1],
        version: preview.version!,
        accepted: true,
      })
      expect(write).toEqual({ written: true, reason: 'ok' })
      const after = await t.query(internal.chatHands.readToday, { clerkId: 'clerk_athlete' })
      expect(after.main.map((row) => row.exerciseId)).toEqual([boxJump, squat])
    })
  })

  it('does not read a locked phase', async () => {
    const { t, dayOne } = await fixture()
    await t.run(async (ctx) => {
      const program = (await ctx.db.query('user_programs').first())!
      await ctx.db.patch(program._id, { weeksPerPhase: 1 })
      const { _id, _creationTime, ...template } = (await ctx.db.get(dayOne))!
      await ctx.db.insert('program_templates', { ...template, phase: 'SPP', name: 'Secret' })
    })
    const day = await t.query(internal.chatHands.readDay, {
      clerkId: 'clerk_athlete',
      slot: { phase: 'SPP', week: 1, day: 1 },
    })
    expect(day.locked).toBe(true)
    expect(day.main).toEqual([])
    expect(day.warmup).toEqual([])
    const { workouts } = await t.query(internal.chatPlan.readSchedule, { clerkId: 'clerk_athlete' })
    expect(workouts.filter((workout) => workout.locked).length).toBeGreaterThan(0)
    expect(JSON.stringify(workouts)).toContain('Lower Body')
    expect(JSON.stringify(workouts)).not.toMatch(/Secret|SPP/)
    // Week 1 is under way and the last one, so new days start in the locked phase
    const days = await t.query(internal.chatChanges.previewTrainingDays, {
      clerkId: 'clerk_athlete',
      days: ['monday', 'friday'],
      timezoneOffsetMinutes: 0,
    })
    expect(days).toMatchObject({ valid: true, waitsForCheckIn: true, workoutsPerWeek: 2 })
    expect(JSON.stringify(days)).not.toMatch(/Secret|SPP/)
  })

  it('fills in the missing end of a date range, and says when the dates are wrong', async () => {
    const { t } = await fixture()
    const read = (range: { from?: string; to?: string }) =>
      Promise.all([
        t.query(internal.chatPlan.readSchedule, { clerkId: 'clerk_athlete', ...range }),
        t.query(internal.chatPlan.readHistory, { clerkId: 'clerk_athlete', ...range }),
      ])
    expect((await read({ from: '2030-03-01' }))[0]).toMatchObject({
      reason: 'ok',
      to: '2030-03-14',
    })
    expect((await read({ to: '2020-03-28' }))[1]).toMatchObject({
      reason: 'ok',
      from: '2020-03-01',
    })
    for (const answer of await read({ from: '2027-02-30', to: '2027-03-05' }))
      expect(answer).toMatchObject({ reason: 'bad_dates', workouts: [] })
  })

  it('has nothing to read before intake', async () => {
    const t = convexTest(schema, modules)
    await t.run(async (ctx) => {
      await ctx.db.insert('users', {
        email: 'new@example.com',
        name: 'New',
        clerkId: 'clerk_new',
        createdAt: Date.now(),
        assistantAccess: ALLOWED,
      })
    })
    const clerkId = 'clerk_new'
    expect(await t.query(internal.chatHands.readProgram, { clerkId })).toBeNull()
    expect(await t.query(internal.chatHands.readToday, { clerkId })).toMatchObject({
      status: 'none',
      main: [],
    })
  })
})
