/**
 * Changing a workout after it started. `forSession` gives the phone the started
 * rows as the workout screen edits them (lib/sessionEdit.ts), `save` writes a
 * change. Rows are only added at the end or marked `dropped`, and the log is
 * changed with them, position by position, so no logged set is ever lost.
 */
import { ConvexError, v } from 'convex/values'
import { mutation, query, type QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { getContinuityUser } from './authHelpers'
import { loadMaxes, unloadedHere, type DosedRow } from './doses'
import { handValidator } from './draftValidators'
import { ExerciseUnavailable } from './exerciseSelection'
import {
  buildEmptySetCompletions,
  getOwnInProgressSession,
  skippedWarmup,
} from './gppWorkoutSessions'
import { rememberKept } from './homeWeights'
import { normalizeAgeGroup } from './intensityScaling'
import {
  matchesPlan,
  prescriptionOf,
  rowsToSave,
  shownRows,
  type RowOrigin,
  type SessionRow,
} from './sessionRows'
import { rackAt, suggestLoads } from './suggestedLoads'
import {
  cantLoad,
  choiceRows,
  detailIn,
  libraryRack,
  loadLibrary,
  placeRows,
  plannedNumbers,
  sourceOf,
} from './workoutDrafts'
import { workoutEquipment } from './workoutEquipment'
import { choiceDose, choicesFor, movementOf } from './workoutRows'
import {
  alignCompletionsToTemplate,
  isWarmupExercise,
  normalizeExerciseOrder,
} from '../lib/executionOrder'
import {
  isSkippedAtStart,
  losesLog,
  rowChanges,
  rowId,
  startedDraft,
  touchedSets,
  type RowChange,
  type StartedRow,
} from '../lib/sessionEdit'
import { brokenRule, placeKey, roomLeft, type Choice, type Workout } from '../lib/workoutDraft'

type Session = Doc<'gpp_workout_sessions'>
type Record_ = Session['exercises'][number]

/** More rows than this isn't a workout someone edited. */
const MOST_ROWS = 100

/** Whether a started workout can be changed: older ones have no rows of their own. */
const canChangeRows = (session: Pick<Session, 'rows' | 'scalingSnapshot' | 'status'>) =>
  session.status === 'in_progress' && !!session.rows && !!session.scalingSnapshot

/** The sets a row has to keep. One skipped at Start for its equipment has none until one is done. */
const loggedIn = (rows: readonly SessionRow[], records: readonly (Record_ | undefined)[]) =>
  Object.fromEntries(
    rows.flatMap((row, i) => {
      const sets = row.dropped || isSkippedAtStart(row, records[i]) ? 0 : touchedSets(records[i])
      return sets > 0 ? [[rowId(i), sets] as const] : []
    })
  )

/** The plan's rows as Start would give them now. Null when it would refuse. */
function planNow(...from: Parameters<typeof placeRows>) {
  try {
    return placeRows(...from)
  } catch (error) {
    if (error instanceof ExerciseUnavailable) return null
    throw error
  }
}

/** A started workout as the workout screen edits it, on the athlete it was started for. */
async function startedWorkout(ctx: QueryCtx, user: Doc<'users'>, session: Session) {
  const { rows, scalingSnapshot: snapshot } = session
  if (!rows || !snapshot) return null
  const [library, maxes, program] = await Promise.all([
    loadLibrary(ctx),
    loadMaxes(ctx, user._id),
    ctx.db.get(session.userProgramId),
  ])
  if (!program) return null
  const exercises = new Map(
    library.flatMap((one) => [[one._id as string, one] as const, [one.slug, one] as const])
  )
  // Its records and movements need every exercise
  if (rows.some((row) => !exercises.has(row.exerciseId) || !exercises.has(row.sourceId)))
    return null

  const profile = {
    ...snapshot,
    ageGroup: normalizeAgeGroup(snapshot.ageGroup),
    skillLevel: program.skillLevel,
  }
  const place = workoutEquipment(user, session.equipmentSetup).setup
  const template = await ctx.db.get(session.templateId)
  const loaded = await libraryRack(ctx, { user, program, library, maxes })
  // As if they never went back to an exercise, so what the app put there can come back
  const rack = loaded && { ...loaded, homeWeights: { ...loaded.homeWeights, keep: undefined } }
  const planned =
    template && matchesPlan({ rows: rows.filter((row) => !row.joined) }, template.exercises)
      ? planNow(sourceOf({ user, template, profile, library, program, maxes, rack }), place)
      : null
  /**
   * What the plan has in this row's place, as Start would give it, where that
   * isn't in it now: what stood there before the athlete's own weights changed
   * it, then the plan's own. In a row that is back to one of those, what the app
   * put there. Never the template's exercise itself: that one can be above the
   * athlete's level. None when the plan changed since.
   */
  const plansOwn = (row: SessionRow, i: number): DosedRow | undefined =>
    row.joined || isWarmupExercise(row)
      ? undefined
      : [planned?.rows[i], planned?.was[i], planned?.own[i]].find(
          (one) => one && one.exerciseId !== row.exerciseId
        )
  const own = rows.map(plansOwn)
  const started = rows.flatMap((row, i): StartedRow[] => {
    if (isWarmupExercise(row)) return []
    const exercise = exercises.get(row.exerciseId)!
    const now = movementOf(
      exercise,
      {
        scaledSets: row.plannedSets ?? row.sets,
        scaledReps: row.reps,
        scaledRestSeconds: row.plannedRestSeconds ?? row.restSeconds,
        percentOf1RM: row.percentOf1RM,
      },
      row
    )
    const plans = own[i]
    return [
      {
        planned: {
          ...now,
          id: rowId(i),
          own: plans?.exercise ? movementOf(plans.exercise, plans, row) : now,
        },
        sets: row.sets,
        restSeconds: row.restSeconds,
        joined: !!row.joined,
        dropped: !!row.dropped,
      },
    ]
  })

  const choices = choicesFor(
    library,
    profile,
    place,
    cantLoad({ library, exercises, profile, maxes, rack }, place)
  )
  const usable = new Set(choices.filter((one) => one.needs.length === 0).map((one) => one.slug))
  // An exercise that joined stays possible, whatever the athlete's level or gear says by now
  const kept = started
    .filter((row) => row.joined && !row.dropped && !usable.has(row.planned.slug))
    .map(({ planned: { id: _id, own: _own, ...row } }): Choice => ({
      ...row,
      needs: [],
      recommended: false,
    }))
  const keptSlugs = new Set(kept.map((one) => one.slug))
  const records = alignCompletionsToTemplate(rows, session.exercises)
  const workout: Workout = {
    athlete: {
      ageGroup: profile.ageGroup,
      yearsOfExperience: profile.yearsOfExperience,
      phase: profile.phase,
      week: snapshot.templateWeek,
    } as Workout['athlete'],
    places: {
      [placeKey(place)]: {
        rows: started.filter((row) => !row.joined).map((row) => row.planned),
        choices: [...choices.filter((one) => !keptSlugs.has(one.slug)), ...kept],
      },
    },
    logged: loggedIn(rows, records),
  }
  const order = normalizeExerciseOrder(session.exerciseOrder, rows)
  return {
    rows,
    records,
    exercises,
    profile,
    maxes,
    place,
    program,
    rack,
    planned,
    own,
    workout,
    draft: startedDraft(started, place, order),
  }
}
type Started = NonNullable<Awaited<ReturnType<typeof startedWorkout>>>

/** The started workout for the phone to change. Null when it can't be: it is over, or from an older app. */
export const forSession = query({
  args: { sessionId: v.id('gpp_workout_sessions') },
  handler: async (ctx, { sessionId }) => {
    const user = await getContinuityUser(ctx)
    const session = user && (await ctx.db.get(sessionId))
    if (!session || session.userId !== user._id || !canChangeRows(session)) return null
    const started = await startedWorkout(ctx, user, session)
    if (!started) return null
    const { workout, draft, place, rows, own: plansOwn, exercises, profile, maxes, rack } = started
    const { homeWeights } = started.program
    const plan = workout.places[placeKey(place)]

    const planned = plan.rows.map((row) => ({ ...rows[Number(row.id)] }))
    // The weights of an exercise that can come back. The others have none to show here
    const own = plan.rows.map((row) => {
      const position = Number(row.id)
      const { sourceId: _source, ...now } = rows[position]
      const exercise = exercises.get(now.exerciseId)!
      return (
        plansOwn[position] ?? {
          ...now,
          exercise,
          scaledSets: now.sets,
          scaledReps: now.reps,
          scaledRestSeconds: now.restSeconds,
        }
      )
    })
    // One call: each looks back through the athlete's finished workouts
    const others = await suggestLoads(
      ctx,
      user._id,
      [...own, ...choiceRows(plan.choices, { exercises, profile, maxes }, place)],
      profile,
      maxes,
      { setup: place, rack }
    )
    const detail = detailIn(place)
    return {
      rowsVersion: session.rowsVersion ?? 0,
      workout,
      draft,
      homeWeights: homeWeights ?? null,
      details: {
        // The weights this workout already shows
        rows: planned.map((row) => detail({ ...row, exercise: exercises.get(row.exerciseId) })),
        own: others.slice(0, own.length).map(detail),
        choices: others.slice(own.length).map(detail),
      },
    }
  },
})

/** The log of a row that starts over. */
const openRecord = (exerciseId: Id<'exercises'>, sets: number): Record_ => ({
  exerciseId,
  completed: false,
  skipped: false,
  sets: buildEmptySetCompletions(sets),
})

/** A log with the row's new number of sets. What is logged always fits: `losesLog`. */
function resized(record: Record_, sets: number): Record_ {
  const kept = record.sets.slice(0, Math.max(sets, touchedSets(record)))
  const all = [...kept, ...buildEmptySetCompletions(sets).slice(kept.length)]
  return { ...record, sets: all, completed: all.every((set) => set.completed || set.skipped) }
}

/** The rows that hold another exercise now, with their dose and weight. */
async function newRows(
  ctx: QueryCtx,
  user: Doc<'users'>,
  started: Started,
  changes: readonly RowChange[]
) {
  const { rows, own, exercises, profile, maxes, place, rack } = started
  const drafted = changes.flatMap((change) => {
    if (change.is !== 'new') return []
    const { position, row } = change
    const old = rows[position] as SessionRow | undefined
    const exercise = exercises.get(row.slug)!
    // Back in the workout as it was: its own dose and weight
    if (old?.exerciseId === exercise._id) return []
    const plans = own[position]
    const isPlans = plans?.exerciseId === exercise._id
    const origin: RowOrigin = {
      ...plannedNumbers(row),
      ...((!old || old.joined) && { joined: true as const }),
    }
    return [
      {
        ...unloadedHere({ exercise, ...choiceDose(exercise, profile, maxes[exercise._id]) }, place),
        // What the plan had here comes back with the plan's dose, not a general one
        ...(isPlans && plans),
        position,
        sourceId: old?.sourceId ?? exercise._id,
        exerciseId: exercise._id,
        exercise,
        section: old?.section ?? ('main' as const),
        notes: old?.notes,
        orderIndex: old?.orderIndex ?? position,
        sets: row.sets,
        reps: row.reps,
        restSeconds: row.restSeconds,
        scaledSets: row.sets,
        scaledRestSeconds: row.restSeconds,
        ...origin,
      },
    ]
  })
  const loaded = await suggestLoads(ctx, user._id, drafted, profile, maxes, {
    setup: place,
    rack,
  })
  const sourceIds = drafted.map((row) => row.sourceId)
  const saved = rowsToSave(loaded, sourceIds, new Set())
  return new Map(
    loaded.map((row, i) => [
      row.position,
      { row: saved[i], prescription: prescriptionOf(row, sourceIds[i], maxes) },
    ])
  )
}

/** The exercises they went back to after the app changed them, and those they left for the app's again. */
function wentBack({ planned, rack, place }: Started, changes: readonly RowChange[]) {
  const add: string[] = []
  const remove: string[] = []
  if (!planned || !rackAt({ setup: place, rack })) return { add, remove }
  for (const change of changes) {
    if (change.is !== 'new' || change.position >= planned.rows.length) continue
    const [apps, ...before] = [planned.rows, planned.was, planned.own].map(
      (rows) => rows[change.position]?.exercise?.slug
    )
    const replaced = before.filter((slug) => slug !== undefined && slug !== apps) as string[]
    if (change.row.slug === apps) remove.push(...replaced)
    else if (replaced.includes(change.row.slug)) add.push(change.row.slug)
  }
  return { add, remove }
}

/** A row with other sets or rest, or back in the workout. */
function withNumbers(row: SessionRow, change: Extract<RowChange, { is: 'new' | 'resized' }>) {
  const {
    dropped: _dropped,
    equipmentSkipped: _skipped,
    plannedSets: _sets,
    plannedRestSeconds: _rest,
    ...kept
  } = row
  const { sets, restSeconds } = change.row
  return { ...kept, sets, restSeconds, ...plannedNumbers(change.row) }
}

/** A row out of the workout keeps the plan's numbers, for when it comes back. */
function withoutNumbers(row: SessionRow): SessionRow {
  const { plannedSets, plannedRestSeconds, equipmentSkipped: _skipped, ...kept } = row
  return {
    ...kept,
    sets: plannedSets ?? row.sets,
    restSeconds: plannedRestSeconds ?? row.restSeconds,
    dropped: true,
  }
}

/**
 * Saves a change to a started workout. `hand` is the whole of what was changed
 * by hand (`Draft.hand`), made on `rowsVersion`. `saved: false`: the rows
 * changed on another phone since, or a set was logged that this would lose. It
 * changes nothing then, and `forSession` has the workout as it is now.
 */
export const save = mutation({
  args: {
    sessionId: v.id('gpp_workout_sessions'),
    rowsVersion: v.number(),
    hand: handValidator,
  },
  handler: async (ctx, { sessionId, rowsVersion, hand }) => {
    const session = await getOwnInProgressSession(ctx, sessionId)
    const user = (await ctx.db.get(session.userId))!
    const started = canChangeRows(session) ? await startedWorkout(ctx, user, session) : null
    if (!started) throw new ConvexError('This workout can’t be changed.')
    if (rowsVersion !== (session.rowsVersion ?? 0)) return { saved: false }

    const { workout, draft, rows, records } = started
    const next = { ...draft, hand: { ...hand, never: [] } }
    // The app never makes one that breaks a rule. What was already so may stay
    const room = roomLeft(workout, next)
    const isFuller = room < 0 && room < roomLeft(workout, draft)
    const broken = isFuller ? 'day is full' : brokenRule(workout, next)
    if (broken && (isFuller || broken !== brokenRule(workout, draft))) {
      throw new ConvexError(`This change isn't possible: ${broken}`)
    }
    if (losesLog(workout, draft, next)) return { saved: false }
    const { changes, order } = rowChanges(workout, draft, next, rows.length)
    if (changes.length === 0) return { saved: true }
    if (rows.length + changes.length > MOST_ROWS) {
      throw new ConvexError('This workout has too many changes.')
    }

    const fresh = await newRows(ctx, user, started, changes)
    const snapshot = session.scalingSnapshot!
    const newRow = [...rows]
    const log = rows.map(
      (row, i): Record_ =>
        records[i] ??
        (row.dropped || isWarmupExercise(row)
          ? skippedWarmup(row.exerciseId, row.sets)
          : openRecord(row.exerciseId, row.sets))
    )
    const protectedSets = records.map((record) => {
      const at = record ? session.exercises.indexOf(record) : -1
      return session.setLogProtectedSets?.[at] ?? []
    })
    const prescriptions = [...(snapshot.prescriptions ?? [])]
    // One entry for each row that isn't a warm-up, in the same order
    const entryOf = (position: number) =>
      newRow.slice(0, position).filter((row) => !isWarmupExercise(row)).length

    // In order of position, so the rows that join are added one after another
    for (const change of [...changes].sort((a, b) => a.position - b.position)) {
      const { position } = change
      const old = rows[position] as SessionRow | undefined
      if (change.is === 'dropped') {
        newRow[position] = withoutNumbers(old!)
        log[position] = skippedWarmup(old!.exerciseId, newRow[position].sets)
        protectedSets[position] = []
        continue
      }
      const made = fresh.get(position)
      newRow[position] = made?.row ?? withNumbers(old!, change)
      const { exerciseId, sets } = newRow[position]
      const startsOver = change.is === 'new' || isSkippedAtStart(old, records[position])
      log[position] = startsOver ? openRecord(exerciseId, sets) : resized(log[position], sets)
      protectedSets[position] = startsOver
        ? []
        : protectedSets[position].filter((set) => set < log[position].sets.length)
      if (made) prescriptions[entryOf(position)] = made.prescription
      else if (prescriptions[entryOf(position)]?.equipmentSkipped) {
        const { equipmentSkipped: _skipped, ...entry } = prescriptions[entryOf(position)]
        prescriptions[entryOf(position)] = entry
      }
    }

    await rememberKept(ctx, started.program, wentBack(started, changes))
    await ctx.db.patch(sessionId, {
      rows: newRow,
      rowsVersion: rowsVersion + 1,
      exercises: log,
      exerciseOrder: order,
      setLogProtectedSets: protectedSets.some((sets) => sets.length > 0)
        ? protectedSets
        : undefined,
      scalingSnapshot: { ...snapshot, prescriptions },
      lastActiveAt: Date.now(),
    })
    return { saved: true }
  },
})
