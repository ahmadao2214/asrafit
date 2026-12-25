import { getActiveIdentity, getContinuityUser } from './authHelpers'
import { query, mutation, type MutationCtx, type QueryCtx } from './_generated/server'
import type { Doc } from './_generated/dataModel'
import { calendarStart, slotKey, type LayoutSlot } from './blockCompletion'
import { draftsOf, isFor } from './draftStore'
import { startWeekOf } from './startPlan'
import { draftedWorkout, libraryRack, loadLibrary, sourceOf } from './workoutDrafts'
import {
  addDays,
  inProgram,
  PHASES,
  trainingSchedule,
  type Phase,
  type WorkoutSlot,
} from './trainingDays'
import { loadProgramCompletion, type ProgramCompletion } from './programCompletion'
import { slotDates } from './slotDates'
import { localDayOf, programFire } from './streak'
import {
  athleteDate,
  athleteDayArgs,
  athleteToday,
  isoDate,
  isRealDate,
  type AthleteDay,
} from './athleteClock'
import { countMainExercises } from '../lib/today'
import { ConvexError, v } from 'convex/values'
import { longestPhase, templateWeekAt } from './weekPlan'
import { isPhaseUnlocked } from './phaseUnlocks'
import { writeOverride } from './scheduleOverrides'
import { athleteDoseProfile, dosedMinutes, loadMaxes, loadPlace, sessionDosedRows } from './doses'
import { estimateSessionMinutes, type DoseProfile } from './intensityScaling'
import { ExerciseUnavailable } from './exerciseSelection'

/**
 * Workout Calendar - Calendar View Queries and Mutations
 *
 * Provides calendar-based view of the workout program, mapping
 * workout slots (phase, week, day) to actual calendar dates based on:
 * - phaseAnchor(program, phase): each phase's anchor date (convex/blockCompletion.ts)
 * - the athlete's training days in each program week (convex/trainingDays.ts)
 *
 * UX Model: "Start = Swap"
 * - Tapping a workout → navigates to workout details
 * - Drag-drop → manual swap for planning
 * - Starting a workout → auto-swap to today + cascade
 * - Completing a workout → shows on the day it was completed, and only there
 */

// ── MOVES AND CALENDAR QUERIES ──

const phaseValidator = v.union(v.literal('GPP'), v.literal('SPP'), v.literal('SSP'))

/** Why a workout stays where it is, and what the app says about it. */
const MOVE_REFUSALS = {
  locked: 'This phase is locked',
  no_intake: 'Intake response not found',
  bad_slot: 'Invalid source day',
  bad_date: 'Choose a date that exists',
  past_date: 'Cannot move workout to a past date',
  different_phases: 'Swaps must be within the same phase',
  completed: 'Cannot move a completed workout',
  date_completed: 'Cannot swap with a completed workout',
  missed_trade: 'Cannot swap a missed workout: the other one would land on a past date',
  in_progress: 'Finish or end the workout in progress before moving it',
}

type MoveRefusal = keyof typeof MOVE_REFUSALS | 'no_change'
type Move = {
  ok: true
  completion: ProgramCompletion
  source: WorkoutSlot
  /** Where it is now, and where the workout it trades places with goes. */
  fromDate: string
  toDate: string
  swappedWith: WorkoutSlot | null
}

/**
 * What moving a workout to a date does, or why it can't: the one set of rules
 * for the app's calendar and the assistant. A workout already on that date
 * trades places with it.
 */
