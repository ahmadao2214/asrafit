import { internalMutation, internalQuery, type MutationCtx } from './_generated/server'
import type { Id } from './_generated/dataModel'
import { v } from 'convex/values'
import { checkEquipmentWorkout, equipmentFixtureIds, isEquipmentFixture } from './equipmentFixture'
import { athleteDoseProfile, dosedRows, savedPrescriptions } from './doses'
import { loadTemplateExercises } from './exerciseSelection'
import { calculateWeeksPerPhase } from './weekMapping'
import { weekOf, weekStart } from '../lib/weeksOnPlan'
import { isWarmupExercise, mainTemplateIndices } from '../lib/executionOrder'
import { isLoggedSet, sessionPrescription } from './gppWorkoutSessions'
import { workoutEquipment } from './workoutEquipment'

// Internal only. The persona CLI calls these on wander-fit-e2e. Never from the app.

const stateValidator = v.union(
  v.literal('new'),
  v.literal('onboarded'),
  v.literal('equipment'),
  v.literal('phase-end'),
  // onboarded, plus one completed GPP W1D1 session today and two earlier
  // weeks fully on plan, for the History flow
  v.literal('with-history'),
  // Week 3 of a 5-week GPP block with weeks 1 and 2 done. In a 5-week phase
  // user weeks 2 and 3 both run the week-2 templates, so Today must offer
  // week 2's first workout again, not show it done.
  v.literal('repeated-week')
)

const TRAINING_DAYS = [0, 1, 2, 3, 4, 5, 6]

const MS_PER_DAY = 24 * 60 * 60 * 1000

/** How long each seeded workout lasted */
const SESSION_MS = 45 * 60 * 1000

/** Noon UTC on each day of the two Sunday-to-Saturday weeks (UTC) before `now`'s week */
function twoWeeksOnPlanBefore(now: number): number[] {
  const today = Math.floor(now / MS_PER_DAY)
  const thisSunday = weekStart(weekOf(today))
  return Array.from({ length: 14 }, (_, i) => (thisSunday - 14 + i) * MS_PER_DAY + MS_PER_DAY / 2)
}

// The rows intake and commitment write for a user.
async function clearProgramRows(ctx: MutationCtx, userId: Id<'users'>) {
  const sessions = await ctx.db
    .query('gpp_workout_sessions')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .collect()
  for (const session of sessions) {
    await ctx.db.delete(session._id)
  }

  const programs = await ctx.db
    .query('user_programs')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .collect()
  for (const program of programs) {
    await ctx.db.delete(program._id)
  }

  const intakes = await ctx.db
    .query('intake_responses')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .collect()
  for (const intake of intakes) {
    await ctx.db.delete(intake._id)
  }

  const ratings = await ctx.db
    .query('athlete_ratings')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .collect()
  for (const rating of ratings) {
    await ctx.db.delete(rating._id)
  }

  const bugReports = await ctx.db
    .query('bug_reports')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .collect()
  for (const bug of bugReports) {
    await ctx.db.delete(bug._id)
  }

  const featureRequests = await ctx.db
    .query('feature_requests')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .collect()
  for (const request of featureRequests) {
    await ctx.db.delete(request._id)
  }

  const promptStates = await ctx.db
    .query('feedback_prompt_state')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .collect()
  for (const state of promptStates) {
    await ctx.db.delete(state._id)
  }
}

