/**
 * Changing an athlete's training days: what a choice would do, and saving it
 * (docs/profile-progression/TRAINING_DAYS.md).
 *
 * `planTrainingDaysChange` works out both. The preview shows its answer; the
 * save runs it again on the data as it is then, and writes only if that is
 * still the answer the athlete saw. Dates come from convex/trainingDays.ts.
 */
import { v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { mutation, query, type QueryCtx } from './_generated/server'
import { athleteDayArgs, athleteToday, isoDate, type AthleteDay } from './athleteClock'
import { getCurrentUser, requireCurrentUser } from './authHelpers'
import { slotKey, type SlotRef } from './blockCompletion'
import { loadProgramCompletion } from './programCompletion'
import {
  addDays,
  daySetAt,
  daySets,
  intakeDays,
  isBefore,
  nextDays,
  parseDate,
  PHASES,
  trainingSchedule,
  type DaysIntake,
  type DaysProgram,
  type Phase,
  type ProgramWeek,
  type TrainingDaySet,
  type TrainingSchedule,
  type WorkoutSlot,
} from './trainingDays'
import { MAX_DAY_SKEW_MS } from './userPrograms'

type TemplateId = Id<'program_templates'>
type SlotOverride = Doc<'user_schedule_overrides'>['slotOverrides'][number]
type DateOverride = NonNullable<Doc<'user_schedule_overrides'>['dateOverrides']>[number]
type Workout = { templateId: TemplateId; name: string }

/**
 * What to do with a moved or swapped workout its week has no room for.
 * - `keep`: it keeps its place, and the week's last other workout makes way.
 *   Where only its date was taken, the two trade places, as in Program.
 * - `plan`: the week follows the new days. The move or the swap is undone.
 */
export type ConflictChoice = 'keep' | 'plan'
export type ConflictAnswer = { id: string; answer: ConflictChoice }

/** Everything a change depends on. */
export type ChangeInput = {
  program: DaysProgram &
    Pick<Doc<'user_programs'>, 'currentWeek' | 'currentDay' | 'reassessmentPendingForPhase'>
  intake: DaysIntake
  /** One to seven different days, sorted. */
  days: readonly number[]
  answers: readonly ConflictAnswer[]
  /** The athlete's date, YYYY-MM-DD. */
  today: string
  isDone: (slot: WorkoutSlot) => boolean
  /** Weeks of the current phase with any finished workout, planned or extra. */
  finishedWeeks: ReadonlySet<number>
  /** Weeks of the current phase with a workout under way or paused. */
  openWeeks: ReadonlySet<number>
  /** The workout a slot holds without a swap. */
  defaultAt: (slot: SlotRef) => Workout | undefined
  workoutById: (id: TemplateId) => Workout | undefined
  /** The swaps in effect; a saved one can be unavailable. */
  activeSwaps: readonly SlotOverride[]
  slotOverrides: readonly SlotOverride[]
  dateOverrides: readonly DateOverride[]
}

/** The athlete's moves (slot to date) and swaps (slot to workout). */
type Overrides = { moves: Map<string, string>; swaps: Map<string, TemplateId> }

/** A week whose moved or swapped workouts don't all fit the new days. */
type OverrideConflict = ProgramWeek & {
  /** The same question keeps its id; other days or other workouts make another. */
  id: string
  /** The moved or swapped workouts that don't fit. */
  workouts: {
    week: number
    day: number
    name: string | null
    movedTo: string | null
    swapped: boolean
    /** `no_slot`: the week has fewer workouts. `date_taken`: `takenBy` is on its date. */
    reason: 'no_slot' | 'date_taken'
    takenBy: string | null
  }[]
  /** The week as each answer would leave it. */
  answers: { answer: ConflictChoice; week: (Workout & { day: number; date: string })[] }[]
}

const NEXT_PHASE: Record<Phase, Phase> = { GPP: 'SPP', SPP: 'SSP', SSP: 'GPP' }

const sameDays = (a: readonly number[], b: readonly number[]) =>
  sorted(a).join() === sorted(b).join()
const sorted = (days: readonly number[]) => [...days].sort((a, b) => a - b)
const sameWeek = (a: ProgramWeek, b: ProgramWeek) => a.phase === b.phase && a.week === b.week
const isoAfter = (iso: string, days: number) => isoDate(addDays(parseDate(iso), days))
const weekdayOf = (iso: string) => parseDate(iso).getDay()

/** One to seven different whole numbers from 0 to 6. */
export const areTrainingDays = (days: readonly number[]) =>
  days.length > 0 &&
  new Set(days).size === days.length &&
  days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)

