import { setLimits } from './workoutRows'
import type { FitAthlete } from '../lib/workoutFit'
import { workoutEquipmentArgs } from './equipmentValidators'
import { equipmentNeeds } from './workoutEquipment'
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server'
import { slotKey, workoutSlotArgs, type LayoutSlot, type SlotRef } from './blockCompletion'
import { calendarWeeks } from './trainingDays'
import { phaseDates } from './slotDates'
import { parseDose, type DoseUnit } from './doseUnits'
import { advanceFinishedWorkout } from './userPrograms'
import { HISTORY_BLOCK_MS } from '../lib/historyScreen'
import { toLocalDayNumber, weeklyTarget, weekOf, weekStart } from '../lib/weeksOnPlan'
import { ontoRows } from '../lib/sessionEdit'
import { takeLateSets } from '../lib/lateSets'
import { MAX_EXTRA_SETS } from '../lib/workoutExecution'
import { mergeSessionLog, WORKOUT_SET_CONFLICT } from '../lib/sessionSetWrites'
import { loadProgramCompletion, type ProgramCompletion } from './programCompletion'
import { writeOverride } from './scheduleOverrides'
import { requireSlot, startDoseProfile } from './startPlan'
import { workoutCounts, type Phase as ProgramPhase } from './trainingDays'
import { athleteDayArgs } from './athleteClock'
import { ConvexError, v } from 'convex/values'
import { getActiveIdentity, getContinuityUser, getCurrentUser } from './authHelpers'
import { isPhaseUnlocked, PHASE_LOCKED_MESSAGE } from './phaseUnlocks'
import { ABOVE_LEVEL_MESSAGE, isAboveLevel } from './programShape'
import type { Doc, Id } from './_generated/dataModel'
import {
  alignCompletionsToTemplate,
  isWarmupExercise,
  mainTemplateIndices,
  mergeExerciseOrder,
  normalizeExerciseOrder,
  savedOrderOf,
} from '../lib/executionOrder'
import {
  abandonedPause,
  activeSeconds,
  PAUSED_SESSION_MESSAGE,
  pausedSecondsAfterResume,
} from '../lib/sessionTiming'
import {
  CONDITIONING_MACHINES,
  type CategoryId,
  type AgeGroup,
  type Phase,
  getDoseKind,
  getExperienceBucket,
  normalizeAgeGroup,
  prescribeTemplateExercise,
  estimateSessionMinutes,
  type TemplateExerciseRow,
  type DosedExercise,
} from './intensityScaling'
import {
  dosedRows,
  legacyIntensityConfig,
  legacyIntensityRows,
  loadPlace,
  loadTemplateExercises,
  loadMaxes,
  sessionDosedRows,
  sessionIntensity,
} from './doses'
import { rememberKept } from './homeWeights'
import { rackAt, suggestLoads } from './suggestedLoads'
import { clearDrafts, draftIn, moveDrafts, putDraft } from './draftStore'
import {
  editedArg,
  libraryRack,
  isStartedAs,
  loadLibrary,
  requireEditedRows,
  requireNewest,
  sourceOf,
  type StartRow,
} from './workoutDrafts'
import {
  matchesPlan,
  prescriptionOf,
  rowsToSave,
  savedMainRow,
  savedRowsByRecord,
} from './sessionRows'

/**
 * GPP Workout Sessions - Execution Tracking
 *
 * Tracks workout execution against program templates.
 * Athletes can start any workout in an unlocked phase that isn't above their level.
 *
 * UX Model: "Start = Swap" with Cascade
 * When starting a workout scheduled for a future date:
 * 1. That workout moves to today's slot
 * 2. Today's original workout shifts to the next slot
 * 3. All workouts between cascade down
 */

// Validators
const phaseValidator = v.union(v.literal('GPP'), v.literal('SPP'), v.literal('SSP'))

const sessionStatusValidator = v.union(
  v.literal('in_progress'),
  v.literal('completed'),
  v.literal('abandoned')
)

const setCompletionValidator = v.object({
  repsCompleted: v.optional(v.number()),
  durationSeconds: v.optional(v.number()),
  weight: v.optional(v.number()),
  rpe: v.optional(v.number()), // Rate of Perceived Exertion 1-10
  completed: v.boolean(),
  skipped: v.boolean(),
})

const exerciseCompletionValidator = v.object({
  exerciseId: v.id('exercises'),
  completed: v.boolean(),
  skipped: v.boolean(),
  notes: v.optional(v.string()),
  sets: v.array(setCompletionValidator),
})

export function buildEmptySetCompletions(count: number) {
  return Array.from({ length: Math.max(1, count) }, () => ({
    repsCompleted: undefined,
    durationSeconds: undefined,
    weight: undefined,
    rpe: undefined,
    completed: false,
    skipped: false,
  }))
}

type SessionCompletion = Doc<'gpp_workout_sessions'>['exercises'][number]

/**
 * A session as queries hand it out: without `lastActiveAt`. That is server
 * bookkeeping for sessions left open (no client reads it), and an open
 * workout's heartbeat rewrites it every 30 seconds; returned, every beat
 * would change these results and re-render Execute and Today. Nor its saved
 * `rows`: `getById` hands those out as the workout's exercises.
 */
export function sessionForClient<
  T extends {
    lastActiveAt?: number
    setLogProtectedSets?: number[][]
    rows?: unknown
  },
>(session: T): Omit<T, 'lastActiveAt' | 'setLogProtectedSets' | 'rows'> {
  const {
    lastActiveAt: _lastActiveAt,
    setLogProtectedSets: _setLogProtectedSets,
    rows: _rows,
    ...rest
  } = session
  return rest
}

export function skippedWarmup(
  exerciseId: SessionCompletion['exerciseId'],
  sets: number
): SessionCompletion {
  return {
    exerciseId,
    completed: true,
    skipped: true,
    sets: Array.from({ length: Math.max(1, sets) }, () => ({ completed: true, skipped: true })),
  }
}

/**
 * The saved completions in template order, one per template exercise, each
 * sized to its own exercise's prescription. Saves from earlier builds can hold
 * an exercise's sets in another exercise's slot, so they are matched by
 * exerciseId before any resizing. A main exercise with nothing saved gets
 * empty sets; a warmup with nothing saved counts as skipped, as the execution
 * screen treats it.
 */
function alignSessionExercises(
  templateExercises: ReadonlyArray<{
    exerciseId: SessionCompletion['exerciseId']
    section?: string
    notes?: string
    dropped?: boolean
  }>,
  saved: SessionCompletion[],
  prescribedSetsAt: (index: number) => number
): SessionCompletion[] {
  const slots = templateExercises.map((ex) => ({
    exerciseId: String(ex.exerciseId),
    section: ex.section,
    notes: ex.notes,
    dropped: ex.dropped,
  }))
  const aligned = alignCompletionsToTemplate(slots, saved)
  return aligned.map((completion, index) => {
    const prescribedSets = prescribedSetsAt(index)
    if (completion) {
      return { ...completion, sets: normalizeSetCompletions(completion.sets, prescribedSets) }
    }
    const exerciseId = templateExercises[index].exerciseId
    if (isWarmupExercise(slots[index]) || slots[index].dropped) {
      return skippedWarmup(exerciseId, prescribedSets)
    }
    return {
      exerciseId,
      completed: false,
      skipped: false,
      sets: buildEmptySetCompletions(prescribedSets),
    }
  })
}

function normalizeSetCompletions<
  T extends {
    completed: boolean
    skipped: boolean
    repsCompleted?: number
    durationSeconds?: number
    weight?: number
    rpe?: number
  },
>(sets: T[], prescribedSets: number): T[] {
  const targetCount = Math.max(1, prescribedSets)

  if (sets.length === targetCount) {
    return sets
  }

  if (sets.length > targetCount) {
    // Trim only trailing sets that hold nothing. Sessions saved by older
    // builds can have an exercise's sets in another exercise's slot; the
    // client re-aligns them by exerciseId, so logged sets must survive here.
    const hasData = (set: T) =>
      set.completed ||
      set.skipped ||
      set.repsCompleted !== undefined ||
      set.durationSeconds !== undefined ||
      set.weight !== undefined ||
      set.rpe !== undefined
    let keep = targetCount
    sets.forEach((set, index) => {
      if (hasData(set)) keep = Math.max(keep, index + 1)
    })
    return sets.slice(0, keep)
  }

  return [
    ...sets,
    ...Array.from(
      { length: targetCount - sets.length },
      () =>
        ({
          repsCompleted: undefined,
          durationSeconds: undefined,
          weight: undefined,
          rpe: undefined,
          completed: false,
          skipped: false,
        }) as T
    ),
  ]
}

// ─────────────────────────────────────────────────────────────────────────────
// QUERIES
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Get the current in-progress session for the user
 *
 * NOTE: This query is defensive and returns null on any error
 * to prevent client crashes when data is inconsistent.
 */
