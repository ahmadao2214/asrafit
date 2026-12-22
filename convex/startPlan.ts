/**
 * What starting a workout now would do, decided once for every screen that
 * shows its dose: whether it is a Redo, the schedule cascade a future workout
 * triggers, and the slot (and so the week) it lands in. `startSession`
 * applies this plan; the preview and Today read the same plan, so the sets
 * they show are the sets Start allocates.
 */
import type { QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { ConvexError } from 'convex/values'
import {
  SLOT_MOVED_MESSAGE,
  slotOnDate,
  type LayoutSlot,
  type WorkoutSlot,
} from './blockCompletion'
import { isPhaseUnlocked, PHASE_LOCKED_MESSAGE } from './phaseUnlocks'
import { loadProgramCompletion, type ProgramCompletion } from './programCompletion'
import { athleteToday, type AthleteDay } from './athleteClock'
import { getWorkoutForDate } from './workoutCalendar'
import { DEFAULT_WEEKS_PER_PHASE, mapUserWeekToTemplateWeek } from './weekMapping'
import { athleteDoseProfile } from './doses'
import type { DoseProfile } from './intensityScaling'

type CalendarPhase = WorkoutSlot['phase']

const PHASE_ORDER: CalendarPhase[] = ['GPP', 'SPP', 'SSP']

export const DEFAULT_TRAINING_DAYS: Record<number, number[]> = {
  1: [1],
  2: [1, 4],
  3: [1, 3, 5],
  4: [1, 2, 4, 5],
  5: [1, 2, 3, 4, 5],
  6: [1, 2, 3, 4, 5, 6],
  7: [0, 1, 2, 3, 4, 5, 6],
}

function getAbsoluteIndex(
  slot: WorkoutSlot,
  workoutsPerWeek: number,
  weeksPerPhase: number
): number {
  const phaseIdx = PHASE_ORDER.indexOf(slot.phase)
  return (
    phaseIdx * weeksPerPhase * workoutsPerWeek + (slot.week - 1) * workoutsPerWeek + (slot.day - 1)
  )
}

/** The slot overrides a start would save, and the record they replace. */
export interface StartCascade {
  existingOverride: Doc<'user_schedule_overrides'> | null
  slotOverrides: Doc<'user_schedule_overrides'>['slotOverrides']
  affectedSlots: number
  /** Today's slot, which takes the started workout. */
  startsIn: WorkoutSlot
}

export interface StartPlan {
  completion: ProgramCompletion
  /**
   * Already done: logged, fills no slot. With a slot named, that slot is done;
   * without one, the workout is for where the athlete is now (isWorkoutDone).
   */
  redo: boolean
  /** The schedule change Start makes first, or null when it changes nothing. */
  cascade: StartCascade | null
  /** The slot the session fills (a Redo: the latest one due), undefined if none holds it. */
  slot: LayoutSlot | undefined
  /** The template week (1-4) whose sets the session gets. */
  doseWeek: number
}

/**
 * The slot a start names, checked: in an unlocked phase of this program and
 * holding that workout now. A done one is fine: starting it is a Redo of it.
 */
export function requireSlot(
  program: Doc<'user_programs'>,
  completion: ProgramCompletion,
  slot: WorkoutSlot,
  templateId: Id<'program_templates'>
): LayoutSlot {
  if (!isPhaseUnlocked(program, slot.phase)) throw new ConvexError(PHASE_LOCKED_MESSAGE)
  const held = completion.slotHolding(slot, templateId)
  if (!held) throw new ConvexError(SLOT_MOVED_MESSAGE)
  return held
}

/**
 * Starting a workout scheduled later than today moves it to today's slot and
 * shifts the workouts in between down one slot ("Start = Swap"). Not over a
 * done slot or one moved to another date, and never when it would hand a
 * finished session to a different slot. Null when nothing moves. The workout
 * comes from the slot named, or from the first one that holds it.
 */
async function cascadeFor(
  ctx: QueryCtx,
  program: Doc<'user_programs'>,
  templateId: Id<'program_templates'>,
  completion: ProgramCompletion,
  day: AthleteDay,
  opened?: LayoutSlot
): Promise<StartCascade | null> {
  const intake = await ctx.db.get(program.intakeResponseId)
  if (!intake) return null

  const trainingDays =
    intake.selectedTrainingDays ??
    DEFAULT_TRAINING_DAYS[intake.preferredTrainingDaysPerWeek] ??
    DEFAULT_TRAINING_DAYS[3]

  // The athlete's today, on their clock (see athleteClock)
  const today = athleteToday(day)
  const weeksPerPhase = program.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE

  const existingOverride = completion.override

  // Today's slot, with the calendar's own mapping
  const todaySlot = slotOnDate(program, (anchor) =>
    getWorkoutForDate(anchor, trainingDays, today, weeksPerPhase)
  )
  if (!todaySlot) return null

  const workoutsPerWeek = trainingDays.length
  const todayIndex = getAbsoluteIndex(todaySlot, workoutsPerWeek, weeksPerPhase)

  const { workoutAt: getTemplateForSlot, defaultAt: defaultTemplateForSlot } = completion

  // Which slot currently holds the selected workout
  let selectedSlot: WorkoutSlot | null = null
  if (opened && opened.day <= workoutsPerWeek) {
    selectedSlot = { ...opened, phase: opened.phase as CalendarPhase }
  }
  for (const phase of opened ? [] : PHASE_ORDER) {
    for (let week = 1; week <= weeksPerPhase && !selectedSlot; week++) {
      for (let d = 1; d <= workoutsPerWeek; d++) {
        const slot: WorkoutSlot = { phase, week, day: d }
        if (getTemplateForSlot(slot)?._id.toString() === templateId.toString()) {
          selectedSlot = slot
          break
        }
      }
    }
    if (selectedSlot) break
  }
  if (!selectedSlot) return null

  // Only a workout scheduled after today cascades
  const selectedIndex = getAbsoluteIndex(selectedSlot, workoutsPerWeek, weeksPerPhase)
  if (selectedIndex <= todayIndex) return null

  const allSlots: WorkoutSlot[] = []
  for (const phase of PHASE_ORDER)
    for (let week = 1; week <= weeksPerPhase; week++)
      for (let d = 1; d <= workoutsPerWeek; d++) allSlots.push({ phase, week, day: d })
  const slotsInRange = allSlots.slice(todayIndex, selectedIndex + 1)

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
    const index = getAbsoluteIndex(
      { phase: o.phase as CalendarPhase, week: o.week, day: o.day },
      workoutsPerWeek,
      weeksPerPhase
    )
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
    startsIn: slotsInRange[0],
  }
}

