import { v } from 'convex/values'
import type { Doc } from './_generated/dataModel'
import { mutation } from './_generated/server'
import { streakOf, type Streak, type StreakHold } from '../lib/streak'
import { localDayArgs } from '../lib/weeksOnPlan'
import { athleteToday, isoDate, isRealDate, possibleDay, type AthleteDay } from './athleteClock'
import { requireCurrentUser } from './authHelpers'
import { addDays, calendarWeeks } from './trainingDays'

/** A tap made offline keeps its own date for this long. */
const LATEST_ARRIVAL_DAYS = 14

type LocalDay = { today: string; timezoneOffsetMinutes: number }

/** The athlete's day as the streak reads it. Without a real date, the server's. */
export function localDayOf({ today, timezoneOffsetMinutes }: AthleteDay): LocalDay {
  if (!today || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return localDayArgs()
  const offset = Number.isFinite(timezoneOffsetMinutes) ? (timezoneOffsetMinutes ?? 0) : 0
  // Real offsets run from UTC-12 to UTC+14
  return { today, timezoneOffsetMinutes: Math.min(720, Math.max(-840, offset)) }
}

/** The athlete's streak, from the program's finished workouts (lib/streak). */
export function programStreak(
  program: Doc<'user_programs'>,
  intake: Doc<'intake_responses'> | null,
  sessions: readonly Doc<'gpp_workout_sessions'>[],
  localDay: LocalDay
): Streak {
  const { timezoneOffsetMinutes } = localDay
  return streakOf({
    completedAt: sessions.map((s) => s.completedAt ?? s.startedAt),
    workoutsPerWeek:
      intake?.selectedTrainingDays?.length || (intake?.preferredTrainingDaysPerWeek ?? 3),
    plannedInWeek: calendarWeeks(program, intake, { sessions, timezoneOffsetMinutes })?.due,
    holds: program.streakHolds,
    ...localDay,
  })
}

/** The holds once the athlete says they're hurt or away today, or back. */
export function holdsAfter(
  holds: readonly StreakHold[],
  held: boolean,
  today: string
): StreakHold[] {
  const open = holds.find((hold) => hold.until === undefined)
  if (held === !!open) return [...holds]
  if (!open) return [...holds, { from: today }]
  // Back the same day (or further west than where it began): it held nothing
  const others = holds.filter((hold) => hold !== open)
  return today > open.from ? [...others, { from: open.from, until: today }] : others
}

/**
 * Puts the streak on hold from the day the athlete tapped, or takes it off. Saying
 * the same thing twice changes nothing. The workouts stay where they are.
 */
export const setHold = mutation({
  args: {
    held: v.boolean(),
    /** The athlete's local date when they tapped, YYYY-MM-DD: it can arrive days later. */
    today: v.string(),
    timezoneOffsetMinutes: v.number(),
    // The account it is for, so one saved late can't land on another.
    expectedClerkId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, { held, today, timezoneOffsetMinutes, expectedClerkId }) => {
    const user = await requireCurrentUser(ctx, expectedClerkId)
    const program = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()
    if (!program) throw new Error('No program found')
    const now = athleteToday(possibleDay({ timezoneOffsetMinutes }))
    const earliest = isoDate(addDays(now, -LATEST_ARRIVAL_DAYS))
    const tapped =
      isRealDate(today) && today >= earliest && today < isoDate(now) ? today : isoDate(now)
    await ctx.db.patch(program._id, {
      streakHolds: holdsAfter(program.streakHolds ?? [], held, tapped),
      updatedAt: Date.now(),
    })
    return null
  },
})
