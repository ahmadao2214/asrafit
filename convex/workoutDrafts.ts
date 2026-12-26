/**
 * The workout an athlete is about to start, as the workout screen edits it:
 * the plan's rows in each place, every exercise that may join them, and the
 * saved draft of what the athlete changed (`Draft`, lib/workoutDraft.ts).
 *
 * The phone and the server work out the same rows from the same draft. The
 * server still checks every draft it is sent, and Start refuses one whose rows
 * aren't the ones the athlete saw.
 */
import { ConvexError, v, type ObjectType } from 'convex/values'
import { mutation, query, type QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { athleteDayArgs } from './athleteClock'
import { getContinuityUser, requireCurrentUser } from './authHelpers'
import { workoutSlotArgs, workoutSlotValidator } from './blockCompletion'
import { dosedRows, fittedRows, loadMaxes, unloadedHere, type DosedRow } from './doses'
import { draftIn, putDraft } from './draftStore'
import { workoutDraftValidator } from './draftValidators'
import { equipmentSetupValidator } from './equipmentValidators'
import { weightKindsFor, type WeightKind } from './equipmentCatalog'
import type { DoseProfile, ParameterRange } from './intensityScaling'
import { loadProgramCompletion } from './programCompletion'
import { ABOVE_LEVEL_MESSAGE, isAboveLevel, type SkillLevel } from './programShape'
import type { RowOrigin } from './sessionRows'
import { requireSlot, startDoseProfile } from './startPlan'
import {
  loadRack,
  rackAt,
  suggestLoads,
  withLoads,
  type LoadFields,
  type LoadPlace,
  type Rack,
} from './suggestedLoads'
import { equipmentNeeds, workoutEquipment } from './workoutEquipment'
import { choiceDose, choicesFor, placedRowOf, planRowId } from './workoutRows'
import {
  isWarmupExercise,
  mainTemplateIndices,
  normalizeExerciseOrder,
} from '../lib/executionOrder'
import {
  brokenRule,
  isPlan,
  isSame,
  mainRows,
  minutesShown,
  onNewPlan,
  placeKey,
  planDraft,
  rowsOf,
  shownRows,
  type Draft,
  type DraftRow,
  type PlacePlan,
  type Workout,
  WORKOUT_CHANGED_MESSAGE,
} from '../lib/workoutDraft'
import type { EquipmentSetup } from '../lib/trainingEquipment'

type Exercise = Doc<'exercises'>
type Template = Doc<'program_templates'>
type Profile = DoseProfile & { templateWeek?: number }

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
  /** The weights they own at home, which can change an exercise. Undefined: none saved. */
  rack: Rack | undefined
}

export const loadLibrary = (ctx: QueryCtx) => ctx.db.query('exercises').collect()

/** The athlete's rack for any workout, from the whole library. */
export const libraryRack = (
  ctx: QueryCtx,
  {
    user,
    program,
    library,
    maxes,
  }: Pick<WorkoutSource, 'user' | 'library' | 'maxes'> & {
    program: Pick<Doc<'user_programs'>, 'homeWeights'>
  }
) => loadRack(ctx, user._id, program.homeWeights, library, maxes)

export function sourceOf(
  from: Pick<WorkoutSource, 'user' | 'template' | 'profile' | 'library' | 'rack'> & {
    program: Pick<Doc<'user_programs'>, 'skillLevel'>
    maxes?: WorkoutSource['maxes']
  }
): WorkoutSource {
  const { user, template, profile, library, rack, program, maxes = {} } = from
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
    rack,
  }
}

/** The plan's rows as dosed for one place, and as they are without looking at equipment. */
interface Placed {
  setup: EquipmentSetup
  rows: DosedRow[]
  /** By row, what the athlete's own weights changed. */
  was: readonly (DosedRow | undefined)[]
  own: DosedRow[]
  ids: string[]
}

export function placeRows(source: WorkoutSource, place: EquipmentSetup | undefined): Placed {
  const { user, template, exercises, profile, maxes, rack } = source
  const equipment = workoutEquipment(user, place, [], rack)
  const { rows, was } = fittedRows(template, exercises, profile, maxes, equipment)
  const own = dosedRows(template, exercises, profile, maxes).map((row) =>
    unloadedHere(row, equipment.setup)
  )
  const ids = template.exercises.map((row) => {
    const exercise = exercises.get(row.exerciseId)
    // `dosedRows` refuses a plan with an exercise that is gone
    return planRowId(exercise!.slug, row)
  })
  return { setup: equipment.setup, rows, was, own, ids }
}

