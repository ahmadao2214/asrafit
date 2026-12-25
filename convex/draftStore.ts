/**
 * Saved drafts: what an athlete changed in a workout before starting it. One
 * per slot. A draft follows its workout when days are swapped or a start
 * shifts them, and goes when the workout is finished or at a check-in.
 *
 * What a draft means is lib/workoutDraft.ts; whether it is allowed is
 * workoutDrafts.ts. This file only keeps it.
 */
import type { MutationCtx, QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { slotKey, type SlotRef } from './blockCompletion'
import type { ProgramCompletion } from './programCompletion'
import type { Draft } from '../lib/workoutDraft'

type SavedDraft = Doc<'workout_drafts'>

/** Every draft of a program. */
export const draftsOf = (ctx: QueryCtx, programId: Id<'user_programs'>) =>
  ctx.db
    .query('workout_drafts')
    .withIndex('by_program_slot', (q) => q.eq('userProgramId', programId))
    .collect()

/**
 * The draft for the workout in a slot. A draft of another day's workout isn't
 * one: the slot got a new workout some other way than a swap or a start.
 */
export async function draftIn(
  ctx: QueryCtx,
  program: Pick<Doc<'user_programs'>, '_id'>,
  slot: SlotRef,
  template: Pick<Doc<'program_templates'>, 'phase' | 'day'>
): Promise<SavedDraft | null> {
  const saved = await ctx.db
    .query('workout_drafts')
    .withIndex('by_program_slot', (q) =>
      q.eq('userProgramId', program._id).eq('slotKey', slotKey(slot))
    )
    .first()
  return saved && isFor(saved, template) ? saved : null
}

export const isFor = (
  saved: SavedDraft,
  template: Pick<Doc<'program_templates'>, 'phase' | 'day'>
) => saved.phase === template.phase && saved.day === template.day

/**
 * Saves a draft over the one in the slot. Returns its new version: always above any the slot
 * had before, also after its draft was cleared, so a phone never takes an old one for newer.
 */
export async function putDraft(
  ctx: MutationCtx,
  program: Doc<'user_programs'>,
  slot: SlotRef,
  template: Pick<Doc<'program_templates'>, 'phase' | 'day'>,
  change: { draft: Draft; planKey: string; savedBy: string }
): Promise<number> {
  const saved = await ctx.db
    .query('workout_drafts')
    .withIndex('by_program_slot', (q) =>
      q.eq('userProgramId', program._id).eq('slotKey', slotKey(slot))
    )
    .first()
  const version = Math.max((saved?.version ?? 0) + 1, Date.now())
  const next = {
    phase: template.phase,
    day: template.day,
    planKey: change.planKey,
    draft: change.draft as SavedDraft['draft'],
    savedBy: change.savedBy,
    version,
    updatedAt: Date.now(),
  }
  if (saved) await ctx.db.patch(saved._id, next)
  else {
    await ctx.db.insert('workout_drafts', {
      userId: program.userId,
      userProgramId: program._id,
      slotKey: slotKey(slot),
      ...next,
    })
  }
  return version
}

/** Moves drafts with their workouts, all at once. A slot nothing moves into is left without one. */
export async function moveDrafts(
  ctx: MutationCtx,
  programId: Id<'user_programs'>,
  moves: readonly { from: SlotRef; to: SlotRef }[]
) {
  const to = new Map(moves.map((move) => [slotKey(move.from), slotKey(move.to)]))
  const arriving = new Set(to.values())
  for (const saved of await draftsOf(ctx, programId)) {
    const next = to.get(saved.slotKey)
    if (next) await ctx.db.patch(saved._id, { slotKey: next })
    else if (arriving.has(saved.slotKey)) await ctx.db.delete(saved._id)
  }
}

/**
 * After a change of training days: each draft goes to the slot its workout is
 * in now, the nearest week first, and one whose workout left the plan goes.
 */
export async function followWorkouts(
  ctx: MutationCtx,
  programId: Id<'user_programs'>,
  before: ProgramCompletion,
  loadAfter: () => Promise<ProgramCompletion>
) {
  const saved = await draftsOf(ctx, programId)
  if (saved.length === 0) return
  const after = await loadAfter()
  const moves: { from: SlotRef; to: SlotRef }[] = []
  const taken = (slot: SlotRef) => moves.some(({ to }) => slotKey(to) === slotKey(slot))
  for (const draft of saved) {
    const from = slotOfKey(draft.slotKey)
    const template = before.workoutAt(from)
    const isHeld = template && isFor(draft, template) && before.slotHolding(from, template._id)
    if (isHeld && after.slotHolding(from, template._id)) continue
    const [to] = isHeld
      ? after
          .slotsHolding(template._id)
          .filter(
            (slot) =>
              !before.slotHolding(slot, template._id) && !after.isSlotDone(slot) && !taken(slot)
          )
          .sort((a, b) => Math.abs(a.week - from.week) - Math.abs(b.week - from.week))
      : []
    if (to) moves.push({ from, to })
    else await ctx.db.delete(draft._id)
  }
  await moveDrafts(ctx, programId, moves)
}

const slotOfKey = (key: string): SlotRef => {
  const [phase, week, day] = key.split('-')
  return { phase, week: Number(week), day: Number(day) }
}

/** Forgets the drafts of a program, or only the one in a slot. */
export async function clearDrafts(ctx: MutationCtx, programId: Id<'user_programs'>, key?: string) {
  for (const saved of await draftsOf(ctx, programId)) {
    if (key === undefined || saved.slotKey === key) await ctx.db.delete(saved._id)
  }
}
