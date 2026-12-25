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
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server'
import { athleteDayArgs, athleteToday, isoDate, possibleDay, type AthleteDay } from './athleteClock'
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
  weekStartDate,
  type DaysIntake,
  type DaysProgram,
  type Phase,
  type ProgramWeek,
  type TrainingDaySet,
  type TrainingSchedule,
  type WorkoutSlot,
} from './trainingDays'
import { phaseAfter } from './weekPlan'

type TemplateId = Id<'program_templates'>
type SlotOverride = Doc<'user_schedule_overrides'>['slotOverrides'][number]
type DateOverride = NonNullable<Doc<'user_schedule_overrides'>['dateOverrides']>[number]
type Workout = { templateId: TemplateId; name: string }

/**
 * What to do with a moved or swapped workout its week has no room for.
 * - `keep`: it keeps its place, and the week's last other workout makes way:
 *   the two trade slots. Where only its date was taken, they trade dates.
 * - `plan`: the week follows the new days. The move or the swap is undone.
 */
export type ConflictChoice = 'keep' | 'plan'
export type ConflictAnswer = { id: string; answer: ConflictChoice }

/** Everything a change depends on. */
export type ChangeInput = {
  program: DaysProgram &
    Pick<
      Doc<'user_programs'>,
      '_id' | 'currentWeek' | 'currentDay' | 'phaseStartDate' | 'reassessmentPendingForPhase'
    >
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

/** Where open workouts were moved to. */
type SavedMoves = Pick<ChangeInput, 'dateOverrides' | 'isDone'>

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
  answers: {
    answer: ConflictChoice
    week: (Workout & { day: number; date: string })[]
    /** Workouts it changes in other weeks, such as the other side of a swap. */
    otherWeeks: (Workout & { week: number; day: number; date: string })[]
  }[]
}

const sameDays = (a: readonly number[], b: readonly number[]) =>
  sorted(a).join() === sorted(b).join()
const sorted = (days: readonly number[]) => [...days].sort((a, b) => a - b)
/** A week and the ones after it in its phase. */
const weeksFrom = ({ phase, week }: ProgramWeek, { weeksIn }: TrainingSchedule) =>
  Array.from({ length: weeksIn(phase) - week + 1 }, (_, i) => ({ phase, week: week + i }))
const sameWeek = (a: ProgramWeek, b: ProgramWeek) => a.phase === b.phase && a.week === b.week
const isoAfter = (iso: string, days: number) => isoDate(addDays(parseDate(iso), days))
const weekdayOf = (iso: string) => parseDate(iso).getDay()
const slotFrom = (key: string): WorkoutSlot => {
  const [phase, week, day] = key.split('-')
  return { phase: phase as Phase, week: Number(week), day: Number(day) }
}

/** One to seven different whole numbers from 0 to 6. */
export const areTrainingDays = (days: readonly number[]) =>
  days.length > 0 &&
  new Set(days).size === days.length &&
  days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)

