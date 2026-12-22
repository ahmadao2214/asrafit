import type { Doc, Id } from './_generated/dataModel'
import type { QueryCtx } from './_generated/server'
import {
  countsAsDone,
  doneSlots,
  isWorkoutDone,
  occurrenceSlot,
  programLayout,
  slotKey,
  type LayoutOverride,
  type LayoutSlot,
  type SlotRef,
} from './blockCompletion'
import { isAboveLevel } from './programShape'
import { ExerciseUnavailable, loadTemplateExercises, selectExercises } from './exerciseSelection'
import { userTrainingYears } from './userPrograms'
import { DEFAULT_WEEKS_PER_PHASE, mapUserWeekToTemplateWeek } from './weekMapping'

/**
 * What the athlete has done in their program, slot by slot. Today, the
 * calendar, the detail screen, swaps, moves and the chat connector all read
 * completion through this, so they agree on which workouts are done.
 */
export async function loadProgramCompletion(
  ctx: QueryCtx,
  program: Doc<'user_programs'>,
  currentBlockAfter?: number
) {
  const [templates, override, sessions] = await Promise.all([
    ctx.db
      .query('program_templates')
      .withIndex('by_category_skill', (q) =>
        q.eq('gppCategoryId', program.gppCategoryId).eq('skillLevel', program.skillLevel)
      )
      .collect(),
    ctx.db
      .query('user_schedule_overrides')
      .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
      .first(),
    ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
      .filter((q) => q.eq(q.field('status'), 'completed'))
      .collect(),
  ])

  // Match intake's by_assignment.first() if a catalog contains duplicate slots.
  // Both indexes order documents within a slot by creation time.
  const defaults = new Map<string, Doc<'program_templates'>>()
  const byId = new Map(templates.map((t) => [t._id, t]))
  for (const template of templates) {
    const key = slotKey(template)
    if (!defaults.has(key)) defaults.set(key, template)
  }
  const weeksPerPhase = program.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE
  const layoutTemplates = [...defaults.values()]
  const defaultAt = (slot: SlotRef) =>
    defaults.get(slotKey({ ...slot, week: mapUserWeekToTemplateWeek(slot.week, weeksPerPhase) }))

  // Check only the saved picks. A missing or unsafe swap must fall back in
  // the layout itself so the workout Today offers also earns completion.
  const saved = override?.slotOverrides ?? []
  const picks = new Set(saved.map((o) => o.templateId))
  const unavailable = new Set<string>(picks)
  if (picks.size) {
    const picked = await Promise.all([...picks].map(async (id) => byId.get(id) ?? ctx.db.get(id)))
    const valid = picked.filter(
      (doc): doc is Doc<'program_templates'> => doc !== null && !isAboveLevel(program, doc)
    )
    const exercises = await loadTemplateExercises(ctx, valid)
    const yearsOfExperience = await userTrainingYears(ctx, program.userId)
    for (const doc of valid) {
      byId.set(doc._id, doc)
      try {
        selectExercises(
          doc.exercises,
          exercises,
          { phase: doc.phase, yearsOfExperience },
          doc.skillLevel
        )
        unavailable.delete(doc._id)
      } catch (error) {
        if (!(error instanceof ExerciseUnavailable)) throw error
      }
    }
  }
  // Reconciliation must exclude older blocks before matching unkeyed workouts.
  const counted = sessions.filter(
    (s) =>
      countsAsDone(s, program) &&
      (currentBlockAfter === undefined ||
        (s._creationTime > currentBlockAfter &&
          s.startedAt >= program.phaseStartDate &&
          (!s.templateSnapshot || s.templateSnapshot.phase === program.currentPhase)))
  )
  type Session = (typeof counted)[number]
  const recorded = new Map<string, Session>()
  for (const session of counted) {
    const key = session.scalingSnapshot?.slotKey
    if (key) recorded.set(key, session)
  }

  // Reserve known occurrences before assigning remaining sessions in order.
  // An earlier fallback must never take a later swap's completed session.
  function match(layout: LayoutSlot[], known: Map<string, Session>) {
    if (!known.size) return doneSlots(layout, counted)
    const reserved = new Set<Session>()
    const unfilled = layout.filter((slot) => {
      const session = known.get(slotKey(slot))
      if (session?.templateId !== slot.templateId) return true
      reserved.add(session)
      return false
    })
    const done = doneSlots(
      unfilled,
      counted.filter((session) => !reserved.has(session))
    )
    for (const [key, session] of known) if (reserved.has(session)) done.set(key, session)
    return done
  }

  function resolve<T extends LayoutOverride>(overrides: readonly T[]) {
    // Ignore only the stale pick that caused a fallback at Start. A new
    // swap accepted while the session was open moves the workout with it.
    const assigned = overrides.filter(
      (o) => recorded.get(slotKey(o))?.scalingSnapshot?.fallbackFor !== o.templateId
    )
    const original = programLayout(layoutTemplates, assigned, weeksPerPhase)
    const earned = match(original, recorded)
    const slotOverrides = assigned.filter(
      (o) =>
        !unavailable.has(o.templateId) ||
        (byId.has(o.templateId as Id<'program_templates'>) &&
          earned.get(slotKey(o))?.templateId === o.templateId)
    )
    if (slotOverrides.length === assigned.length)
      return { layout: original, done: earned, slotOverrides }
    const layout = programLayout(layoutTemplates, slotOverrides, weeksPerPhase)
    return { layout, done: match(layout, earned), slotOverrides }
  }
  const { layout, done, slotOverrides } = resolve(saved)
  const layoutByKey = new Map(
    layout.map((slot) => [slotKey(slot), slot.templateId as Id<'program_templates'>])
  )
  const templateAt = (slot: SlotRef) => layoutByKey.get(slotKey(slot))
  // Every workout logged in this block, Redos included
  const logged = sessions.filter((s) => countsAsDone({ ...s, redo: undefined }, program))

  return {
    slotOverrides,
    override,
    templates: [...byId.values()],
    currentWeekSlots: layout.filter(
      (s) => s.phase === program.currentPhase && s.week === program.currentWeek
    ),
    defaultAt,
    workoutAt: (slot: SlotRef) => {
      const id = templateAt(slot)
      return id ? byId.get(id) : undefined
    },
    /** Completed sessions that count as progress (no Redos, this block only). */
    sessions: counted,
    /** Every workout logged in this block, Redos included (for history). */
    logged,
    /** The session that did this slot, if it is done. */
    sessionFor: (slot: SlotRef) => done.get(slotKey(slot)),
    isSlotDone: (slot: SlotRef) => done.has(slotKey(slot)),
    /** The slot, if it holds this workout now, after the athlete's own swaps. */
    slotHolding: (slot: SlotRef, templateId: string) =>
      layout.find((s) => slotKey(s) === slotKey(slot) && s.templateId === String(templateId)),
    /**
     * The latest time a done slot's workout was done there: its own session,
     * or a Redo of it. A Redo saved without a slot repeats the copy finished
     * last before it began.
     */
    lastSessionFor: (slot: SlotRef) => {
      const own = done.get(slotKey(slot))
      if (!own) return undefined
      const finishedAt = (s: Session) => s.completedAt ?? s.startedAt
      const copies = [...done]
        .filter(([, s]) => s.templateId === own.templateId)
        .sort(([, a], [, b]) => finishedAt(b) - finishedAt(a))
      const redone = (redo: Session) =>
        redo.scalingSnapshot?.slotKey ??
        copies.find(([, s]) => finishedAt(s) <= redo.startedAt)?.[0]
      return logged
        .filter((s) => s.redo && s.templateId === own.templateId && redone(s) === slotKey(slot))
        .reduce((last, s) => (finishedAt(s) > finishedAt(last) ? s : last), own)
    },
    /** Done for where the athlete is now (see isWorkoutDone). */
    isWorkoutDone: (templateId: string) => isWorkoutDone(layout, done, templateId, program),
    /** A confirmed swap may put the open workout after another repeat. */
    openSlot: (session: Session) => {
      const key = session.scalingSnapshot?.slotKey
      const recordedSlot =
        key &&
        layout.find((slot) => slotKey(slot) === key && slot.templateId === session.templateId)
      return (
        recordedSlot || occurrenceSlot(layout, done, session.templateId, program, !!session.redo)
      )
    },
    /**
     * The slot a session of this workout fills (see occurrenceSlot): with
     * `overrides`, after saving them, as a start's cascade would; a Redo
     * takes the latest slot due. Start, preview and Today read it through
     * planStart, so they agree on the week.
     */
    slotFor: (
      templateId: string,
      options: { redo: boolean; overrides?: readonly LayoutOverride[] }
    ) => {
      const after = options.overrides ? resolve(options.overrides) : { layout, done }
      return occurrenceSlot(after.layout, after.done, String(templateId), program, options.redo)
    },
    /**
     * Whether saving these slot overrides leaves every done slot done by the
     * same session. Completion follows the order of the program, so moving a
     * repeated workout earlier could otherwise hand a finished session to a
     * different slot and reopen the one it did.
     */
    keepsDone: (overrides: readonly LayoutOverride[]) => {
      const after = resolve(overrides).done
      if (after.size !== done.size) return false
      for (const [key, session] of done) {
        if (after.get(key) !== session) return false
      }
      return true
    },
  }
}

export type ProgramCompletion = Awaited<ReturnType<typeof loadProgramCompletion>>