export const getCurrentSession = query({
  args: {},
  handler: async (ctx) => {
    try {
      const user = await getContinuityUser(ctx)
      if (!user) {
        return null
      }

      const session = await ctx.db
        .query('gpp_workout_sessions')
        .withIndex('by_user_status', (q) => q.eq('userId', user._id).eq('status', 'in_progress'))
        .first()

      if (!session) {
        return null
      }

      // Get the template for context (may be null if deleted)
      const template = await ctx.db.get(session.templateId)

      return {
        ...sessionForClient(session),
        template,
      }
    } catch (error) {
      console.error('getCurrentSession error:', error)
      return null
    }
  },
})

/**
 * The session one copy of a repeated workout shows, given the athlete's
 * latest session of that workout: the open one if it is this copy's, the
 * session that did this copy, or the last one of this copy the athlete
 * discarded (its exercise order carries over to the next start).
 */
async function copySession(
  ctx: QueryCtx,
  completion: ProgramCompletion,
  slot: LayoutSlot,
  latest: Doc<'gpp_workout_sessions'>
): Promise<Doc<'gpp_workout_sessions'> | null> {
  if (latest.status === 'in_progress' && isOpenHere(completion, slot, latest)) return latest
  const done = completion.lastSessionFor(slot)
  if (done) return done
  // One saved before sessions kept their slot could be of either copy
  if (latest.status === 'abandoned' && !latest.scalingSnapshot?.slotKey) return latest
  // Another copy can have been trained since
  return await ctx.db
    .query('gpp_workout_sessions')
    .withIndex('by_user_template', (q) =>
      q.eq('userId', latest.userId).eq('templateId', latest.templateId)
    )
    .order('desc')
    .filter((q) =>
      q.and(
        q.eq(q.field('status'), 'abandoned'),
        q.eq(q.field('scalingSnapshot.slotKey'), slotKey(slot))
      )
    )
    .first()
}

/**
 * The order a slot's workout opens in, as the app works it out from
 * `getSessionForTemplate` and the planned order.
 */
export async function openingOrder(
  ctx: QueryCtx,
  userId: Id<'users'>,
  completion: ProgramCompletion,
  slot: SlotRef,
  templateId: Id<'program_templates'>
) {
  // One already done is read in the order it was done, over its own rows
  const done = completion.lastSessionFor(slot)
  if (done?.rows) return done.exerciseOrder
  const latest = await ctx.db
    .query('gpp_workout_sessions')
    .withIndex('by_user_template', (q) => q.eq('userId', userId).eq('templateId', templateId))
    .order('desc')
    .first()
  const held = completion.slotHolding(slot, templateId)
  const found = latest && held ? await copySession(ctx, completion, held, latest) : null
  const template = found?.rows && (await ctx.db.get(templateId))
  const session = found && orderForPlan(found, template)
  return savedOrderOf({ plannedOrder: completion.plannedOrder(slot, templateId) }, session)
}

/**
 * The session without its order when it is over and the plan has changed since:
 * the order's places are the session's own rows, and the next start would put
 * them on other exercises.
 */
function orderForPlan(
  session: Doc<'gpp_workout_sessions'>,
  template: Doc<'program_templates'> | null | undefined
) {
  const stale =
    session.status !== 'in_progress' && template && !matchesPlan(session, template.exercises)
  return stale ? { ...session, exerciseOrder: undefined } : session
}

/** Whether an open session is of this copy: the slot it will fill is this one. */
function isOpenHere(
  completion: ProgramCompletion,
  slot: SlotRef,
  open: Doc<'gpp_workout_sessions'>
) {
  const fills = completion.openSlot(open)
  return !!fills && slotKey(fills) === slotKey(slot)
}

/**
 * Get the most recent session for a specific template
 * Used to check if today's workout has been completed
 *
 * NOTE: This query is defensive and returns null on any error
 * to prevent client crashes when data is inconsistent or when
 * called with invalid parameters from older client builds.
 *
 * The templateId is optional to allow old clients that might pass
 * undefined values to gracefully fail instead of throwing validation errors.
 *
 * With a slot, only that copy's session counts: the open one if it fills this
 * slot, or the one that did it. Null for a slot that doesn't hold the workout
 * (any more), whatever its other copies have.
 */
export const getSessionForTemplate = query({
  args: { templateId: v.optional(v.id('program_templates')), ...workoutSlotArgs },
  handler: async (ctx, args) => {
    try {
      // Early return if no templateId provided
      if (!args.templateId) {
        return null
      }

      const user = await getContinuityUser(ctx)
      if (!user) {
        return null
      }

      // This athlete's most recent session for the template. Templates are
      // shared, so the index starts with the user: other athletes' sessions
      // must not push this one out of the result.
      let userSession = await ctx.db
        .query('gpp_workout_sessions')
        .withIndex('by_user_template', (q) =>
          q.eq('userId', user._id).eq('templateId', args.templateId!)
        )
        .order('desc')
        .first()

      if (!userSession) {
        return null
      }

      // A completed session only makes the workout done for where the athlete
      // is now: not from an earlier run of the phase, and not in a later week
      // that repeats the workout (phases longer than four weeks)
      if (userSession.status === 'completed' || args.slot) {
        const program = await ctx.db
          .query('user_programs')
          .withIndex('by_user', (q) => q.eq('userId', user._id))
          .first()
        if (program) {
          const completion = await loadProgramCompletion(ctx, program)
          if (args.slot) {
            const slot = completion.slotHolding(args.slot, userSession.templateId)
            userSession = slot ? await copySession(ctx, completion, slot, userSession) : null
          } else if (
            userSession.status === 'completed' &&
            !completion.isWorkoutDone(userSession.templateId)
          ) {
            return null
          }
          if (!userSession) return null
        } else if (args.slot) {
          return null
        }
      }

      // Get the template for context (may be null if deleted)
      const template = await ctx.db.get(userSession.templateId)

      return {
        ...sessionForClient(orderForPlan(userSession, template)),
        template,
      }
    } catch (error) {
      // Log error for debugging but don't crash the client
      console.error('getSessionForTemplate error:', error)
      return null
    }
  },
})

/**
 * Get a specific session by ID with full details
 *
 * INTENSITY SCALING (v2 - Category-Specific):
 * If the session has a scalingSnapshot, uses the category-specific intensity
 * system to calculate exercise parameters. Falls back to targetIntensity
 * (the old Low/Moderate/High system) for backward compatibility.
 */
export const getById = query({
  args: { sessionId: v.id('gpp_workout_sessions') },
  handler: async (ctx, args) => {
    // Same "not found" result for someone else's session, so IDs can't be probed
    const user = await getContinuityUser(ctx)
    if (!user) {
      return null
    }

    const session = await ctx.db.get(args.sessionId)
    if (!session || session.userId !== user._id) {
      return null
    }

    const template = await ctx.db.get(session.templateId)
    if (!template) {
      return { ...sessionForClient(session), template: null, exerciseDetails: [] }
    }

    // Trailing blanks are hidden from Execute. Preserve their positions on
    // reopen so a stale edit cannot target an identical replacement set.
    const reservedCounts = (rows: Parameters<typeof alignCompletionsToTemplate>[0]) => {
      if (!session.setLogProtectedSets) return undefined
      const counts = alignCompletionsToTemplate(
        rows,
        session.exercises.map((row, index) => ({
          exerciseId: row.exerciseId,
          count: Math.max(-1, ...(session.setLogProtectedSets?.[index] ?? [])) + 1,
        }))
      )
      return mainTemplateIndices(rows).map((index) => counts[index]?.count ?? 0)
    }
    const exerciseMap = await loadTemplateExercises(ctx, [template], [session])
    const userMaxMap = session.scalingSnapshot?.prescriptions ? {} : await loadMaxes(ctx, user._id)

    // Check if we have the new scaling snapshot (category-specific system)
    if (session.scalingSnapshot) {
      // Use category-specific intensity system
      const {
        categoryId,
        phase,
        ageGroup: rawAgeGroup,
        yearsOfExperience,
        templateWeek,
      } = session.scalingSnapshot
      const ageGroup = normalizeAgeGroup(rawAgeGroup)
      const experienceBucket = getExperienceBucket(yearsOfExperience)

      // The dose version the session started with: older sessions keep theirs
      const scaledExercises = sessionDosedRows(session, template.exercises, exerciseMap, userMaxMap)
      const normalizedSessionExercises = alignSessionExercises(
        scaledExercises,
        session.exercises,
        (index) => {
          const scaledExercise = scaledExercises[index]
          return scaledExercise?.scaledSets ?? scaledExercise?.sets ?? 1
        }
      )

      const { mostSets, roomInDay } = setLimits(
        { ageGroup, yearsOfExperience, phase, week: templateWeek } as FitAthlete,
        scaledExercises
      )

      return {
        ...sessionForClient(session),
        exercises: normalizedSessionExercises,
        reservedSetCounts: reservedCounts(scaledExercises),
        /** Its rows can be changed (`sessionEdits`). */
        canChangeRows: session.status === 'in_progress' && !!session.rows,
        /** Sets the day takes past the prescribed ones, null for no limit. */
        setRoom: roomInDay,
        template: {
          ...template,
          exercises: scaledExercises.map((row, i) => ({
            ...row,
            mostSets: mostSets[i],
            equipmentNeeds: equipmentNeeds(row.exercise),
          })),
          // The length of the dose this session shows, as Today and the preview give it
          estimatedDurationMinutes: estimateSessionMinutes(scaledExercises),
          // Category-specific context
          scalingContext: {
            categoryId,
            phase,
            templateWeek,
            ageGroup,
            yearsOfExperience,
            experienceBucket,
          },
        },
      }
    }

    // FALLBACK: Use old intensity system (Low/Moderate/High) for backward compatibility
    const intensity = sessionIntensity(session)
    const scaledExercises = legacyIntensityRows(
      template.exercises,
      exerciseMap,
      intensity,
      userMaxMap
    )

    const normalizedSessionExercises = alignSessionExercises(
      template.exercises,
      session.exercises,
      (index) => {
        const scaledExercise = scaledExercises[index]
        return scaledExercise?.scaledSets ?? scaledExercise?.sets ?? 1
      }
    )

    return {
      ...sessionForClient(session),
      exercises: normalizedSessionExercises,
      reservedSetCounts: reservedCounts(scaledExercises),
      template: {
        ...template,
        exercises: scaledExercises,
        estimatedDurationMinutes: estimateSessionMinutes(scaledExercises),
        appliedIntensity: intensity,
        intensityConfig: legacyIntensityConfig(intensity),
      },
    }
  },
})

