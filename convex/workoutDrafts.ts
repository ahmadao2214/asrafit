/**
 * The workout an athlete is about to start, as the workout screen edits it:
 * the plan's rows in each place, every exercise that may join them, and the
 * saved draft of what the athlete changed (`Draft`, lib/workoutDraft.ts).
 *
 * The phone and the server work out the same rows from the same draft. The
 * server still checks every draft it is sent, and Start refuses one whose rows
 * aren't the ones the athlete saw.
 */
import { ConvexError, v } from 'convex/values'
import { mutation, query, type QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { athleteDayArgs } from './athleteClock'
import { getContinuityUser, requireCurrentUser } from './authHelpers'
import { workoutSlotArgs, workoutSlotValidator } from './blockCompletion'
import { dosedRows, loadMaxes } from './doses'
import { draftIn, putDraft } from './draftStore'
import { workoutDraftValidator } from './draftValidators'
import { unloadedAtHome } from './equipmentCatalog'
import { equipmentSetupValidator } from './equipmentValidators'
import type { HomeWeights } from './homeWeights'
import type { DoseProfile } from './intensityScaling'
import { loadProgramCompletion } from './programCompletion'
import { ABOVE_LEVEL_MESSAGE, isAboveLevel, type SkillLevel } from './programShape'
import { requireSlot, startDoseProfile } from './startPlan'
import { suggestLoads, type LoadFields } from './suggestedLoads'
import { equipmentNeeds, workoutEquipment } from './workoutEquipment'
import { choiceDose, choicesFor, placedRowOf, planRowId } from './workoutRows'
import {
  brokenRule,
  isPlan,
  mainRows,
  minutesShown,
  onNewPlan,
  placeKey,
  rowsOf,
  type Draft,
  type DraftRow,
  type PlacePlan,
  type Workout,
} from '../lib/workoutDraft'
import { isWarmupExercise, normalizeExerciseOrder } from '../lib/executionOrder'
import type { EquipmentSetup } from '../lib/trainingEquipment'

type Exercise = Doc<'exercises'>
type Template = Doc<'program_templates'>
type Profile = DoseProfile & { templateWeek?: number }

/** What Start says when its rows aren't the ones the athlete saw. The screen shows the new ones. */
export const WORKOUT_CHANGED_MESSAGE = 'This workout changed. Check it and start again.'

// ── The plan in a place ────────────────────────────────────────────────────

/** Everything the rows of one workout come from. */
export interface WorkoutSource {
  user: Doc<'users'>
  template: Template
  profile: Profile
  skillLevel: SkillLevel
  library: readonly Exercise[]
  /** By id and by slug. */
  exercises: ReadonlyMap<string, Exercise>
  maxes: Readonly<Record<string, number>>
  /** Where the athlete trains when they pick no place for this workout. */
  usualPlace: EquipmentSetup | undefined
  /** The weights they own at home, for the suggestions. */
  homeWeights: HomeWeights | undefined
}

export const loadLibrary = (ctx: QueryCtx) => ctx.db.query('exercises').collect()

export function sourceOf(
  from: Pick<WorkoutSource, 'user' | 'template' | 'profile' | 'library'> & {
    program: Pick<Doc<'user_programs'>, 'skillLevel' | 'equipmentSetup' | 'homeWeights'>
    maxes?: WorkoutSource['maxes']
  }
): WorkoutSource {
  const { user, template, profile, library, program, maxes = {} } = from
  const exercises = new Map(
    library.flatMap((exercise) => [
      [exercise._id as string, exercise] as const,
      [exercise.slug, exercise] as const,
    ])
  )
  return {
    user,
    template,
    profile,
    library,
    exercises,
    maxes,
    skillLevel: program.skillLevel,
    usualPlace: program.equipmentSetup,
    homeWeights: program.homeWeights,
  }
}

type DosedRow = ReturnType<typeof dosedRows>[number]

/** The plan's rows as dosed for one place, and as they are without looking at equipment. */
interface Placed {
  setup: EquipmentSetup
  rows: DosedRow[]
  own: DosedRow[]
  ids: string[]
}

function placeRows(source: WorkoutSource, place: EquipmentSetup | undefined): Placed {
  const { user, template, exercises, profile, maxes } = source
  const equipment = workoutEquipment(user, place)
  const rows = dosedRows(template, exercises, profile, maxes, equipment)
  const own = dosedRows(template, exercises, profile, maxes).map((row) =>
    row.exercise && unloadedAtHome(row.exercise.slug, equipment.setup)
      ? { ...row, isBodyweight: true }
      : row
  )
  const ids = template.exercises.map((row) => {
    const exercise = exercises.get(row.exerciseId)
    // `dosedRows` refuses a plan with an exercise that is gone
    return planRowId(exercise!.slug, row)
  })
  return { setup: equipment.setup, rows, own, ids }
}

const planIn = (source: WorkoutSource, placed: Placed): PlacePlan => ({
  rows: placed.rows.map((row, i) => ({
    ...placedRowOf(
      row,
      placed.own[i],
      source.exercises.get(source.template.exercises[i].exerciseId)!.slug
    ),
  })),
  choices: choicesFor(
    source.library,
    { ...source.profile, skillLevel: source.skillLevel },
    placed.setup
  ),
})

/** The workout `rowsOf` works on, with the places asked for. */
export function workoutIn(
  source: WorkoutSource,
  places: readonly (EquipmentSetup | undefined)[]
): Workout {
  const { ageGroup, yearsOfExperience, phase, templateWeek } = source.profile
  return {
    athlete: { ageGroup, yearsOfExperience, phase, week: templateWeek } as Workout['athlete'],
    places: Object.fromEntries(
      places.map((place) => {
        const placed = placeRows(source, place)
        return [placeKey(placed.setup), planIn(source, placed)]
      })
    ),
  }
}

/** Short, and different for different text. Not a secret (cyrb53). */
function hashOf(text: string): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

/**
 * Names the plan a draft was made on: its rows as dosed, the week and the
 * level. The same in every place, and it leaves weights out, so a new max
 * doesn't count as a new plan.
 */
export function planKeyOf(source: WorkoutSource): string {
  const { template, exercises, profile, skillLevel } = source
  const rows = dosedRows(template, exercises, profile).map((row) => [
    row.exercise?.slug,
    row.section,
    row.scaledSets,
    row.scaledReps,
    row.scaledRestSeconds,
  ])
  return hashOf(JSON.stringify([rows, profile.templateWeek ?? null, skillLevel]))
}

/** A saved draft as it counts now: on the plan it was made on, or carried over to a new one. */
export function draftNow(
  workout: Workout,
  saved: Pick<Doc<'workout_drafts'>, 'draft' | 'planKey'>,
  planKey: string
): Draft {
  const { draft } = saved
  const isSamePlan = saved.planKey === planKey && !brokenRule(workout, draft)
  return isSamePlan ? draft : onNewPlan(workout, draft)
}

// ── Start ──────────────────────────────────────────────────────────────────

/** A row as the athlete saw it when they pressed Start, in the order shown. */
export const shownRowValidator = v.object({
  slug: v.string(),
  sets: v.number(),
  restSeconds: v.number(),
})

export const editedArg = {
  /** The workout as the athlete changed it. Without it, Start gives the plain plan. */
  edited: v.optional(
    v.object({
      draft: workoutDraftValidator,
      planKey: v.string(),
      /** Every row still in the workout, the warm-up included. */
      shown: v.array(shownRowValidator),
      /** The version it was made from, 0 for none (see `isOutdated`). */
      baseVersion: v.number(),
      device: v.string(),
    })
  ),
}

/** Whether another device saved since the version a change was made from. */
const isOutdated = (
  stored: Pick<Doc<'workout_drafts'>, 'version' | 'savedBy'> | null,
  change: { baseVersion: number; device: string }
) => !!stored && stored.version !== change.baseVersion && stored.savedBy !== change.device

/** Refuses a start with changes older than the saved ones. */
export function requireNewest(
  stored: Parameters<typeof isOutdated>[0],
  edited: Parameters<typeof isOutdated>[1]
) {
  if (isOutdated(stored, edited)) throw new ConvexError(WORKOUT_CHANGED_MESSAGE)
}

/** A row of a workout about to start. */
export type StartRow = DosedRow & { dropped?: true }

/**
 * The rows a start with this draft saves. The plan's rows keep their places,
 * also the ones left out (`dropped`, with the plan's sets), and the ones that
 * joined go at the end. `order` says how the athlete sees them.
 */
export function editedRows(source: WorkoutSource, workout: Workout, draft: Draft) {
  const placed = placeRows(source, draft.place)
  const { exercises, profile, maxes } = source
  const rows = rowsOf(workout, draft)
  const byId = new Map(rows.map((row) => [row.id, row]))

  const withExercise = (row: DraftRow, exercise: Exercise, at: DosedRow | undefined): StartRow => ({
    exerciseId: exercise._id,
    exercise,
    section: at?.section ?? 'main',
    notes: at?.notes,
    orderIndex: at?.orderIndex ?? 0,
    sets: row.sets,
    reps: row.reps,
    restSeconds: row.restSeconds,
    ...choiceDose(exercise, profile, maxes[exercise._id]),
    substitutedExerciseSlug: undefined,
    ...(unloadedAtHome(exercise.slug, placed.setup) && { isBodyweight: true }),
  })

  const planned = placed.ids.map((id, i): StartRow => {
    const row = byId.get(id)!
    const here = placed.rows[i]
    const own = placed.own[i]
    const done =
      row.slug === here.exercise?.slug
        ? here
        : row.slug === own.exercise?.slug
          ? own
          : withExercise(row, exercises.get(row.slug)!, here)
    if (row.sets === 0) return { ...done, scaledSets: here.scaledSets, dropped: true }
    return { ...done, scaledSets: row.sets, scaledRestSeconds: row.restSeconds }
  })
  const joined = rows.filter((row) => row.from !== 'plan')
  const added = joined.map((row, i): StartRow => ({
    ...withExercise(row, exercises.get(row.slug)!, undefined),
    orderIndex: planned.length + i,
    scaledSets: row.sets,
    scaledRestSeconds: row.restSeconds,
  }))

  const at = new Map([...placed.ids, ...joined.map((row) => row.id)].map((id, i) => [id, i]))
  const result = [...planned, ...added]
  return {
    rows: result,
    /** The draft's name for each row. */
    ids: [...at.keys()],
    sourceIds: result.map((row, i) => source.template.exercises[i]?.exerciseId ?? row.exerciseId),
    order: mainRows(rows)
      .filter((row) => row.sets > 0)
      .map((row) => at.get(row.id)!),
    setup: placed.setup,
  }
}

type Edited = {
  draft: Draft
  planKey: string
  shown: readonly { slug: string; sets: number; restSeconds: number }[]
}

type Shown = Edited['shown']
const isAsShown = (rows: Shown, shown: Shown) =>
  rows.length === shown.length &&
  rows.every(
    ({ slug, sets, restSeconds }, i) =>
      slug === shown[i].slug && sets === shown[i].sets && restSeconds === shown[i].restSeconds
  )

/** Whether a workout that already runs is the one this phone wanted to start. */
export async function isStartedAs(
  ctx: QueryCtx,
  { rows = [], exerciseOrder }: Pick<Doc<'gpp_workout_sessions'>, 'rows' | 'exerciseOrder'>,
  shown: Shown
) {
  const order = [
    ...rows.flatMap((row, i) => (isWarmupExercise(row) ? [i] : [])),
    ...normalizeExerciseOrder(exerciseOrder, rows),
  ]
  const inWorkout = await Promise.all(
    order
      .filter((i) => !rows[i].dropped)
      .map(async (i) => {
        const { exerciseId, sets, restSeconds } = rows[i]
        return { slug: (await ctx.db.get(exerciseId))?.slug ?? '', sets, restSeconds }
      })
  )
  return isAsShown(inWorkout, shown)
}

/** The rows of a start with a draft, or a refusal when they aren't the ones the athlete saw. */
export function requireEditedRows(source: WorkoutSource, edited: Edited) {
  const workout = workoutIn(source, [edited.draft.place])
  const isAllowed = edited.planKey === planKeyOf(source) && !brokenRule(workout, edited.draft)
  if (!isAllowed) throw new ConvexError(WORKOUT_CHANGED_MESSAGE)
  const inWorkout = rowsOf(workout, edited.draft).filter((row) => row.sets > 0)
  if (!isAsShown(inWorkout, edited.shown)) throw new ConvexError(WORKOUT_CHANGED_MESSAGE)
  return editedRows(source, workout, edited.draft)
}

/**
 * A workout with the athlete's saved changes, for the screens that show it
 * before it is opened: the rows a start would save, their order, and the
 * minutes the workout screen's clock shows. Null without a draft.
 */
export function draftedWorkout(source: WorkoutSource, saved: Doc<'workout_drafts'> | null) {
  if (!saved) return null
  const isUsualPlace =
    placeKey(workoutEquipment(source.user, saved.draft.place).setup) ===
    placeKey(workoutEquipment(source.user, source.usualPlace).setup)
  if (isPlan(saved.draft) && isUsualPlace) return null
  const workout = workoutIn(source, [saved.draft.place])
  const draft = draftNow(workout, saved, planKeyOf(source))
  return {
    ...editedRows(source, workout, draft),
    minutes: minutesShown(workout, draft),
    draft,
    /** Every main row in the order shown, the ones left out too, for a new order. */
    mainIds: mainRows(rowsOf(workout, draft)).map((row) => row.id),
  }
}

// ── What the workout screen reads and saves ────────────────────────────────

/** What the screen shows beside a row that no rule needs: the weight, and what it takes. */
type Detail = LoadFields & {
  exerciseId: Id<'exercises'>
  equipmentNeeds: string[]
  isBodyweight: boolean
}

async function detailsIn(
  ctx: QueryCtx,
  source: WorkoutSource,
  place: EquipmentSetup,
  plan: PlacePlan
) {
  const { exercises, profile, maxes, user } = source
  const placed = placeRows(source, place)
  const choices = plan.choices.map((choice) => {
    const exercise = exercises.get(choice.slug)!
    return {
      exerciseId: exercise._id,
      exercise,
      section: 'main' as const,
      ...choiceDose(exercise, profile, maxes[exercise._id]),
      ...(unloadedAtHome(exercise.slug, placed.setup) && { isBodyweight: true }),
    }
  })
  // One call: each looks back through the athlete's finished workouts
  const all = await suggestLoads(
    ctx,
    user._id,
    [...placed.rows, ...placed.own, ...choices],
    profile,
    maxes,
    placed.setup,
    source.homeWeights
  )
  const details = all.map(({ exerciseId, exercise, isBodyweight, ...row }): Detail => ({
    exerciseId,
    equipmentNeeds: equipmentNeeds(exercise),
    isBodyweight,
    targetWeight: row.targetWeight,
    loadSource: row.loadSource,
    estimatedFrom: row.estimatedFrom,
    ownedFit: row.ownedFit,
    eachHand: row.eachHand,
    maxNeeded: row.maxNeeded,
  }))
  const n = placed.rows.length
  return { rows: details.slice(0, n), own: details.slice(n, 2 * n), choices: details.slice(2 * n) }
}

/**
 * A workout not started yet, for the workout screen. `place` is where the
 * athlete is looking; without one it is where their draft is, or their usual
 * one. The saved draft comes with the plan of its own place, so the phone can
 * always work out its rows. Null when the slot doesn't hold this workout (any
 * more) or it can't be started.
 */
export const forWorkout = query({
  args: {
    templateId: v.id('program_templates'),
    ...workoutSlotArgs,
    ...athleteDayArgs,
    place: v.optional(equipmentSetupValidator),
  },
  handler: async (ctx, args) => {
    const user = await getContinuityUser(ctx)
    if (!user) return null
    const [template, program] = await Promise.all([
      ctx.db.get(args.templateId),
      ctx.db
        .query('user_programs')
        .withIndex('by_user', (q) => q.eq('userId', user._id))
        .first(),
    ])
    if (!template || !program || isAboveLevel(program, template)) return null
    const completion = await loadProgramCompletion(ctx, program)
    const opened = args.slot && completion.slotHolding(args.slot, template._id)
    if (args.slot && !opened) return null
    const { plan, profile } = await startDoseProfile(ctx, user._id, program, template, args, {
      completion,
      slot: opened,
    })
    // The copy on screen, before Start moves it to today
    const slot = opened ?? plan.from
    const [library, maxes, stored] = await Promise.all([
      loadLibrary(ctx),
      loadMaxes(ctx, user._id),
      slot && !plan.redo ? draftIn(ctx, program, slot, template) : null,
    ])
    const source = sourceOf({ user, template, profile, library, program, maxes })
    const planKey = planKeyOf(source)
    const place = workoutEquipment(
      user,
      args.place ?? stored?.draft.place ?? program.equipmentSetup
    ).setup
    const places = new Map(
      [place, ...(stored ? [stored.draft.place] : [])].map((p) => [placeKey(p), p])
    )
    const workout = workoutIn(source, [...places.values()])

    return {
      slot: completion.slotForClient(slot),
      /** It is done already. A repeat opens on the plan each time, so its changes aren't saved. */
      isRepeat: plan.redo,
      planKey,
      athlete: workout.athlete,
      place,
      places: await Promise.all(
        [...places].map(async ([key, setup]) => ({
          place: setup,
          plan: workout.places[key],
          details: await detailsIn(ctx, source, setup, workout.places[key]),
        }))
      ),
      saved: stored && {
        draft: draftNow(workout, stored, planKey),
        version: stored.version,
        savedBy: stored.savedBy,
        /** The plan changed since: the draft above is the athlete's, carried over to it. */
        planChanged: stored.planKey !== planKey && !isPlan(stored.draft),
      },
    }
  },
})

/**
 * Saves a draft. `baseVersion` is the version it was made from, 0 for none.
 * Another device that saved since wins: this save changes nothing, and the
 * screen gets the newer draft from `forWorkout`. `gone`: the draft it was made
 * from is no longer there, so its workout was finished or its block ended.
 */
export const save = mutation({
  args: {
    templateId: v.id('program_templates'),
    slot: workoutSlotValidator,
    ...athleteDayArgs,
    draft: workoutDraftValidator,
    planKey: v.string(),
    baseVersion: v.number(),
    device: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx)
    const program = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()
    const template = await ctx.db.get(args.templateId)
    if (!program || !template) throw new Error('Workout not found')
    if (isAboveLevel(program, template)) throw new ConvexError(ABOVE_LEVEL_MESSAGE)
    const completion = await loadProgramCompletion(ctx, program)
    const slot = requireSlot(program, completion, args.slot, template._id)

    const stored = await draftIn(ctx, program, slot, template)
    const version = stored?.version ?? 0
    // Gone at a check-in since this one was made. Or finished: a repeat opens on the plan, not on
    // changes that were still waiting for a connection
    if (completion.isSlotDone(slot) || (!stored && args.baseVersion > 0)) {
      return { saved: false as const, why: 'gone' as const, version }
    }
    if (isOutdated(stored, args)) {
      return { saved: false as const, why: 'newer draft' as const, version }
    }
    const { profile } = await startDoseProfile(ctx, user._id, program, template, args, {
      completion,
      slot,
    })
    const library = await loadLibrary(ctx)
    const source = sourceOf({ user, template, profile, library, program })
    if (args.planKey !== planKeyOf(source)) {
      return { saved: false as const, why: 'new plan' as const, version }
    }
    // The app never makes one that breaks a rule
    const broken = brokenRule(workoutIn(source, [args.draft.place]), args.draft)
    if (broken) throw new ConvexError(`This change isn't possible: ${broken}`)
    return {
      saved: true as const,
      version: await putDraft(ctx, program, slot, template, {
        draft: args.draft,
        planKey: args.planKey,
        savedBy: args.device,
      }),
    }
  },
})
