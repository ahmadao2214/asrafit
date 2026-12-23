/**
 * The changes an assistant can make to the plan beyond swap and reorder
 * (convex/chatHands.ts). Each works out its change with the same function the
 * app uses, so the two follow one set of rules.
 */
import { v } from 'convex/values'
import type { Doc } from './_generated/dataModel'
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server'
import { athleteToday, isoDate, possibleDay, type AthleteDay } from './athleteClock'
import { slotKey } from './blockCompletion'
import {
  agreed,
  athlete,
  commitChange,
  commitResult,
  hasSlot,
  openSession,
  previewChange,
  refuse,
  resolvedRows,
  setupShown,
  setupValidator,
  slotValidator,
  WEEKDAYS,
  weekdayOf,
  type Athlete,
  type PlanChange,
} from './chatHandsCore'
import { ExerciseUnavailable } from './exerciseSelection'
import { isPhaseUnlocked } from './phaseUnlocks'
import { loadProgramCompletion } from './programCompletion'
import { focusRefusal, saveTodayFocus, todayWorkoutFor } from './scheduleOverrides'
import { trainingSchedule, type WorkoutSlot } from './trainingDays'
import {
  answersValidator,
  areTrainingDays,
  loadAthlete,
  MAX_ANSWERS,
  planFor,
  writePlan,
  type ConflictAnswer,
  type TrainingDaysPreview,
} from './trainingDaysChange'
import { saveEquipmentSetup } from './userPrograms'
import { planMove, saveMove, slotDates } from './workoutCalendar'
import {
  BODYWEIGHT_SETUP,
  GYM_SETUP,
  HOME_GEAR,
  type EquipmentPreset,
  type EquipmentSetup,
} from '../lib/trainingEquipment'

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

// ─────────────────────────────────────────────────────────────────────────────
// TRAINING DAYS
// ─────────────────────────────────────────────────────────────────────────────

const daysArgs = { days: v.array(v.string()), answers: answersValidator, ...clock }

/** A workout's date with its weekday, which an assistant gets wrong by itself. */
const dated = (date: string) => ({ date, weekday: weekdayOf(date) })

/** What new days do, as the sheet in the app says it, in names rather than numbers. */
function daysShown(preview: TrainingDaysPreview) {
  const { waitsForCheckIn, firstWeek, phaseTotal } = preview
  const totals = {
    days: preview.days.map((day) => WEEKDAYS[day]),
    workoutsPerWeek: preview.workoutsPerWeek,
    workoutsInPhase: phaseTotal.workouts,
    waitsForCheckIn,
  }
  // It starts with a phase the athlete hasn't opened, so its workouts stay unnamed
  if (waitsForCheckIn) return totals
  return {
    ...totals,
    startsOn: firstWeek.startDate,
    phaseEndsOn: phaseTotal.endDate,
    firstWeek: preview.workouts.map(({ name, date, weekday, change, previousWeekday }) => ({
      name,
      date,
      weekday: WEEKDAYS[weekday],
      change,
      previousWeekday: previousWeekday === null ? null : WEEKDAYS[previousWeekday],
    })),
    leavesFirstWeek: preview.leaving.map(({ name }) => name),
    /** Moved or swapped workouts that stay where the athlete put them, or were kept. */
    movedOrSwapped: preview.exceptions.map(({ week, name, date, moved, swapped }) => ({
      week,
      name,
      ...dated(date),
      moved,
      swapped,
    })),
    questions: preview.conflicts.map((conflict) => ({
      id: conflict.id,
      week: conflict.week,
      workouts: conflict.workouts.map(({ name, movedTo, swapped, reason, takenBy }) => ({
        name,
        movedTo: movedTo && dated(movedTo),
        swapped,
        reason,
        takenBy,
      })),
      answers: conflict.answers.map(({ answer, week, otherWeeks }) => ({
        answer,
        week: week.map(({ name, date }) => ({ name, ...dated(date) })),
        otherWeeks: otherWeeks.map((w) => ({ week: w.week, name: w.name, ...dated(w.date) })),
      })),
    })),
  }
}