/** One athlete's GPP sessions, newest first, with their template's name and position. */
export async function loadHistory(ctx: QueryCtx, user: Doc<'users'> | null, limit = 20) {
  if (!user) {
    return []
  }

  const sessions = await ctx.db
    .query('gpp_workout_sessions')
    .withIndex('by_user', (q) => q.eq('userId', user._id))
    .order('desc')
    .take(limit)

  // Enrich with template names
  return Promise.all(
    sessions.map(async (session) => {
      const template = await ctx.db.get(session.templateId)
      return {
        ...sessionForClient(session),
        templateName: template?.name || 'Unknown Workout',
        phase: template?.phase,
        week: template?.week,
        day: template?.day,
      }
    })
  )
}

/**
 * Get session history for the current user
 */
export const getHistory = query({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => loadHistory(ctx, await getContinuityUser(ctx), args.limit || 20),
})

/**
 * What History needs before it loads any workouts: where they begin, and the
 * plan its streak, weekly target and phases come from. The only workouts it
 * reads are those just before a check-in that changed the training days, and
 * the program's once they run into a locked phase (`phaseDates`), so its cost
 * hardly grows with the athlete's history. Null with no program.
 */
export const getHistoryOutline = query({
  args: {
    /** `Date#getTimezoneOffset()` on the device. UTC when missing, as apps from before it was asked for send none. */
    timezoneOffsetMinutes: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { timezoneOffsetMinutes = 0 } = args
    const user = await getContinuityUser(ctx)
    if (!user) return null
    const program = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()
    if (!program) return null

    const finished = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_completedAt_startedAt', (q) =>
        q.eq('userId', user._id).gte('completedAt', 0)
      )
      .first()
    const started = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_completedAt_startedAt', (q) =>
        q.eq('userId', user._id).eq('completedAt', undefined)
      )
      .first()
    const starts = [finished?.completedAt, started?.startedAt].filter((t) => t !== undefined)

    // A check-in's new days don't count in a week already trained in, so read
    // that week's workouts from before it. An older one can lack its finish
    // time and goes by its start, as everywhere.
    const beforeCheckIn = async (checkInAt: number) => {
      const sunday = weekStart(weekOf(toLocalDayNumber(checkInAt, timezoneOffsetMinutes)))
      const from = sunday * 24 * 60 * 60 * 1000 + timezoneOffsetMinutes * 60 * 1000
      const mine = () => ctx.db.query('gpp_workout_sessions')
      const [timed, untimed] = await Promise.all([
        mine()
          .withIndex('by_user_completedAt_startedAt', (q) =>
            q.eq('userId', user._id).gte('completedAt', from).lte('completedAt', checkInAt)
          )
          .collect(),
        mine()
          .withIndex('by_user_completedAt_startedAt', (q) =>
            q
              .eq('userId', user._id)
              .eq('completedAt', undefined)
              .gte('startedAt', from)
              .lte('startedAt', checkInAt)
          )
          .collect(),
      ])
      return [...timed, ...untimed]
    }
    const checkIns = (program.trainingDaySets ?? []).flatMap((set) => set.checkInAt ?? [])
    const sessions = (await Promise.all(checkIns.map(beforeCheckIn)))
      .flat()
      .filter((s) => s.userProgramId === program._id && s.status === 'completed')

    const intake = program.intakeResponseId ? await ctx.db.get(program.intakeResponseId) : null
    return {
      userProgramId: program._id,
      workoutsPerWeek: weeklyTarget(
        intake?.selectedTrainingDays?.length || (intake?.preferredTrainingDaysPerWeek ?? 3)
      ),
      /** Only once the athlete's days have changed, in place of `workoutsPerWeek`. */
      plannedWeeks: calendarWeeks(program, intake, { sessions, timezoneOffsetMinutes })?.list(),
      pausedAt: program.pausedAt,
      /** When the first session sits on the calendar. Null with none. */
      firstAt: starts.length > 0 ? Math.min(...starts) : null,
      /** The lifts the athlete chose, in their order. Null when they never chose, empty with none ticked. */
      chosenLifts: user.historyLifts ?? null,
      /** The first and last day of each phase of the current program, as Program draws them. */
      phases: await phaseDates(ctx, program, intake, args),
    }
  },
})

/**
 * The athlete's sessions between two instants, for History: finished ones by
 * when they finished, the rest by when they started. Light rows only: of the
 * exercise log, just each lift's heaviest set. `from` is included and `to` is not. No limit on how far back
 * it reads, but one call covers one block of History at most, which keeps it
 * well inside what a query may read.
 */
export const getHistoryRange = query({
  args: { from: v.number(), to: v.number() },
  handler: async (ctx, { from, to }) => {
    const user = await getContinuityUser(ctx)
    if (!user || !(to > from)) return []
    const end = Math.min(to, from + HISTORY_BLOCK_MS)

    const finished = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_completedAt_startedAt', (q) =>
        q.eq('userId', user._id).gte('completedAt', from).lt('completedAt', end)
      )
      .collect()
    const started = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_completedAt_startedAt', (q) =>
        q
          .eq('userId', user._id)
          .eq('completedAt', undefined)
          .gte('startedAt', from)
          .lt('startedAt', end)
      )
      .collect()

    const sessions = [...finished, ...started]
    const weighted = sessions.flatMap(weightedRecords).map((record) => record.exerciseId)
    const docs = await Promise.all([...new Set(weighted)].map((id) => ctx.db.get(id)))
    const exercises = new Map(docs.flatMap((doc) => (doc ? [[doc._id, doc] as const] : [])))

    return Promise.all(
      sessions.map(async (s) => {
        const template = s.templateSnapshot ? null : await ctx.db.get(s.templateId)
        return {
          _id: s._id,
          userProgramId: s.userProgramId,
          templateId: s.templateId,
          status: s.status,
          startedAt: s.startedAt,
          completedAt: s.completedAt,
          totalDurationSeconds: s.totalDurationSeconds,
          name: s.templateSnapshot?.name || template?.name || 'Workout',
          phase: s.templateSnapshot?.phase ?? template?.phase,
          lifts: heaviestLifts(s, exercises),
        }
      })
    )
  },
})

/**
 * What the session's scaling snapshot prescribes for one exercise, from the
 * exercise's metadata as it is now, for a session that saved no `rows`. Null
 * for older sessions saved before the snapshot existed. The catalog can change
 * after the workout, so a review reads the sets the session saved
 * (`allocatedSets`) and uses this only for reps and for a record that saved
 * no sets.
 */
export function sessionPrescription(
  session: Doc<'gpp_workout_sessions'>,
  exercise: DosedExercise | null,
  row: TemplateExerciseRow = { sets: 1, reps: '', restSeconds: 0, section: 'main' }
): { sets: number; reps: string } | null {
  const snapshot = session.scalingSnapshot
  if (!snapshot) return null
  const fields = prescribeTemplateExercise({ row, exercise, profile: snapshot })
  return { sets: fields.scaledSets, reps: fields.scaledReps }
}

/**
 * What a session without a scaling snapshot prescribed for a template slot:
 * the slot at the session's old Low/Moderate/High intensity, as Execute
 * showed it. A carry written "20 m" was shown, and logged, as reps there.
 */
