import { convexTest } from 'convex-test'
import { ConvexError } from 'convex/values'
import schema from '../schema'
import { api, internal } from '../_generated/api'
import { INVALID_REPORT_CONTEXT_MESSAGE } from '../feedback'
import type { Id } from '../_generated/dataModel'
import { convexModules } from '../../jest/convexModules'
import { FEEDBACK_RATE_LIMIT_MAX, feedbackRateLimitMessage } from '../../lib/feedbackValidation'
import { feedbackErrorMessage } from '../../lib/feedbackErrors'

const modules = convexModules()

const baseContext = {
  platform: 'ios' as const,
  osVersion: '18.2',
  appVersion: '1.0.0',
  buildNumber: '23',
  screenRoute: '/(athlete)/profile',
  colorScheme: 'dark' as const,
}

async function setup() {
  const t = convexTest(schema, modules)
  const seeded = await t.run(async (ctx) => {
    const now = Date.now()
    const athleteId = await ctx.db.insert('users', {
      email: 'athlete@example.com',
      name: 'Pilot Athlete',
      clerkId: 'clerk_athlete',
      createdAt: now,
    })
    const otherAthleteId = await ctx.db.insert('users', {
      email: 'other@example.com',
      name: 'Other Athlete',
      clerkId: 'clerk_other',
      createdAt: now,
    })
    const founderId = await ctx.db.insert('users', {
      email: 'azhar@wanderfit.app',
      name: 'Azhar',
      clerkId: 'clerk_founder',
      createdAt: now,
    })
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const exerciseId = await ctx.db.insert('exercises', {
      name: 'Goblet Squat',
      slug: 'goblet_squat',
      tags: ['lower_body', 'squat'],
    })
    const templateId = await ctx.db.insert('program_templates', {
      gppCategoryId: 2,
      phase: 'GPP',
      skillLevel: 'Novice',
      week: 1,
      day: 1,
      name: 'Lower Body Foundation',
      estimatedDurationMinutes: 40,
      exercises: [
        {
          exerciseId,
          sets: 3,
          reps: '10',
          restSeconds: 60,
          orderIndex: 0,
        },
      ],
    })
    const intakeId = await ctx.db.insert('intake_responses', {
      userId: athleteId,
      sportId,
      yearsOfExperience: 1,
      preferredTrainingDaysPerWeek: 3,
      assignedGppCategoryId: 2,
      assignedSkillLevel: 'Novice',
      intakeType: 'initial',
      completedAt: now,
    })
    const programId = await ctx.db.insert('user_programs', {
      userId: athleteId,
      intakeResponseId: intakeId,
      gppCategoryId: 2,
      skillLevel: 'Novice',
      currentPhase: 'GPP',
      currentWeek: 1,
      currentDay: 1,
      phaseStartDate: now,
      createdAt: now,
      updatedAt: now,
    })
    const athleteSessionId = await ctx.db.insert('gpp_workout_sessions', {
      userId: athleteId,
      templateId,
      userProgramId: programId,
      startedAt: now - 1000,
      status: 'in_progress',
      exercises: [],
    })
    const otherSessionId = await ctx.db.insert('gpp_workout_sessions', {
      userId: otherAthleteId,
      templateId,
      userProgramId: programId,
      startedAt: now - 1000,
      status: 'in_progress',
      exercises: [],
    })

    return {
      athleteId,
      otherAthleteId,
      founderId,
      sportId,
      exerciseId,
      templateId,
      programId,
      athleteSessionId,
      otherSessionId,
    }
  })

  return {
    t,
    ...seeded,
    asAthlete: t.withIdentity({
      subject: 'clerk_athlete',
      email: 'athlete@example.com',
      emailVerified: true,
    }),
    asFounder: t.withIdentity({
      subject: 'clerk_founder',
      email: 'Azhar@WanderFit.app',
      emailVerified: true,
    }),
    asUnverifiedFounder: t.withIdentity({
      subject: 'clerk_founder',
      email: 'azhar@wanderfit.app',
      emailVerified: false,
    }),
  }
}