const planDays = onAthletesDay(
  async (
    ctx,
    { user }: Athlete,
    args: { days: string[]; answers?: ConflictAnswer[]; timezoneOffsetMinutes?: number },
    day
  ) => {
    const found = await loadAthlete(ctx, user)
    if (!found.program) return refuse(found.reason)
    const days = args.days.map((name) => (WEEKDAYS as readonly string[]).indexOf(name))
    if (!areTrainingDays(days)) return refuse('bad_days')
    const { answers = [] } = args
    if (answers.length > MAX_ANSWERS) return refuse('bad_answers')

    const plan = await planFor(ctx, found, { days, answers, ...day })
    if (!plan.write) return refuse('no_change')
    const shown = daysShown(plan.preview)
    if (plan.preview.conflicts.length > 0) return refuse('unanswered', shown)
    return {
      ok: true as const,
      shown,
      state: plan.preview.fingerprint,
      write: (ctx) => writePlan(ctx, found.program, plan),
    }
  }
)

export const previewTrainingDays = internalQuery({
  args: { ...athlete, ...daysArgs },
  handler: (ctx, args) => previewChange(ctx, 'training_days', args, planDays),
})

export const commitTrainingDays = internalMutation({
  args: { ...athlete, ...daysArgs, ...agreed },
  returns: commitResult,
  handler: (ctx, args) => commitChange(ctx, 'training_days', args, planDays),
})

// ─────────────────────────────────────────────────────────────────────────────
// EQUIPMENT
// ─────────────────────────────────────────────────────────────────────────────

const equipmentArgs = { setup: setupValidator.fields.setup, gear: v.optional(v.array(v.string())) }

async function planEquipment(
  ctx: QueryCtx,
  who: Athlete,
  { setup, gear = [] }: { setup: EquipmentPreset; gear?: string[] }
) {
  const { program } = who
  const known: readonly string[] = HOME_GEAR
  if (gear.some((item) => !known.includes(item))) return refuse('unknown_gear')
  if (setup === 'home' && gear.length === 0) return refuse('no_gear')
  if (setup !== 'home' && gear.length > 0) return refuse('gear_only_at_home')

  const presets = { gym: GYM_SETUP, bodyweight: BODYWEIGHT_SETUP }
  const chosen = setup === 'home' ? { mode: setup, gear } : presets[setup]
  const before = setupShown(program.equipmentSetup)
  const after = setupShown(chosen)
  if (JSON.stringify(before) === JSON.stringify(after)) return refuse('no_change')
  return {
    ok: true as const,
    shown: { before, after, nextWorkout: await nextWorkoutWith(ctx, who, chosen) },
    write: (ctx: MutationCtx) => saveEquipmentSetup(ctx, program, chosen),
  }
}