/** A short check that two answers are the same. Not a security measure (FNV-1a, twice). */
function fingerprintOf(value: unknown): string {
  const text = JSON.stringify(value)
  const hash = (seed: number) => {
    let h = seed
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
    return (h >>> 0).toString(36)
  }
  return `${hash(0x811c9dc5)}-${hash(0x9747b28c)}`
}

/** The days in force today, and the ones already chosen for later, soonest first. */
export function trainingDaysNow(program: DaysProgram, intake: DaysIntake, today: string) {
  const sets = daySets(program)
  const days = sets.findLast((set) => set.startDate <= today)?.days ?? intakeDays(intake)
  const waiting: {
    days: number[]
    phase: Phase | null
    week: number | null
    /** Null until the check-in that starts the next phase sets it. */
    startDate: string | null
  }[] = []
  let last = days
  sets.forEach((set, i) => {
    const replaced = sets.slice(i + 1).some((later) => later.startDate <= set.startDate)
    if (set.startDate <= today || replaced || sameDays(set.days, last)) return
    waiting.push({
      days: sorted(set.days),
      phase: set.phase,
      week: set.week,
      startDate: set.startDate,
    })
    last = set.days
  })
  const next = nextDays(program)
  if (next && !sameDays(next, last))
    waiting.push({ days: sorted(next), phase: null, week: null, startDate: null })
  return { days: sorted(days), waiting }
}

/**
 * The first week of the current phase the new days can start in: nothing in it
 * is finished, paused or under way, and it starts after today. None after it
 * has a planned workout finished or one under way either, since the days carry
 * on through those too, and it isn't a week the program is part of the way
 * through. Undefined when the phase has no such week.
 */
function firstNewWeek(input: ChangeInput, schedule: TrainingSchedule): ProgramWeek | undefined {
  const { program, today } = input
  if (program.reassessmentPendingForPhase) return undefined
  const phase = program.currentPhase
  const moved = new Map(input.dateOverrides.map((o) => [slotKey(o), o.dateISO]))
  const slotsOf = (week: number) => schedule.slots.filter((s) => sameWeek(s, { phase, week }))
  let from = program.currentDay > 1 ? program.currentWeek + 1 : program.currentWeek
  for (let week = from; week <= schedule.weeksPerPhase; week++)
    if (input.openWeeks.has(week) || slotsOf(week).some(input.isDone)) from = week + 1
  for (let week = from; week <= schedule.weeksPerPhase; week++) {
    const slots = slotsOf(week)
    const dates = [
      ...slots.map((slot) => isoDate(schedule.dateOf(slot))),
      ...slots.flatMap((slot) => moved.get(slotKey(slot)) ?? []),
    ]
    if (!input.finishedWeeks.has(week) && dates.every((date) => date > today))
      return { phase, week }
  }
  return undefined
}

/**
 * The date the new week starts on: its first workout under the days now in
 * force, so the list runs from that weekday. Changing a change that hasn't
 * started keeps the date that one had, so going back to the old days puts
 * every workout back where it was.
 */
function startDateOf(input: ChangeInput, schedule: TrainingSchedule, first: ProgramWeek): string {
  const set = daySetAt(input.program, first)
  return set && sameWeek(set, first) && set.startDate > input.today
    ? set.startDate
    : isoDate(schedule.dateOf({ ...first, day: 1 }))
}

/**
 * The athlete's moves and swaps from the first new week on, fitted to the new
 * days. One stays while its slot is still there and, for a move, its date is
 * free. Any other is asked about, once a week, soonest first. Until it is
 * answered the result shows it kept.
 */