const planIn = (source: WorkoutSource, placed: Placed): PlacePlan => ({
  rows: placed.rows.map((row, i) =>
    placedRowOf(
      row,
      placed.own[i],
      source.exercises.get(source.template.exercises[i].exerciseId)!.slug,
      placed.was[i]
    )
  ),
  choices: choicesFor(
    source.library,
    { ...source.profile, skillLevel: source.skillLevel },
    placed.setup,
    cantLoad(source, placed.setup)
  ),
})

/**
 * The exercises all of their own weights are too heavy for, or that need two of one they have once.
 * Not one they do already, for the reps they did last.
 */
export function cantLoad(
  source: Pick<WorkoutSource, 'library' | 'exercises' | 'profile' | 'maxes' | 'rack'>,
  setup: EquipmentSetup
): ReadonlySet<string> {
  const place: LoadPlace = { setup, rack: source.rack }
  const rack = rackAt(place)
  if (!rack) return new Set()
  const rows = withLoads(
    choiceRows(source.library, source, setup),
    source.profile,
    place,
    rack.loads
  )
  return new Set(
    rows.flatMap(({ exercise, ownedFit, targetWeight, isBodyweight, repsLast }) =>
      ownedFit &&
      !isBodyweight &&
      !repsLast &&
      (targetWeight === undefined || targetWeight > ownedFit.suggested)
        ? [exercise.slug]
        : []
    )
  )
}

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

/** Names what the weights come from: their own weights, their maxes and what they lifted last. */
function weightsKeyOf({ rack, maxes }: WorkoutSource): string {
  const { logged, atHome, rungs } = rack?.loads ?? {}
  const lifted = [logged, atHome, rungs].map((map) => [...(map ?? [])])
  return hashOf(JSON.stringify([maxes, rack?.homeWeights, lifted]))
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

/** The draft a workout opens with before any change: the plan, in the order an assistant set for it. */
function firstDraft(
  source: WorkoutSource,
  place: EquipmentSetup,
  plannedOrder: readonly number[] | undefined
): Draft {
  const draft = planDraft(place)
  if (!plannedOrder) return draft
  const { exercises } = source.template
  const ids = (order: readonly number[]) =>
    order.map((i) => planRowId(source.exercises.get(exercises[i].exerciseId)!.slug, exercises[i]))
  const order = ids(normalizeExerciseOrder(plannedOrder, exercises))
  return isSame(order, ids(mainTemplateIndices(exercises))) ? draft : { ...draft, order }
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

/** The plan's numbers for a row, where the ones it has are others. */
export const plannedNumbers = (row: DraftRow): RowOrigin => ({
  ...(row.sets !== row.plannedSets && { plannedSets: row.plannedSets }),
  ...(row.restSeconds !== row.plannedRestSeconds && {
    plannedRestSeconds: row.plannedRestSeconds,
  }),
})

/** A row of a workout about to start. */
export type StartRow = DosedRow & RowOrigin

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

  const withExercise = (row: DraftRow, exercise: Exercise, at: DosedRow | undefined): StartRow =>
    unloadedHere(
      {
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
      },
      placed.setup
    )

  const planned = placed.ids.map((id, i): StartRow => {
    const row = byId.get(id)!
    const here = placed.rows[i]
    const done =
      [here, placed.was[i], placed.own[i]].find((one) => one?.exercise?.slug === row.slug) ??
      withExercise(row, exercises.get(row.slug)!, here)
    if (row.sets === 0) return { ...done, scaledSets: here.scaledSets, dropped: true }
    return {
      ...done,
      scaledSets: row.sets,
      scaledRestSeconds: row.restSeconds,
      ...plannedNumbers(row),
    }
  })
  const joined = rows.filter((row) => row.from !== 'plan')
  const added = joined.map((row, i): StartRow => ({
    ...withExercise(row, exercises.get(row.slug)!, undefined),
    orderIndex: planned.length + i,
    scaledSets: row.sets,
    scaledRestSeconds: row.restSeconds,
    ...plannedNumbers(row),
    joined: true,
  }))

  // Back to what stood there before the app changed it. Not a pick of any other exercise
  const swappedBack = placed.ids.flatMap((id, i) => {
    const { slug } = byId.get(id)!
    const isBack = [placed.was[i], placed.own[i]].some((one) => one?.exercise?.slug === slug)
    return isBack && slug !== placed.rows[i].exercise?.slug ? [slug] : []
  })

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
    // The place its weights are for (`LoadPlace`)
    setup: placed.setup,
    rack: source.rack,
    swappedBack,
  }
}

type Edited = {
  draft: Draft
  planKey: string
  shown: readonly { slug: string; sets: number; restSeconds: number }[]
}