function legacySessionPrescription(
  session: Doc<'gpp_workout_sessions'>,
  slot: Doc<'program_templates'>['exercises'][number] | undefined,
  exercise: Doc<'exercises'> | null
): { sets: number; reps: string } | null {
  if (session.scalingSnapshot || !slot) return null
  const exercises = new Map(exercise ? [[exercise._id.toString(), exercise]] : [])
  const [row] = legacyIntensityRows([slot], exercises, sessionIntensity(session))
  return { sets: row.scaledSets, reps: row.scaledReps }
}

/** A set the athlete logged: done, not skipped. */
export const isLoggedSet = (set: SessionCompletion['sets'][number]) => set.completed && !set.skipped

/**
 * The sets the session allocated for one saved record: the sets array it
 * saved (`startSession` sized it, the workout screen logs into it, and a
 * skipped set stays in it as skipped). Recomputed only for a record that
 * saved no sets.
 */
export function allocatedSets(record: SessionCompletion, recompute: () => number | undefined) {
  return record.sets.length > 0 ? record.sets.length : (recompute() ?? 0)
}

/**
 * Whether a saved record is one of the session's main lifts, read from the
 * session alone, never from the template as it is now (a regenerated
 * template can list the same exercise in the other section):
 * - a record with a logged set is a lift;
 * - so is one at a position the session's exercise order lists (the order
 *   holds only main exercises, as template positions when the session
 *   started, which are the saved records' positions);
 * - a record saved completed and skipped is a warm-up: the workout screen
 *   saves every warm-up that way, and never a lift (a skipped lift's sets
 *   are skipped, the lift itself is not);
 * - anything else is a lift the athlete didn't log, as older builds saved
 *   them (main exercises only).
 */
export function isMainRecord(session: Doc<'gpp_workout_sessions'>, index: number): boolean {
  const record = session.exercises[index]
  if (!record) return false
  if (record.sets.some(isLoggedSet)) return true
  if (session.rows?.[index]?.dropped) return false
  if (session.exerciseOrder?.includes(index)) return true
  return !(record.completed && record.skipped)
}

/**
 * The lifts a completed session's review lists: its main records (see
 * `isMainRecord`), in the order the session saved them, each with its
 * exercise's name and what the session prescribed. Both review entry points
 * (Workout detail's latest session, History's tapped session) read this, so
 * they list the same rows for the same session, whatever happened to the
 * template since.
 */
export async function reviewedLifts(
  ctx: QueryCtx,
  session: Doc<'gpp_workout_sessions'>,
  template: Doc<'program_templates'> | null
) {
  const slots = template?.exercises ?? []
  // Reps for a session without a snapshot: the template's slot for the same
  // exercise, a main slot first. An exercise listed twice takes its slots in
  // order, so each record reads its own ("30s", then "8 each side")
  const slotOf = new Map<number, (typeof slots)[number]>()
  const used = new Set<(typeof slots)[number]>()
  session.exercises.forEach((record, index) => {
    if (!isMainRecord(session, index)) return
    const same = slots.filter((slot) => slot.exerciseId === record.exerciseId)
    const main = same.filter((slot) => !isWarmupExercise(slot))
    const slot = main.find((s) => !used.has(s)) ?? main[0] ?? same[0]
    if (!slot) return
    used.add(slot)
    slotOf.set(index, slot)
  })

  const savedRows = savedRowsByRecord(session)
  const lifts = await Promise.all(
    session.exercises.map(async (record, index) => {
      if (!isMainRecord(session, index)) return null
      const exercise = await ctx.db.get(record.exerciseId)
      const slot = slotOf.get(index)
      // Mountain Climbers can be a fixed 30s lift replacement or a timed
      // station. Only the source saved at Start tells us which after refresh.
      const sourceId =
        exercise?.slug === 'mountain_climbers'
          ? session.scalingSnapshot?.prescriptions?.find((p) => p.exerciseId === record.exerciseId)
              ?.sourceId
          : undefined
      const source = sourceId && sourceId !== record.exerciseId ? await ctx.db.get(sourceId) : null
      const doseExercise = source && CONDITIONING_MACHINES.has(source.slug) ? source : exercise
      const saved = savedRows.get(record)
      const prescription =
        (saved && { sets: saved.sets, reps: saved.reps }) ??
        sessionPrescription(session, doseExercise) ??
        legacySessionPrescription(session, slot, exercise)

      return {
        exerciseId: record.exerciseId,
        exerciseName: exercise?.name || 'Unknown',
        exerciseSlug: exercise?.slug || 'unknown',
        prescribedSets: allocatedSets(record, () => prescription?.sets ?? slot?.sets),
        prescribedReps: prescription?.reps ?? slot?.reps ?? '?',
        // Legacy holds can store seconds in repsCompleted. The catalogue still
        // identifies a hold after its slot disappears, even without its dose.
        loggedInSeconds:
          (!prescription && exercise !== null && getDoseKind(exercise) === 'hold') || undefined,
        completed: record.completed,
        skipped: record.skipped,
        sets: record.sets.map((set, setIdx) => ({
          ...set,
          setNumber: setIdx + 1,
        })),
      }
    })
  )
  return lifts.filter((lift) => lift !== null)
}

/** Exercises where more weight means more help, so a heavier set isn't progress. */
export const ASSISTANCE_LIFTS: ReadonlySet<string> = new Set([
  'assisted_pull_up',
  'band_assisted_nordic_curl',
])

const isWeightedSet = (set: SessionCompletion['sets'][number]) =>
  isLoggedSet(set) && (set.weight ?? 0) > 0

/** A finished session's main records with a weight logged. None for one not finished. */
const weightedRecords = (session: Doc<'gpp_workout_sessions'>) =>
  session.status === 'completed'
    ? session.exercises.filter(
        (record, index) => isMainRecord(session, index) && record.sets.some(isWeightedSet)
      )
    : []

type HeaviestLift = {
  exerciseId: Id<'exercises'>
  slug: string
  name: string
  weight: number
  /** The set's count: reps, or what `unit` says. 0 when the set saved none. */
  reps: number
  /** Only when the count isn't reps: a carry's meters, a hold's seconds. */
  unit?: Exclude<DoseUnit, 'reps'>
}

/**
 * The heaviest logged set of each exercise in a finished session, in the order
 * the session saved them. Between equal weights, the one with more reps.
 */
function heaviestLifts(
  session: Doc<'gpp_workout_sessions'>,
  exercises: ReadonlyMap<Id<'exercises'>, Doc<'exercises'>>
): HeaviestLift[] {
  const best = new Map<Id<'exercises'>, HeaviestLift>()
  for (const { exerciseId, sets } of weightedRecords(session)) {
    const exercise = exercises.get(exerciseId)
    if (!exercise || ASSISTANCE_LIFTS.has(exercise.slug)) continue
    // As the review reads a count: in the prescription's unit, or for a
    // session from before the scaling snapshot, seconds for a hold
    const prescribed = savedMainRow(session, exerciseId) ?? sessionPrescription(session, exercise)
    const counts = prescribed
      ? parseDose(prescribed.reps)?.unit
      : getDoseKind(exercise) === 'hold'
        ? 'seconds'
        : 'reps'
    for (const set of sets.filter(isWeightedSet)) {
      const weight = set.weight!
      const reps = set.repsCompleted ?? set.durationSeconds ?? 0
      const top = best.get(exerciseId)
      if (top && (weight < top.weight || (weight === top.weight && reps <= top.reps))) continue
      const timed = set.repsCompleted === undefined && set.durationSeconds !== undefined
      const unit = timed ? 'seconds' : counts
      best.set(exerciseId, {
        exerciseId,
        slug: exercise.slug,
        name: exercise.name,
        weight,
        reps,
        ...(unit && unit !== 'reps' ? { unit } : {}),
      })
    }
  }
  return [...best.values()]
}

/**
 * Get the last completed session for a specific template with full performance data
 * Used to show comparison on workout detail screen and inline during execution
 *
 * With a slot, it is the last time that copy was done (see lastSessionFor),
 * null if it isn't or the slot doesn't hold the workout. Execute's "last time"
 * names no slot: any copy counts.
 */
