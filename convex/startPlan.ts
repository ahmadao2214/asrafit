/**
 * What starting a workout now would do, decided once for every screen that
 * shows its dose: whether it is a Redo, the schedule cascade a future workout
 * triggers, and the slot (and so the week) it lands in. `startSession`
 * applies this plan; the preview and Today read the same plan, so the sets
 * they show are the sets Start allocates.
 */
import type { QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import type { LayoutSlot } from './blockCompletion'
import { loadProgramCompletion, type ProgramCompletion } from './programCompletion'
import { athleteToday, type AthleteDay } from './athleteClock'
import { hasDayRecord, trainingSchedule, type WorkoutSlot } from './trainingDays'
import { DEFAULT_WEEKS_PER_PHASE, mapUserWeekToTemplateWeek } from './weekMapping'
import { athleteDoseProfile } from './doses'
import type { DoseProfile } from './intensityScaling'

/** The slot overrides a start would save, and the record they replace. */
export interface StartCascade {
  existingOverride: Doc<'user_schedule_overrides'> | null
  slotOverrides: Doc<'user_schedule_overrides'>['slotOverrides']
  affectedSlots: number
}

export interface StartPlan {
  completion: ProgramCompletion
  /** Done for where the athlete is now: logged, fills no slot (see isWorkoutDone). */
  redo: boolean
  /** The schedule change Start makes first, or null when it changes nothing. */
  cascade: StartCascade | null
  /** The slot the session fills (a Redo: the latest one due), undefined if none holds it. */
  slot: LayoutSlot | undefined
  /** The template week (1-4) whose sets the session gets. */
  doseWeek: number
}

/**
 * Starting a workout scheduled later than today moves it to today's slot and
 * shifts the workouts in between down one slot ("Start = Swap"). Not over a
 * done slot or one moved to another date, and never when it would hand a
 * finished session to a different slot. Null when nothing moves.
 */
async function cascadeFor(
  ctx: QueryCtx,
  program: Doc<'user_programs'>,
  templateId: Id<'program_templates'>,
  completion: ProgramCompletion,
  day: AthleteDay
): Promise<StartCascade | null> {
  const intake = await ctx.db.get(program.intakeResponseId)
  if (!intake) return null

  // The athlete's today, on their clock (see athleteClock)
  const today = athleteToday(day)
  const existingOverride = completion.override

  // Today's slot, with the calendar's own mapping
  const schedule = trainingSchedule(program, intake)
  const todaySlot = schedule.slotOn(today)
  if (!todaySlot) return null
  const todayIndex = schedule.position(todaySlot)

  const { workoutAt: getTemplateForSlot, defaultAt: defaultTemplateForSlot } = completion

  // Which slot currently holds the selected workout
  const selectedIndex = schedule.slots.findIndex(
    (slot) => getTemplateForSlot(slot)?._id.toString() === templateId.toString()
  )

  // Only a workout scheduled after today cascades
  if (selectedIndex <= todayIndex) return null

  const slotsInRange = schedule.slots.slice(todayIndex, selectedIndex + 1)

  // Don't cascade over a workout that's done, or over one the athlete moved
  // to another date on the calendar: the cascade follows slot order, not
  // dates, so it would undo the move (a workout moved onto today could land
  // back off it, or one swapped away could land in the past)
  const movedSlots = new Set(
    (existingOverride?.dateOverrides ?? []).map((o) => `${o.phase}-${o.week}-${o.day}`)
  )
  if (
    slotsInRange.some(
      (slot) =>
        completion.isSlotDone(slot) || movedSlots.has(`${slot.phase}-${slot.week}-${slot.day}`)
    )
  ) {
    return null
  }

  const rangeTemplates = slotsInRange.map((slot) => getTemplateForSlot(slot))

  // Today's slot gets the selected workout; each later slot the one before it
  const newAssignments: { slot: WorkoutSlot; templateId: Id<'program_templates'> }[] = [
    { slot: slotsInRange[0], templateId },
  ]
  for (let i = 1; i < slotsInRange.length; i++) {
    const previous = rangeTemplates[i - 1]
    if (previous) newAssignments.push({ slot: slotsInRange[i], templateId: previous._id })
  }

  // A shift only rewrites its own range. Older swaps outside it can still
  // determine which occurrence a completed session belongs to.
  const newSlotOverrides = (existingOverride?.slotOverrides ?? []).filter((o) => {
    // A slot changed days dropped has no place in the order, but its side of a swap stays
    if (hasDayRecord(program) && o.day > schedule.workoutsInWeek(o)) return true
    const index = schedule.position(o)
    return index < todayIndex || index > selectedIndex
  })
  for (const assignment of newAssignments) {
    if (defaultTemplateForSlot(assignment.slot)?._id.toString() === assignment.templateId) continue
    newSlotOverrides.push({ ...assignment.slot, templateId: assignment.templateId })
  }

  // Never hand a finished session to a different slot (see keepsDone)
  if (!completion.keepsDone(newSlotOverrides)) return null

  return {
    existingOverride,
    slotOverrides: newSlotOverrides,
    affectedSlots: slotsInRange.length,
  }
}

/**
 * The plan for starting this workout now. Pass `skipCascade` as Start does,
 * and the completion if it is loaded.
 */
export async function planStart(
  ctx: QueryCtx,
  program: Doc<'user_programs'>,
  template: Pick<Doc<'program_templates'>, '_id' | 'phase' | 'week' | 'day'>,
  day: AthleteDay,
  options: { skipCascade?: boolean; completion?: ProgramCompletion } = {}
): Promise<StartPlan> {
  const completion = options.completion ?? (await loadProgramCompletion(ctx, program))
  // A workout already done for where the athlete is now is a Redo: logged,
  // but it doesn't fill a slot or move the program forward
  const redo = completion.isWorkoutDone(template._id)
  const cascade = options.skipCascade
    ? null
    : await cascadeFor(ctx, program, template._id, completion, day)
  const slot = completion.slotFor(template._id, { redo, overrides: cascade?.slotOverrides })
  const weeksPerPhase = program.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE
  return {
    completion,
    redo,
    cascade,
    slot,
    doseWeek: slot ? mapUserWeekToTemplateWeek(slot.week, weeksPerPhase) : template.week,
  }
}

/**
 * The profile a session of this workout started now records: the athlete's
 * dose profile and the week of the slot it lands in (see planStart).
 */
export async function startDoseProfile(
  ctx: QueryCtx,
  userId: Id<'users'>,
  program: Doc<'user_programs'>,
  template: Pick<Doc<'program_templates'>, '_id' | 'phase' | 'week' | 'day'>,
  day: AthleteDay,
  options: { skipCascade?: boolean; completion?: ProgramCompletion } = {}
): Promise<{
  plan: StartPlan
  profile: DoseProfile & { doseVersion: number; templateWeek: number }
}> {
  const [plan, profile] = await Promise.all([
    planStart(ctx, program, template, day, options),
    athleteDoseProfile(ctx, userId, program, template.phase),
  ])
  return { plan, profile: { ...profile, templateWeek: plan.doseWeek } }
}
