/**
 * What every assistant tool is built on: the permission check, the athlete's
 * program and rows, and the one path a change takes (see `previewChange` and
 * `commitChange`).
 */
import { v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import type { MutationCtx, QueryCtx } from './_generated/server'
import { requireAssistantAccess } from './assistantAccess'
import { athleteDoseProfile, dosedRows, loadTemplateExercises, sessionDosedRows } from './doses'
import type { WorkoutSlotRef } from './scheduleOverrides'
import { fingerprintOf } from './trainingDaysChange'
import { DEFAULT_WEEKS_PER_PHASE } from './weekMapping'
import { workoutEquipment } from './workoutEquipment'
import { isWarmupExercise, normalizeExerciseOrder } from '../lib/executionOrder'

export const phaseValidator = v.union(v.literal('GPP'), v.literal('SPP'), v.literal('SSP'))

export const slotValidator = v.object({
  phase: phaseValidator,
  week: v.number(),
  day: v.number(),
})

/** Set by convex/http.ts from the verified sign-in, never by the assistant. */
export const athlete = { clerkId: v.string() }

/** What every save takes beside the arguments its preview had. */
export const agreed = { version: v.string(), accepted: v.boolean() }

export type Athlete = { user: Doc<'users'>; program: Doc<'user_programs'> }

/** The athlete past intake and their program, or null. Throws when access is off. */
export async function assistantAthlete(ctx: QueryCtx, clerkId: string): Promise<Athlete | null> {
  const user = await requireAssistantAccess(ctx, clerkId)
  if (!user.intakeCompletedAt) return null
  const program = await ctx.db
    .query('user_programs')
    .withIndex('by_user', (q) => q.eq('userId', user._id))
    .first()
  return program ? { user, program } : null
}

/** A slot the program has: week within the phase's weeks, day from 1. */
export function inProgramRange(program: Doc<'user_programs'>, slot: WorkoutSlotRef): boolean {
  const weeks = program.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE
  return (
    Number.isInteger(slot.week) &&
    Number.isInteger(slot.day) &&
    slot.week >= 1 &&
    slot.week <= weeks &&
    slot.day >= 1
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// CHANGES
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A change worked out from the data as it is now. `shown` is what the athlete
 * reads before their yes; `state` is anything else it depends on. Both are in
 * the version, so if either differs at the save, nothing is saved.
 */
type Planned<Shown extends object = object> =
  | { ok: false; reason: string; shown?: object }
  | {
      ok: true
      shown: Shown
      state?: unknown
      write: (ctx: MutationCtx) => Promise<unknown>
    }

type PlanChange<Args, Shown extends object = object> = (
  ctx: QueryCtx,
  athlete: Athlete,
  args: Args
) => Promise<Planned<Shown>>

export const refuse = (reason: string, shown?: object) => ({ ok: false as const, reason, shown })

/** Object keys sorted, so the order a client sends them in doesn't matter. */
const inKeyOrder = (_: string, value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
    : value

function versionOf(
  tool: string,
  { program }: Athlete,
  args: object,
  plan: Extract<Planned, { ok: true }>
): string {
  const covered = [tool, program._id, args, plan.shown, plan.state]
  return fingerprintOf(JSON.stringify(covered, inKeyOrder))
}

/** Shows what a change would do. Saves nothing. */
export async function previewChange<Args extends { clerkId: string }, Shown extends object>(
  ctx: QueryCtx,
  tool: string,
  { clerkId, ...args }: Args,
  plan: PlanChange<Omit<Args, 'clerkId'>, Shown>
): Promise<{ valid: boolean; reason: string; version: string | null } & Partial<Shown>> {
  const found = await assistantAthlete(ctx, clerkId)
  const planned = found ? await plan(ctx, found, args) : refuse('no_program')
  if (!planned.ok) {
    const shown = planned.shown as Partial<Shown> | undefined
    return { valid: false, reason: planned.reason, version: null, ...shown! }
  }
  const version = versionOf(tool, found!, args, planned)
  return { valid: true, reason: 'ok', version, ...planned.shown }
}

/**
 * The only way an assistant saves anything: permission, then the athlete's
 * yes, then the version of the preview they said yes to.
 */
export async function commitChange<
  Args extends { clerkId: string; version: string; accepted: boolean },
>(
  ctx: MutationCtx,
  tool: string,
  { clerkId, version, accepted, ...args }: Args,
  plan: PlanChange<Omit<Args, 'clerkId' | 'version' | 'accepted'>>
) {
  const found = await assistantAthlete(ctx, clerkId)
  const refused = (reason: string) => ({ written: false, reason })
  if (!accepted) return refused('not_accepted')
  const planned = found ? await plan(ctx, found, args) : refuse('no_program')
  if (!planned.ok) return refused(planned.reason)
  if (versionOf(tool, found!, args, planned) !== version) return refused('stale')
  await planned.write(ctx)
  return { written: true, reason: 'ok' }
}

export const commitResult = v.object({ written: v.boolean(), reason: v.string() })

// ─────────────────────────────────────────────────────────────────────────────
// ROWS
// ─────────────────────────────────────────────────────────────────────────────

const warmupItem = v.object({ exerciseId: v.id('exercises'), name: v.string() })
const mainItem = v.object({ index: v.number(), exerciseId: v.id('exercises'), name: v.string() })
export const dayExercisesFields = { warmup: v.array(warmupItem), main: v.array(mainItem) }

type DayExercises = {
  warmup: Array<{ exerciseId: Id<'exercises'>; name: string }>
  main: Array<{ index: number; exerciseId: Id<'exercises'>; name: string }>
}

type TemplateRow = Doc<'program_templates'>['exercises'][number]
/** A template row after the app chose the exercise the athlete actually does. */
type ResolvedRow = TemplateRow & { exercise?: Doc<'exercises'> }

/**
 * The rows the athlete does, never the template's raw picks: an open
 * session's saved choices, or the exercises a start now would choose (a
 * Novice gets Box Jump where the template still says Depth Jump). Rows keep
 * template order, so template indices still address them.
 */
export async function resolvedRows(
  ctx: QueryCtx,
  { user, program }: Athlete,
  template: Doc<'program_templates'>,
  session: Doc<'gpp_workout_sessions'> | null
): Promise<ResolvedRow[]> {
  if (session) {
    const exercises = await loadTemplateExercises(ctx, [template], [session])
    return sessionDosedRows(session, template.exercises, exercises)
  }
  const equipment = workoutEquipment(user, program.equipmentSetup)
  const [exercises, profile] = await Promise.all([
    loadTemplateExercises(ctx, [template], [], equipment),
    athleteDoseProfile(ctx, user._id, program, template.phase),
  ])
  return dosedRows(template, exercises, profile, {}, equipment)
}

/**
 * A day as the workout screen runs it: warm-up first, in template order and
 * never moved, then the main exercises in the athlete's saved order. `index`
 * is the template index the app stores in exerciseOrder.
 */
export function dayExercises(
  rows: readonly ResolvedRow[],
  savedOrder: number[] | undefined
): DayExercises {
  const nameAt = (index: number) => rows[index].exercise?.name ?? 'Unknown exercise'
  const warmup = rows.flatMap((row, index) =>
    isWarmupExercise(row) ? [{ exerciseId: row.exerciseId, name: nameAt(index) }] : []
  )
  const main = normalizeExerciseOrder(savedOrder, rows).map((index) => ({
    index,
    exerciseId: rows[index].exerciseId,
    name: nameAt(index),
  }))
  return { warmup, main }
}

/** none: no workout there. finished: done for where the athlete is now, so not one to offer again. */
export const statusValidator = v.union(
  v.literal('none'),
  v.literal('not_started'),
  v.literal('in_progress'),
  v.literal('finished')
)

/** The athlete's open workout, paused ones included. */
export const openSession = (ctx: QueryCtx, user: Doc<'users'>) =>
  ctx.db
    .query('gpp_workout_sessions')
    .withIndex('by_user_status', (q) => q.eq('userId', user._id).eq('status', 'in_progress'))
    .first()