export async function planMove(
  ctx: QueryCtx,
  program: Doc<'user_programs'>,
  source: WorkoutSlot,
  toDate: string,
  day: AthleteDay
): Promise<Move | { ok: false; reason: MoveRefusal }> {
  const refuse = (reason: MoveRefusal) => ({ ok: false as const, reason })
  if (!isPhaseUnlocked(program, source.phase)) return refuse('locked')
  const completion = await loadProgramCompletion(ctx, program)
  if (!completion.intake) return refuse('no_intake')
  if (!inProgram(program, completion.intake, source)) return refuse('bad_slot')
  if (!isRealDate(toDate)) return refuse('bad_date')

  const dates = slotDates(program, completion, day)
  const fromDate = dates.planned(source)
  if (fromDate === toDate) return refuse('no_change')

  const today = isoDate(athleteToday(day))
  if (toDate < today) return refuse('past_date')
  if (completion.isSlotDone(source)) return refuse('completed')

  // The workout on that date. A done one is on the day it was done, so the day
  // it was planned for is free. A locked phase's isn't there for sure: it is
  // drawn later instead (see slotDates).
  const swappedWith =
    dates.schedule.slots.find(
      (slot) =>
        isPhaseUnlocked(program, slot.phase) &&
        slotKey(slot) !== slotKey(source) &&
        dates.shown(slot) === toDate
    ) ?? null
  // Like every swap (see applyWorkoutSwap), a trade stays within a phase
  if (swappedWith && swappedWith.phase !== source.phase) return refuse('different_phases')

  // A day with a finished workout takes no other, whether that one has a slot
  // or was only logged there (a Redo): the calendar shows it that day
  const shownTemplates = new Set(completion.templates.map((t) => t._id))
  const hasFinished = (date: string) =>
    completion.logged.some(
      (s) =>
        s.completedAt &&
        shownTemplates.has(s.templateId) &&
        isoDate(athleteDate(s.completedAt, day)) === date
    )
  // A trade also puts a workout on the day this one leaves
  if (
    hasFinished(toDate) ||
    (swappedWith && (completion.isSlotDone(swappedWith) || hasFinished(fromDate)))
  ) {
    return refuse('date_completed')
  }
  // A missed workout can move to a free day. A trade would put the other
  // workout on a day that has passed.
  if (swappedWith && fromDate < today) return refuse('missed_trade')

  // Nor the workout under way (a paused session is still in progress): Today
  // keeps offering it, and its day would no longer say so.
  const underWay = await ctx.db
    .query('gpp_workout_sessions')
    .withIndex('by_user_status', (q) => q.eq('userId', program.userId).eq('status', 'in_progress'))
    .first()
  const moving = swappedWith ? [source, swappedWith] : [source]
  if (underWay && moving.some((s) => completion.workoutAt(s)?._id === underWay.templateId)) {
    return refuse('in_progress')
  }
  return { ok: true, completion, source, fromDate, toDate, swappedWith }
}

/** Saves a move planned in the same transaction. */
export async function saveMove(
  ctx: MutationCtx,
  program: Doc<'user_programs'>,
  { completion: { override }, source, fromDate, toDate, swappedWith }: Move
) {
  const moved = [
    { ...source, dateISO: toDate },
    ...(swappedWith ? [{ ...swappedWith, dateISO: fromDate }] : []),
  ]
  const replaced = new Set(moved.map(slotKey))
  const dateOverrides = [
    ...(override?.dateOverrides ?? []).filter((o) => !replaced.has(slotKey(o))),
    ...moved,
  ]
  await writeOverride(ctx, program, override, { dateOverrides })
}

/**
 * Move a workout to a specific calendar date
 *
 * Any day from the athlete's today on, a non-training day included.
 * If the target date already has a workout, they are swapped.
 * `targetDateISO` is YYYY-MM-DD.
 */
export const moveWorkoutToDate = mutation({
  args: {
    sourcePhase: phaseValidator,
    sourceWeek: v.number(),
    sourceDay: v.number(),
    targetDateISO: v.string(),
    ...athleteDayArgs,
  },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx)
    if (!identity) {
      throw new Error('Not authenticated')
    }

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .first()

    if (!user) {
      throw new Error('User not found')
    }

    const program = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()

    if (!program) {
      throw new Error('No active program found')
    }

    const { sourcePhase: phase, sourceWeek: week, sourceDay: day, targetDateISO } = args
    const source = { phase, week, day }
    const move = await planMove(ctx, program, source, targetDateISO, args)
    if (!move.ok) {
      if (move.reason === 'no_change') return { success: true, noChange: true }
      // Production hides the text of a plain Error from the app
      throw new ConvexError(MOVE_REFUSALS[move.reason])
    }
    await saveMove(ctx, program, move)
    return {
      success: true,
      moved: { source, toDate: targetDateISO, swappedWith: move.swappedWith },
    }
  },
})