/** A short check that two answers are the same. Not a security measure (FNV-1a, twice). */
export function fingerprintOf(value: unknown): string {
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
 * through. A week under days changed before starts on its recorded date, so it
 * is under way from then, even before its first workout. `fitsFrom` can put
 * the change off by a week. Undefined when the phase has no such week.
 */
function firstNewWeek(
  input: ChangeInput,
  schedule: TrainingSchedule,
  fitsFrom: (first: ProgramWeek) => boolean
): ProgramWeek | undefined {
  const { program, today } = input
  if (program.reassessmentPendingForPhase) return undefined
  const phase = program.currentPhase
  const weeks = schedule.weeksIn(phase)
  const moved = new Map(input.dateOverrides.map((o) => [slotKey(o), o.dateISO]))
  const slotsOf = (week: number) => schedule.slots.filter((s) => sameWeek(s, { phase, week }))
  let from = program.currentDay > 1 ? program.currentWeek + 1 : program.currentWeek
  for (let week = from; week <= weeks; week++)
    if (input.openWeeks.has(week) || slotsOf(week).some(input.isDone)) from = week + 1
  for (let week = from; week <= weeks; week++) {
    const slots = slotsOf(week)
    const dates = [
      weekStartDate(program, schedule, { phase, week }),
      ...slots.map((slot) => isoDate(schedule.dateOf(slot))),
      ...slots.flatMap((slot) => moved.get(slotKey(slot)) ?? []),
    ]
    const untouched = !input.finishedWeeks.has(week) && dates.every((date) => date > today)
    if (untouched && fitsFrom({ phase, week })) return { phase, week }
  }
  return undefined
}

/**
 * The slots that traded workouts with this one, itself first: the shortest
 * way round, since weeks can repeat a workout. Undefined when the trade isn't
 * whole, such as a swap whose other side was lost.
 */
function tradeOf(input: ChangeInput, swaps: Overrides['swaps'], start: WorkoutSlot) {
  const own = (slot: SlotRef) => input.defaultAt(slot)?.templateId
  const all = [...swaps.keys()].map(slotFrom).filter((slot) => slot.phase === start.phase)
  const near = (slot: SlotRef) => Math.abs(slot.week - start.week)
  all.sort((a, b) => near(a) - near(b))
  const seen = new Set([slotKey(start)])
  const paths = [[start]]
  for (const path of paths) {
    const workout = swaps.get(slotKey(path[path.length - 1]))
    if (workout === own(start)) return path
    for (const slot of all) {
      if (seen.has(slotKey(slot)) || own(slot) !== workout) continue
      seen.add(slotKey(slot))
      paths.push([...path, slot])
    }
  }
  return undefined
}

/**
 * A date for every open workout of the phase, no two the same. Weeks before
 * the first new one keep theirs, and so does a moved workout. One whose
 * planned date is taken gets the date the moved workout left, as when two
 * trade places in Program, or else a free one in its week: after its planned
 * date if there is one, then before it. The days kept free for the athlete's date
 * are not given out: with no other left, two workouts share a date.
 */
function placeWorkouts(
  slots: readonly WorkoutSlot[],
  planned: ReadonlyMap<string, string>,
  held: ReadonlySet<string>,
  moves: ReadonlyMap<string, string>,
  { weekStarts, reserved }: Pick<ReturnType<typeof datesHeld>, 'weekStarts' | 'reserved'>
) {
  const movedTo = new Map([...moves].map(([key, date]) => [date, key]))
  const dates = new Map<string, string>()
  const taken = new Set([...held, ...moves.values(), ...reserved])
  const assign = (key: string, date: string) => {
    dates.set(key, date)
    taken.add(date)
  }
  /**
   * From a taken date to the one its workout left, and on while that is taken
   * too. Workouts that only traded dates lead back to the first one.
   */
  const vacated = (from: string) => {
    let date = from
    while (!held.has(date) && movedTo.has(date)) {
      date = planned.get(movedTo.get(date)!)!
      if (date === from) break
    }
    return date
  }
  const waiting: { key: string; date: string }[] = []
  for (const slot of slots) {
    const key = slotKey(slot)
    const date = moves.get(key) ?? vacated(planned.get(key)!)
    if (moves.has(key) || !held.has(date)) assign(key, date)
    else waiting.push({ key, date })
  }
  for (const { key, date } of waiting) {
    // Its own week first. A week can be full because of a workout moved into
    // it: then the date that one left, or a free one there
    const from = [date]
    for (const near of from) {
      const start = weekStarts.findLast((week) => week <= near)!
      const week = Array.from({ length: 7 }, (_, i) => isoAfter(start, i))
      const free = [...week.filter((d) => d >= near), ...week].find((d) => !taken.has(d))
      if (free) {
        assign(key, free)
        break
      }
      for (const d of week) {
        const left = !held.has(d) && movedTo.has(d) ? vacated(d) : d
        if (!from.includes(left)) from.push(left)
      }
    }
    if (!dates.has(key)) assign(key, planned.get(key)!)
  }
  return dates
}

/**
 * The athlete's moves and swaps from the first new week on, fitted to the new
 * days. One stays while its slot is still there and, for a move, its date is
 * free. Any other is asked about, once a week, soonest first. Until it is
 * answered the result shows it kept. A week asked about keeps the workouts its
 * answer gave it, whatever is answered for a later one.
 *
 * A swap is always a whole trade: the slots it touches hold each other's
 * workouts. A slot the new days drop keeps its side in the record, unseen, so
 * if it comes back no workout is there twice.
 */
function fitOverrides(
  input: ChangeInput,
  before: TrainingSchedule,
  after: TrainingSchedule,
  first: ProgramWeek
) {
  const { phase } = first
  const isNew = (slot: ProgramWeek) => !isBefore(slot, first)
  const has = (schedule: TrainingSchedule, slot: WorkoutSlot) =>
    slot.day <= schedule.workoutsInWeek(slot)
  const own = (slot: SlotRef) => input.defaultAt(slot)?.templateId
  // Dates are only compared within the phase, as Program does: the check-in
  // sets the dates of the next one
  const slots = after.slots.filter((slot) => slot.phase === phase && isNew(slot))
  const planned = new Map(slots.map((slot) => [slotKey(slot), isoDate(after.dateOf(slot))]))
  const plannedOn = new Map(slots.map((slot) => [planned.get(slotKey(slot))!, slot]))
  const inWeek = (week: ProgramWeek) => after.slots.filter((slot) => sameWeek(slot, week))
  const { held, inPhase, ...weeks } = datesHeld(input, after, first)

  const workoutAt = (o: Overrides, slot: SlotRef) => {
    const swap = o.swaps.get(slotKey(slot))
    return (swap && input.workoutById(swap)) || input.defaultAt(slot)
  }
  const datesOf = (o: Overrides) => {
    const moves = new Map([...o.moves].filter(([key]) => planned.has(key)))
    return placeWorkouts(slots, planned, held, moves, weeks)
  }

  /** Slots with a move or a swap that the week no longer has. */
  const leavingIn = (o: Overrides, week: ProgramWeek): WorkoutSlot[] =>
    Array.from({ length: before.workoutsInWeek(week) }, (_, i) => ({ ...week, day: i + 1 })).filter(
      (slot) => !has(after, slot) && (o.moves.has(slotKey(slot)) || o.swaps.has(slotKey(slot)))
    )
  /** Workouts moved to a date the new days give to another one. */
  const clashesIn = (o: Overrides, week: ProgramWeek) =>
    inWeek(week).flatMap((slot) => {
      const other = plannedOn.get(o.moves.get(slotKey(slot)) ?? '')
      return !other || o.moves.has(slotKey(other)) ? [] : [{ slot, other }]
    })

  /** Give a workout whose slot leaves the place of one the athlete didn't touch. */
  const rehome = (o: Overrides, slot: WorkoutSlot) => {
    const key = slotKey(slot)
    const workout = workoutAt(o, slot)?.templateId
    const date = o.moves.get(key)
    o.moves.delete(key)
    const week = inWeek(slot)
    if (!workout || week.some((s) => workoutAt(o, s)?.templateId === workout)) return
    const untouched = week.filter((s) => !o.moves.has(slotKey(s)) && !o.swaps.has(slotKey(s)))
    const place = untouched.find((s) => planned.get(slotKey(s)) === date) ?? untouched.at(-1)
    if (!place) return
    o.swaps.set(slotKey(place), workout)
    o.swaps.set(key, own(place)!)
    if (date && date !== planned.get(slotKey(place)) && ![...datesOf(o).values()].includes(date))
      o.moves.set(slotKey(place), date)
  }

  /** Weeks a question was asked about, which stay as their answer left them. */
  const settled: ProgramWeek[] = []
  const canChange = (slot: WorkoutSlot) =>
    isNew(slot) && !settled.some((week) => sameWeek(week, slot))

  const apply = (from: Overrides, week: ProgramWeek, answer: ConflictChoice): Overrides => {
    const o = { moves: new Map(from.moves), swaps: new Map(from.swaps) }
    for (const slot of leavingIn(o, week)) {
      if (answer === 'keep') {
        rehome(o, slot)
        continue
      }
      o.moves.delete(slotKey(slot))
      // A trade with a week that stays as it is can't be undone
      const trade = o.swaps.has(slotKey(slot)) ? (tradeOf(input, o.swaps, slot) ?? [slot]) : []
      if (trade.every(canChange)) for (const side of trade) o.swaps.delete(slotKey(side))
    }
    // Sending one back can put it on the date of another
    if (answer === 'plan')
      for (let clash; (clash = clashesIn(o, week)[0]);) o.moves.delete(slotKey(clash.slot))
    return o
  }

  const view = (o: Overrides, week: ProgramWeek) => {
    const dates = datesOf(o)
    return inWeek(week)
      .flatMap((slot) => {
        const workout = workoutAt(o, slot)
        const date = dates.get(slotKey(slot))
        return workout && date ? [{ day: slot.day, ...workout, date }] : []
      })
      .sort((a, b) => (a.date < b.date ? -1 : 1))
  }
  /** What the athlete would see of the phase. */
  const seen = (o: Overrides) => {
    const dates = datesOf(o)
    return slots.map((slot) => `${dates.get(slotKey(slot))} ${workoutAt(o, slot)?.templateId}`)
  }
  /** Workouts of other weeks that are different under the other answer. */
  const otherWeeks = (o: Overrides, other: Overrides, week: ProgramWeek) => {
    const [dates, theirs] = [seen(o), seen(other)]
    const differs = new Set(slots.filter((_, i) => dates[i] !== theirs[i]).map(slotKey))
    return weeksFrom(first, after)
      .filter((w) => !sameWeek(w, week))
      .flatMap((w) => view(o, w).map((workout) => ({ week: w.week, ...workout })))
      .filter((workout) => differs.has(slotKey({ phase, ...workout })))
  }

  const active = new Set(input.activeSwaps.map((o) => `${slotKey(o)} ${o.templateId}`))
  const isActive = (o: SlotOverride) => active.has(`${slotKey(o)} ${o.templateId}`)
  let overrides: Overrides = {
    moves: new Map(
      input.dateOverrides
        .filter((o) => o.phase === phase && isNew(o) && has(before, o) && !held.has(o.dateISO))
        .map((o) => [slotKey(o), o.dateISO])
    ),
    swaps: new Map(
      input.slotOverrides
        .filter((o) => isActive(o) && own(o) !== o.templateId)
        .map((o) => [slotKey(o), o.templateId])
    ),
  }
  // The side of a trade a dropped slot kept is part of it; a leftover isn't
  for (const slot of [...overrides.swaps.keys()].map(slotFrom))
    if (isNew(slot) && !has(before, slot) && !tradeOf(input, overrides.swaps, slot))
      overrides.swaps.delete(slotKey(slot))

  // Contradictory answers to one question don't answer it
  const answers = new Map<string, ConflictChoice | undefined>()
  for (const { id, answer } of input.answers)
    answers.set(id, answers.has(id) && answers.get(id) !== answer ? undefined : answer)
  const conflicts: OverrideConflict[] = []
  // Without an override there is nothing to fit
  const phasesToFit =
    overrides.moves.size + overrides.swaps.size > 0 ? PHASES.slice(PHASES.indexOf(phase)) : []
  for (const inPhase of phasesToFit)
    for (let w = inPhase === phase ? first.week : 1; w <= after.weeksIn(inPhase); w++) {
      const week: ProgramWeek = { phase: inPhase, week: w }
      const plan = apply(overrides, week, 'plan')
      // The calendar shows a later phase without its swaps, so there is
      // nothing the athlete could have seen to ask about
      const keep = inPhase === phase ? apply(overrides, week, 'keep') : plan
      if (seen(keep).join() === seen(plan).join()) {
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
      const id = `${inPhase}-${w}-${fingerprintOf([input.days, workouts])}`
      const answer = answers.get(id)
      if (!answer)
        conflicts.push({
          id,
          ...week,
          workouts,
          answers: [
            {
              answer: 'keep' as const,
              week: view(keep, week),
              otherWeeks: otherWeeks(keep, plan, week),
            },
            {
              answer: 'plan' as const,
              week: view(plan, week),
              otherWeeks: otherWeeks(plan, keep, week),
            },
          ],
        })
      overrides = answer === 'plan' ? plan : keep
      settled.push(week)
    }

  // Weeks before the first new one keep theirs exactly as saved. So does a
  // swap to a workout that is unavailable now, while its slot is there.
  const { swaps } = overrides
  const dates = datesOf(overrides)
  const moves = new Map(overrides.moves)
  for (const [key, date] of dates) if (date !== planned.get(key)) moves.set(key, date)
  const slotOverrides = input.slotOverrides.filter((o) => {
    if (!isNew(o) || swaps.get(slotKey(o)) === o.templateId) return true
    return !isActive(o) && has(before, o) && has(after, o) && !swaps.has(slotKey(o))
  })
  const dateOverrides = input.dateOverrides.filter(
    (o) => !isNew(o) || (o.phase === phase ? moves.get(slotKey(o)) === o.dateISO : has(after, o))
  )
  const saved = (list: readonly SlotRef[]) => {
    const keys = new Set(list.map(slotKey))
    return ([key]: [string, string]) => !keys.has(key) && isNew(slotFrom(key))
  }
  return {
    conflicts,
    view: (week: ProgramWeek) => view(overrides, week),
    /** The date of the phase's last workout, which an earlier week can hold. */
    endDate: [...inPhase, ...dates.values()].sort().at(-1) ?? null,
    slotOverrides: [
      ...slotOverrides,
      ...[...swaps]
        .filter(saved(slotOverrides))
        .map(([key, templateId]) => ({ ...slotFrom(key), templateId })),
    ],
    dateOverrides: [
      ...dateOverrides,
      ...[...moves]
        .filter(saved(dateOverrides))
        .map(([key, dateISO]) => ({ ...slotFrom(key), dateISO })),
    ],
    /** Workouts of this phase that aren't where the days alone would put them. */
    exceptions: slots.flatMap((slot) => {
      const key = slotKey(slot)
      const workout = workoutAt(overrides, slot)
      const date = dates.get(key)!
      const moved = date !== planned.get(key)
      const swapped = swaps.has(key)
      return workout && (moved || swapped) ? [{ ...slot, ...workout, date, moved, swapped }] : []
    }),
  }
}

/**
 * The dates earlier open workouts are on, where each new week starts, and the
 * days in those weeks kept free for the athlete's date. An
 * earlier phase only holds the dates its workouts were moved to: on their own
 * they come before this phase, or on an older program share dates with it.
 */
function datesHeld(input: SavedMoves, after: TrainingSchedule, first: ProgramWeek) {
  const { phase } = first
  const moved = new Map(input.dateOverrides.map((o) => [slotKey(o), o.dateISO]))
  const open = after.slots.filter((s) => isBefore(s, first) && !input.isDone(s))
  const inPhase = open
    .filter((s) => s.phase === phase)
    .map((s) => moved.get(slotKey(s)) ?? isoDate(after.dateOf(s)))
  const weeks = weeksFrom(first, after)
  return {
    inPhase,
    reserved: weeks.flatMap((week) => {
      const from = after.freeFromIn(week)
      const start = isoDate(after.weekStart(week))
      const days = Array.from({ length: 7 }, (_, i) => isoAfter(start, i))
      return from ? days.filter((day) => day >= isoDate(from)) : []
    }),
    held: new Set([...inPhase, ...open.flatMap((s) => moved.get(slotKey(s)) ?? [])]),
    weekStarts: weeks.map((week) => isoDate(after.weekStart(week))),
  }
}

/**
 * Whether every new week has a date for each of its workouts beside the ones
 * earlier weeks moved into it. Only close to seven a week can it not.
 */
function hasRoom(input: SavedMoves, after: TrainingSchedule, first: ProgramWeek): boolean {
  const { held, weekStarts } = datesHeld(input, after, first)
  const end = isoAfter(weekStarts[weekStarts.length - 1], 6)
  return weekStarts.every((start, i) => {
    const week = { phase: first.phase, week: first.week + i }
    const inside = [...held].filter((date) => date >= start && date <= isoAfter(start, 6))
    // One the athlete moved out of the new weeks leaves its date free
    const out = input.dateOverrides.filter(
      (o) =>
        sameWeek(o, week) &&
        o.day <= after.workoutsInWeek(week) &&
        (o.dateISO < weekStarts[0] || o.dateISO > end)
    )
    return inside.length === 0 || inside.length + after.workoutsInWeek(week) - out.length <= 7
  })
}

/**
 * Keeps the phase a check-in starts clear of the open workouts the athlete
 * moved into it, which stay where they are. A workout planned on such a date
 * gets another one in its week, as a save of new days gives it, to be saved
 * like a move. When a week has no free date left, the phase has to start on
 * `startOn` instead, the day after the last moved workout: nothing is moved
 * into it then. `program` and `moves` are as the check-in leaves them.
 */
export function clearOfMoves(
  program: DaysProgram,
  intake: DaysIntake,
  moves: SavedMoves
): { moved: DateOverride[]; startOn?: undefined } | { startOn: Date; moved?: undefined } {
  const schedule = trainingSchedule(program, intake)
  const first: ProgramWeek = { phase: program.currentPhase, week: 1 }
  const { held, ...weeks } = datesHeld(moves, schedule, first)
  if (!hasRoom(moves, schedule, first)) {
    const last = [...held].sort().at(-1)!
    return { startOn: addDays(parseDate(last), 1) }
  }
  const slots = schedule.slots.filter((slot) => slot.phase === first.phase)
  const planned = new Map(slots.map((slot) => [slotKey(slot), isoDate(schedule.dateOf(slot))]))
  const dates = placeWorkouts(slots, planned, held, new Map(), weeks)
  return {
    moved: slots.flatMap((slot) => {
      const dateISO = dates.get(slotKey(slot))!
      return dateISO === planned.get(slotKey(slot)) ? [] : [{ ...slot, dateISO }]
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
  const startingAt = (first: ProgramWeek) => {
    // The weeks of a plan for a date are counted to that date, so they never shift
    const startDate = program.weekPlan
      ? isoDate(schedule.weekStart(first))
      : weekStartDate(program, schedule, first)
    // A phase begun by a check-in can start in a week already trained in, and
    // the streak judges that week by the days before it
    const checkInAt =
      first.week === 1 && program.phaseStartDate > program.createdAt
        ? program.phaseStartDate
        : undefined
    const entry: TrainingDaySet = {
      ...first,
      startDate,
      days,
      ...(checkInAt !== undefined && { checkInAt }),
    }
    // Days chosen before that never got to start make way for these
    const kept = (program.trainingDaySets ?? []).filter(
      (set) => set.startDate <= today || isBefore(set, first)
    )
    const trainingDaySets = [...kept, entry]
    const changed = { trainingDaySets, nextPhaseDays: undefined }
    return { startDate, changed, after: trainingSchedule({ ...program, ...changed }, intake) }
  }
  const first = firstNewWeek(input, schedule, (week) => {
    const { startDate, after } = startingAt(week)
    // A week counted to a date can have begun already: then its new workouts all
    // have to be ahead, and there has to be one
    const isAhead =
      startDate > today ||
      (after.workoutsInWeek(week) > 0 && isoDate(after.dateOf({ ...week, day: 1 })) > today)
    return isAhead && hasRoom(input, after, week)
  })
  const next = nextDays(program)
  const current = trainingDaysNow(program, intake, today)

  if (!first) {
    const lastWeek = { phase, week: schedule.weeksIn(phase) }
    const carried = schedule.trainingDays(lastWeek)
    const unchanged = sameDays(days, next ?? carried)
    const week: ProgramWeek = { phase: phaseAfter(program, phase), week: 1 }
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
      phaseTotal: { workouts: days.length * schedule.weeksIn(week.phase), endDate: null },
      conflicts: [],
      exceptions: [],
    }
    return {
      preview: {
        days,
        unchanged,
        ...shown,
        current,
        fingerprint: fingerprintOf([program._id, days, shown, program.trainingDaySets, next]),
      },
      write: unchanged
        ? null
        : { program: { nextPhaseDays: sameDays(days, carried) ? undefined : days } },
    }
  }

  const { startDate, changed, after } = startingAt(first)
  // In a week that has begun, they show from their first workout
  const startsOn = startDate > today ? startDate : isoDate(after.dateOf({ ...first, day: 1 }))
  const inForce = weeksFrom(first, schedule).every((week) =>
    sameDays(schedule.trainingDays(week), days)
  )
  const unchanged = inForce && (!next || sameDays(next, days))

  const withWeekday = <T extends { date: string }>(workout: T) => ({
    ...workout,
    weekday: weekdayOf(workout.date),
  })
  const now = fitOverrides({ ...input, answers: [] }, schedule, schedule, first)
  const show = (answers: readonly ConflictAnswer[]) => {
    const fitted = fitOverrides({ ...input, answers }, schedule, after, first)
    return {
      fitted,
      shown: {
        waitsForCheckIn: false,
        firstWeek: { ...first, startDate: startsOn, endDate: isoAfter(startDate, 6) },
        ...compareWeeks(
          now.view(first).map(withWeekday),
          fitted.view(first).map(withWeekday),
          fromWeekday(days, weekdayOf(startDate))
        ),
        workoutsPerWeek: days.length,
        phaseTotal: {
          workouts: after.workoutsInPhase(phase),
          endDate: fitted.endDate,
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
    program._id,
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
          // Days already in force only drop an earlier choice for the next
          // phase, which would outrank them there
          program: inForce ? { nextPhaseDays: undefined } : changed,
          overrides: { slotOverrides: fitted.slotOverrides, dateOverrides: fitted.dateOverrides },
        },
  }
}

/** Days in the order a week that starts on this weekday runs through them. */
const fromWeekday = (days: readonly number[], start: number) =>
  [...days].sort((a, b) => ((a - start + 7) % 7) - ((b - start + 7) % 7))

export type TrainingDaysPreview = ReturnType<typeof planTrainingDaysChange>['preview']

/** The athlete's program and what is done in it, or why there is none to change. */
export async function loadAthlete(ctx: QueryCtx, user: Doc<'users'> | null) {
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

/** The athlete's date. An impossible one would let a change reach a week under way. */
const todayFor = (day: AthleteDay) => isoDate(athleteToday(possibleDay(day)))

export async function planFor(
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
  const weeks = trainingSchedule(program, intake).weeksIn(phase)
  for (let week = 1; week <= weeks; week++) {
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

/** Saves a change planned in the same transaction. */
export async function writePlan(
  ctx: MutationCtx,
  program: Doc<'user_programs'>,
  { write, completion }: Pick<Awaited<ReturnType<typeof planFor>>, 'write' | 'completion'>
) {
  if (!write) return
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

/** Answers to the preview's `conflicts`, by id. */
export const answersValidator = v.optional(
  v.array(v.object({ id: v.string(), answer: v.union(v.literal('keep'), v.literal('plan')) }))
)

const choiceArgs = {
  /** One to seven different days, 0=Sun to 6=Sat, in any order. */
  days: v.array(v.number()),
  answers: answersValidator,
  ...athleteDayArgs,
}

/** Far more than the one question a week a preview can ask. */
export const MAX_ANSWERS = 50

/** What saving these days would do. Pass the answers so far to get what is left to ask. */
export const previewTrainingDays = query({
  args: choiceArgs,
  handler: async (ctx, args) => {
    const athlete = await loadAthlete(ctx, await getCurrentUser(ctx))
    if (!athlete.program) return { status: 'unavailable' as const, reason: athlete.reason }
    if (!areTrainingDays(args.days)) return { status: 'invalid_days' as const }
    if ((args.answers?.length ?? 0) > MAX_ANSWERS) return { status: 'invalid_answers' as const }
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
    if ((args.answers?.length ?? 0) > MAX_ANSWERS) return { status: 'invalid_answers' as const }
    const { user, program, intake } = athlete
    const { preview, write, completion } = await planFor(ctx, athlete, args)
    const { waitsForCheckIn, firstWeek, exceptions } = preview
    const saved = { status: 'saved' as const, waitsForCheckIn, firstWeek, exceptions }
    if (!write) return { ...saved, trainingDays: preview.current }
    if (preview.fingerprint !== args.fingerprint) return { status: 'stale' as const, preview }
    if (preview.conflicts.length > 0) return { status: 'unanswered' as const, preview }

    await writePlan(ctx, program, { write, completion })
    const changed = { ...program, ...write.program }
    return { ...saved, trainingDays: trainingDaysNow(changed, intake, todayFor(args)) }
  },
})