export const provision = internalMutation({
  args: {
    clerkId: v.string(),
    email: v.string(),
    name: v.string(),
    state: stateValidator,
  },
  handler: async (ctx, args) => {
    const now = Date.now()
    const existing = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', args.clerkId))
      .first()

    const equipment = args.state === 'equipment'
    if (equipment && existing && (!isEquipmentFixture(existing) || existing.email !== args.email)) {
      throw new Error('Refusing to repurpose an existing account as an equipment fixture.')
    }
    const userId = existing
      ? existing._id
      : await ctx.db.insert('users', {
          email: args.email,
          name: args.name,
          clerkId: args.clerkId,
          role: 'client',
          createdAt: now,
          ...(equipment ? { equipmentFixture: true } : {}),
        })

    if (existing) {
      await ctx.db.patch(userId, {
        email: args.email,
        name: args.name,
        equipmentFixture: equipment || undefined,
      })
    }

    if (equipment) {
      const user = await ctx.db.get(userId)
      if (!user || !isEquipmentFixture(user)) {
        throw new Error('Equipment fixtures require a generated account on wander-fit-e2e.')
      }
    }

    // Every state starts from the user row alone. new stops there.
    await clearProgramRows(ctx, userId)

    // Personas start inside the private-rating cooldown, so the Today
    // auto-prompt never covers another journey. The feedback journey opens
    // the rating sheet from Profile instead.
    await ctx.db.insert('feedback_prompt_state', {
      userId,
      lastRatingDismissedAt: now,
      ratingDismissCount: 0,
      storeReviewRequestCount: 0,
      updatedAt: now,
    })

    if (args.state === 'new') {
      await ctx.db.patch(userId, {
        intakeCompletedAt: undefined,
        onboardingCompletedAt: undefined,
        onboardingProgress: undefined,
        onboardingSkipped: undefined,
      })
      return { email: args.email, state: args.state }
    }

    const sportName = equipment ? 'Football' : 'Basketball'
    const skillLevel = equipment ? 'Moderate' : 'Novice'
    const sport = await ctx.db
      .query('sports')
      .withIndex('by_name', (q) => q.eq('name', sportName))
      .first()
    if (!sport) {
      throw new Error(`${sportName} sport is missing. Run seed:seedAll on wander-fit-e2e first.`)
    }

    if (equipment) await checkEquipmentWorkout(ctx, sport.gppCategoryId)

    const repeatedWeek = args.state === 'repeated-week'
    const totalProgramWeeks = repeatedWeek ? 15 : 12
    const weeksPerPhase = calculateWeeksPerPhase(totalProgramWeeks)
    const preferredDays = TRAINING_DAYS.length
    const currentWeek = args.state === 'phase-end' ? weeksPerPhase : repeatedWeek ? 3 : 1
    const currentDay = args.state === 'phase-end' ? preferredDays : 1
    // The calendar counts from here, so the next workout is today's, not weeks
    // away. phase-end ran its GPP block full length with nothing logged, and its
    // check-in is pending, as advanceToNextDay leaves it
    const weeksIn = args.state === 'phase-end' ? weeksPerPhase : currentWeek - 1
    const startedAt = now - weeksIn * 7 * MS_PER_DAY

    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId,
      sportId: sport._id,
      yearsOfExperience: equipment ? 2 : 0.5,
      preferredTrainingDaysPerWeek: preferredDays,
      selectedTrainingDays: TRAINING_DAYS,
      weeksUntilSeason: totalProgramWeeks,
      assignedGppCategoryId: sport.gppCategoryId,
      assignedSkillLevel: skillLevel,
      ageGroup: '18-35',
      intakeType: 'initial',
      completedAt: now,
    })

    const userProgramId = await ctx.db.insert('user_programs', {
      userId,
      intakeResponseId,
      gppCategoryId: sport.gppCategoryId,
      skillLevel,
      ...(equipment ? { equipmentSetup: { mode: 'gym' as const, gear: [] } } : {}),
      ageGroup: '18-35',
      totalProgramWeeks,
      weeksPerPhase,
      currentPhase: 'GPP',
      currentWeek,
      currentDay,
      // One workout earlier, so a workout seeded as finished at startedAt
      // began inside the block and counts
      phaseStartDate: startedAt - SESSION_MS,
      ...(args.state === 'phase-end' ? { reassessmentPendingForPhase: 'GPP' as const } : {}),
      createdAt: startedAt,
      updatedAt: now,
    })

    await ctx.db.patch(userId, {
      intakeCompletedAt: now,
      onboardingCompletedAt: now,
      onboardingSkipped: true,
    })

    if (args.state === 'with-history') {
      const template = await ctx.db
        .query('program_templates')
        .withIndex('by_assignment', (q) =>
          q
            .eq('gppCategoryId', sport.gppCategoryId)
            .eq('phase', 'GPP')
            .eq('skillLevel', 'Novice')
            .eq('week', 1)
            .eq('day', 1)
        )
        .first()
      if (!template) {
        throw new Error(
          'No GPP W1D1 Novice template for Basketball. Run seed:seedAll on wander-fit-e2e first.'
        )
      }
      const completedSession = (completedAt: number, weight: number) => {
        const startedAt = completedAt - SESSION_MS
        return ctx.db.insert('gpp_workout_sessions', {
          userId,
          templateId: template._id,
          userProgramId,
          startedAt,
          completedAt,
          totalDurationSeconds: 45 * 60,
          status: 'completed',
          // As the workout screen saves them: warm-ups completed and
          // skipped, every main set logged with its reps and weight
          exercises: template.exercises.map((exercise) => {
            const warmup = isWarmupExercise({
              ...exercise,
              exerciseId: String(exercise.exerciseId),
            })
            return {
              exerciseId: exercise.exerciseId,
              completed: true,
              skipped: warmup,
              sets: Array.from({ length: exercise.sets }, () => ({
                completed: true,
                skipped: warmup,
                ...(warmup ? {} : { repsCompleted: 8, weight }),
              })),
            }
          }),
          templateSnapshot: {
            name: template.name,
            phase: 'GPP',
            week: 1,
            day: 1,
            workoutDate: startedAt,
          },
        })
      }
      // A streak (lib/streak): every day of the two Sunday-to-Saturday
      // weeks before this one, at noon UTC, for the 7-day persona. The weight
      // goes up 5 lb a workout, from 50 to 120, so History has lifts to draw
      const days = [...twoWeeksOnPlanBefore(now), now]
      for (const [i, completedAt] of days.entries()) await completedSession(completedAt, 50 + i * 5)
    }

    if (repeatedWeek) {
      // Every workout of template weeks 1 and 2, done once each, a day apart,
      // but week 2's second one, missed: week 3 repeats it, so both copies are open
      const templates = await ctx.db
        .query('program_templates')
        .withIndex('by_assignment', (q) =>
          q.eq('gppCategoryId', sport.gppCategoryId).eq('phase', 'GPP').eq('skillLevel', 'Novice')
        )
        .collect()
      const done = templates
        .filter((t) => t.week <= 2)
        .sort((a, b) => a.week - b.week || a.day - b.day)
      if (done.length === 0) {
        throw new Error(
          'No GPP Novice templates for Basketball. Run seed:seedAll on wander-fit-e2e first.'
        )
      }
      const user = (await ctx.db.get(userId))!
      const program = (await ctx.db.get(userProgramId))!
      const equipment = workoutEquipment(user, program.equipmentSetup)
      const profile = await athleteDoseProfile(ctx, userId, program, 'GPP')
      const exercises = await loadTemplateExercises(ctx, done, [], equipment)
      for (const [i, template] of done.entries()) {
        if (template.week === 2 && template.day === 2) continue
        const completedAt = now - (14 - i) * MS_PER_DAY
        await ctx.db.insert('gpp_workout_sessions', {
          userId,
          templateId: template._id,
          userProgramId,
          startedAt: completedAt - SESSION_MS,
          completedAt,
          totalDurationSeconds: 45 * 60,
          status: 'completed',
          // As the workout screen saves them: the exercises this athlete gets,
          // which aren't always the template's, warm-ups completed and skipped,
          // every main set logged, at a weight the flow can beat in two taps
          exercises: dosedRows(template, exercises, profile, {}, equipment).map((exercise) => {
            const warmup = isWarmupExercise({
              ...exercise,
              exerciseId: String(exercise.exerciseId),
            })
            return {
              exerciseId: exercise.exerciseId,
              completed: true,
              skipped: warmup,
              sets: Array.from({ length: exercise.sets }, () => ({
                completed: true,
                skipped: warmup,
                ...(warmup ? {} : { repsCompleted: 8, weight: 5 }),
              })),
            }
          }),
          templateSnapshot: {
            name: template.name,
            phase: 'GPP',
            week: template.week,
            day: template.day,
            workoutDate: completedAt,
          },
        })
      }
    }

    return { email: args.email, state: args.state }
  },
})

