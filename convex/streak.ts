import { v } from 'convex/values'
import type { Doc } from './_generated/dataModel'
import { mutation } from './_generated/server'
import { readStreak, streakOf, type Streak, type StreakHold, type StreakInput } from '../lib/streak'
import { localDayArgs } from '../lib/weeksOnPlan'
import { athleteToday, isoDate, isRealDate, possibleDay, type AthleteDay } from './athleteClock'
import { requireCurrentUser } from './authHelpers'
import { PEAK_SETTINGS } from './peakSettings'
import { loadProgramCompletion } from './programCompletion'
import { addDays, calendarWeeks, parseDate } from './trainingDays'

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

type ProgramStreakArgs = [
  program: Doc<'user_programs'>,
  intake: Doc<'intake_responses'> | null,
  sessions: readonly Doc<'gpp_workout_sessions'>[],
  localDay: LocalDay,
]

/**
 * The free days before the athlete's date, and the date, as a hold: a plan built
 * for a date has no workout on them. The full plan after it keeps `targetDate`
 * and `cycleStartedAt`, so the week stays held once `weekPlan` is gone.
 */
function heldForDate({ targetDate, weekPlan, cycleStartedAt }: Doc<'user_programs'>): StreakHold[] {
  if (!targetDate || (!weekPlan && cycleStartedAt === undefined)) return []
  const date = parseDate(targetDate)
  return [
    {
      from: isoDate(addDays(date, -PEAK_SETTINGS.freeDaysBeforeDate)),
      until: isoDate(addDays(date, 1)),
    },
  ]
}

function streakInput(...[program, intake, sessions, localDay]: ProgramStreakArgs): StreakInput {
  const { timezoneOffsetMinutes } = localDay
  return {
    completedAt: sessions.map((s) => s.completedAt ?? s.startedAt),
    workoutsPerWeek:
      intake?.selectedTrainingDays?.length || (intake?.preferredTrainingDaysPerWeek ?? 3),
    plannedInWeek: calendarWeeks(program, intake, { sessions, timezoneOffsetMinutes })?.due,
    holds: [...(program.streakHolds ?? []), ...heldForDate(program)],
    ...localDay,
  }
}

/** The athlete's streak, from the program's finished workouts (lib/streak). */
export function programStreak(...args: ProgramStreakArgs): Streak {
  return streakOf(streakInput(...args))
}

/**
 * The streak, and what to ask about it: the first day of the weeks that put the
 * fire out, until the athlete says whether they were hurt or away. An answer from
 * before it went out was about another fire.
 */
export function programFire(...args: ProgramStreakArgs): {
  streak: Streak
  askAway: string | null
} {
  const { streak, wentOut } = readStreak(streakInput(...args))
  const answered = args[0].streakAwayAnsweredOn
  const asked = !!wentOut && !!answered && answered >= wentOut.on
  return { streak, askAway: wentOut && !asked ? wentOut.from : null }
}

/** On hold now: the last hold has no day back yet. */
export function isHeld(holds: readonly StreakHold[] | undefined): boolean {
  return !!holds?.some((hold) => hold.until === undefined)
}

/**
 * The holds once the athlete says they're hurt or away today, or back. A tap that
 * arrives late and is older than the last thing they said changes nothing.
 */
export function holdsAfter(
  holds: readonly StreakHold[],
  held: boolean,
  today: string
): StreakHold[] {
  const open = holds.find((hold) => hold.until === undefined)
  if (held === !!open) return [...holds]
  const lastSaid =
    open?.from ??
    holds
      .flatMap(({ until }) => until ?? [])
      .sort()
      .at(-1)
  // A day of slack: further west, the same day can still be yesterday
  if (lastSaid && today < isoDate(addDays(parseDate(lastSaid), -1))) return [...holds]
  if (!open) return [...holds, { from: today }]
  // Back the same day (or further west than where it began): it held nothing
  const others = holds.filter((hold) => hold !== open)
  return today > open.from ? [...others, { from: open.from, until: today }] : others
}

/** The athlete's local date when they tapped, for a tap that can arrive days later. */
function tappedOn({ today, timezoneOffsetMinutes }: LocalDay): string {
  const now = athleteToday(possibleDay({ timezoneOffsetMinutes }))
  const earliest = isoDate(addDays(now, -LATEST_ARRIVAL_DAYS))
  return isRealDate(today) && today >= earliest && today < isoDate(now) ? today : isoDate(now)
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
    await ctx.db.patch(program._id, {
      streakHolds: holdsAfter(
        program.streakHolds ?? [],
        held,
        tappedOn({ today, timezoneOffsetMinutes })
      ),
      updatedAt: Date.now(),
    })
    return null
  },
})

/**
 * The answer to "Were you hurt or away?", asked once when the fire went out. Yes
 * holds the weeks since the first short one, which gives the number back.
 */
export const answerAway = mutation({
  args: {
    away: v.boolean(),
    /** The fire they were asked about: the calendar's `askAway`. */
    about: v.string(),
    today: v.string(),
    timezoneOffsetMinutes: v.number(),
    expectedClerkId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, { away, about, today, timezoneOffsetMinutes, expectedClerkId }) => {
    const user = await requireCurrentUser(ctx, expectedClerkId)
    const program = await ctx.db
      .query('user_programs')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .first()
    if (!program) throw new Error('No program found')
    const tapped = tappedOn({ today, timezoneOffsetMinutes })
    const [intake, { everFinished }] = await Promise.all([
      ctx.db.get(program.intakeResponseId),
      loadProgramCompletion(ctx, program),
    ])
    const { askAway } = programFire(
      program,
      intake?.userId === user._id ? intake : null,
      everFinished,
      localDayOf({ today: tapped, timezoneOffsetMinutes })
    )
    // Answered already, lit again since, or an old answer about another fire
    if (askAway !== about) return null
    await ctx.db.patch(program._id, {
      streakAwayAnsweredOn: tapped,
      ...(away && {
        streakHolds: [...(program.streakHolds ?? []), { from: about, until: tapped }],
      }),
      updatedAt: Date.now(),
    })
    return null
  },
})