function fitOverrides(
  input: ChangeInput,
  before: TrainingSchedule,
  after: TrainingSchedule,
  first: ProgramWeek
) {
  const slots = after.slots.filter((slot) => !input.isDone(slot))
  // Dates are only compared within the phase, as Program does: the check-in
  // sets the dates of the next one
  const dated = slots.filter((slot) => slot.phase === first.phase)
  const planned = new Map(dated.map((slot) => [slotKey(slot), isoDate(after.dateOf(slot))]))
  const isNew = (slot: ProgramWeek) => !isBefore(slot, first)
  const wasPlanned = (slot: WorkoutSlot) => slot.day <= before.workoutsInWeek(slot)
  const inWeek = (week: ProgramWeek) => slots.filter((slot) => sameWeek(slot, week))

  const dateOf = (o: Overrides, slot: WorkoutSlot) =>
    o.moves.get(slotKey(slot)) ?? planned.get(slotKey(slot))!
  const workoutAt = (o: Overrides, slot: SlotRef) => {
    const swap = o.swaps.get(slotKey(slot))
    return (swap && input.workoutById(swap)) || input.defaultAt(slot)
  }
  /** The open workout on a date, other than `slot`'s own. */
  const holder = (o: Overrides, date: string, slot: WorkoutSlot) =>
    dated.find((other) => slotKey(other) !== slotKey(slot) && dateOf(o, other) === date)
  /** The first free date of a workout's own week: after its planned one, then before it. */
  const freeDate = (o: Overrides, slot: WorkoutSlot) => {
    const start = isoDate(after.weekStart(slot))
    const dates = Array.from({ length: 7 }, (_, i) => isoAfter(start, i))
    const own = planned.get(slotKey(slot))!
    return [...dates.filter((d) => d > own), ...dates.filter((d) => d < own)].find(
      (date) => date > input.today && !holder(o, date, slot)
    )
  }
  /** Put a workout back on its planned date, or on a free one if that is taken. */
  const settle = (o: Overrides, slot: WorkoutSlot) => {
    o.moves.delete(slotKey(slot))
    if (!holder(o, dateOf(o, slot), slot)) return
    const free = freeDate(o, slot)
    if (free) o.moves.set(slotKey(slot), free)
  }

  /** Slots with a move or a swap that the week no longer has. */
  const leavingIn = (o: Overrides, week: ProgramWeek): WorkoutSlot[] => {
    const count = before.workoutsInWeek(week)
    return Array.from({ length: count }, (_, i) => ({ ...week, day: i + 1 })).filter(
      (slot) =>
        slot.day > after.workoutsInWeek(week) &&
        (o.moves.has(slotKey(slot)) || o.swaps.has(slotKey(slot)))
    )
  }
  /**
   * Moved workouts whose date another one has. The first new week also looks
   * at the week before it: that one keeps its moves, and they can land on a
   * date the new days plan.
   */
  const clashesIn = (o: Overrides, week: ProgramWeek) =>
    dated
      .filter((s) => sameWeek(s, week) || (sameWeek(week, first) && !isNew(s)))
      .flatMap((slot) => {
        const date = o.moves.get(slotKey(slot))
        const other = date && holder(o, date, slot)
        return date && other && (isNew(slot) || isNew(other)) ? [{ slot, date, other }] : []
      })

  /** Undo a swap: every slot from the first new week on that traded workouts with it. */
  const undoSwap = (o: Overrides, slot: WorkoutSlot) => {
    let workout = o.swaps.get(slotKey(slot))
    o.swaps.delete(slotKey(slot))
    while (workout) {
      const homes = slots.filter(
        (s) => isNew(s) && o.swaps.has(slotKey(s)) && input.defaultAt(s)?.templateId === workout
      )
      const home = homes.find((s) => sameWeek(s, slot)) ?? homes[0]
      if (!home) return
      workout = o.swaps.get(slotKey(home))
      o.swaps.delete(slotKey(home))
    }
  }

  /** Give a workout whose slot is gone the place of one the athlete didn't touch. */
  const rehome = (o: Overrides, slot: WorkoutSlot, used: Set<string>) => {
    const workout = workoutAt(o, slot)
    const date = o.moves.get(slotKey(slot))
    o.moves.delete(slotKey(slot))
    o.swaps.delete(slotKey(slot))
    const week = inWeek(slot)
    if (!workout || week.some((s) => workoutAt(o, s)?.templateId === workout.templateId)) return
    const untouched = week.filter(
      (s) => !used.has(slotKey(s)) && !o.moves.has(slotKey(s)) && !o.swaps.has(slotKey(s))
    )
    const place = untouched.find((s) => dateOf(o, s) === date) ?? untouched[untouched.length - 1]
    if (!place) return
    used.add(slotKey(place))
    o.swaps.set(slotKey(place), workout.templateId)
    if (date && date !== dateOf(o, place) && !holder(o, date, place))
      o.moves.set(slotKey(place), date)
  }

  const apply = (from: Overrides, week: ProgramWeek, answer: ConflictChoice): Overrides => {
    const o = { moves: new Map(from.moves), swaps: new Map(from.swaps) }
    const leaving = leavingIn(o, week)
    if (answer === 'keep') {
      const used = new Set<string>()
      for (const slot of leaving) rehome(o, slot, used)
      for (const { slot, date } of clashesIn(o, week)) {
        const other = holder(o, date, slot)
        if (!other) continue
        if (!isNew(other)) settle(o, slot)
        else if (isNew(slot) && !holder(o, planned.get(slotKey(slot))!, slot))
          o.moves.set(slotKey(other), planned.get(slotKey(slot))!)
        else {
          const free = freeDate(o, other)
          if (free) o.moves.set(slotKey(other), free)
        }
      }
      return o
    }
    for (const slot of leaving) {
      o.moves.delete(slotKey(slot))
      undoSwap(o, slot)
    }
    for (let slot; (slot = clashesIn(o, week).find((c) => isNew(c.slot))?.slot);)
      o.moves.delete(slotKey(slot))
    if (week.phase !== first.phase) return o
    // Its planned date can hold a workout moved there from another week
    for (const slot of inWeek(week))
      if (!o.moves.has(slotKey(slot))) {
        const other = holder(o, dateOf(o, slot), slot)
        if (other && isNew(other)) settle(o, slot)
      }
    return o
  }

  const view = (o: Overrides, week: ProgramWeek) =>
    after.slots
      .filter((slot) => sameWeek(slot, week))
      .flatMap((slot) => {
        const workout = workoutAt(o, slot)
        const date = o.moves.get(slotKey(slot)) ?? isoDate(after.dateOf(slot))
        return workout ? [{ day: slot.day, ...workout, date }] : []
      })
  const saved = (o: Overrides) => JSON.stringify([[...o.moves].sort(), [...o.swaps].sort()])

  const active = new Set(input.activeSwaps.map((o) => `${slotKey(o)} ${o.templateId}`))
  let overrides: Overrides = {
    moves: new Map(
      input.dateOverrides
        .filter((o) => !input.isDone(o) && (!isNew(o) || wasPlanned(o)))
        .map((o) => [slotKey(o), o.dateISO])
    ),
    swaps: new Map(
      input.slotOverrides
        .filter((o) => isNew(o) && wasPlanned(o) && active.has(`${slotKey(o)} ${o.templateId}`))
        .map((o) => [slotKey(o), o.templateId])
    ),
  }
  const answers = new Map(input.answers.map(({ id, answer }) => [id, answer]))
  const conflicts: OverrideConflict[] = []
  // Without an override there is nothing to fit
  const weeksToFit = overrides.moves.size + overrides.swaps.size > 0 ? after.weeksPerPhase : 0
  for (const phase of PHASES.slice(PHASES.indexOf(first.phase)))
    for (let w = phase === first.phase ? first.week : 1; w <= weeksToFit; w++) {
      const week: ProgramWeek = { phase, week: w }
      const plan = apply(overrides, week, 'plan')
      // The calendar shows a later phase without its swaps, so there is
      // nothing the athlete could have seen to ask about
      const keep = phase === first.phase ? apply(overrides, week, 'keep') : plan
      if (saved(keep) === saved(plan)) {
        overrides = plan
        continue
      }
      const describe = (slot: WorkoutSlot) => ({
        week: slot.week,
        day: slot.day,
        name: workoutAt(overrides, slot)?.name ?? null,
        movedTo: overrides.moves.get(slotKey(slot)) ?? null,
        swapped: overrides.swaps.has(slotKey(slot)),
      })
      const workouts = [
        ...leavingIn(overrides, week).map((slot) => ({
          ...describe(slot),
          reason: 'no_slot' as const,
          takenBy: null,
        })),
        ...clashesIn(overrides, week).map(({ slot, other }) => ({
          ...describe(slot),
          reason: 'date_taken' as const,
          takenBy: workoutAt(overrides, other)?.name ?? null,
        })),
      ]
      const id = `${phase}-${w}-${fingerprintOf([input.days, workouts])}`
      const answer = answers.get(id)
      if (!answer)
        conflicts.push({
          id,
          ...week,
          workouts,
          answers: [
            { answer: 'keep' as const, week: view(keep, week) },
            { answer: 'plan' as const, week: view(plan, week) },
          ],
        })
      overrides = answer === 'plan' ? plan : keep
    }

  // Weeks before the first new one keep theirs exactly as saved. So does a
  // swap to a workout that is unavailable now, while its slot is there.
  const { moves, swaps } = overrides
  const parts = (key: string): WorkoutSlot => {
    const [phase, week, day] = key.split('-')
    return { phase: phase as Phase, week: Number(week), day: Number(day) }
  }
  const slotOverrides = input.slotOverrides.filter((o) => {
    if (!isNew(o) || swaps.get(slotKey(o)) === o.templateId) return true
    const unavailable = !active.has(`${slotKey(o)} ${o.templateId}`)
    const stillThere = wasPlanned(o) && o.day <= after.workoutsInWeek(o)
    return unavailable && stillThere && !swaps.has(slotKey(o))
  })
  const dateOverrides = input.dateOverrides.filter(
    (o) => !isNew(o) || moves.get(slotKey(o)) === o.dateISO
  )
  const has = (list: readonly SlotRef[], key: string) => list.some((o) => slotKey(o) === key)
  return {
    conflicts,
    view: (week: ProgramWeek) => view(overrides, week),
    slotOverrides: [
      ...slotOverrides,
      ...[...swaps]
        .filter(([key]) => !has(slotOverrides, key))
        .map(([key, templateId]) => ({ ...parts(key), templateId })),
    ],
    dateOverrides: [
      ...dateOverrides,
      ...[...moves]
        .filter(([key]) => isNew(parts(key)) && !has(dateOverrides, key))
        .map(([key, dateISO]) => ({ ...parts(key), dateISO })),
    ],
    /** Workouts of this phase the athlete placed by hand, from the first new week on. */
    exceptions: slots
      .filter((s) => s.phase === first.phase && isNew(s))
      .filter((s) => moves.has(slotKey(s)) || swaps.has(slotKey(s)))
      .flatMap((slot) => {
        const workout = workoutAt(overrides, slot)
        const moved = moves.has(slotKey(slot))
        const swapped = swaps.has(slotKey(slot))
        return workout
          ? [{ ...slot, ...workout, date: dateOf(overrides, slot), moved, swapped }]
          : []
      }),
  }
}