async function addCompletedWorkouts(
  t: ReturnType<typeof convexTest>,
  ids: {
    athleteId: Id<'users'>
    templateId: Id<'program_templates'>
    programId: Id<'user_programs'>
  },
  count: number
) {
  await t.run(async (ctx) => {
    const now = Date.now()
    for (let i = 0; i < count; i++) {
      await ctx.db.insert('gpp_workout_sessions', {
        userId: ids.athleteId,
        templateId: ids.templateId,
        userProgramId: ids.programId,
        startedAt: now - (i + 1) * 3_600_000,
        completedAt: now - (i + 1) * 3_600_000 + 1_800_000,
        status: 'completed',
        exercises: [],
      })
    }
  })
}

/** How a call was refused, and what the app shows: production only passes a ConvexError's data. */
const refusal = (call: Promise<unknown>) =>
  call.then(
    () => 'allowed',
    (error: unknown) => ({
      isConvexError: error instanceof ConvexError,
      shown: feedbackErrorMessage(error, 'fallback'),
    })
  )

describe('convex/feedback', () => {
  const originalInternalEmails = process.env.INTERNAL_EMAILS
  const originalWebhookUrl = process.env.FEEDBACK_WEBHOOK_URL

  beforeEach(() => {
    process.env.INTERNAL_EMAILS = 'azhar@wanderfit.app, greg@wanderfit.app'
    delete process.env.FEEDBACK_WEBHOOK_URL
  })

  afterAll(() => {
    if (originalInternalEmails === undefined) {
      delete process.env.INTERNAL_EMAILS
    } else {
      process.env.INTERNAL_EMAILS = originalInternalEmails
    }
    if (originalWebhookUrl === undefined) {
      delete process.env.FEEDBACK_WEBHOOK_URL
    } else {
      process.env.FEEDBACK_WEBHOOK_URL = originalWebhookUrl
    }
  })

  describe('internal tester allowlist (INTERNAL_EMAILS)', () => {
    it('tags verified allowlisted emails case-insensitively and rejects unverified claims', async () => {
      const { asAthlete, asFounder, asUnverifiedFounder } = await setup()

      expect(await asFounder.query(api.feedback.getAccess, {})).toEqual({ isInternal: true })
      expect(await asUnverifiedFounder.query(api.feedback.getAccess, {})).toEqual({
        isInternal: false,
      })
      expect(await asAthlete.query(api.feedback.getAccess, {})).toEqual({ isInternal: false })
    })
  })

  describe('Feature 1 — Private Rating & Independent Store Review', () => {
    it('stores private rating with server-computed workout count and updates prompt state', async () => {
      const { t, asAthlete, athleteId, templateId, programId } = await setup()
      await addCompletedWorkouts(t, { athleteId, templateId, programId }, 2)

      const { ratingId } = await asAthlete.mutation(api.feedback.submitRating, {
        stars: 4,
        note: '  Love the warmup flow  ',
        trigger: 'post_workout_prompt',
        context: baseContext,
      })

      const stored = await t.run((ctx) => ctx.db.get(ratingId))
      expect(stored).toMatchObject({
        userId: athleteId,
        isInternal: false,
        stars: 4,
        note: 'Love the warmup flow',
        trigger: 'post_workout_prompt',
        completedWorkoutsAtSubmission: 2,
      })

      const eligibilityAfter = await asAthlete.query(api.feedback.getPromptEligibility, {})
      expect(eligibilityAfter.shouldShowPrivateRatingPrompt).toBe(false)
    })

    it('rejects out-of-range star ratings', async () => {
      const { asAthlete } = await setup()
      await expect(
        asAthlete.mutation(api.feedback.submitRating, {
          stars: 6,
          trigger: 'profile_manual',
          context: baseContext,
        })
      ).rejects.toThrow('between 1 and 5')
    })

    it('triggers private rating at 2 workouts and store review independently at 5 workouts even after a 1-star private rating', async () => {
      const { t, asAthlete, athleteId, templateId, programId } = await setup()

      // 1 workout: neither prompt
      await addCompletedWorkouts(t, { athleteId, templateId, programId }, 1)
      expect(await asAthlete.query(api.feedback.getPromptEligibility, {})).toMatchObject({
        shouldShowPrivateRatingPrompt: false,
        shouldRequestStoreReview: false,
      })

      // 2nd workout: private rating eligible
      await addCompletedWorkouts(t, { athleteId, templateId, programId }, 1)
      expect(await asAthlete.query(api.feedback.getPromptEligibility, {})).toMatchObject({
        shouldShowPrivateRatingPrompt: true,
        shouldRequestStoreReview: false,
      })

      // Submit a 1-star private rating
      await asAthlete.mutation(api.feedback.submitRating, {
        stars: 1,
        note: 'Volume felt too high',
        trigger: 'post_workout_prompt',
        context: baseContext,
      })

      // Add 3 more workouts (total = 5) — native store review is eligible immediately,
      // strictly independent of the 1-star private rating or when it was submitted.
      await addCompletedWorkouts(t, { athleteId, templateId, programId }, 3)

      expect(await asAthlete.query(api.feedback.getPromptEligibility, {})).toMatchObject({
        shouldShowPrivateRatingPrompt: false,
        shouldRequestStoreReview: true,
        completedWorkoutsCount: 5,
      })

      // Recording store review starts the 90-day cooldown
      await asAthlete.mutation(api.feedback.recordStoreReviewRequested, {})
      expect(await asAthlete.query(api.feedback.getPromptEligibility, {})).toMatchObject({
        shouldShowPrivateRatingPrompt: false,
        shouldRequestStoreReview: false,
      })
    })

    it('suppresses both prompts while a reassessment check-in is pending', async () => {
      const { t, asAthlete, athleteId, templateId, programId } = await setup()
      await addCompletedWorkouts(t, { athleteId, templateId, programId }, 5)
      await t.run((ctx) => ctx.db.patch(programId, { reassessmentPendingForPhase: 'GPP' }))

      expect(await asAthlete.query(api.feedback.getPromptEligibility, {})).toMatchObject({
        shouldShowPrivateRatingPrompt: false,
        shouldRequestStoreReview: false,
      })
    })

    it('records private rating dismissal and suppresses subsequent prompts during cooldown', async () => {
      const { t, asAthlete, athleteId, templateId, programId } = await setup()
      await addCompletedWorkouts(t, { athleteId, templateId, programId }, 2)

      await asAthlete.mutation(api.feedback.dismissRatingPrompt, {})
      expect(await asAthlete.query(api.feedback.getPromptEligibility, {})).toMatchObject({
        shouldShowPrivateRatingPrompt: false,
      })
    })
  })

  describe('Feature 2 — Bug Reports', () => {
    it('stores structured workout context, resolves exerciseName server-side, and ignores legacy PostHog session IDs', async () => {
      const { t, asAthlete, athleteId, athleteSessionId, templateId, exerciseId } = await setup()

      const { bugReportId } = await asAthlete.mutation(api.feedback.submitBugReport, {
        title: '6x12 looks way too high',
        details: 'Goblet squat prescribed 6 sets of 12 in GPP W1D1.',
        severity: 'annoying',
        source: 'workout_execute',
        context: {
          ...baseContext,
          screenRoute: '/workout/execute/private-session-id?token=private',
        },
        workoutContext: {
          gppSessionId: athleteSessionId,
          templateId,
          exerciseId,
        },
        posthogSessionId: 'ph_sess_123',
      })

      const stored = await t.run((ctx) => ctx.db.get(bugReportId))
      expect(stored).not.toHaveProperty('posthogSessionId')
      expect(stored?.context.screenRoute).toBe('workout_execute')
      expect(stored).toMatchObject({
        userId: athleteId,
        isInternal: false,
        status: 'new',
        severity: 'annoying',
        source: 'workout_execute',
        workoutContext: {
          gppSessionId: athleteSessionId,
          templateId,
          exerciseId,
          exerciseName: 'Goblet Squat',
        },
      })
    })

    it('accepts a reviewed context without IDs and rejects unsafe controls, screens and sets', async () => {
      const { t, asAthlete } = await setup()
      const report = {
        title: 'Wrong set',
        details: 'Set count changed',
        severity: 'minor' as const,
        source: 'screen' as const,
        control: 'sheet',
        subjectScreen: 'workout_execute',
        context: { ...baseContext, screenRoute: 'profile' },
        workoutContext: { workoutName: 'Upper body', exerciseName: 'Bench Press', setNumber: 2 },
      }
      const { bugReportId } = await asAthlete.mutation(api.feedback.submitBugReport, report)
      expect(await t.run((ctx) => ctx.db.get(bugReportId))).toMatchObject(report)
      const refusals: unknown[] = []
      for (const fields of [
        { subjectScreen: 'private?token=sample' },
        { control: 'custom user text' },
        { context: { ...baseContext, screenRoute: 'https://example.com' } },
        ...[0, 1.5, 101].map((setNumber) => ({ workoutContext: { setNumber } })),
      ]) {
        refusals.push(
          await refusal(asAthlete.mutation(api.feedback.submitBugReport, { ...report, ...fields }))
        )
      }
      expect(refusals).toEqual(
        refusals.map(() => ({ isConvexError: true, shown: INVALID_REPORT_CONTEXT_MESSAGE }))
      )
      expect(await t.run((ctx) => ctx.db.query('bug_reports').collect())).toHaveLength(1)
    })

    it("rejects referencing another athlete's gppSessionId", async () => {
      const { asAthlete, otherSessionId } = await setup()

      await expect(
        asAthlete.mutation(api.feedback.submitBugReport, {
          title: 'Spoofed session',
          details: "Trying to attach another athlete's session ID.",
          severity: 'minor',
          source: 'workout_execute',
          context: baseContext,
          workoutContext: { gppSessionId: otherSessionId },
        })
      ).rejects.toThrow('Not authorized to reference this workout session')
    })
  })

  describe('Feature 3 — Feature Requests', () => {
    it('stores categorized feature request with status new and internal tag', async () => {
      const { t, asFounder, founderId } = await setup()

      const { featureRequestId } = await asFounder.mutation(api.feedback.submitFeatureRequest, {
        category: 'equipment_gym_home',
        title: 'Home vs Gym toggle',
        details: 'Let athletes switch when training in a hotel gym.',
        context: baseContext,
      })

      const stored = await t.run((ctx) => ctx.db.get(featureRequestId))
      expect(stored).toMatchObject({
        userId: founderId,
        isInternal: true,
        category: 'equipment_gym_home',
        status: 'new',
      })
    })
  })

  describe('Rate limiting', () => {
    const originalLimit = process.env.FEEDBACK_RATE_LIMIT_PER_HOUR

    beforeEach(() => {
      delete process.env.FEEDBACK_RATE_LIMIT_PER_HOUR
    })

    afterEach(() => {
      jest.restoreAllMocks()
      if (originalLimit === undefined) delete process.env.FEEDBACK_RATE_LIMIT_PER_HOUR
      else process.env.FEEDBACK_RATE_LIMIT_PER_HOUR = originalLimit
    })

    const idea = (as: { mutation: ReturnType<typeof convexTest>['mutation'] }, title: string) =>
      as.mutation(api.feedback.submitFeatureRequest, {
        category: 'other',
        title,
        details: 'Idea details',
        context: baseContext,
      })

    /** Sends `count` ideas and returns what each did. */
    async function sendIdeas(
      as: { mutation: ReturnType<typeof convexTest>['mutation'] },
      count: number
    ) {
      const results: unknown[] = []
      for (let i = 0; i < count; i++) {
        results.push(
          await refusal(idea(as, `Idea ${i}`)).then((r) => (r === 'allowed' ? r : 'refused'))
        )
      }
      return results
    }

    it('sets no limit when FEEDBACK_RATE_LIMIT_PER_HOUR is off or 0 (the beta setting)', async () => {
      for (const value of ['off', 'OFF', '0']) {
        process.env.FEEDBACK_RATE_LIMIT_PER_HOUR = value
        const { asAthlete } = await setup()
        expect({ value, results: await sendIdeas(asAthlete, FEEDBACK_RATE_LIMIT_MAX + 5) }).toEqual(
          {
            value,
            results: Array(FEEDBACK_RATE_LIMIT_MAX + 5).fill('allowed'),
          }
        )
      }
    })

    it('uses a custom limit from FEEDBACK_RATE_LIMIT_PER_HOUR and counts the wait from it', async () => {
      process.env.FEEDBACK_RATE_LIMIT_PER_HOUR = '3'
      const { asAthlete } = await setup()
      const start = Date.UTC(2026, 11, 19, 15, 0, 0)
      const clock = jest.spyOn(Date, 'now')
      for (let i = 0; i < 3; i++) {
        clock.mockReturnValue(start + i * 60_000)
        await idea(asAthlete, `Idea ${i}`)
      }
      clock.mockReturnValue(start + 10 * 60_000)
      expect(await refusal(idea(asAthlete, 'Fourth'))).toEqual({
        isConvexError: true,
        shown: feedbackRateLimitMessage(50),
      })
    })

    it('falls back to 20 when FEEDBACK_RATE_LIMIT_PER_HOUR is unreadable', async () => {
      process.env.FEEDBACK_RATE_LIMIT_PER_HOUR = 'abc'
      const { asAthlete } = await setup()
      const results = await sendIdeas(asAthlete, FEEDBACK_RATE_LIMIT_MAX + 1)
      expect(results.at(-1)).toBe('refused')
      expect(results.filter((r) => r === 'allowed')).toHaveLength(FEEDBACK_RATE_LIMIT_MAX)
    })

    it('never limits an internal tester, whatever the setting', async () => {
      for (const value of [undefined, '1']) {
        if (value === undefined) delete process.env.FEEDBACK_RATE_LIMIT_PER_HOUR
        else process.env.FEEDBACK_RATE_LIMIT_PER_HOUR = value
        const { asFounder, asUnverifiedFounder } = await setup()
        const count = value === undefined ? FEEDBACK_RATE_LIMIT_MAX + 2 : 3
        expect({ value, results: await sendIdeas(asFounder, count) }).toEqual({
          value,
          results: Array(count).fill('allowed'),
        })
        // An unverified claim to the same address is an ordinary athlete: it shares
        // clerk_founder's rows just sent above, so a limit of 1 refuses it
        if (value === '1') {
          expect(await sendIdeas(asUnverifiedFounder, 1)).toEqual(['refused'])
        }
      }
    })

    it(`allows ${FEEDBACK_RATE_LIMIT_MAX} submissions per hour across feedback types and rejects the next`, async () => {
      const { asAthlete } = await setup()
      expect(FEEDBACK_RATE_LIMIT_MAX).toBe(20)

      for (let i = 0; i < 7; i++) {
        await asAthlete.mutation(api.feedback.submitRating, {
          stars: 5,
          trigger: 'profile_manual',
          context: baseContext,
        })
      }
      for (let i = 0; i < 7; i++) {
        await asAthlete.mutation(api.feedback.submitBugReport, {
          title: `Bug ${i}`,
          details: 'Details here',
          severity: 'minor',
          source: 'profile',
          context: baseContext,
        })
      }
      for (let i = 0; i < 6; i++) {
        await asAthlete.mutation(api.feedback.submitFeatureRequest, {
          category: 'other',
          title: `Idea ${i}`,
          details: 'Idea details',
          context: baseContext,
        })
      }

      await expect(
        asAthlete.mutation(api.feedback.submitFeatureRequest, {
          category: 'other',
          title: '21st submission',
          details: 'Should be rate-limited',
          context: baseContext,
        })
      ).rejects.toThrow("You've sent a lot of feedback this hour")
    })

    it('refuses the 21st with a ConvexError saying when, and accepts one after the window passes', async () => {
      const { t, asAthlete } = await setup()
      const start = Date.UTC(2026, 11, 19, 15, 0, 0)
      const clock = jest.spyOn(Date, 'now')
      const minute = 60_000
      const bug = (title: string) =>
        asAthlete.mutation(api.feedback.submitBugReport, {
          title,
          details: 'Details here',
          severity: 'minor',
          source: 'profile',
          context: baseContext,
        })

      // One a minute for 20 minutes
      for (let i = 0; i < FEEDBACK_RATE_LIMIT_MAX; i++) {
        clock.mockReturnValue(start + i * minute)
        await bug(`Bug ${i}`)
      }

      // The 21st at minute 20: the first one leaves the window at minute 60
      clock.mockReturnValue(start + 20 * minute)
      expect(await refusal(bug('One too many'))).toEqual({
        isConvexError: true,
        shown: feedbackRateLimitMessage(40),
      })
      expect(feedbackRateLimitMessage(40)).toBe(
        "You've sent a lot of feedback this hour. Thanks! You can send more in about 40 minutes."
      )

      // Just after the first one leaves the window, there is room for one more
      clock.mockReturnValue(start + 60 * minute + 1)
      await expect(bug('Back again')).resolves.toMatchObject({ bugReportId: expect.anything() })
      expect(await t.run((ctx) => ctx.db.query('bug_reports').collect())).toHaveLength(
        FEEDBACK_RATE_LIMIT_MAX + 1
      )
    })

    it('refuses an empty summary with a ConvexError the app can show', async () => {
      const { asAthlete } = await setup()
      const call = asAthlete.mutation(api.feedback.submitFeatureRequest, {
        category: 'other',
        title: '   ',
        details: 'Idea details',
        context: baseContext,
      })
      expect(await refusal(call)).toEqual({ isConvexError: true, shown: 'Title is required.' })
    })
  })

  describe('Internal founder triage & metadata-only webhook', () => {
    it('supports triage listing, status updates, and athlete-only summary metrics', async () => {
      const { t, asAthlete, asFounder } = await setup()

      const { bugReportId } = await asAthlete.mutation(api.feedback.submitBugReport, {
        title: 'Timer paused on rotate',
        details: 'Rotating screen reset timer',
        severity: 'blocking',
        source: 'workout_execute',
        context: baseContext,
      })
      const { featureRequestId } = await asAthlete.mutation(api.feedback.submitFeatureRequest, {
        category: 'progress_maxes',
        title: 'Plate calculator',
        details: 'Show plates per side',
        context: baseContext,
      })
      await asAthlete.mutation(api.feedback.submitRating, {
        stars: 4,
        trigger: 'profile_manual',
        context: baseContext,
      })
      await asFounder.mutation(api.feedback.submitRating, {
        stars: 5,
        trigger: 'profile_manual',
        context: baseContext,
      })

      await t.mutation(internal.feedback.updateBugStatus, {
        bugReportId,
        status: 'triaged',
        triageNotes: 'Reproduced on iOS 18',
      })
      await t.mutation(internal.feedback.updateFeatureRequestStatus, {
        featureRequestId,
        status: 'planned',
        triageNotes: 'Post-pilot backlog',
      })

      const triagedBugs = await t.query(internal.feedback.listBugsForTriage, {
        status: 'triaged',
        isInternal: false,
      })
      expect(triagedBugs).toHaveLength(1)
      expect(triagedBugs[0].triageNotes).toBe('Reproduced on iOS 18')

      const plannedFeatures = await t.query(internal.feedback.listFeatureRequestsForTriage, {
        status: 'planned',
        category: 'progress_maxes',
      })
      expect(plannedFeatures).toHaveLength(1)

      const athleteSummary = await t.query(internal.feedback.getFeedbackSummary, {})
      expect(athleteSummary).toMatchObject({
        ratingsCount: 1,
        averageStars: 4,
        bugsCount: 1,
        featureRequestsCount: 1,
      })

      const allSummary = await t.query(internal.feedback.getFeedbackSummary, {
        includeInternal: true,
      })
      expect(allSummary.ratingsCount).toBe(2)
      expect(allSummary.averageStars).toBe(4.5)
    })

    it('never schedules legacy webhooks when the old URL remains configured', async () => {
      const { t, asAthlete } = await setup()
      process.env.FEEDBACK_WEBHOOK_URL = 'https://hooks.example.test/feedback'
      await asAthlete.mutation(api.feedback.submitBugReport, {
        title: 'Private report',
        details: 'Synthetic details',
        source: 'profile',
        severity: 'blocking',
        context: baseContext,
      })
      const scheduled = await t.run((ctx) => ctx.db.system.query('_scheduled_functions').collect())
      expect(scheduled.some((job) => job.name.includes('notifyWebhook'))).toBe(false)
      expect(JSON.stringify(scheduled)).not.toContain('Synthetic details')
    })

    it('filters internal bugs before taking limit even when many newer athlete bugs exist', async () => {
      const { t, asAthlete, asFounder } = await setup()

      await asFounder.mutation(api.feedback.submitBugReport, {
        title: 'Older founder bug',
        details: 'Found while dogfooding',
        severity: 'minor',
        source: 'profile',
        context: baseContext,
      })

      for (let i = 0; i < 4; i++) {
        await asAthlete.mutation(api.feedback.submitBugReport, {
          title: `Newer athlete bug ${i}`,
          details: 'Details',
          severity: 'minor',
          source: 'profile',
          context: baseContext,
        })
      }

      const internalOnly = await t.query(internal.feedback.listBugsForTriage, {
        isInternal: true,
        limit: 1,
      })
      expect(internalOnly).toHaveLength(1)
      expect(internalOnly[0].title).toBe('Older founder bug')
    })
  })

  describe('E2E persona cleanup', () => {
    it('removes all 4 feedback tables when e2e.remove deletes a persona', async () => {
      const { t, asAthlete, athleteId } = await setup()

      await asAthlete.mutation(api.feedback.submitRating, {
        stars: 5,
        trigger: 'profile_manual',
        context: baseContext,
      })
      await asAthlete.mutation(api.feedback.submitBugReport, {
        title: 'E2E bug',
        details: 'E2E bug details',
        severity: 'minor',
        source: 'profile',
        context: baseContext,
      })
      await asAthlete.mutation(api.feedback.submitFeatureRequest, {
        category: 'other',
        title: 'E2E idea',
        details: 'E2E idea details',
        context: baseContext,
      })

      await t.mutation(internal.e2e.remove, { email: 'athlete@example.com' })

      const remaining = await t.run(async (ctx) => ({
        ratings: await ctx.db
          .query('athlete_ratings')
          .withIndex('by_user', (q) => q.eq('userId', athleteId))
          .collect(),
        bugs: await ctx.db
          .query('bug_reports')
          .withIndex('by_user', (q) => q.eq('userId', athleteId))
          .collect(),
        features: await ctx.db
          .query('feature_requests')
          .withIndex('by_user', (q) => q.eq('userId', athleteId))
          .collect(),
        promptStates: await ctx.db
          .query('feedback_prompt_state')
          .withIndex('by_user', (q) => q.eq('userId', athleteId))
          .collect(),
      }))

      expect(remaining).toEqual({
        ratings: [],
        bugs: [],
        features: [],
        promptStates: [],
      })
    })
  })
})