/**
 * Get program metadata for calendar display
 */
export const getProgramCalendarMeta = query({
  args: {},
  handler: async (ctx) => {
    const identity = await getActiveIdentity(ctx)
    if (!identity) {
      return null
    }

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .first()

    if (!user) {
      return null
    }

    const program = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()

    if (!program) {
      return null
    }

    const intakeResponse = await ctx.db.get(program.intakeResponseId)
    if (!intakeResponse || intakeResponse.userId !== user._id) {
      return null
    }

    const schedule = trainingSchedule(program, intakeResponse)
    // The days in force this program week: installed apps read their number
    // as the week's workouts
    const trainingDays = schedule.trainingDays({
      phase: program.currentPhase,
      week: program.currentWeek,
    })

    const programStartDate = calendarStart(program)

    const programEndDate = schedule.dateOf(schedule.lastSlot)

    const totalWorkouts = schedule.slots.length

    const completedSessions = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
      .filter((q) => q.eq(q.field('status'), 'completed'))
      .collect()

    const completedWorkouts = completedSessions.length

    const unlockedPhases: Phase[] = ['GPP']
    if (program.sppUnlockedAt) unlockedPhases.push('SPP')
    if (program.sspUnlockedAt) unlockedPhases.push('SSP')

    return {
      programStartDate: isoDate(programStartDate),
      programEndDate: isoDate(programEndDate),
      trainingDays,
      totalWorkouts,
      completedWorkouts,
      currentPhase: program.currentPhase,
      currentWeek: program.currentWeek,
      currentDay: program.currentDay,
      unlockedPhases,
      gppCategoryId: program.gppCategoryId,
      skillLevel: program.skillLevel,
    }
  },
})

/**
 * Get FULL calendar view for entire program duration
 *
 * Fetches ALL workouts mapped to calendar dates upfront.
 * No date range filtering - loads everything once.
 * This eliminates loading when scrolling between weeks/months.
 *
 * Returns:
 * - All workout dates for the program (all three phases)
 * - Completion status
 * - Phase information for color coding
 * - Program metadata (start/end dates, progress)
 */