/** A week's workouts, each with its date, or only its weekday until one is known. */
type WeekWorkout = Workout & { day: number; weekday: number; date: string | null }

/** How a week changes, workout by workout. */
function compareWeeks(
  before: readonly WeekWorkout[],
  after: readonly WeekWorkout[],
  chosenDays: readonly number[]
) {
  // A workout still in its slot is itself; the rest are found by name
  const found = new Map<WeekWorkout, WeekWorkout>()
  const left = new Set(before)
  for (const sameSlot of [true, false])
    for (const workout of after) {
      const match = [...left].find(
        (w) => w.templateId === workout.templateId && (!sameSlot || w.day === workout.day)
      )
      if (!match || found.has(workout)) continue
      found.set(workout, match)
      left.delete(match)
    }
  return {
    workouts: after.map((workout) => {
      const was = found.get(workout)
      const same = was && was.weekday === workout.weekday && was.date === workout.date
      return {
        /** The chosen day this workout belongs to, 0=Sun to 6=Sat. */
        chosenDay: chosenDays[workout.day - 1],
        ...workout,
        change: !was ? ('added' as const) : same ? ('unchanged' as const) : ('moved' as const),
        /** For a moved workout, the weekday it was on. */
        previousWeekday: was && !same ? was.weekday : null,
      }
    }),
    leaving: [...left],
  }
}

