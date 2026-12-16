/**
 * What starting a workout now would do, decided once for every screen that
 * shows its dose: whether it is a Redo, the schedule cascade a future workout
 * triggers, and the slot (and so the week) it lands in. `startSession`
 * applies this plan; the preview and Today read the same plan, so the sets
 * they show are the sets Start allocates.
 */
import type { QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { slotOnDate, type LayoutSlot } from './blockCompletion'
import { loadProgramCompletion, type ProgramCompletion } from './programCompletion'
import { athleteToday, type AthleteDay } from './athleteClock'
import { getWorkoutForDate } from './workoutCalendar'
import { DEFAULT_WEEKS_PER_PHASE, mapUserWeekToTemplateWeek } from './weekMapping'
import { athleteDoseProfile } from './doses'
import type { DoseProfile } from './intensityScaling'

type CalendarPhase = 'GPP' | 'SPP' | 'SSP'

interface WorkoutSlot {
  phase: CalendarPhase
  week: number
  day: number
}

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

  const trainingDays =
    intake.selectedTrainingDays ??
    DEFAULT_TRAINING_DAYS[intake.preferredTrainingDaysPerWeek] ??
    DEFAULT_TRAINING_DAYS[3]

  // The athlete's today, on their clock (see athleteClock)
  const today = athleteToday(day)
  const weeksPerPhase = program.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE

  const existingOverride = await ctx.db
    .query('user_schedule_overrides')
    .withIndex('by_user_program', (q) => q.eq('userProgramId', program._id))
    .first()

  // Today's slot, with the calendar's own mapping
  const todaySlot = slotOnDate(program, (anchor) =>
    getWorkoutForDate(anchor, trainingDays, today, weeksPerPhase)
  )
  if (!todaySlot) return null

  const workoutsPerWeek = trainingDays.length
  const todayIndex = getAbsoluteIndex(todaySlot, workoutsPerWeek, weeksPerPhase)

  const allTemplates = await ctx.db
    .query('program_templates')
    .withIndex('by_category_skill', (q) =>
      q.eq('gppCategoryId', program.gppCategoryId).eq('skillLevel', program.skillLevel)
    )
    .collect()

  const templateLookup = new Map<string, (typeof allTemplates)[0]>()
  for (const t of allTemplates) templateLookup.set(`${t.phase}-${t.week}-${t.day}`, t)

  // Current slot assignments, overrides applied
  const slotOverrides = existingOverride?.slotOverrides ?? []
  // A slot the athlete swapped can hold a workout of the level they had then:
  // it moves with the rest. Only a deleted workout has no document
  const byId = new Map(allTemplates.map((t) => [t._id.toString(), t]))
  const otherIds = [...new Set(slotOverrides.map((o) => o.templateId))].filter(
    (id) => !byId.has(id.toString())
  )
  for (const doc of await Promise.all(otherIds.map((id) => ctx.db.get(id))))
    if (doc) byId.set(doc._id.toString(), doc)
  const overrideLookup = new Map<string, string>()
  for (const override of slotOverrides) {
    overrideLookup.set(
      `${override.phase}-${override.week}-${override.day}`,
      override.templateId.toString()
    )
  }

  // A slot's default workout, as the calendar maps it: with fewer or more
  // than four weeks a phase, user weeks map to template weeks
  const defaultTemplateForSlot = (slot: WorkoutSlot) =>
    templateLookup.get(
      `${slot.phase}-${mapUserWeekToTemplateWeek(slot.week, weeksPerPhase)}-${slot.day}`
    )
  const getTemplateForSlot = (slot: WorkoutSlot) => {
    const overrideId = overrideLookup.get(`${slot.phase}-${slot.week}-${slot.day}`)
    // An override whose workout was deleted falls back to the default, as
    // Today and completion read it: otherwise the shift would save one
    // workout into two slots
    return (overrideId ? byId.get(overrideId) : undefined) ?? defaultTemplateForSlot(slot)
  }

  // Which slot currently holds the selected workout
  let selectedSlot: WorkoutSlot | null = null
  for (const phase of PHASE_ORDER) {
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
  const newAssignments: { slot: WorkoutSlot; templateId: string }[] = [
    { slot: slotsInRange[0], templateId: templateId.toString() },
  ]
  for (let i = 1; i < slotsInRange.length; i++) {
    const previous = rangeTemplates[i - 1]
    if (previous)
      newAssignments.push({ slot: slotsInRange[i], templateId: previous._id.toString() })
  }

  const newSlotOverrides = slotOverrides.filter((o) => {
    const index = getAbsoluteIndex(
      { phase: o.phase as CalendarPhase, week: o.week, day: o.day },
      workoutsPerWeek,
      weeksPerPhase
    )
    return index < todayIndex || index > selectedIndex
  })
  for (const assignment of newAssignments) {
    if (defaultTemplateForSlot(assignment.slot)?._id.toString() === assignment.templateId) continue
    const assigned = byId.get(assignment.templateId)
    if (assigned) {
      newSlotOverrides.push({
        phase: assignment.slot.phase,
        week: assignment.slot.week,
        day: assignment.slot.day,
        templateId: assigned._id,
      })
    }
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
