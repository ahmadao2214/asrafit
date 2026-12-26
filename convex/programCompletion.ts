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
import { phaseAt } from './phaseUnlocks'
import { isAboveLevel } from './programShape'
import { ExerciseUnavailable, loadTemplateExercises, selectExercises } from './exerciseSelection'
import { userTrainingYears } from './userPrograms'
import { changedSlots, inProgram } from './trainingDays'
import { templateWeekAt } from './weekPlan'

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
  const [templates, override, sessions, linkedIntake, open] = await Promise.all([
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
      // The athlete's own only: slots hand these sessions out to be reviewed,
      // and the link alone doesn't say whose they are
      .filter((q) =>
        q.and(q.eq(q.field('status'), 'completed'), q.eq(q.field('userId'), program.userId))
      )
      .collect(),
    ctx.db.get(program.intakeResponseId),
    ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_status', (q) =>
        q.eq('userId', program.userId).eq('status', 'in_progress')
      )
      .filter((q) => q.eq(q.field('userProgramId'), program._id))
      .collect(),
  ])
  // A broken link can point at another athlete's intake: it says nothing about
  // this program's days, so it counts as missing, as on the calendar
  const intake = linkedIntake?.userId === program.userId ? linkedIntake : null

  // Match intake's by_assignment.first() if a catalog contains duplicate slots.
  // Both indexes order documents within a slot by creation time.
  const defaults = new Map<string, Doc<'program_templates'>>()
  const byId = new Map(templates.map((t) => [t._id, t]))
  for (const template of templates) {
    const key = slotKey(template)
    if (!defaults.has(key)) defaults.set(key, template)
  }
  const layoutTemplates = [...defaults.values()]
  const changed = changedSlots(program, intake)
  const planned = changed?.planned
  // Every slot the templates fill, planned or not
  const allSlots = programLayout(layoutTemplates, [], program)
  const plannedKeys = planned && new Set(allSlots.filter(planned).map(slotKey))
  const defaultAt = (slot: SlotRef) => {
    const week = templateWeekAt(program, slot)
    return week === undefined ? undefined : defaults.get(slotKey({ ...slot, week }))
  }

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
  // An extra, done before the athlete's days planned that workout, is history:
  // it can't fill the slot a change of days has given the workout since. Its
  // own slot tells, and how many workouts its week planned then. A slot the
  // days no longer plan, from an earlier run of the phase, fills no repeat
  // either. Older sessions saved no slot, and they all came before any change,
  // so they can't fill a slot that only exists because of one.
  const isExtra = (session: Session, layout: LayoutSlot[]) => {
    if (!changed || !plannedKeys) return false
    const key = session.scalingSnapshot?.slotKey
    if (key) return !plannedKeys.has(key) || changed.wasExtra(session.scalingSnapshot)
    const slots = layout.filter((slot) => slot.templateId === session.templateId)
    return slots.length > 0 && slots.every((s) => changed.planned(s) && changed.afterChange(s))
  }
  const recorded = new Map<string, Session>()
  for (const session of counted) {
    const key = session.scalingSnapshot?.slotKey
    if (key && plannedKeys?.has(key) && changed?.wasExtra(session.scalingSnapshot)) continue
    if (key) recorded.set(key, session)
  }

  // After a change of level or position the slots hold the new workouts, but one
  // the athlete finished or opened before it keeps its slot. Only the session
  // holds it there: a repeated phase, or a discarded workout, gets the new one.
  const heldBySession = new Map<string, LayoutOverride>()
  const current = new Set<string>(templates.map((t) => t._id))
  const earlier = [...counted, ...open.filter((s) => !s.redo)].filter(
    (s) => !current.has(s.templateId)
  )
  if (earlier.length) {
    const docs = await Promise.all(
      [...new Set(earlier.map((s) => s.templateId))].map((id) => ctx.db.get(id))
    )
    for (const doc of docs) {
      if (doc) byId.set(doc._id, doc)
    }
    const slots = new Map(allSlots.map((slot) => [slotKey(slot), slot]))
    const layout = programLayout(layoutTemplates, saved, program, planned)
    const hold = (slot: LayoutSlot, session: Session) =>
      heldBySession.set(slotKey(slot), { ...slot, templateId: session.templateId })
    const taken = (key: string, session: Session) =>
      heldBySession.has(key) || (recorded.has(key) && recorded.get(key) !== session)
    const known = earlier.filter((s) => byId.has(s.templateId))
    for (const session of known) {
      const key = session.scalingSnapshot?.slotKey
      const slot = key && slots.get(key)
      if (!slot || taken(key, session) || isExtra(session, layout)) continue
      hold(slot, session)
    }
    // Older sessions saved no slot: theirs holds the same workout in this plan
    for (const session of known.filter((s) => !s.scalingSnapshot?.slotKey)) {
      const done = byId.get(session.templateId)!
      const slot = layout.find((candidate) => {
        const now = byId.get(candidate.templateId as Id<'program_templates'>)
        return (
          now?.phase === done.phase &&
          now.week === done.week &&
          now.day === done.day &&
          !taken(slotKey(candidate), session) &&
          (!changed || (changed.planned(candidate) && !changed.afterChange(candidate)))
        )
      })
      if (slot) hold(slot, session)
    }
  }

  // Reserve known occurrences before assigning remaining sessions in order.
  // An earlier fallback must never take a later swap's completed session.
  function match(layout: LayoutSlot[], known: Map<string, Session>) {
    const fillers = counted.filter((session) => !isExtra(session, layout))
    if (!known.size) return doneSlots(layout, fillers)
    const reserved = new Set<Session>()
    const unfilled = layout.filter((slot) => {
      const session = known.get(slotKey(slot))
      if (session?.templateId !== slot.templateId) return true
      reserved.add(session)
      return false
    })
    const done = doneSlots(
      unfilled,
      fillers.filter((session) => !reserved.has(session))
    )
    for (const [key, session] of known) if (reserved.has(session)) done.set(key, session)
    return done
  }

  function resolve<T extends LayoutOverride>(overrides: readonly T[]) {
    // Ignore only the stale pick that caused a fallback at Start. A new
    // swap accepted while the session was open moves the workout with it.
    // A pick under a held workout stays listed: it is one side of a whole trade.
    const assigned = overrides.filter(
      (o) => recorded.get(slotKey(o))?.scalingSnapshot?.fallbackFor !== o.templateId
    )
    const layoutWith = (picked: readonly LayoutOverride[]) =>
      programLayout(layoutTemplates, [...picked, ...heldBySession.values()], program, planned)
    const original = layoutWith(assigned)
    const earned = match(original, recorded)
    const slotOverrides = assigned.filter(
      (o) =>
        !unavailable.has(o.templateId) ||
        (byId.has(o.templateId as Id<'program_templates'>) &&
          earned.get(slotKey(o))?.templateId === o.templateId)
    )
    if (slotOverrides.length === assigned.length)
      return { layout: original, done: earned, slotOverrides }
    const layout = layoutWith(slotOverrides)
    return { layout, done: match(layout, earned), slotOverrides }
  }
  const { layout, done, slotOverrides } = resolve(saved)
  const layoutByKey = new Map(
    layout
      .filter((slot) => !planned || planned(slot))
      .map((slot) => [slotKey(slot), slot.templateId as Id<'program_templates'>])
  )
  const templateAt = (slot: SlotRef) => layoutByKey.get(slotKey(slot))
  // Every workout logged in this block, Redos included
  const logged = sessions.filter((s) => countsAsDone({ ...s, redo: undefined }, program))

  const finishedAt = (s: Session) => s.completedAt ?? s.startedAt
  /**
   * The slot of a Redo saved without one, by the rule Start picked it with: the
   * latest copy due in the phase it began in. A Redo repeats finished work, so
   * only copies done before it began count, and the answer stays the same once
   * later ones are done or the next phase starts. Undefined for a Redo begun
   * in another phase than the workout's: no copy was due, so Start took the
   * first one, as occurrenceSlot does.
   */
  function unkeyedRedoSlot(redo: Session) {
    const phase = phaseAt(program, redo.startedAt)
    return layout.findLast((slot) => {
      if (slot.templateId !== redo.templateId || slot.phase !== phase) return false
      if (phase === program.currentPhase && slot.week > program.currentWeek) return false
      const session = done.get(slotKey(slot))
      return !!session && finishedAt(session) <= redo.startedAt
    })
  }
  /**
   * The slot a session belongs to, open or finished: the one it recorded, if
   * that still holds its workout (a confirmed swap may put it after another
   * repeat), else the one Start would pick. An extra stays in the slot it
   * recorded, which the athlete's days don't plan: it fills no other week's.
   */
  function slotOf(session: Session): LayoutSlot | undefined {
    const key = session.scalingSnapshot?.slotKey
    const held = layout.find(
      (slot) => slotKey(slot) === key && slot.templateId === session.templateId
    )
    if (held) return held
    if (isExtra(session, layout)) {
      const own = allSlots.find((slot) => slotKey(slot) === key)
      return own && { ...own, templateId: session.templateId }
    }
    return (
      (session.redo ? unkeyedRedoSlot(session) : undefined) ??
      occurrenceSlot(layout, done, session.templateId, program, !!session.redo)
    )
  }

  return {
    /** The athlete's own intake, or null when the program's link is broken. */
    intake,
    slotOverrides,
    override,
    templates: [...byId.values()],
    currentWeekSlots: layout.filter(
      (s) =>
        s.phase === program.currentPhase &&
        s.week === program.currentWeek &&
        (!planned || planned(s))
    ),
    defaultAt,
    workoutAt: (slot: SlotRef) => {
      const id = templateAt(slot)
      return id ? byId.get(id) : undefined
    },
    /**
     * The workout to save when this slot's moves to another slot. An open
     * workout from before a level change moves with its session; the pick is
     * the same workout at the level now, for when the athlete discards it.
     */
    pickToSave: (slot: SlotRef): Id<'program_templates'> | undefined => {
      const id = templateAt(slot)
      const held = id && heldBySession.has(slotKey(slot)) ? byId.get(id) : undefined
      return (held && defaults.get(slotKey(held))?._id) ?? id
    },
    /** Completed sessions that count as progress (no Redos, this block only). */
    sessions: counted,
    /** Every workout logged in this block, Redos included (for history). */
    logged,
    /** Every workout finished in this program, earlier blocks included. */
    everFinished: sessions,
    /** The session that did this slot, if it is done. */
    sessionFor: (slot: SlotRef) => done.get(slotKey(slot)),
    isSlotDone: (slot: SlotRef) => done.has(slotKey(slot)),
    /** The order set for this workout before starting it, while the slot still holds it. */
    plannedOrder: (slot: SlotRef, templateId: Id<'program_templates'>) =>
      override?.plannedOrders?.find(
        (o) => slotKey(o) === slotKey(slot) && o.templateId === templateId
      )?.exerciseOrder,
    /**
     * The slot, if it is in the athlete's program and holds this workout now,
     * after their own swaps. A client naming any other slot is refused.
     */
    slotHolding: (slot: SlotRef, templateId: string) =>
      inProgram(program, intake, slot)
        ? layout.find((s) => slotKey(s) === slotKey(slot) && s.templateId === String(templateId))
        : undefined,
    /** Every slot of the athlete's program that holds this workout now. */
    slotsHolding: (templateId: string) =>
      layout.filter((s) => s.templateId === String(templateId) && inProgram(program, intake, s)),
    /**
     * A slot as queries hand it out, for the client to name back. Null for a
     * workout no slot of the program holds: its Start names none.
     */
    slotForClient: (slot: SlotRef | undefined) =>
      slot && inProgram(program, intake, slot)
        ? { phase: slot.phase, week: slot.week, day: slot.day }
        : null,
    /**
     * The latest time a done slot's workout was done there: its own session,
     * or a Redo of it.
     */
    lastSessionFor: (slot: SlotRef) => {
      const own = done.get(slotKey(slot))
      if (!own) return undefined
      const isHere = (redo: Session) => {
        const at = slotOf(redo)
        return !!at && slotKey(at) === slotKey(slot)
      }
      return logged
        .filter((s) => s.redo && s.templateId === own.templateId && isHere(s))
        .reduce((last, s) => (finishedAt(s) >= finishedAt(last) ? s : last), own)
    },
    /** Done for where the athlete is now (see isWorkoutDone). */
    isWorkoutDone: (templateId: string) => isWorkoutDone(layout, done, templateId, program),
    /** The slot an open session is for (see slotOf). */
    openSlot: slotOf,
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
