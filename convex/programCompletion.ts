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
  type SlotRef,
} from './blockCompletion'
import { isAboveLevel } from './programShape'
import { DEFAULT_WEEKS_PER_PHASE } from './weekMapping'

/**
 * What the athlete has done in their program, slot by slot. Today, the
 * calendar, the detail screen, swaps, moves and the chat connector all read
 * completion through this, so they agree on which workouts are done.
 */
export async function loadProgramCompletion(ctx: QueryCtx, program: Doc<'user_programs'>) {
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

  // A deleted or now-ineligible pick falls back to the default everywhere.
  // Otherwise Today could offer the default but never give credit for it.
  const known = new Set(templates.map((t) => String(t._id)))
  const unknownIds = [
    ...new Set((override?.slotOverrides ?? []).map((o) => String(o.templateId))),
  ].filter((id) => !known.has(id))
  const unavailable = new Set<string>()
  await Promise.all(
    unknownIds.map(async (id) => {
      const doc = await ctx.db.get(id as Doc<'program_templates'>['_id'])
      if (!doc || isAboveLevel(program, doc)) unavailable.add(id)
    })
  )
  const weeksPerPhase = program.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE
  const layoutTemplates = templates.map((t) => ({
    _id: t._id,
    phase: t.phase,
    week: t.week,
    day: t.day,
  }))
  const eligible = (o: LayoutOverride) => !unavailable.has(o.templateId)
  const slotOverrides = (override?.slotOverrides ?? []).filter(eligible)
  const layout = programLayout(layoutTemplates, slotOverrides, weeksPerPhase)
  const layoutWith = (overrides: readonly LayoutOverride[]) =>
    programLayout(layoutTemplates, overrides.filter(eligible), weeksPerPhase)
  const layoutByKey = new Map(layout.map((slot) => [slotKey(slot), slot.templateId]))
  const counted = sessions.filter((s) => countsAsDone(s, program))
  const done = doneSlots(layout, counted)

  return {
    slotOverrides,
    /** Completed sessions that count as progress (no Redos, this block only). */
    sessions: counted,
    /** Every workout logged in this block, Redos included (for history). */
    logged: sessions.filter((s) => countsAsDone({ ...s, redo: undefined }, program)),
    /** The workout a slot holds, overrides applied. */
    templateAt: (slot: SlotRef) =>
      layoutByKey.get(slotKey(slot)) as Id<'program_templates'> | undefined,
    /** The session that did this slot, if it is done. */
    sessionFor: (slot: SlotRef) => done.get(slotKey(slot)),
    isSlotDone: (slot: SlotRef) => done.has(slotKey(slot)),
    /** Done for where the athlete is now (see isWorkoutDone). */
    isWorkoutDone: (templateId: string) => isWorkoutDone(layout, done, templateId, program),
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
      const after = options.overrides ? layoutWith(options.overrides) : layout
      const doneAfter = options.overrides ? doneSlots(after, counted) : done
      return occurrenceSlot(after, doneAfter, String(templateId), program, options.redo)
    },
    /**
     * Whether saving these slot overrides leaves every done slot done by the
     * same session. Completion follows the order of the program, so moving a
     * repeated workout earlier could otherwise hand a finished session to a
     * different slot and reopen the one it did.
     */
    keepsDone: (overrides: readonly LayoutOverride[]) => {
      const after = doneSlots(layoutWith(overrides), counted)
      if (after.size !== done.size) return false
      for (const [key, session] of done) {
        if (after.get(key) !== session) return false
      }
      return true
    },
  }
}

export type ProgramCompletion = Awaited<ReturnType<typeof loadProgramCompletion>>
