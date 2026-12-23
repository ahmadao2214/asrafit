/**
 * The changes an assistant can make to the plan beyond swap and reorder
 * (convex/chatHands.ts). Each works out its change with the same function the
 * app uses, so the two follow one set of rules.
 */
import { v } from 'convex/values'
import { internalMutation, internalQuery, type QueryCtx } from './_generated/server'
import { possibleDay, type AthleteDay } from './athleteClock'
import {
  agreed,
  athlete,
  commitChange,
  commitResult,
  previewChange,
  refuse,
  slotValidator,
  weekdayOf,
  type Athlete,
  type PlanChange,
} from './chatHandsCore'
import type { WorkoutSlot } from './trainingDays'
import { planMove, saveMove } from './workoutCalendar'

/** Checked by `onAthletesDay`: a call without it is refused with a reason. */
const clock = { timezoneOffsetMinutes: v.optional(v.number()) }

/**
 * For a change that depends on today: the server's clock at the athlete's
 * offset. Without an offset some place has it is refused, never read as UTC.
 */
function onAthletesDay<Args extends { timezoneOffsetMinutes?: number }, Shown extends object>(
  plan: (
    ctx: QueryCtx,
    who: Athlete,
    args: Args,
    day: AthleteDay
  ) => ReturnType<PlanChange<Args, Shown>>
): PlanChange<Args, Shown> {
  return async (ctx, who, args) => {
    const day = possibleDay(args)
    return day.today ? await plan(ctx, who, args, day) : refuse('no_timezone')
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MOVE TO A DATE
// ─────────────────────────────────────────────────────────────────────────────

const moveArgs = { slot: slotValidator, date: v.string(), ...clock }

const planMoveTo = onAthletesDay(
  async (
    ctx,
    { program }: Athlete,
    { slot, date }: { slot: WorkoutSlot; date: string; timezoneOffsetMinutes?: number },
    day
  ) => {
    const move = await planMove(ctx, program, slot, date, day)
    if (!move.ok) return refuse(move.reason)
    const { completion, fromDate, toDate, swappedWith } = move
    const template = completion.workoutAt(slot)
    if (!template) return refuse('empty_slot')

    const goes = (name: string | null, from: string, to: string) => ({
      name,
      from: { date: from, weekday: weekdayOf(from) },
      to: { date: to, weekday: weekdayOf(to) },
    })
    const other = swappedWith && completion.workoutAt(swappedWith)
    return {
      ok: true as const,
      shown: {
        workout: goes(template.name, fromDate, toDate),
        tradesWith: swappedWith && goes(other?.name ?? null, toDate, fromDate),
      },
      state: [completion.override?.updatedAt, template._id, other?._id],
      write: (ctx) => saveMove(ctx, program, move),
    }
  }
)

export const previewMove = internalQuery({
  args: { ...athlete, ...moveArgs },
  handler: (ctx, args) => previewChange(ctx, 'move', args, planMoveTo),
})

export const commitMove = internalMutation({
  args: { ...athlete, ...moveArgs, ...agreed },
  returns: commitResult,
  handler: (ctx, args) => commitChange(ctx, 'move', args, planMoveTo),
})