/** Whether a workout that already runs is the one this phone wanted to start. */
export async function isStartedAs(
  ctx: QueryCtx,
  { rows = [], exerciseOrder }: Pick<Doc<'gpp_workout_sessions'>, 'rows' | 'exerciseOrder'>,
  shown: Edited['shown']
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
  return isSame(inWorkout, shown)
}

/** The rows of a start with a draft, or a refusal when they aren't the ones the athlete saw. */
export function requireEditedRows(source: WorkoutSource, edited: Edited) {
  const workout = workoutIn(source, [edited.draft.place])
  const isAllowed = edited.planKey === planKeyOf(source) && !brokenRule(workout, edited.draft)
  if (!isAllowed) throw new ConvexError(WORKOUT_CHANGED_MESSAGE)
  if (!isSame(shownRows(rowsOf(workout, edited.draft)), edited.shown)) {
    throw new ConvexError(WORKOUT_CHANGED_MESSAGE)
  }
  return editedRows(source, workout, edited.draft)
}

/**
 * A workout with the athlete's saved changes, for the screens that show it
 * before it is opened: the rows a start would save, their order, and the
 * minutes the workout screen's clock shows. Null without a draft. One put back to
 * the plan still counts: its order is the plan's, not one set before it.
 */
export function draftedWorkout(source: WorkoutSource, saved: Doc<'workout_drafts'> | null) {
  if (!saved) return null
  const workout = workoutIn(source, [saved.draft.place])
  const planKey = planKeyOf(source)
  const draft = draftNow(workout, saved, planKey)
  return {
    ...editedRows(source, workout, draft),
    minutes: minutesShown(workout, draft),
    draft,
    /** What a start of it sends, with the device added. */
    edited: {
      draft,
      planKey,
      shown: shownRows(rowsOf(workout, draft)),
      baseVersion: saved.version,
    },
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
  rpeTarget?: ParameterRange
  /** The weight they pick up for it at home. */
  weightKind?: WeightKind
}

type DetailInput = LoadFields & {
  exerciseId: Id<'exercises'>
  exercise?: Exercise
  isBodyweight: boolean
  rpeTarget?: ParameterRange
}

export const detailIn =
  (place: EquipmentSetup) =>
  ({ exerciseId, exercise, isBodyweight, ...row }: DetailInput): Detail => ({
    exerciseId,
    equipmentNeeds: equipmentNeeds(exercise),
    isBodyweight,
    rpeTarget: row.rpeTarget,
    weightKind: row.ownedFit?.gear ?? weightKindAt(place, exercise),
    repsTo: row.repsTo,
    repsFrom: row.repsFrom,
    targetWeight: row.targetWeight,
    loadSource: row.loadSource,
    estimatedFrom: row.estimatedFrom,
    ownedFit: row.ownedFit,
    nextWeight: row.nextWeight,
    eachHand: row.eachHand,
    maxNeeded: row.maxNeeded,
  })

/** What they would pick up for it at home. None at the gym, where any weight is there. */
const weightKindAt = (place: EquipmentSetup, exercise: Exercise | undefined) =>
  place.mode === 'home' && exercise
    ? weightKindsFor(exercise.slug).find((kind) => place.gear.includes(kind))
    : undefined

/** The choices as rows, for their weights. */
export const choiceRows = (
  choices: readonly { slug: string }[],
  { exercises, profile, maxes }: Pick<WorkoutSource, 'exercises' | 'profile' | 'maxes'>,
  setup: EquipmentSetup
) =>
  choices.map(({ slug }) => {
    const exercise = exercises.get(slug)!
    const row = {
      exerciseId: exercise._id,
      exercise,
      section: 'main' as const,
      ...choiceDose(exercise, profile, maxes[exercise._id]),
    }
    return unloadedHere(row, setup)
  })

async function detailsIn(
  ctx: QueryCtx,
  source: WorkoutSource,
  place: EquipmentSetup,
  plan: PlacePlan
) {
  const { profile, maxes, user } = source
  const placed = placeRows(source, place)
  const choices = choiceRows(plan.choices, source, placed.setup)
  const was = placed.own.map((own, i) => placed.was[i] ?? own)
  // One call: each looks back through the athlete's finished workouts
  const all = await suggestLoads(
    ctx,
    user._id,
    [...placed.rows, ...placed.own, ...was, ...choices],
    profile,
    maxes,
    { setup: placed.setup, rack: source.rack }
  )
  const details = all.map(detailIn(placed.setup))
  const n = placed.rows.length
  return {
    rows: details.slice(0, n),
    own: details.slice(n, 2 * n),
    /** By row, what stood there before their own weights changed it. */
    was: details.slice(2 * n, 3 * n),
    choices: details.slice(3 * n),
  }
}

const openArgs = {
  templateId: v.id('program_templates'),
  ...workoutSlotArgs,
  ...athleteDayArgs,
}
type OpenArgs = ObjectType<typeof openArgs>

/** The workout a screen opened, or null when the slot doesn't hold it (any more) or it can't be started. */
async function openedWorkout(ctx: QueryCtx, args: OpenArgs) {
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
  const [{ plan, profile }, library, maxes] = await Promise.all([
    startDoseProfile(ctx, user._id, program, template, args, { completion, slot: opened }),
    loadLibrary(ctx),
    loadMaxes(ctx, user._id),
  ])
  return {
    user,
    program,
    template,
    completion,
    plan,
    // The copy on screen, before Start moves it to today
    slot: opened ?? plan.from,
    source: sourceOf({
      user,
      template,
      profile,
      library,
      program,
      maxes,
      rack: await libraryRack(ctx, { user, program, library, maxes }),
    }),
  }
}

/**
 * A workout not started yet, for the workout screen. `place` is where the
 * athlete is looking; without one it is where their draft is, or their usual
 * one. The saved draft comes with the plan of its own place, so the phone can
 * always work out its rows. Null when there is nothing to change.
 */
export const forWorkout = query({
  args: { ...openArgs, place: v.optional(equipmentSetupValidator) },
  handler: async (ctx, args) => {
    const opened = await openedWorkout(ctx, args)
    if (!opened) return null
    const { user, program, template, completion, plan, slot, source } = opened
    const stored = slot && !plan.redo ? await draftIn(ctx, program, slot, template) : null
    const planKey = planKeyOf(source)
    const usual = workoutEquipment(user, program.equipmentSetup).setup
    const place = workoutEquipment(user, args.place ?? stored?.draft.place ?? usual).setup
    const places = new Map(
      [place, stored?.draft.place ?? usual].map((p) => [placeKey(p), p] as const)
    )
    const workout = workoutIn(source, [...places.values()])
    const savedDraft = stored && draftNow(workout, stored, planKey)

    return {
      slot: completion.slotForClient(slot),
      /** It is done already. A repeat opens on the plan each time, so its changes aren't saved. */
      isRepeat: plan.redo,
      planKey,
      weightsKey: weightsKeyOf(source),
      athlete: workout.athlete,
      place,
      /** What they own, to draw and to change. Null for nothing saved. */
      homeWeights: program.homeWeights ?? null,
      places: await Promise.all(
        [...places].map(async ([key, setup]) => ({
          place: setup,
          plan: workout.places[key],
          details: await detailsIn(ctx, source, setup, workout.places[key]),
        }))
      ),
      /** The gear they saved for home, for a workout that remembers none itself. */
      homeGear: usual.mode === 'home' ? usual.gear : [],
      /** What it opens with while nothing is saved. */
      first: firstDraft(source, usual, plan.plannedOrder),
      saved: stored && {
        draft: savedDraft!,
        version: stored.version,
        savedBy: stored.savedBy,
        /** The plan changed since: the draft above is the athlete's, carried over to it. */
        planChanged: savedDraft !== stored.draft && !isPlan(stored.draft),
      },
    }
  },
})

/**
 * One exercise as its How to page reads it: the coaching, tempo, effort and
 * weight. `row` is the plan's row it stands in, if it is the plan's exercise
 * there; any other gets the athlete's own dose for it.
 */
export const howTo = query({
  args: {
    ...openArgs,
    place: equipmentSetupValidator,
    slug: v.string(),
    row: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const opened = await openedWorkout(ctx, args)
    const exercise = opened?.source.exercises.get(args.slug)
    if (!opened || !exercise) return null
    const { source, user } = opened
    const placed = placeRows(source, args.place)
    const at = args.row === undefined ? -1 : placed.ids.indexOf(args.row)
    const planned = [placed.rows[at], placed.was[at], placed.own[at]].find(
      (row) => row?.exercise?.slug === exercise.slug
    )
    const row =
      planned ??
      unloadedHere(
        {
          exerciseId: exercise._id,
          exercise,
          section: 'main' as const,
          sets: 1,
          reps: '',
          restSeconds: 0,
          ...choiceDose(exercise, source.profile, source.maxes[exercise._id]),
        },
        placed.setup
      )
    const [dosed] = await suggestLoads(ctx, user._id, [row], source.profile, source.maxes, {
      setup: placed.setup,
      rack: source.rack,
    })
    return { ...dosed, equipmentNeeds: equipmentNeeds(exercise) }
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
    const [library, maxes] = await Promise.all([loadLibrary(ctx), loadMaxes(ctx, user._id)])
    const rack = await libraryRack(ctx, { user, program, library, maxes })
    const source = sourceOf({ user, template, profile, library, program, maxes, rack })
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