/**
 * What choosing these days does: what the sheet shows, the questions still to
 * answer, and what a save writes. Changes nothing itself.
 */
export function planTrainingDaysChange(input: ChangeInput) {
  const { program, intake, today } = input
  const days = [...input.days]
  const schedule = trainingSchedule(program, intake)
  const phase = program.currentPhase
  const first = firstNewWeek(input, schedule)
  const next = nextDays(program)
  const current = trainingDaysNow(program, intake, today)

  if (!first) {
    const lastWeek = { phase, week: schedule.weeksPerPhase }
    const carried = schedule.trainingDays(lastWeek)
    const unchanged = sameDays(days, next ?? carried)
    const week: ProgramWeek = { phase: NEXT_PHASE[phase], week: 1 }
    // The earliest the check-in can start it, for the order of the days
    const phaseEnd = isoAfter(isoDate(schedule.weekStart(lastWeek)), 7)
    const start = phaseEnd > today ? phaseEnd : today
    const swaps = new Map(input.activeSwaps.map((o) => [slotKey(o), o.templateId]))
    const weekWith = (trainingDays: readonly number[]): WeekWorkout[] =>
      fromWeekday(trainingDays, weekdayOf(start)).flatMap((weekday, i) => {
        const slot = { ...week, day: i + 1 }
        const swap = swaps.get(slotKey(slot))
        const workout = (swap && input.workoutById(swap)) || input.defaultAt(slot)
        return workout ? [{ day: slot.day, ...workout, weekday, date: null }] : []
      })
    const shown = {
      waitsForCheckIn: true,
      firstWeek: { ...week, startDate: null, endDate: null },
      ...compareWeeks(
        weekWith(next ?? carried),
        weekWith(days),
        fromWeekday(days, weekdayOf(start))
      ),
      workoutsPerWeek: days.length,
      phaseTotal: { workouts: days.length * schedule.weeksPerPhase, endDate: null },
      conflicts: [],
      exceptions: [],
    }
    return {
      preview: {
        days,
        unchanged,
        ...shown,
        current,
        fingerprint: fingerprintOf([days, shown, program.trainingDaySets, next]),
      },
      write: unchanged
        ? null
        : { program: { nextPhaseDays: sameDays(days, carried) ? undefined : days } },
    }
  }

  const startDate = startDateOf(input, schedule, first)
  const weeksFrom = Array.from({ length: schedule.weeksPerPhase - first.week + 1 }, (_, i) => ({
    phase,
    week: first.week + i,
  }))
  const inForce = weeksFrom.every((week) => sameDays(schedule.trainingDays(week), days))
  const unchanged = inForce && (!next || sameDays(next, days))
  const entry: TrainingDaySet = { ...first, startDate, days }
  // An earlier choice for the next phase would outrank this newer one there
  const changed = {
    ...(inForce ? {} : { trainingDaySets: [...(program.trainingDaySets ?? []), entry] }),
    ...(unchanged ? {} : { nextPhaseDays: undefined }),
  }
  const after = trainingSchedule({ ...program, ...changed }, intake)

  const withWeekday = <T extends { date: string }>(workout: T) => ({
    ...workout,
    weekday: weekdayOf(workout.date),
  })
  const saved = fitOverrides({ ...input, answers: [] }, schedule, schedule, first)
  const show = (answers: readonly ConflictAnswer[]) => {
    const fitted = fitOverrides({ ...input, answers }, schedule, after, first)
    const lastDates = fitted.view({ phase, week: after.weeksPerPhase }).map((w) => w.date)
    return {
      fitted,
      shown: {
        waitsForCheckIn: false,
        firstWeek: { ...first, startDate, endDate: isoAfter(startDate, 6) },
        ...compareWeeks(
          saved.view(first).map(withWeekday),
          fitted.view(first).map(withWeekday),
          fromWeekday(days, weekdayOf(startDate))
        ),
        workoutsPerWeek: days.length,
        phaseTotal: {
          workouts: after.workoutsInPhase(phase),
          endDate: lastDates.sort().at(-1) ?? null,
        },
        conflicts: fitted.conflicts,
        exceptions: fitted.exceptions,
      },
    }
  }
  const { fitted, shown } = show(input.answers)
  // The answers aren't part of it: they come with the save, and what they
  // apply to is. Neither is today, unless it moves the first week.
  const unanswered = input.answers.length > 0 ? show([]).shown : shown
  const fingerprint = fingerprintOf([
    days,
    unanswered,
    program.trainingDaySets,
    next,
    input.slotOverrides.filter((o) => !isBefore(o, first)),
    input.dateOverrides.filter((o) => !isBefore(o, first)),
  ])
  return {
    preview: { days, unchanged, ...shown, current, fingerprint },
    write: unchanged
      ? null
      : {
          program: changed,
          overrides: { slotOverrides: fitted.slotOverrides, dateOverrides: fitted.dateOverrides },
        },
  }
}