/** What the setup changes in the next workout not yet started, or null when none is left. */
async function nextWorkoutWith(ctx: QueryCtx, who: Athlete, equipmentSetup: EquipmentSetup) {
  const { user, program } = who
  const [completion, open] = await Promise.all([
    loadProgramCompletion(ctx, program),
    openSession(ctx, user),
  ])
  const running = open && completion.openSlot(open)
  const schedule = trainingSchedule(program, completion.intake)
  const { planned } = slotDates(program, schedule, completion, {})
  const next = schedule.slots
    .filter(
      (slot) =>
        slot.phase === program.currentPhase &&
        slot.week >= program.currentWeek &&
        !completion.isSlotDone(slot) &&
        !(running && slotKey(running) === slotKey(slot)) &&
        completion.workoutAt(slot)
    )
    .sort((a, b) => (planned(a) < planned(b) ? -1 : 1))[0]
  if (!next) return null

  const template = completion.workoutAt(next)!
  const rowsWith = (setup: EquipmentSetup | undefined) =>
    resolvedRows(ctx, { user, program: { ...program, equipmentSetup: setup } }, template, {
      week: next.week,
    })
  try {
    const now = await rowsWith(program.equipmentSetup)
    const then = await rowsWith(equipmentSetup)
    return {
      slot: next,
      name: template.name,
      changes: then.flatMap(({ exercise, equipmentChange }, i) => {
        const before = now[i].exercise?.name
        const after = exercise?.name
        // No replacement: the exercise stays, and the athlete can't do it as planned
        const stillNeeds =
          equipmentChange && !equipmentChange.replacementName ? equipmentChange.missing : []
        return before === after && stillNeeds.length === 0 ? [] : [{ before, after, stillNeeds }]
      }),
    }
  } catch (error) {
    if (error instanceof ExerciseUnavailable)
      return { slot: next, name: template.name, changes: null }
    throw error
  }
}

export const previewEquipment = internalQuery({
  args: { ...athlete, ...equipmentArgs },
  handler: (ctx, args) => previewChange(ctx, 'equipment', args, planEquipment),
})

export const commitEquipment = internalMutation({
  args: { ...athlete, ...equipmentArgs, ...agreed },
  returns: commitResult,
  handler: (ctx, args) => commitChange(ctx, 'equipment', args, planEquipment),
})

// ─────────────────────────────────────────────────────────────────────────────
// TODAY'S PICK
// ─────────────────────────────────────────────────────────────────────────────

const todayArgs = { slot: v.optional(slotValidator), ...clock }

const planToday = onAthletesDay(
  async (
    ctx,
    who: Athlete,
    { slot }: { slot?: WorkoutSlot; timezoneOffsetMinutes?: number },
    day
  ) => {
    const { user, program } = who
    // The workout under way is today's until it ends, whatever is picked
    if (await openSession(ctx, user)) return refuse('in_progress')
    const completion = await loadProgramCompletion(ctx, program)
    if (slot && !isPhaseUnlocked(program, slot.phase)) return refuse('locked')
    const picked = slot && hasSlot(who, completion, slot) ? completion.workoutAt(slot) : undefined
    if (slot && !picked) return refuse('empty_slot')
    const refusal = picked && focusRefusal(program, completion, picked, slot)
    if (refusal) return refuse(refusal)

    // What Today shows now, and what it would show, worked out by Today itself
    const showing = (pick?: Doc<'program_templates'> | null) =>
      todayWorkoutFor(ctx, user.clerkId, {
        ...day,
        namesSlot: true,
        pick: pick === undefined ? undefined : (pick?._id ?? null),
      })
    const [now, then] = await Promise.all([showing(), showing(picked ?? null)])
    if (picked ? now?._isFocusOverride && now._id === picked._id : !now?._isFocusOverride) {
      return refuse('no_change')
    }
    if (picked && !(then?._id === picked._id && then.slot && slotKey(then.slot) === slotKey(slot!)))
      return refuse('unavailable')
    const named = (workout: typeof now) => workout && { name: workout.name, slot: workout.slot }
    return {
      ok: true as const,
      // With the day: a yes given last night doesn't pick for this morning
      shown: { date: isoDate(athleteToday(day)), before: named(now), after: named(then) },
      state: [completion.override?.updatedAt, now?._id, then?._id],
      write: (ctx) => saveTodayFocus(ctx, program, completion.override, picked?._id),
    }
  }
)

export const previewToday = internalQuery({
  args: { ...athlete, ...todayArgs },
  handler: (ctx, args) => previewChange(ctx, 'today', args, planToday),
})

export const commitToday = internalMutation({
  args: { ...athlete, ...todayArgs, ...agreed },
  returns: commitResult,
  handler: (ctx, args) => commitChange(ctx, 'today', args, planToday),
})