export const inspect = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query('users')
      .withIndex('by_email', (q) => q.eq('email', args.email))
      .first()
    if (!user) return { found: false as const, email: args.email }

    const program = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()

    const sessions = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .collect()

    const reassessments = await ctx.db
      .query('intake_responses')
      .withIndex('by_user_type', (q) => q.eq('userId', user._id).eq('intakeType', 'reassessment'))
      .collect()

    const fixture = isEquipmentFixture(user)
    return {
      found: true as const,
      equipmentSetup: program?.equipmentSetup ?? null,
      ...(fixture ? { equipmentIds: await equipmentFixtureIds(ctx) } : {}),
      email: user.email,
      name: user.name,
      intakeCompleted: user.intakeCompletedAt !== undefined,
      firstLaunchRecorded: user.firstLaunchAt !== undefined,
      onboardingCompleted: user.onboardingCompletedAt !== undefined,
      hasProgram: program !== null,
      phase: program?.currentPhase ?? null,
      week: program?.currentWeek ?? null,
      day: program?.currentDay ?? null,
      // The end-of-block check-in still owed, and what it unlocked
      reassessmentPendingForPhase: program?.reassessmentPendingForPhase ?? null,
      sppUnlocked: program?.sppUnlockedAt !== undefined,
      // Check-ins the athlete finished, oldest first
      reassessments: reassessments.map((intake) => ({
        completedPhase: intake.completedPhase ?? null,
        decision: intake.reassessmentDecision ?? null,
        phaseDifficulty: intake.selfAssessment?.phaseDifficulty ?? null,
        maxesUpdated: intake.maxesUpdated ?? null,
      })),
      // Oldest first, so a flow's own session is the last one.
      sessions: await Promise.all(
        sessions.map(async (session) => {
          // Saved exercises line up by position with the session's rows (the
          // template's, for a session that saved none), warmup included. A
          // main exercise is logged when its saved entry is the prescribed
          // exercise, completed, not skipped, and logs every set the session
          // allocated: as many as it saved, and no fewer than its rows (or
          // its scaling, or the template) prescribe. So a save with skipped
          // sets, or with sets left out, is caught.
          const template = await ctx.db.get(session.templateId)
          const slots = session.rows ?? template?.exercises
          const mainIndices = slots ? mainTemplateIndices(slots) : null
          // Rows the athlete took out before Start keep their place, with nothing to log. They
          // aren't in `mainIndices`
          const isDropped = (index: number) => session.rows?.[index]?.dropped === true
          const prescriptions =
            session.rows ?? savedPrescriptions(session.scalingSnapshot, template?.exercises ?? [])
          const notLogged: number[] = []
          for (const index of mainIndices ?? []) {
            const slot = slots![index]
            const saved = session.exercises[index]
            const intended = prescriptions[index]
            if (!saved || saved.exerciseId !== (intended?.exerciseId ?? slot.exerciseId)) {
              notLogged.push(index)
              continue
            }
            const exercise = await ctx.db.get(saved.exerciseId)
            const prescribed = session.rows
              ? slot.sets
              : (sessionPrescription(session, exercise)?.sets ?? slot.sets)
            const allocated = Math.max(saved.sets.length, prescribed)
            const logged = saved.sets.filter(isLoggedSet).length
            if (!saved.completed || saved.skipped || logged < allocated) notLogged.push(index)
          }
          return {
            status: session.status,
            // The plan slot it fills ("GPP-3-1"), and whether it was a redo
            slotKey: session.scalingSnapshot?.slotKey ?? null,
            redo: session.redo ?? false,
            equipmentSetup: session.equipmentSetup ?? null,
            ...(fixture
              ? {
                  templateExerciseIds: template?.exercises.map((row) => row.exerciseId) ?? [],
                  mainIndices: slots?.flatMap((row, i) => (isWarmupExercise(row) ? [] : [i])) ?? [],
                  droppedIndices: slots?.flatMap((_, i) => (isDropped(i) ? [i] : [])) ?? [],
                  prescriptions: session.scalingSnapshot?.prescriptions ?? [],
                  loggedIndices: session.exercises.flatMap((row, i) =>
                    row.sets.some(isLoggedSet) ? [i] : []
                  ),
                  skippedIndices: session.exercises.flatMap((row, i) =>
                    row.sets.length > 0 && row.sets.every((set) => set.skipped) ? [i] : []
                  ),
                }
              : {}),
            exerciseIds: session.exercises.map((exercise) => exercise.exerciseId),
            mainExercises: mainIndices?.length ?? null,
            mainExercisesNotLogged: mainIndices ? notLogged.length : null,
          }
        })
      ),
    }
  },
})

export const remove = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query('users')
      .withIndex('by_email', (q) => q.eq('email', args.email))
      .first()
    if (!user) return { deleted: false as const, email: args.email }

    await clearProgramRows(ctx, user._id)
    await ctx.db.delete(user._id)
    return { deleted: true as const, email: args.email }
  },
})