export const getLastCompletedSessionForTemplate = query({
  args: { templateId: v.id('program_templates'), ...workoutSlotArgs },
  handler: async (ctx, args) => {
    const user = await getContinuityUser(ctx)
    if (!user) {
      return null
    }

    // This athlete's most recent completed session for the template
    let lastCompleted = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_template', (q) =>
        q.eq('userId', user._id).eq('templateId', args.templateId)
      )
      .order('desc')
      .filter((q) => q.eq(q.field('status'), 'completed'))
      .first()

    if (args.slot) {
      const program = await ctx.db
        .query('user_programs')
        .withIndex('by_user', (q) => q.eq('userId', user._id))
        .first()
      if (!program) return null
      const completion = await loadProgramCompletion(ctx, program)
      const slot = completion.slotHolding(args.slot, args.templateId)
      lastCompleted = (slot && completion.lastSessionFor(slot)) ?? null
    }

    if (!lastCompleted) {
      return null
    }

    // Get template for exercise names
    const template = await ctx.db.get(args.templateId)
    if (!template) {
      return null
    }

    // The lifts only: warm-up records are left out on the server (see isMainRecord)
    const exerciseDetails = await reviewedLifts(ctx, lastCompleted, template)

    return {
      _id: lastCompleted._id,
      // The review shows the finish, as History does
      startedAt: lastCompleted.startedAt,
      completedAt: lastCompleted.completedAt,
      totalDurationSeconds: lastCompleted.totalDurationSeconds,
      targetIntensity: lastCompleted.targetIntensity,
      exercises: exerciseDetails,
      templateName: template.name,
    }
  },
})

/**
 * One completed session's review, by its id: what History opens. Built from
 * the session's own log, so it still opens after the workout's template is
 * regenerated or removed (`hasTemplate` false: no Preview). Warm-up records
 * are left out. Null for a session that is not the caller's (the same result
 * as a missing one, so ids can't be probed) or one that is not completed.
 */
export const getCompletedSessionReview = query({
  args: { sessionId: v.id('gpp_workout_sessions') },
  handler: async (ctx, args) => {
    const user = await getContinuityUser(ctx)
    if (!user) {
      return null
    }

    const session = await ctx.db.get(args.sessionId)
    if (!session || session.userId !== user._id || session.status !== 'completed') {
      return null
    }

    const template = await ctx.db.get(session.templateId)
    const exercises = await reviewedLifts(ctx, session, template)

    return {
      _id: session._id,
      templateId: session.templateId,
      hasTemplate: template !== null,
      // The name the athlete saw on the History row
      name: session.templateSnapshot?.name || template?.name || 'Workout',
      // The review shows the finish, as its History row does
      startedAt: session.startedAt,
      completedAt: session.completedAt,
      totalDurationSeconds: session.totalDurationSeconds,
      exerciseOrder: session.exerciseOrder,
      exercises,
    }
  },
})

// ─────────────────────────────────────────────────────────────────────────────
// MUTATIONS
// ─────────────────────────────────────────────────────────────────────────────

// Intensity validator
const intensityValidator = v.union(v.literal('Low'), v.literal('Moderate'), v.literal('High'))

/**
 * Start a new workout session
 *
 * UX Model: "Start = Swap" with Cascade
 * When starting a workout scheduled for a future date, the schedule
 * automatically cascades so that:
 * 1. The started workout moves to today's slot
 * 2. Today's original workout shifts to the next slot
 * 3. All workouts between cascade down
 *
 * @param templateId - The workout template to start
 * @param exerciseOrder - Optional custom exercise order
 * @param targetIntensity - Optional target intensity
 * @param skipCascade - Optional flag to skip cascade (default false)
 * @param slot - The copy the athlete opened, when a phase repeats the workout.
 *   That copy is started and finished; if it is done, this is a Redo of it.
 *   Refused, with nothing written, when the slot is locked or no longer holds
 *   the workout. Without it, the earliest open copy, as installed builds expect
 * @param edited - The workout as the athlete changed it, with the rows they saw.
 *   It says its own place and order, so `equipmentSetup`, `restoreIndices`,
 *   `exerciseOrder` and the skips are not read. Refused when the rows differ
 */
export const startSession = mutation({
  args: {
    ...workoutEquipmentArgs,
    skipEquipmentIndices: v.optional(v.array(v.number())),
    previewExerciseIds: v.optional(v.array(v.id('exercises'))),
    templateId: v.id('program_templates'),
    exerciseOrder: v.optional(v.array(v.number())),
    ...editedArg,
    targetIntensity: v.optional(intensityValidator),
    skipCascade: v.optional(v.boolean()),
    ...athleteDayArgs,
    ...workoutSlotArgs,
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

    // Get user's program for linking
    const userProgram = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()

    if (!userProgram) {
      throw new Error('No active program found. Please complete intake first.')
    }

    // Check for existing in-progress session
    const existingSession = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_status', (q) => q.eq('userId', user._id).eq('status', 'in_progress'))
      .first()

    // Checked before anything else: a slot the workout has left is refused, and
    // never resumes the session of the slot it is in now
    const completion = args.slot ? await loadProgramCompletion(ctx, userProgram) : undefined
    const opened = args.slot && requireSlot(userProgram, completion!, args.slot, args.templateId)

    if (existingSession) {
      // A paused workout isn't dropped to start another, nor another week's
      // copy of the same one: the athlete resumes or discards it from Today first
      if (
        existingSession.templateId !== args.templateId ||
        (opened && !isOpenHere(completion!, opened, existingSession))
      ) {
        throw new Error(PAUSED_SESSION_MESSAGE)
      }
      // Same workout: resume it instead of starting over. A running session
      // nobody has saved to for a while was left without Exit: pause it as
      // of its last save first, so the gap stays out of the clock when the
      // workout screen resumes it. Then mark this as the athlete's activity.
      const now = Date.now()
      const left = abandonedPause(existingSession, now)
      await ctx.db.patch(existingSession._id, {
        ...(left && 'pausedAt' in left
          ? { pausedAt: left.pausedAt, pauseReason: 'left_open' as const }
          : {}),
        lastActiveAt: now,
      })
      return {
        sessionId: existingSession._id,
        isExisting: true,
        message: 'Resuming existing workout session',
        cascadeApplied: false,
        slot: args.slot ?? null,
        /** False: another phone started it otherwise, so the changes sent here aren't in it. */
        isAsSent: !args.edited || (await isStartedAs(ctx, existingSession, args.edited.shown)),
      }
    }

    // Get the template to initialize exercises
    const template = await ctx.db.get(args.templateId)
    if (!template) {
      throw new Error('Workout template not found')
    }

    // A workout in a phase the athlete hasn't unlocked can't be started, from
    // any entry point (the calendar's move enforces the same rule)
    if (!isPhaseUnlocked(userProgram, template.phase)) {
      throw new Error(PHASE_LOCKED_MESSAGE)
    }

    // Nor can one from a harder plan: only the Advanced plan holds advanced
    // exercises, and the level decides who gets it
    if (isAboveLevel(userProgram, template)) {
      throw new ConvexError(ABOVE_LEVEL_MESSAGE)
    }

    // What starting now does (see planStart): whether it is a Redo, the
    // cascade a future workout triggers, and the slot it lands in. The
    // preview and Today read the same plan, so they show these sets.
    const { plan, profile } = await startDoseProfile(ctx, user._id, userProgram, template, args, {
      skipCascade: args.skipCascade,
      completion,
      slot: opened,
    })
    const { redo, cascade } = plan
    const cascadeApplied = cascade !== null
    const cascadeAffectedSlots = cascade?.affectedSlots ?? 0
    // Starting uses up the order set for the slot, sent or dragged over
    const { override } = plan.completion
    const plannedOrders = override?.plannedOrders?.filter(
      (o) => !plan.from || slotKey(o) !== slotKey(plan.from)
    )
    const orderUsed = plannedOrders?.length !== override?.plannedOrders?.length
    if (cascade || orderUsed) {
      await writeOverride(ctx, userProgram, override, {
        ...(cascade && { slotOverrides: cascade.slotOverrides }),
        ...(orderUsed && { plannedOrders }),
      })
    }
    if (cascade) await moveDrafts(ctx, userProgram._id, cascade.moves)
    // As when saving: another phone's newer changes win, and this one gets them to look at first
    if (args.edited && plan.slot && !redo) {
      requireNewest(await draftIn(ctx, userProgram, plan.slot, template), args.edited)
    }

    // ─────────────────────────────────────────────────────────────────────────
    // CREATE SESSION
    // ─────────────────────────────────────────────────────────────────────────

    // Capture the athlete profile at workout time. The dose version pins the
    // session to today's dose rules (see athleteDoseProfile), and the week of
    // the slot it lands in, after the cascade, pins its sets: a later
    // schedule change leaves them alone.
    const { edited } = args
    const maxes = await loadMaxes(ctx, user._id)
    const { homeWeights } = userProgram
    const library = edited ? await loadLibrary(ctx) : []
    const athletes = edited
      ? requireEditedRows(
          sourceOf({
            user,
            template,
            profile,
            maxes,
            library,
            program: userProgram,
            rack: await libraryRack(ctx, { user, program: userProgram, library, maxes }),
          }),
          edited
        )
      : null
    const plans = athletes
      ? null
      : await loadPlace(ctx, {
          user,
          homeWeights,
          templates: [template],
          setup: args.equipmentSetup ?? userProgram.equipmentSetup,
          restoreIndices: args.restoreIndices,
          maxes,
        })
    const equipment = athletes ?? plans!.equipment
    const rows = await suggestLoads<StartRow>(
      ctx,
      user._id,
      athletes?.rows ?? dosedRows(template, plans!.exercises, profile, maxes, plans!.equipment),
      profile,
      maxes,
      equipment
    )
    // An exercise they went back to stays, until their weights change
    const swappedBack =
      athletes?.swappedBack ??
      rows.flatMap(({ equipmentChange }) =>
        equipmentChange?.restored ? [equipmentChange.sourceSlug] : []
      )
    if (rackAt(equipment) && homeWeights) {
      await rememberKept(ctx, userProgram, { add: swappedBack })
    }
    const sourceIds = athletes?.sourceIds ?? template.exercises.map((row) => row.exerciseId)
    const preview = edited ? undefined : args.previewExerciseIds
    const skipped = new Set(edited ? [] : args.skipEquipmentIndices)
    if (
      (preview &&
        (preview.length !== rows.length ||
          rows.some((row, index) => row.exerciseId !== preview[index]))) ||
      [...skipped].some(
        (index) =>
          !preview || !rows[index]?.equipmentChange || rows[index].equipmentChange?.replacementName
      )
    ) {
      throw new ConvexError('This workout changed. Check the equipment preview and try again.')
    }
    const prescriptions = rows.map((row, i) => ({
      sourceId: sourceIds[i],
      exerciseId: row.exerciseId,
      ...(skipped.has(i) && { equipmentSkipped: true }),
    }))
    const scheduledKey = !redo && plan.slot ? slotKey(plan.slot) : undefined
    const savedPick = (cascade?.slotOverrides ?? plan.completion.override?.slotOverrides)?.find(
      (pick) => slotKey(pick) === scheduledKey
    )
    // The week of the slot the session is saved under, a Redo's included
    const week = {
      phase: (plan.slot?.phase as ProgramPhase | undefined) ?? userProgram.currentPhase,
      week: plan.slot?.week ?? userProgram.currentWeek,
    }
    const scalingSnapshot = {
      categoryId: profile.categoryId,
      yearsOfExperience: profile.yearsOfExperience,
      doseVersion: profile.doseVersion,
      templateWeek: profile.templateWeek,
      // A Redo keeps its slot too: it fills nothing (`redo`), but that copy's
      // review can then show it
      slotKey: plan.slot && slotKey(plan.slot),
      workoutsInWeek: workoutCounts(userProgram, plan.completion.intake).workoutsInWeek(week),
      fallbackFor: savedPick?.templateId !== template._id ? savedPick?.templateId : undefined,
      phase: template.phase,
      ageGroup: normalizeAgeGroup(profile.ageGroup),
      ...(equipment.setup.mode === 'home' && {
        warmupPrescriptions: prescriptions.filter((_, i) => isWarmupExercise(rows[i])),
      }),
      prescriptions: rows.flatMap((row, i) =>
        isWarmupExercise(row)
          ? []
          : [{ ...prescriptions[i], ...prescriptionOf(row, sourceIds[i], maxes) }]
      ),
    }
    const initialExercises = rows.map((row, i) => {
      const sets = buildEmptySetCompletions(row.scaledSets)
      // No screen shows it. Saved the way an older app saves a warm-up it skipped
      if (row.dropped) return skippedWarmup(row.exerciseId, row.scaledSets)
      const skip = skipped.has(i)
      return {
        exerciseId: row.exerciseId,
        completed: skip,
        skipped: skip && isWarmupExercise(row),
        sets: skip ? sets.map((set) => ({ ...set, skipped: true })) : sets,
      }
    })

    const now = Date.now()

    const sessionId = await ctx.db.insert('gpp_workout_sessions', {
      userId: user._id,
      templateId: args.templateId,
      userProgramId: userProgram._id,
      startedAt: now,
      lastActiveAt: now,
      status: 'in_progress',
      exercises: initialExercises,
      rows: rowsToSave(rows, sourceIds, skipped),
      exerciseOrder:
        athletes?.order ?? (args.exerciseOrder && normalizeExerciseOrder(args.exerciseOrder, rows)),
      targetIntensity: args.targetIntensity,
      scalingSnapshot,
      equipmentSetup: equipment.setup,
      ...(redo ? { redo: true } : {}),
      templateSnapshot: {
        name: template.name,
        phase: template.phase,
        week: template.week,
        day: template.day,
        workoutDate: now,
      },
    })

    // The phone may not have saved it yet. A workout discarded later opens as it was started, and
    // a repeat on the plan
    if (edited && plan.slot && !redo) {
      await putDraft(ctx, userProgram, plan.slot, template, {
        draft: edited.draft,
        planKey: edited.planKey,
        savedBy: edited.device,
      })
    }

    return {
      sessionId,
      isExisting: false,
      isAsSent: true,
      message: cascadeApplied
        ? `Workout started! Schedule cascaded (${cascadeAffectedSlots} workouts shifted).`
        : 'Workout session started',
      cascadeApplied,
      cascadeAffectedSlots,
      // Where the workout sits now: today's slot after a cascade
      slot: plan.completion.slotForClient(plan.slot),
    }
  },
})