/**
 * The plan for starting this workout now. Pass `skipCascade` as Start does,
 * and the completion if it is loaded. `slot` is the copy the athlete opened
 * (see slotHolding): the start is about that copy and no other.
 */
export async function planStart(
  ctx: QueryCtx,
  program: Doc<'user_programs'>,
  template: Pick<Doc<'program_templates'>, '_id' | 'phase' | 'week' | 'day'>,
  day: AthleteDay,
  options: { skipCascade?: boolean; completion?: ProgramCompletion; slot?: LayoutSlot } = {}
): Promise<StartPlan> {
  const completion = options.completion ?? (await loadProgramCompletion(ctx, program))
  const opened = options.slot
  // A copy already done is a Redo, and with no slot named so is a workout done
  // for where the athlete is now: logged, but it doesn't fill a slot or move
  // the program forward
  const redo = opened ? completion.isSlotDone(opened) : completion.isWorkoutDone(template._id)
  const cascade = options.skipCascade
    ? null
    : await cascadeFor(ctx, program, template._id, completion, day, opened)
  const slot = opened
    ? { ...opened, ...cascade?.startsIn }
    : completion.slotFor(template._id, { redo, overrides: cascade?.slotOverrides })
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
  options: { skipCascade?: boolean; completion?: ProgramCompletion; slot?: LayoutSlot } = {}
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