export const getFullProgramCalendar = query({
  args: athleteDayArgs,
  handler: async (ctx, args) => {
    const user = await getContinuityUser(ctx)
    if (!user) {
      return null
    }

    const program = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()

    if (!program) {
      return null
    }

    const intakeResponse = await ctx.db.get(program.intakeResponseId)
    if (!intakeResponse || intakeResponse.userId !== user._id) {
      return null
    }

    const schedule = trainingSchedule(program, intakeResponse)
    // The days in force this program week: installed apps read their number
    // as the week's workouts
    const trainingDays = schedule.trainingDays({
      phase: program.currentPhase,
      week: program.currentWeek,
    })

    const programStartDate = calendarStart(program)

    const scheduleOverride = await ctx.db
      .query('user_schedule_overrides')
      .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
      .first()

    // Which slots are done, and by which session
    const completion = await loadProgramCompletion(ctx, program)

    const { templates } = completion

    const inProgressSession = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_status', (q) => q.eq('userId', user._id).eq('status', 'in_progress'))
      .first()

    // Each workout's length at the dose the athlete sees, per phase profile
    const { homeWeights } = program
    // The athlete's own weights can change an exercise, and what a max says decides which
    const maxes = homeWeights ? await loadMaxes(ctx, user._id) : {}
    const { equipment, exercises: exerciseDocs } = await loadPlace(ctx, {
      user,
      homeWeights,
      templates,
      sessions: inProgressSession ? [...completion.logged, inProgressSession] : completion.logged,
      setup: program.equipmentSetup,
      maxes,
    })
    const profiles = new Map<string, DoseProfile>()
    for (const phase of PHASES) {
      profiles.set(phase, await athleteDoseProfile(ctx, user._id, program, phase))
    }
    // A workout's sets follow the week of the slot it sits in, so one that
    // repeats or moves to another week can differ by occurrence: the cache
    // holds one value per workout and template week
    const minutesCache = new Map<string, number>()
    const minutesOf = (template: (typeof templates)[0], templateWeek: number | undefined) => {
      const key = `${template._id.toString()}|${templateWeek ?? 'peak'}`
      let minutes = minutesCache.get(key)
      if (minutes === undefined) {
        minutes = dosedMinutes(
          template,
          exerciseDocs,
          {
            ...profiles.get(template.phase)!,
            templateWeek,
          },
          equipment
        )
        minutesCache.set(key, minutes)
      }
      return minutes
    }
    // The athlete's own changes to workouts not started yet, by slot
    const drafts = new Map((await draftsOf(ctx, program._id)).map((one) => [one.slotKey, one]))
    const library = drafts.size > 0 ? await loadLibrary(ctx) : []
    const rack = await libraryRack(ctx, { user, program, library, maxes })
    const draftedOf = (
      slot: LayoutSlot,
      template: (typeof templates)[0],
      templateWeek: number | undefined
    ) => {
      const saved = drafts.get(slotKey(slot))
      if (!saved || !isFor(saved, template)) return null
      const profile = { ...profiles.get(template.phase)!, templateWeek }
      try {
        return draftedWorkout(sourceOf({ user, template, profile, library, program, rack }), saved)
      } catch (error) {
        // As for the minutes: one unavailable workout must not hide the rest
        if (error instanceof ExerciseUnavailable) return null
        throw error
      }
    }
    // A workout already started or done keeps its own session's dose, the
    // dose Execute and the review show, for the slot that session fills
    const sessionMinutesCache = new Map<string, number>()
    const sessionMinutesOf = (
      session: Doc<'gpp_workout_sessions'>,
      template: (typeof templates)[0]
    ) => {
      const key = session._id.toString()
      let minutes = sessionMinutesCache.get(key)
      if (minutes === undefined) {
        minutes = estimateSessionMinutes(
          sessionDosedRows(session, template.exercises, exerciseDocs)
        )
        sessionMinutesCache.set(key, minutes)
      }
      return minutes
    }

    // Which date each slot appears on
    const dates = slotDates(program, completion, args)

    const unlockedPhases: Phase[] = ['GPP']
    if (program.sppUnlockedAt) unlockedPhases.push('SPP')
    if (program.sspUnlockedAt) unlockedPhases.push('SSP')

    const today = athleteToday(args)
    const todayISO = isoDate(today)

    const currentSlot: WorkoutSlot = {
      phase: program.currentPhase as Phase,
      week: program.currentWeek,
      day: program.currentDay,
    }

    const inProgressSlot = inProgressSession ? completion.openSlot(inProgressSession) : undefined
    const inProgressSlotKey = inProgressSlot && slotKey(inProgressSlot)

    const calendarData: Record<
      string,
      {
        date: string
        workouts: Array<{
          templateId: string
          name: string
          phase: Phase
          week: number
          day: number
          exerciseCount: number
          estimatedDurationMinutes: number
          /** The workout screen's clock, for a workout the athlete changed. */
          draftMinutes?: number
          isCompleted: boolean
          isToday: boolean
          isInProgress: boolean
          isLocked: boolean // Phase not yet unlocked (visible but not draggable)
          completedOnDate?: string
          /** The day it was planned for, when it was done on another one. */
          plannedDate?: string
          /** Its own date in its plan week, while it is unfinished and on another one. */
          movedFrom?: string
          /**
           * A logged workout that is not one of the plan's slots: a Redo, or
           * one whose slot holds another workout now. Its week and day are its
           * template's, so it never stands for the slot there.
           */
          loggedOnly?: boolean
          /** The session of a finished workout, for its review. */
          sessionId?: string
          /** How long a finished workout took, when its session saved it. */
          totalDurationSeconds?: number
        }>
      }
    > = {}

    // Only days that hold a workout are sent, and screens read any other day as
    // empty: a Convex object holds at most 1,024 fields, fewer than the days
    // from a plan's start to work done years later. Nothing shows from more
    // than two weeks before the start.
    const firstDateISO = isoDate(addDays(programStartDate, -14))
    const workoutsOn = (date: string) => (calendarData[date] ??= { date, workouts: [] }).workouts

    // Iterate through all workout slots and place them on their effective dates
    // This approach respects dateOverrides (workouts can be moved to any day).
    // A finished workout goes on the day it was done instead, and only there.
    const placedSessions = new Set<string>()
    for (const slot of schedule.slots) {
      const { phase, week, day } = slot
      const isLocked = !unlockedPhases.includes(phase)
      const plannedDateISO = dates.planned(slot)
      const doneBy = completion.sessionFor(slot)
      const doneOn = dates.doneOn(slot)
      const effectiveDateISO = doneOn ?? plannedDateISO

      if (effectiveDateISO < firstDateISO) continue

      const template = isLocked && !doneBy ? completion.defaultAt(slot) : completion.workoutAt(slot)

      if (template) {
        if (doneBy && doneOn) placedSessions.add(doneBy._id)
        const isCompleted = !!doneBy
        const isTodayDate = effectiveDateISO === todayISO
        // Every repeat of an open workout reads as in progress: none can
        // move until it ends (see the move mutation's lock)
        const isInProgress = inProgressSession?.templateId.toString() === template._id.toString()
        // The open session's own slot: the one it fills when finished
        const openHere = isInProgress && inProgressSlotKey === slotKey(slot)
        const ownSession = doneBy ?? (openHere ? inProgressSession : null)

        // The sets a start now would give, as Today and the workout screen show them
        const held = { ...slot, templateId: template._id }
        const startWeek =
          ownSession || isLocked
            ? templateWeekAt(program, slot)
            : startWeekOf(program, completion, args, held)
        const drafted = ownSession || isLocked ? null : draftedOf(held, template, startWeek)

        workoutsOn(effectiveDateISO).push({
          templateId: template._id.toString(),
          name: template.name,
          phase: slot.phase,
          week: slot.week,
          day: slot.day,
          exerciseCount: countMainExercises(
            ownSession?.rows ?? drafted?.rows ?? template.exercises
          ),
          draftMinutes: drafted?.minutes,
          estimatedDurationMinutes: ownSession
            ? sessionMinutesOf(ownSession, template)
            : drafted
              ? estimateSessionMinutes(drafted.rows)
              : minutesOf(template, startWeek),
          isCompleted,
          // isToday follows the date, not the slot - gradient shows on today's workout
          isToday: isTodayDate && !isCompleted,
          isInProgress,
          isLocked,
          completedOnDate: doneBy?.completedAt
            ? isoDate(athleteDate(doneBy.completedAt, args))
            : undefined,
          plannedDate: effectiveDateISO === plannedDateISO ? undefined : plannedDateISO,
          sessionId: doneBy?._id.toString(),
          totalDurationSeconds: doneBy?.totalDurationSeconds,
          movedFrom:
            isCompleted || plannedDateISO === dates.own(slot) ? undefined : dates.own(slot),
        })
      } else {
        // Template not found - this usually means templates need to be regenerated
        const templateWeek = templateWeekAt(program, slot)
        console.warn(
          `No template found for ${phase}-W${templateWeek}-D${day} ` +
            `(userWeek: ${week}) - templates may need regeneration`
        )
      }
    }

    // Add the logged workouts no slot above shows on their day: Redos, and
    // ones whose slot now holds another workout
    for (const session of completion.logged) {
      if (session.completedAt && !placedSessions.has(session._id)) {
        const completionDateISO = isoDate(athleteDate(session.completedAt, args))
        if (completionDateISO >= firstDateISO) {
          const alreadyAdded = calendarData[completionDateISO]?.workouts.some(
            (w) => w.isCompleted && w.templateId === session.templateId.toString()
          )
          if (!alreadyAdded) {
            const template = templates.find(
              (t) => t._id.toString() === session.templateId.toString()
            )
            if (template) {
              workoutsOn(completionDateISO).push({
                templateId: template._id.toString(),
                name: template.name,
                phase: template.phase as Phase,
                week: template.week,
                day: template.day,
                exerciseCount: countMainExercises(session.rows ?? template.exercises),
                // The dose that session had
                estimatedDurationMinutes: sessionMinutesOf(session, template),
                isCompleted: true,
                isToday: false,
                isInProgress: false,
                isLocked: false, // Completed workouts are never locked
                completedOnDate: completionDateISO,
                loggedOnly: true,
                sessionId: session._id.toString(),
                totalDurationSeconds: session.totalDurationSeconds,
              })
            }
          }
        }
      }
    }

    // Workouts started and never finished, on the day they were started, but
    // for the one Today offers to resume (`getCurrentSession`). Apart from
    // `calendarData`: installed apps would draw them there as planned workouts.
    const open = await Promise.all(
      (['in_progress', 'abandoned'] as const).map((status) =>
        ctx.db
          .query('gpp_workout_sessions')
          .withIndex('by_user_status', (q) => q.eq('userId', user._id).eq('status', status))
          .filter((q) => q.eq(q.field('userProgramId'), program._id))
          .collect()
      )
    )
    const unfinished = (
      await Promise.all(
        open.flat().map(async (session) => {
          const date = isoDate(athleteDate(session.startedAt, args))
          if (session._id === inProgressSession?._id || date < firstDateISO) return []
          const template = session.templateSnapshot ? null : await ctx.db.get(session.templateId)
          return [
            {
              sessionId: session._id,
              templateId: session.templateId,
              /** The slot that opens it. Missing when none holds the workout now. */
              slot: completion.slotForClient(completion.openSlot(session)) ?? undefined,
              name: session.templateSnapshot?.name || template?.name || 'Workout',
              /** The day it was started. */
              date,
              startedAt: session.startedAt,
            },
          ]
        })
      )
    )
      .flat()
      .sort((a, b) => a.startedAt - b.startedAt)
      .map(({ startedAt: _startedAt, ...row }) => row)

    const totalWorkouts = schedule.slots.length
    const weeksPerPhase = longestPhase(program)

    return {
      unfinished,
      /**
       * `streak`: weeks kept in a row, and how the fire looks today. `askAway`: the
       * fire is out, and they haven't said yet whether they were hurt or away.
       */
      ...programFire(program, intakeResponse, completion.everFinished, localDayOf(args)),
      // In date order
      calendarData: Object.fromEntries(
        Object.entries(calendarData).sort(([a], [b]) => (a < b ? -1 : 1))
      ),
      programStartDate: isoDate(programStartDate),
      // The plan's last workout
      programEndDate: dates.own(schedule.lastSlot),
      trainingDays,
      /** Each phase of the plan in order: the first date of its week 1, and how many weeks it has. */
      phases: PHASES.filter(schedule.weeksIn).map((phase) => ({
        phase,
        start: dates.weekStart({ phase, week: 1 }),
        weeks: schedule.weeksIn(phase),
      })),
      // Copies of the app from before `phases` find a phase at `weekStarts[index * weeksPerPhase]`,
      // so every phase fills the longest one's length. They skip an empty date.
      weeksPerPhase,
      weekStarts: PHASES.flatMap((phase) =>
        Array.from({ length: weeksPerPhase }, (_, i) =>
          i < schedule.weeksIn(phase) ? dates.weekStart({ phase, week: i + 1 }) : ''
        )
      ),
      totalWorkouts,
      completedWorkouts: completion.sessions.length,
      currentPhase: program.currentPhase,
      currentWeek: program.currentWeek,
      currentDay: program.currentDay,
      unlockedPhases,
      todayFocusTemplateId: scheduleOverride?.todayFocusTemplateId?.toString(),
      gppCategoryId: program.gppCategoryId,
    }
  },
})