/** The order the workout screen reads from `getSessionForTemplate`. */
export async function writeExerciseOrder(
  ctx: MutationCtx,
  session: Doc<'gpp_workout_sessions'>,
  exerciseOrder: number[]
) {
  if (session.status !== 'in_progress') {
    throw new Error('Cannot update a completed or abandoned session')
  }

  await ctx.db.patch(session._id, { exerciseOrder: orderToSave(session, exerciseOrder) })
}

/** Rows taken out or added since may not have reached the phone that sends this order. */
const orderToSave = ({ rows, exerciseOrder }: Doc<'gpp_workout_sessions'>, order: number[]) =>
  rows ? mergeExerciseOrder(order, exerciseOrder, rows) : order

/**
 * Claim the start in the write that first saves a logged set. Only the
 * winning mutation reports it, even if two devices save the set together.
 * Older sessions can already have logged sets without a marker.
 */
function firstSetStart(
  session: Doc<'gpp_workout_sessions'>,
  exercises: SessionCompletion[] | undefined,
  now: number
) {
  if (session.workoutStartedAt !== undefined) return null
  const hasLog = (exercise: SessionCompletion) => exercise.sets.some(isLoggedSet)
  if (!exercises?.some(hasLog) || session.exercises.some(hasLog)) return null
  return { workoutStartedAt: now }
}

const baselineArg = { baseExercises: v.optional(v.array(exerciseCompletionValidator)) }

async function loadDose(ctx: MutationCtx, session: Doc<'gpp_workout_sessions'>) {
  if (session.rows) return sessionDosedRows(session, [], new Map())
  const template = await ctx.db.get(session.templateId)
  if (!template) return []
  const exercises = await loadTemplateExercises(ctx, [template], [session])
  return sessionDosedRows(session, template.exercises, exercises)
}

/**
 * How long after the finish a phone can still change a set that is logged. A
 * phone without a connection sends its correction when it has one again, maybe
 * after a trip. After that the workout stands, and the phone is told. An empty
 * set can be filled at any time. `CHANGES_TOO_LATE` names the days.
 */
const MAY_CORRECT_MS = 14 * 24 * 60 * 60 * 1000

/**
 * Take the sets a phone logged before it heard that the workout was finished on
 * another one, or before its app was closed. Only the sets: the finish, the
 * streak and the program moved on once, with the finish itself, and everything
 * that reads a weight reads it from here. The answer names what can't be kept.
 */