/** Days in the order a week that starts on this weekday runs through them. */
const fromWeekday = (days: readonly number[], start: number) =>
  [...days].sort((a, b) => ((a - start + 7) % 7) - ((b - start + 7) % 7))

export type TrainingDaysPreview = ReturnType<typeof planTrainingDaysChange>['preview']

/** The athlete's program and what is done in it, or why there is none to change. */
async function loadAthlete(ctx: QueryCtx, user: Doc<'users'> | null) {
  if (!user) return { reason: 'signed_out' as const }
  const program = await ctx.db
    .query('user_programs')
    .withIndex('by_user', (q) => q.eq('userId', user._id))
    .first()
  const intake = program && (await ctx.db.get(program.intakeResponseId))
  if (!program || !user.intakeCompletedAt || intake?.userId !== user._id)
    return { reason: 'no_program' as const }
  if (program.pausedAt !== undefined) return { reason: 'program_paused' as const }
  return { user, program, intake }
}

/** The athlete's date. One far from now would let a change reach a week under way. */
function todayFor(day: AthleteDay): string {
  const today = athleteToday(day)
  const skew = Math.abs(today.getTime() - Date.now())
  return isoDate(skew <= MAX_DAY_SKEW_MS ? today : athleteToday({}))
}

async function planFor(
  ctx: QueryCtx,
  {
    user,
    program,
    intake,
  }: { user: Doc<'users'>; program: Doc<'user_programs'>; intake: DaysIntake },
  args: AthleteDay & { days: readonly number[]; answers?: readonly ConflictAnswer[] }
) {
  const [completion, open] = await Promise.all([
    loadProgramCompletion(ctx, program),
    // Paused workouts are still in progress
    ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_status', (q) => q.eq('userId', user._id).eq('status', 'in_progress'))
      .collect(),
  ])
  const phase = program.currentPhase
  const finishedWeeks = new Set<number>()
  for (let week = 1; week <= trainingSchedule(program, intake).weeksPerPhase; week++) {
    const inWeek = completion.sessions.some((s) =>
      s.scalingSnapshot?.slotKey?.startsWith(`${phase}-${week}-`)
    )
    const isDone = [1, 2, 3, 4, 5, 6, 7].some((day) => completion.isSlotDone({ phase, week, day }))
    if (inWeek || isDone) finishedWeeks.add(week)
  }
  const openWeeks = open
    .filter((session) => session.userProgramId === program._id)
    .map((session) => completion.openSlot(session))
    .flatMap((slot) => (slot?.phase === phase ? [slot.week] : []))
  const named = (template: Doc<'program_templates'> | undefined) =>
    template && { templateId: template._id, name: template.name }
  const templates = new Map(completion.templates.map((t) => [t._id, t]))
  return {
    completion,
    ...planTrainingDaysChange({
      program,
      intake,
      days: sorted(args.days),
      answers: args.answers ?? [],
      today: todayFor(args),
      isDone: completion.isSlotDone,
      finishedWeeks,
      openWeeks: new Set(openWeeks),
      defaultAt: (slot) => named(completion.defaultAt(slot)),
      workoutById: (id) => named(templates.get(id)),
      activeSwaps: completion.slotOverrides,
      slotOverrides: completion.override?.slotOverrides ?? [],
      dateOverrides: completion.override?.dateOverrides ?? [],
    }),
  }
}

