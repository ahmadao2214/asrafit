/** The assistant's wider reads: the plan by date, past workouts, and form tips. */
import { v } from 'convex/values'
import type { Doc } from './_generated/dataModel'
import { internalQuery, type QueryCtx } from './_generated/server'
import { requireAssistantAccess } from './assistantAccess'
import { athleteDate, athleteDayArgs, athleteToday, isRealDate, isoDate } from './athleteClock'
import { slotKey } from './blockCompletion'
import {
  assistantAthlete,
  athlete,
  loggedLifts,
  loggedValidator,
  openSession,
  phaseValidator,
  resolvedRows,
  slotValidator,
  statusValidator,
  weekdayOf,
  workoutOn,
} from './chatHandsCore'
import { ExerciseUnavailable } from './exerciseSelection'
import { estimateSessionMinutes } from './intensityScaling'
import { isPhaseUnlocked } from './phaseUnlocks'
import { loadProgramCompletion } from './programCompletion'
import { addDays, parseDate, trainingSchedule } from './trainingDays'
import { localDayOf, weeksOnPlanOf } from './userPrograms'
import { moveWindow, slotDates } from './workoutCalendar'
import { dateToDayNumber } from '../lib/weeksOnPlan'
import { coachingCues } from '../lib/workoutScreens'

const DAY_MS = 24 * 60 * 60 * 1000
const dateRange = { from: v.optional(v.string()), to: v.optional(v.string()) }

/** `to` included, at most `most` days. Null when they aren't dates or run backwards. */
function datesAsked(from: string, to: string, most: number) {
  if (!isRealDate(from) || !isRealDate(to) || to < from) return null
  const last = isoDate(addDays(parseDate(from), most - 1))
  return { from, to: to < last ? to : last }
}

const daysFrom = (date: string, days: number) => isoDate(addDays(parseDate(date), days))

/** Why there is nothing to list, so an empty answer is never read as a rest. */
const rangeReason = v.union(v.literal('ok'), v.literal('bad_dates'), v.literal('no_program'))

const scheduled = v.object({
  date: v.string(),
  weekday: v.string(),
  /** A phase not open yet: nothing else is said about it. */
  locked: v.boolean(),
  slot: v.union(slotValidator, v.null()),
  name: v.union(v.string(), v.null()),
  minutes: v.union(v.number(), v.null()),
  status: v.union(statusValidator, v.null()),
  /** The dates it can move to, or null when it has to stay. */
  canMove: v.union(v.object({ from: v.string(), to: v.string() }), v.null()),
})

export const readSchedule = internalQuery({
  args: { ...athlete, ...athleteDayArgs, ...dateRange },
  returns: v.object({
    reason: rangeReason,
    from: v.union(v.string(), v.null()),
    to: v.union(v.string(), v.null()),
    workouts: v.array(scheduled),
  }),
  handler: async (ctx, args) => {
    const found = await assistantAthlete(ctx, args.clerkId)
    const { from = isoDate(athleteToday(args)) } = args
    const range = datesAsked(from, args.to ?? daysFrom(from, 13), 42)
    const nothing = { from: null, to: null, workouts: [] }
    if (!found) return { reason: 'no_program' as const, ...nothing }
    if (!range) return { reason: 'bad_dates' as const, ...nothing }
    const { user, program } = found

    const completion = await loadProgramCompletion(ctx, program)
    const schedule = trainingSchedule(program, completion.intake)
    const dates = slotDates(program, schedule, completion, args)
    const open = await openSession(ctx, user)
    const inRange = schedule.slots
      .map((slot) => ({ slot, date: dates.shown(slot) }))
      .filter(({ date }) => date >= range.from && date <= range.to)
      .sort((a, b) => (a.date < b.date ? -1 : 1))

    const workouts = await Promise.all(
      inRange.map(async ({ slot, date }) => {
        const weekday = weekdayOf(date)
        if (!isPhaseUnlocked(program, slot.phase)) {
          const nothing = { slot: null, name: null, minutes: null, status: null, canMove: null }
          return { date, weekday, locked: true, ...nothing }
        }
        const workout = workoutOn(completion, slot, open)
        if (!workout) return null
        const { template, session, status } = workout
        // An open workout holds every repeat of it where it is, as the app does
        const fixed = status === 'finished' || open?.templateId === template._id
        const window = moveWindow(date, schedule, args)
        const canMove =
          !fixed && window.from <= window.to && !(window.from === date && window.to === date)
        return {
          date,
          weekday,
          locked: false,
          slot,
          name: template.name,
          minutes: await minutesOf(ctx, found, template, { session, week: slot.week }),
          status,
          canMove: canMove ? { from: window.from, to: window.to } : null,
        }
      })
    )
    return {
      reason: 'ok' as const,
      ...range,
      workouts: workouts.filter((workout) => workout !== null),
    }
  },
})