async function keepLateSets(
  ctx: MutationCtx,
  session: Doc<'gpp_workout_sessions'>,
  args: {
    exercises?: SessionCompletion[]
    baseExercises?: SessionCompletion[]
    sentExercises?: SessionCompletion[][]
    late?: boolean
  }
): Promise<{ exercises: SessionCompletion[]; notKept: string[]; tooLate?: string[] }> {
  if (!args.exercises) return { exercises: session.exercises, notKept: [] }
  const stored = session.exercises
  const dose = await loadDose(ctx, session)
  const placeOf = new Map(alignCompletionsToTemplate(dose, stored).map((row, i) => [row, i]))
  const scaling = session.scalingSnapshot
  // As many of one exercise as "+ Add set" gives on the phone. The limit for the day at 14–17 is
  // not checked: it is on what the app lets someone add to a plan. Two phones without a connection
  // can pass it together. Those sets were done, and the log says what was done
  const limits =
    scaling &&
    setLimits(
      {
        ageGroup: normalizeAgeGroup(scaling.ageGroup),
        yearsOfExperience: scaling.yearsOfExperience,
        phase: scaling.phase,
        week: scaling.templateWeek,
      } as FitAthlete,
      dose
    ).mostSets
  const { exercises, changed, notKept, tooLate } = takeLateSets({
    stored,
    log: args.exercises,
    base: args.baseExercises,
    sent: args.sentExercises,
    rows: stored.map((record) => {
      const place = placeOf.get(record) ?? -1
      const row = place === -1 ? undefined : dose[place]
      const count = row ? (row.scaledSets ?? row.sets) : record.sets.length
      return {
        exerciseId: record.exerciseId,
        section: row?.section,
        notes: row?.notes,
        dropped: row && 'dropped' in row ? row.dropped : undefined,
        count,
        most: limits?.[place] ?? count + MAX_EXTRA_SETS,
      }
    }),
    isFinished: session.status === 'completed',
    mayRepeat: args.late === true || !args.baseExercises,
    mayCorrect:
      session.completedAt === undefined || Date.now() - session.completedAt <= MAY_CORRECT_MS,
  })
  const answer = { notKept, ...(tooLate.length > 0 && { tooLate }) }
  if (!changed) return { exercises: stored, ...answer }
  // A set opened again here must not be filled by an older app's whole log
  const reopened = exercises.map((record, i) => [
    ...new Set([
      ...(session.setLogProtectedSets?.[i] ?? []),
      ...stored[i].sets.flatMap((set, j) =>
        isLoggedSet(set) && record.sets[j] && !record.sets[j].completed ? [j] : []
      ),
    ]),
  ])
  await ctx.db.patch(session._id, {
    exercises,
    ...(session.status === 'in_progress' && {
      ...firstSetStart(session, exercises, Date.now()),
      ...(reopened.some((sets) => sets.length > 0) && { setLogProtectedSets: reopened }),
    }),
  })
  return { exercises, ...answer }
}

async function setLogPatch(
  ctx: MutationCtx,
  session: Doc<'gpp_workout_sessions'>,
  args: { exercises?: SessionCompletion[]; baseExercises?: SessionCompletion[] },
  finishing = false
): Promise<{ exercises?: SessionCompletion[]; setLogProtectedSets?: number[][] }> {
  if (!args.exercises) return {}
  let { exercises: incoming, baseExercises } = args
  let stored = session.exercises
  // The rows changed since Start, maybe after this log was read. From then on
  // the log is matched by position, which never moves
  if (session.rowsVersion) {
    const onto = ontoRows(incoming, stored, baseExercises)
    if (!onto) throw new ConvexError({ code: WORKOUT_SET_CONFLICT })
    incoming = onto
    baseExercises &&= stored.map((record, i) =>
      baseExercises![i]?.exerciseId === record.exerciseId ? baseExercises![i] : record
    )
  }
  const protectedByRow = new Map<SessionCompletion, number[]>()
  session.setLogProtectedSets?.forEach((indices, index) => {
    if (stored[index] && indices.length) protectedByRow.set(stored[index], indices)
  })
  // A legacy main-only log can share an exercise ID with a warm-up. Align
  // these shapes by section before matching the repeated ID by occurrence.
  const shapes = [incoming, stored, ...(baseExercises ? [baseExercises] : [])]
  if (
    shapes.some((rows) => rows.length !== incoming.length) &&
    shapes.some((rows) => new Set(rows.map((row) => row.exerciseId)).size < rows.length)
  ) {
    const slots = session.rows ?? (await ctx.db.get(session.templateId))?.exercises
    const shape = shapes.find((rows) => rows.length === slots?.length)
    if (slots && shape) {
      const layout = slots.map((slot, index) => ({
        ...slot,
        exerciseId: shape[index].exerciseId,
      }))
      const align = (rows: SessionCompletion[], fillSkippedWarmups = false) => {
        const aligned = alignCompletionsToTemplate(layout, rows)
        const matched = new Set(aligned)
        return [
          ...aligned.map(
            (row, index) =>
              row ??
              (fillSkippedWarmups && isWarmupExercise(layout[index])
                ? skippedWarmup(layout[index].exerciseId, shape[index].sets.length)
                : {
                    exerciseId: layout[index].exerciseId,
                    completed: false,
                    skipped: false,
                    sets: [],
                  })
          ),
          ...rows.filter((row) => !matched.has(row)),
        ]
      }
      incoming = align(incoming)
      stored = align(stored, true)
      if (baseExercises) baseExercises = align(baseExercises)
    }
  }
  // A planned value can occupy an extra slot that Execute hides. Look up
  // the prescription when a previously unlogged position is now logged.
  const newlyLogged = baseExercises?.some(
    (row, i) =>
      row.exerciseId !== stored[i]?.exerciseId ||
      row.sets.some((set, j) => (!set.completed || set.skipped) && stored[i].sets[j]?.completed)
  )
  const savedDose = protectedByRow.size || newlyLogged ? await loadDose(ctx, session) : undefined
  const prescribed = new Map<SessionCompletion, number>()
  if (savedDose) {
    alignCompletionsToTemplate(savedDose, stored).forEach((row, i) => {
      if (row) prescribed.set(row, savedDose[i].scaledSets ?? savedDose[i].sets)
    })
  }
  const merged = mergeSessionLog(stored, incoming, baseExercises, protectedByRow, prescribed)
  if (!merged) throw new ConvexError({ code: WORKOUT_SET_CONFLICT })

  // Merge before trimming: an explicit blank clears a logged extra, while
  // omission must preserve it. Keep cleared indices protected from legacy saves.
  if (
    stored.some(
      (row, i) =>
        row.exerciseId !== incoming[i]?.exerciseId || row.sets.length !== incoming[i].sets.length
    ) ||
    merged.setLogProtectedSets?.some((indices, i) =>
      indices.some((index) => merged.exercises[i].sets[index]?.completed === false)
    )
  ) {
    const dose = savedDose ?? (await loadDose(ctx, session))
    alignCompletionsToTemplate(dose, merged.exercises).forEach((row, i) => {
      if (!row || row.skipped) return
      const count = dose[i].scaledSets ?? dose[i].sets
      if (row.sets.length <= count) return
      row.sets = normalizeSetCompletions(row.sets, count)
      // An active session needs stable indices for the next device's edit.
      // Once finished, only logged extras belong in the summary and History.
      if (finishing)
        row.sets = row.sets.filter((set, index) => index < count || set.completed || set.skipped)
      row.completed = row.sets.slice(0, count).every((set) => set.completed || set.skipped)
    })
  }
  return merged
}

/**
 * Update session progress (called periodically during workout)
 */
export const updateProgress = mutation({
  args: {
    ...baselineArg,
    sessionId: v.id('gpp_workout_sessions'),
    exercises: v.array(exerciseCompletionValidator),
    exerciseOrder: v.optional(v.array(v.number())), // For reordering (indices into template.exercises)
    /** Kept on the phone since the app was closed: take what fits, and don't count it as training now. */
    late: v.optional(v.boolean()),
    /** With `late`: earlier logs of that phone without an answer. A set of these is its own. */
    sentExercises: v.optional(v.array(v.array(exerciseCompletionValidator))),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    success: boolean
    claimedStart?: boolean
    /** The late sets that couldn't be kept. */
    notKept?: string[]
    /** Those of `notKept` that came after corrections were over. */
    tooLate?: string[]
  }> => {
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

    const session = await ctx.db.get(args.sessionId)
    if (!session) {
      // Nothing is left to take the sets a phone kept, so it can let go of them
      if (args.late) return { success: false }
      throw new Error('Session not found')
    }

    if (session.userId !== user._id) {
      throw new Error('Not authorized to update this session')
    }

    if (session.status === 'completed' || (args.late && session.status === 'in_progress')) {
      const { exercises: _, ...answer } = await keepLateSets(ctx, session, args)
      return { success: true, ...answer }
    }

    if (args.late) return { success: false }

    if (session.status !== 'in_progress') {
      throw new Error('Cannot update a completed or abandoned session')
    }

    const now = Date.now()
    const log = await setLogPatch(ctx, session, args)
    const start = firstSetStart(session, log.exercises, now)
    await ctx.db.patch(args.sessionId, { ...log, lastActiveAt: now, ...start })

    if (args.exerciseOrder) {
      await writeExerciseOrder(ctx, session, args.exerciseOrder)
    }

    return { success: true, ...(start && { claimedStart: true }) }
  },
})

/**
 * Claims the workout-start marker for a finished warm-up.
 * Saves claim the same marker for the first non-skipped set.
 * Idempotent: returns `alreadyStarted: true` if already marked.
 */
export const markWorkoutStarted = mutation({
  args: {
    sessionId: v.id('gpp_workout_sessions'),
  },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error('Not authenticated')
    }

    const session = await ctx.db.get(args.sessionId)
    if (!session) {
      throw new Error('Session not found')
    }

    if (session.userId !== user._id) {
      throw new Error('Not authorized to update this session')
    }

    if (session.status !== 'in_progress') {
      return { marked: false, alreadyStarted: session.workoutStartedAt !== undefined }
    }

    const now = Date.now()
    if (session.workoutStartedAt !== undefined) {
      await ctx.db.patch(args.sessionId, { lastActiveAt: now })
      return { marked: false, alreadyStarted: true }
    }

    await ctx.db.patch(args.sessionId, { workoutStartedAt: now, lastActiveAt: now })
    return { marked: true, alreadyStarted: false }
  },
})