/**
 * The athlete's training days now, and any change already waiting. Null when
 * signed out or without a program.
 */
export const getTrainingDays = query({
  args: athleteDayArgs,
  handler: async (ctx, args) => {
    const athlete = await loadAthlete(ctx, await getCurrentUser(ctx))
    if (!athlete.program) return null
    return trainingDaysNow(athlete.program, athlete.intake, todayFor(args))
  },
})

const choiceArgs = {
  /** One to seven different days, 0=Sun to 6=Sat, in any order. */
  days: v.array(v.number()),
  /** Answers to the preview's `conflicts`, by id. */
  answers: v.optional(
    v.array(v.object({ id: v.string(), answer: v.union(v.literal('keep'), v.literal('plan')) }))
  ),
  ...athleteDayArgs,
}

/** What saving these days would do. Pass the answers so far to get what is left to ask. */
export const previewTrainingDays = query({
  args: choiceArgs,
  handler: async (ctx, args) => {
    const athlete = await loadAthlete(ctx, await getCurrentUser(ctx))
    if (!athlete.program) return { status: 'unavailable' as const, reason: athlete.reason }
    if (!areTrainingDays(args.days)) return { status: 'invalid_days' as const }
    const { preview } = await planFor(ctx, athlete, args)
    return { status: 'ready' as const, preview }
  },
})