/** One unavailable workout must not hide the rest, as on the calendar. */
async function minutesOf(
  ...[ctx, who, template, at]: Parameters<typeof resolvedRows>
): Promise<number> {
  try {
    return estimateSessionMinutes(await resolvedRows(ctx, who, template, at))
  } catch (error) {
    if (error instanceof ExerciseUnavailable) return template.estimatedDurationMinutes
    throw error
  }
}

const pastWorkout = v.object({
  date: v.string(),
  name: v.string(),
  phase: v.union(phaseValidator, v.null()),
  minutes: v.union(v.number(), v.null()),
  /** A finished workout done again. */
  redo: v.boolean(),
  lifts: loggedValidator,
})

/**
 * What the athlete did, by date. It stays readable after a new cycle locks its
 * phase again: it is their own log, not the plan.
 */
export const readHistory = internalQuery({
  args: { ...athlete, ...athleteDayArgs, ...dateRange },
  returns: v.object({
    reason: rangeReason,
    from: v.union(v.string(), v.null()),
    to: v.union(v.string(), v.null()),
    workouts: v.array(pastWorkout),
    /** Of the whole plan, whatever dates were asked for. */
    finishedInPlan: v.union(v.number(), v.null()),
    weeksOnPlan: v.union(v.number(), v.null()),
  }),
  handler: async (ctx, args) => {
    const found = await assistantAthlete(ctx, args.clerkId)
    const today = isoDate(athleteToday(args))
    const localDay = localDayOf({ ...args, today })
    const { to = today } = args
    const range = datesAsked(args.from ?? daysFrom(to, -27), to, 84)
    const nothing = { from: null, to: null, workouts: [], finishedInPlan: null, weeksOnPlan: null }
    if (!found) return { reason: 'no_program' as const, ...nothing }
    if (!range) return { reason: 'bad_dates' as const, ...nothing }
    const { user, program } = found

    // Midnight on the athlete's clock
    const startOf = (date: string) =>
      dateToDayNumber(date) * DAY_MS + localDay.timezoneOffsetMinutes * 60_000
    const sessions = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_completedAt_startedAt', (q) =>
        q
          .eq('userId', user._id)
          .gte('completedAt', startOf(range.from))
          .lt('completedAt', startOf(range.to) + DAY_MS)
      )
      .order('desc')
      .filter((q) => q.eq(q.field('status'), 'completed'))
      .collect()

    const intake = await ctx.db.get(program.intakeResponseId)
    const inPlan = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
      .filter((q) => q.eq(q.field('status'), 'completed'))
      .collect()
    return {
      reason: 'ok' as const,
      ...range,
      workouts: await Promise.all(sessions.map((session) => pastWorkoutOf(ctx, session, localDay))),
      finishedInPlan: inPlan.length,
      weeksOnPlan: weeksOnPlanOf(program, intake, inPlan, localDay),
    }
  },
})

async function pastWorkoutOf(
  ctx: QueryCtx,
  session: Doc<'gpp_workout_sessions'>,
  day: { timezoneOffsetMinutes: number }
) {
  const template = session.templateSnapshot ?? (await ctx.db.get(session.templateId))
  const seconds = session.totalDurationSeconds
  return {
    date: isoDate(athleteDate(session.completedAt ?? session.startedAt, day)),
    name: template?.name ?? 'Workout',
    phase: template?.phase ?? null,
    minutes: seconds === undefined ? null : Math.max(1, Math.round(seconds / 60)),
    redo: session.redo ?? false,
    lifts: await loggedLifts(ctx, session),
  }
}

/** Library text, the same for everyone, so it isn't tied to an unlocked phase. */
export const readExercise = internalQuery({
  args: { ...athlete, exerciseId: v.id('exercises') },
  returns: v.object({ name: v.union(v.string(), v.null()), tips: v.array(v.string()) }),
  handler: async (ctx, args) => {
    await requireAssistantAccess(ctx, args.clerkId)
    const exercise = await ctx.db.get(args.exerciseId)
    return { name: exercise?.name ?? null, tips: coachingCues(exercise?.instructions) }
  },
})