/**
 * Complete the workout session
 */
export const completeSession = mutation({
  args: {
    ...baselineArg,
    sessionId: v.id('gpp_workout_sessions'),
    exercises: v.array(exerciseCompletionValidator),
    exerciseOrder: v.optional(v.array(v.number())), // Persist exercise order on complete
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

    const session = await ctx.db.get(args.sessionId)
    if (!session) {
      throw new Error('Session not found')
    }

    if (session.userId !== user._id) {
      throw new Error('Not authorized to complete this session')
    }

    // Finished on another phone first: this one only adds its sets. Not a success, so no app
    // counts a second finish
    if (session.status === 'completed') {
      return {
        success: false,
        ...(await keepLateSets(ctx, session, args)),
        totalDurationSeconds: session.totalDurationSeconds ?? 0,
        claimedStart: undefined,
        triggerReassessment: undefined,
        completedPhase: undefined,
        message: 'Workout was already completed',
      }
    }

    if (session.status !== 'in_progress') {
      throw new Error('Session is not in progress')
    }

    const now = Date.now()
    const totalDurationSeconds = activeSeconds(session, now)
    const log = await setLogPatch(ctx, session, args, true)
    const start = firstSetStart(session, log.exercises, now)

    await ctx.db.patch(args.sessionId, {
      ...log,
      ...start,
      completedAt: now,
      totalDurationSeconds,
      status: 'completed',
      pausedAt: undefined,
      pauseReason: undefined,
      ...(args.exerciseOrder && { exerciseOrder: orderToSave(session, args.exerciseOrder) }),
    })

    const slot = session.scalingSnapshot?.slotKey
    if (slot) await clearDrafts(ctx, session.userProgramId, slot)
    const advancement = await advanceFinishedWorkout(ctx, session, now)

    return {
      success: true,
      totalDurationSeconds,
      ...(start && { claimedStart: true }),
      ...advancement,
      exercises: log.exercises!,
      message: 'Workout completed!',
    }
  },
})

/** The signed-in athlete's in-progress session, or an error saying why not. */
export async function getOwnInProgressSession(
  ctx: MutationCtx,
  sessionId: Id<'gpp_workout_sessions'>
): Promise<Doc<'gpp_workout_sessions'>> {
  const session = await getOwnSession(ctx, sessionId)
  if (session.status !== 'in_progress') {
    throw new Error('Session is not in progress')
  }
  return session
}

async function getOwnSession(
  ctx: MutationCtx,
  sessionId: Id<'gpp_workout_sessions'>
): Promise<Doc<'gpp_workout_sessions'>> {
  const user = await getCurrentUser(ctx)
  if (!user) {
    throw new Error('Not authenticated')
  }
  const session = await ctx.db.get(sessionId)
  if (!session) {
    throw new Error('Session not found')
  }
  if (session.userId !== user._id) {
    throw new Error('Not authorized to change this session')
  }
  return session
}

/**
 * Pause the workout session: what X → Exit does. Saves the logged sets and
 * keeps the session in progress, so Today offers Resume.
 */
export const pauseSession = mutation({
  args: {
    ...baselineArg,
    sessionId: v.id('gpp_workout_sessions'),
    exercises: v.optional(v.array(exerciseCompletionValidator)),
    exerciseOrder: v.optional(v.array(v.number())),
  },
  handler: async (ctx, args) => {
    // Finished on another phone first: there is nothing to pause, and the sets are kept
    const own = await getOwnSession(ctx, args.sessionId)
    if (own.status === 'completed') {
      const { exercises: _, ...answer } = await keepLateSets(ctx, own, args)
      return { success: false, ...answer, pausedAt: undefined, claimedStart: undefined }
    }
    const session = await getOwnInProgressSession(ctx, args.sessionId)
    const now = Date.now()
    const alreadyPaused = session.pausedAt !== undefined
    const pausedAt = alreadyPaused ? session.pausedAt! : now
    const log = await setLogPatch(ctx, session, args)
    const start = firstSetStart(session, log.exercises, now)
    await ctx.db.patch(args.sessionId, {
      ...start,
      ...log,
      // A second pause keeps the first pausedAt (the clock stopped then). The
      // reason is always 'exit': the athlete's own Exit outranks an earlier
      // left-open pause, so no other device un-does it.
      pausedAt,
      pauseReason: 'exit',
      lastActiveAt: now,
      ...(args.exerciseOrder && { exerciseOrder: orderToSave(session, args.exerciseOrder) }),
    })
    // The pause it wrote: a workout screen whose Exit timed out and landed
    // late claims this one to end, before its session query reads it
    return { success: true, pausedAt, ...(start && { claimedStart: true }) }
  },
})

/**
 * End a pause when the athlete opens the session again. The paused time is
 * added to pausedSeconds so the timer and duration leave it out.
 */
export const resumeSession = mutation({
  args: { sessionId: v.id('gpp_workout_sessions') },
  handler: async (ctx, args) => {
    const session = await getOwnInProgressSession(ctx, args.sessionId)
    const now = Date.now()
    if (session.pausedAt === undefined) {
      await ctx.db.patch(args.sessionId, { lastActiveAt: now })
      return { success: true }
    }
    await ctx.db.patch(args.sessionId, {
      pausedSeconds: pausedSecondsAfterResume(session, now),
      pausedAt: undefined,
      pauseReason: undefined,
      lastActiveAt: now,
    })
    return { success: true }
  },
})

/**
 * Heartbeat from an open workout screen: the session is live on a device, so
 * Today (here or elsewhere) won't take it for one left without Exit. Only for
 * the athlete's own running session; a paused or finished one is left alone.
 */
export const touchSession = mutation({
  args: { sessionId: v.id('gpp_workout_sessions') },
  handler: async (ctx, args): Promise<{ touched: boolean }> => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error('Not authenticated')
    }
    const session = await ctx.db.get(args.sessionId)
    if (!session) {
      throw new Error('Session not found')
    }
    if (session.userId !== user._id) {
      throw new Error('Not authorized to change this session')
    }
    if (session.status !== 'in_progress' || session.pausedAt !== undefined) {
      return { touched: false }
    }
    await ctx.db.patch(args.sessionId, { lastActiveAt: Date.now() })
    return { touched: true }
  },
})

/**
 * Pause a session the athlete left without Exit (app closed, reloaded or
 * crashed mid-workout), as of its last save, so its clock stops. Today calls
 * it when it shows a session that is in progress and not paused, and the
 * workout screen calls it once when it opens a running session (a web reload
 * on the workout's URL), before its first heartbeat.
 *
 * Does nothing for a session that isn't in progress or is already paused,
 * so it is safe to call again. Does nothing either when the session saved or
 * had a heartbeat within `ABANDONED_AFTER_MS` (15 minutes): the athlete may
 * be resting with the phone locked, or have it open on another device; the
 * caller asks again on its next focus or foreground. pausedSeconds is left
 * alone: Resume adds the gap.
 */
export const pauseAbandonedSession = mutation({
  args: { sessionId: v.id('gpp_workout_sessions') },
  handler: async (ctx, args): Promise<{ paused: boolean }> => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error('Not authenticated')
    }
    const session = await ctx.db.get(args.sessionId)
    if (!session) {
      throw new Error('Session not found')
    }
    if (session.userId !== user._id) {
      throw new Error('Not authorized to change this session')
    }
    if (session.status !== 'in_progress') {
      return { paused: false }
    }
    const decision = abandonedPause(session, Date.now())
    if (decision === null || !('pausedAt' in decision)) {
      return { paused: false }
    }
    await ctx.db.patch(args.sessionId, { pausedAt: decision.pausedAt, pauseReason: 'left_open' })
    return { paused: true }
  },
})

/**
 * Abandon the workout session: the athlete's explicit Discard on Today.
 * The record and its sets stay; it just can't be resumed.
 */
export const abandonSession = mutation({
  args: {
    ...baselineArg,
    sessionId: v.id('gpp_workout_sessions'),
    exercises: v.optional(v.array(exerciseCompletionValidator)),
    exerciseOrder: v.optional(v.array(v.number())), // Persist exercise order on abandon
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

    const session = await ctx.db.get(args.sessionId)
    if (!session) {
      throw new Error('Session not found')
    }

    if (session.userId !== user._id) {
      throw new Error('Not authorized to abandon this session')
    }

    if (session.status !== 'in_progress') {
      throw new Error('Session is not in progress')
    }

    await ctx.db.patch(args.sessionId, {
      status: 'abandoned',
      ...(await setLogPatch(ctx, session, args)),
      ...(args.exerciseOrder && { exerciseOrder: orderToSave(session, args.exerciseOrder) }),
    })

    return { success: true, message: 'Workout session abandoned' }
  },
})