/**
 * Save the days the athlete previewed. Works the change out again and writes
 * it all, or, when it is no longer what they saw (`stale`) or a question is
 * open (`unanswered`), writes nothing and returns the new preview. Saving days
 * that are already in force writes nothing either, so a repeat is safe. Throws
 * when signed out, as every write does.
 */
export const saveTrainingDays = mutation({
  args: { ...choiceArgs, fingerprint: v.string() },
  handler: async (ctx, args) => {
    const athlete = await loadAthlete(ctx, await requireCurrentUser(ctx))
    if (!athlete.program) return { status: 'unavailable' as const, reason: athlete.reason }
    if (!areTrainingDays(args.days)) return { status: 'invalid_days' as const }
    const { user, program, intake } = athlete
    const { preview, write, completion } = await planFor(ctx, athlete, args)
    const { waitsForCheckIn, firstWeek, exceptions } = preview
    const saved = { status: 'saved' as const, waitsForCheckIn, firstWeek, exceptions }
    if (!write) return { ...saved, trainingDays: preview.current }
    if (preview.fingerprint !== args.fingerprint) return { status: 'stale' as const, preview }
    if (preview.conflicts.length > 0) return { status: 'unanswered' as const, preview }

    const now = Date.now()
    await ctx.db.patch(program._id, { ...write.program, updatedAt: now })
    const { override } = completion
    const overrides = 'overrides' in write ? write.overrides : undefined
    if (
      override &&
      overrides &&
      JSON.stringify([overrides.slotOverrides, overrides.dateOverrides]) !==
        JSON.stringify([override.slotOverrides, override.dateOverrides ?? []])
    )
      await ctx.db.patch(override._id, { ...overrides, updatedAt: now })
    const changed = { ...program, ...write.program }
    return { ...saved, trainingDays: trainingDaysNow(changed, intake, todayFor(args)) }
  },
})
