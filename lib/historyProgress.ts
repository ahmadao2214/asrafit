/**
 * History's one screen, worked out from the athlete's sessions and plan: a
 * column a week, the phases under them, the chosen week's workouts and the
 * lifts the athlete follows. Pure: the screen draws what this says.
 *
 * A week is its number (lib/weeksOnPlan), Sunday to Saturday on the athlete's
 * own calendar, so it stays the same week whatever the clocks do.
 */
import type { DoseUnit } from '../convex/doseUnits'
import type { Phase } from '../types'
import {
  daysNeedBlock,
  toHistorySessions,
  type HistorySession,
  type HistorySessionRow,
} from './historyScreen'
import { dateOf, dayLabel, dayOf, monthName, pastYear } from './monthCalendar'
import { CORE_LIFT_ORDER } from './reassessmentFlow'
import { phaseWord } from './sportScreen'
import { dateToDayNumber, plannedIn, weekOf, weekStart, type PlannedWeeks } from './weeksOnPlan'

/** The fields of `getHistoryOutline` History reads. */
export interface HistoryPlan {
  userProgramId: string
  workoutsPerWeek: number
  /** Given once the athlete's training days have changed, in place of `workoutsPerWeek`. */
  plannedWeeks?: PlannedWeeks
  /** The current program's phases in order, each day "YYYY-MM-DD". Empty with no intake to plan from. */
  phases: readonly { phase: Phase; from: string; to: string; locked: boolean }[]
}

export interface HistoryWeek {
  week: number
  /** Finished, oldest first: a cross each, from the bottom up. */
  done: readonly HistorySession[]
  /** Started and not finished, oldest first: a stroke each. They never count. */
  open: readonly HistorySession[]
  target: number
  /** The phase it belongs to: `HistoryPhase.id`. Null with no ruler. */
  phase: number | null
  locked: boolean
  /** False when some of its days didn't load: what did is drawn and listed, and nothing is counted. */
  loaded: boolean
}

/** One bracket of the ruler. */
export interface HistoryPhase {
  /** Its first week, which no other phase shares. */
  id: number
  phase: Phase
  /** Build, Train or Sharpen. */
  word: ReturnType<typeof phaseWord>
  from: number
  /** Its last week, included. */
  to: number
  locked: boolean
  /**
   * Its own finished workouts, by the phase each was for: a plan that starts
   * midweek shares a week between two phases. Null when some of its weeks didn't load.
   */
  done: number | null
  /** What the current plan holds, before the first workout too. Null for a phase of an older program, whose plan is gone. */
  target: number | null
}

/** The heaviest set of a lift in one finished workout. */
export interface LiftPoint {
  sessionId: string
  day: number
  weight: number
  /** 0 when the set saved none. */
  reps: number
  /** Only when the count isn't reps. */
  unit?: Exclude<DoseUnit, 'reps'>
}

export interface HistoryLift {
  exerciseId: string
  name: string
  /** In how many weeks a weight was logged. */
  weeks: number
  /** Oldest first, never empty. */
  points: readonly LiftPoint[]
}

export interface HistoryProgress {
  thisWeek: number
  /** Every week from the first workout to the end of the plan, none skipped. */
  weeks: readonly HistoryWeek[]
  /** In order. Empty when there is no plan to draw a ruler from. */
  phases: readonly HistoryPhase[]
  /** Every lift with a weight logged, most weeks first. */
  lifts: readonly HistoryLift[]
  /** The lifts shown until the athlete chooses. */
  defaultLifts: readonly string[]
  /** Some weeks didn't load. */
  missing: boolean
}

const DAYS = 7

export const weekIn = (progress: HistoryProgress, week: number): HistoryWeek | undefined =>
  progress.weeks[week - progress.weeks[0].week]

/**
 * Null until the athlete finishes a first workout: History is empty then. If
 * some weeks didn't load there may be one in them, so it isn't.
 */
export function historyProgress({
  rows,
  plan,
  now,
  resumableId,
  firstAt,
  failed = [],
}: {
  rows: readonly HistorySessionRow[]
  plan: HistoryPlan
  now: Date
  /** The session Today offers to resume, which isn't history yet. */
  resumableId?: string | null
  /** When the first session was, for where the weeks start if it didn't load. */
  firstAt?: number | null
  /** The blocks (`historyBlocks`) that didn't load. */
  failed?: readonly number[]
}): HistoryProgress | null {
  const today = dayOf(now.getTime())
  const sessions = toHistorySessions(rows, resumableId, today).reverse()
  if (failed.length === 0 && !sessions.some(({ status }) => status === 'done')) return null

  const thisWeek = weekOf(today)
  const byWeek = new Map<number, HistorySession[]>()
  for (const session of sessions) {
    const week = weekOf(session.day)
    byWeek.set(week, [...(byWeek.get(week) ?? []), session])
  }
  const first = Math.min(
    thisWeek,
    ...byWeek.keys(),
    ...(failed.length > 0 && firstAt != null ? [weekOf(dayOf(firstAt))] : [])
  )
  const planEnd = plan.phases.at(-1)?.to
  const last = Math.max(
    thisWeek,
    ...byWeek.keys(),
    // The plan's own weeks can start midweek: its last few days don't make another column
    ...(planEnd ? [weekOf(dateToDayNumber(planEnd) - 3)] : [])
  )

  const targetOf = (week: number) =>
    plan.plannedWeeks ? plannedIn(plan.plannedWeeks, week) : plan.workoutsPerWeek
  const programOf = new Map(rows.map((row) => [row._id, row.userProgramId]))
  const drawn = Array.from({ length: last - first + 1 }, (_, i) => {
    const week = first + i
    const mine = byWeek.get(week) ?? []
    const start = weekStart(week)
    return {
      week,
      done: mine.filter(({ status }) => status === 'done'),
      open: mine.filter(({ status }) => status !== 'done'),
      target: targetOf(week),
      loaded: start > today || !daysNeedBlock(start, Math.min(start + DAYS - 1, today), failed),
    }
  })

  const placed = plan.phases.length > 0 ? placeInPhases(drawn, plan, programOf) : null
  const phases: HistoryPhase[] = []
  const programOfPhase = new Map<number, string | undefined>()
  const weeks = drawn.map((week, i): HistoryWeek => {
    if (!placed) return { ...week, phase: null, locked: false }
    const place = placed[i]
    let phase = phases.at(-1)
    if (!phase || (i > 0 && !samePhase(placed[i - 1], place))) {
      phase = {
        id: week.week,
        phase: place.phase,
        word: phaseWord(place.phase),
        from: week.week,
        to: week.week,
        locked: place.locked,
        done: 0,
        target: place.program === plan.userProgramId ? 0 : null,
      }
      phases.push(phase)
      programOfPhase.set(phase.id, place.program)
    }
    phase.to = week.week
    if (!week.loaded) phase.done = null
    if (phase.target !== null && place.planned) phase.target += week.target
    return { ...week, phase: phase.id, locked: phase.locked }
  })

  // A workout counts toward the phase it was for, in the nearest stretch of it
  const away = (phase: HistoryPhase, week: number) =>
    Math.max(phase.from - week, week - phase.to, 0)
  for (const { done, week, phase: here } of weeks) {
    for (const session of done) {
      const { phase } = session
      const own = phases
        .filter((each) =>
          phase === null
            ? each.id === here
            : each.phase === PHASE_OF[phase] &&
              programOfPhase.get(each.id) === programOf.get(session.id)
        )
        .sort((a, b) => away(a, week) - away(b, week))[0]
      if (own && own.done !== null) own.done++
    }
  }
  // The plan can start before the first workout
  const spans = spansOf(plan)
  for (let week = weekOf(Math.min(...spans.map(({ from }) => from))); week < first; week++) {
    const planned = plannedPhase(spans, week)
    const own = phases.find(
      ({ phase, target }) => target !== null && planned !== null && phase === planned.phase
    )
    if (planned && holds(planned) && own) own.target! += targetOf(week)
  }

  const { lifts, defaultLifts } = liftsOf(rows)
  return { thisWeek, weeks, phases, lifts, defaultLifts, missing: failed.length > 0 }
}

interface Place {
  phase: Phase
  program: string | undefined
  locked: boolean
  /** The plan gives the phase most of this week, so the week's workouts count toward it. */
  planned: boolean
}

const samePhase = (a: Place, b: Place) =>
  a.phase === b.phase && a.program === b.program && a.locked === b.locked

const spansOf = (plan: HistoryPlan) =>
  plan.phases.map(({ phase, from, to, locked }) => ({
    phase,
    locked,
    from: dateToDayNumber(from),
    to: dateToDayNumber(to),
  }))

/** The phase the plan gives most of a week's days, the later one on a tie. */
function plannedPhase(spans: ReturnType<typeof spansOf>, week: number) {
  const start = weekStart(week)
  return spans
    .map(({ phase, locked, from, to }) => ({
      phase,
      locked,
      days: Math.min(to, start + DAYS - 1) - Math.max(from, start) + 1,
    }))
    .filter(({ days }) => days > 0)
    .reduce<{ phase: Phase; locked: boolean; days: number } | null>(
      (best, span) => (best && best.days > span.days ? best : span),
      null
    )
}

/** Whether a phase has most of a week, so the week's workouts count toward it. */
const holds = ({ days }: { days: number }) => days > DAYS / 2

/**
 * Each week's one phase. The plan says it for the current program, and the
 * week's own workouts for an older one. A week with neither keeps the phase
 * before it.
 */
function placeInPhases(
  weeks: readonly Pick<HistoryWeek, 'week' | 'done'>[],
  plan: HistoryPlan,
  programOf: ReadonlyMap<string, string | undefined>
): Place[] {
  const spans = spansOf(plan)
  const lastDone = weeks.findLast(({ done }) => done.length > 0)?.week ?? -Infinity

  const known = weeks.map(({ week, done }): Place | null => {
    const planned = plannedPhase(spans, week)
    // A workout can't have been finished in a phase that hasn't opened
    if (planned && !(planned.locked && week <= lastDone)) {
      return {
        phase: planned.phase,
        locked: planned.locked,
        program: plan.userProgramId,
        planned: holds(planned),
      }
    }
    const latest = done.findLast((session) => session.phase !== null)
    return latest
      ? {
          phase: PHASE_OF[latest.phase!],
          locked: false,
          program: programOf.get(latest.id),
          planned: false,
        }
      : null
  })

  const opening = known.find((place) => place !== null)!
  let before: Place = opening
  return known.map((place) => {
    before = place ?? { ...before, planned: false }
    return before
  })
}

const PHASE_OF = { Build: 'GPP', Train: 'SPP', Sharpen: 'SSP' } as const

/** How many of the latest weeks with a weight the first three lifts come from. */
const DEFAULT_WEEKS = 12
const DEFAULT_LIFTS = 3

function liftsOf(rows: readonly HistorySessionRow[]) {
  const found = new Map<
    string,
    { slug: string; name: string; points: LiftPoint[]; weeks: Set<number> }
  >()
  const finished = rows
    .filter((row) => row.status === 'completed')
    .map((row) => ({ row, at: row.completedAt ?? row.startedAt }))
    .sort((a, b) => a.at - b.at)
  for (const { row, at } of finished) {
    const day = dayOf(at)
    for (const { exerciseId, slug, name, weight, reps, unit } of row.lifts) {
      const lift = found.get(exerciseId) ?? { slug, name, points: [], weeks: new Set<number>() }
      lift.points.push({ sessionId: row._id, day, weight, reps, ...(unit ? { unit } : {}) })
      lift.weeks.add(weekOf(day))
      found.set(exerciseId, lift)
    }
  }

  const latest = new Set(
    [...new Set([...found.values()].flatMap(({ weeks }) => [...weeks]))]
      .sort((a, b) => b - a)
      .slice(0, DEFAULT_WEEKS)
  )
  const core = (slug: string) => {
    const at = (CORE_LIFT_ORDER as readonly string[]).indexOf(slug)
    return at < 0 ? CORE_LIFT_ORDER.length : at
  }
  /** Most weeks first, then the core lifts, then the most recent. */
  const ranked = (weeksOf: (weeks: ReadonlySet<number>) => number) =>
    [...found]
      .map(([exerciseId, lift]) => ({ exerciseId, lift, weeks: weeksOf(lift.weeks) }))
      .filter(({ weeks }) => weeks > 0)
      .sort(
        (a, b) =>
          b.weeks - a.weeks ||
          core(a.lift.slug) - core(b.lift.slug) ||
          b.lift.points.at(-1)!.day - a.lift.points.at(-1)!.day ||
          a.lift.name.localeCompare(b.lift.name)
      )

  return {
    lifts: ranked((weeks) => weeks.size).map(
      ({ exerciseId, lift: { name, points }, weeks }): HistoryLift => ({
        exerciseId,
        name,
        weeks,
        points,
      })
    ),
    defaultLifts: ranked((weeks) => [...weeks].filter((week) => latest.has(week)).length)
      .slice(0, DEFAULT_LIFTS)
      .map(({ exerciseId }) => exerciseId),
  }
}

export const phaseById = (progress: HistoryProgress, id: number | null): HistoryPhase | null =>
  progress.phases.find((phase) => phase.id === id) ?? null

export const inPhase = (phase: HistoryPhase | null, week: number): boolean =>
  phase === null || (week >= phase.from && week <= phase.to)

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/** The one line on top: `1 of 3 this week`, or `11 of 12 in Train` with a phase picked. */
export function historyHeading(progress: HistoryProgress, phase: HistoryPhase | null): string {
  if (phase) {
    const { done, target, word } = phase
    if (done === null) return word
    return target === null || done > target
      ? `${plural(done, 'workout')} in ${word}`
      : `${done} of ${target} in ${word}`
  }
  const { done, target } = weekIn(progress, progress.thisWeek)!
  // A change of days can leave a week with nothing planned
  if (target === 0) {
    return done.length > 0 ? `${done.length} this week` : 'Nothing planned this week'
  }
  if (done.length > target) return `${done.length} this week, target ${target}`
  return done.length > 0 ? `${done.length} of ${target} this week` : `${target} to go this week`
}

export const canPick = ({ done, open }: HistoryWeek): boolean => done.length + open.length > 0

/**
 * The week whose workouts are listed: the athlete's, or the latest with a
 * workout, in the picked phase if there is one. Null when there is none.
 */
export function chosenWeek(
  progress: HistoryProgress,
  week: number | null,
  phase: HistoryPhase | null
): HistoryWeek | null {
  const able = progress.weeks.filter((each) => canPick(each) && inPhase(phase, each.week))
  return able.find((each) => each.week === week) ?? able.at(-1) ?? null
}

/** Its workouts, newest first. */
export const workoutsIn = ({ done, open }: HistoryWeek): HistorySession[] =>
  [...done, ...open].sort((a, b) => b.at - a.at)

const shortDate = (day: number) => {
  const { month, date } = dateOf(day)
  return `${monthName(month, true)} ${date}`
}

/** `This week`, `Dec 6–12` or `Nov 29 – Dec 5`, with the year when it isn't this one. */
export function weekTitle(week: number, thisWeek: number): string {
  if (week === thisWeek) return 'This week'
  const from = weekStart(week)
  const to = from + DAYS - 1
  const dates =
    dateOf(from).month === dateOf(to).month
      ? `${shortDate(from)}–${dateOf(to).date}`
      : `${shortDate(from)} – ${shortDate(to)}`
  return `${dates}${pastYear(to, weekStart(thisWeek))}`
}

/** The same dates as they are said. */
function spokenDates(from: number, to: number, thisWeek: number): string {
  const end = dateOf(to)
  const until = dateOf(from).month === end.month ? String(end.date) : shortDate(to)
  return `${shortDate(from)} to ${until}${pastYear(to, weekStart(thisWeek))}`
}

/** What a screen reader hears for a column: `Nov 15 to 21, 3 of 3 workouts, Train`. */
export function weekLabel(progress: HistoryProgress, week: HistoryWeek): string {
  const from = weekStart(week.week)
  const count = week.done.length
  return [
    week.week === progress.thisWeek
      ? 'This week'
      : spokenDates(from, from + DAYS - 1, progress.thisWeek),
    count > week.target || !week.loaded
      ? plural(count, 'workout')
      : `${count} of ${plural(week.target, 'workout')}`,
    week.open.length > 0 ? `${week.open.length} not finished` : null,
    week.loaded ? null : 'some didn’t load',
    phaseById(progress, week.phase)?.word,
  ]
    .filter(Boolean)
    .join(', ')
}

/** `Train, Nov 1 to 28`, and `, locked` for one that hasn't opened. */
export function phaseLabel(progress: HistoryProgress, phase: HistoryPhase): string {
  const dates = spokenDates(
    weekStart(phase.from),
    weekStart(phase.to) + DAYS - 1,
    progress.thisWeek
  )
  return `${phase.word}, ${dates}${phase.locked ? ', locked' : ''}`
}

/**
 * The months over the columns, each where its first Sunday is. One that starts
 * the tape with only a few days left is skipped, as the next would run into
 * it. January says its year.
 */
export function monthLabels(
  weeks: readonly Pick<HistoryWeek, 'week'>[]
): { week: number; label: string }[] {
  return weeks.flatMap(({ week }, i) => {
    const { year, month, date } = dateOf(weekStart(week))
    if (i === 0 ? date > 21 : dateOf(weekStart(week - 1)).month === month) return []
    const roomForYear = i < weeks.length - 2
    return [
      { week, label: `${monthName(month, true)}${month === 0 && roomForYear ? ` ${year}` : ''}` },
    ]
  })
}

/**
 * The lifts on the screen, in the athlete's order. `chosen` is null until they
 * choose. One that isn't in their history (some of it didn't load) is skipped.
 */
export function shownLifts(
  progress: HistoryProgress,
  chosen: readonly string[] | null
): HistoryLift[] {
  return (chosen ?? progress.defaultLifts).flatMap(
    (id) => progress.lifts.find(({ exerciseId }) => exerciseId === id) ?? []
  )
}

/** The choice after a tick: added at the end, or taken out. */
export const toggleLift = (chosen: readonly string[], exerciseId: string): string[] =>
  chosen.includes(exerciseId) ? chosen.filter((id) => id !== exerciseId) : [...chosen, exerciseId]

export interface LiftInView {
  points: readonly LiftPoint[]
  latest: LiftPoint | null
  /** Pounds gained since the first point in view. Null when it didn't go up, or can't be known. */
  up: number | null
  /** The reps they came from at the weight they still lift. Null when they do no more now. */
  repsFrom: number | null
}

/** A lift's points in the picked phase, or all of them. */
export function liftInView(
  { points }: HistoryLift,
  progress: HistoryProgress,
  phase: HistoryPhase | null
): LiftInView {
  const seen = points.filter(({ day }) => inPhase(phase, weekOf(day)))
  const latest = seen.at(-1) ?? null
  // The first one can be in what didn't load
  const known = phase ? phase.done !== null : !progress.missing
  const up = latest && known ? round(latest.weight - seen[0].weight) : 0
  return {
    points: seen,
    latest,
    up: up > 0 ? up : null,
    repsFrom: up > 0 ? null : repsGainedFrom(seen, known),
  }
}

/** The first count at the latest weight, when the latest one is higher. */
function repsGainedFrom(seen: readonly LiftPoint[], known: boolean): number | null {
  const latest = seen.at(-1)
  if (!latest || latest.unit) return null
  const other = seen.findLastIndex(({ weight }) => weight !== latest.weight)
  if (other < 0 && !known) return null
  const first = seen[other + 1]
  return first.reps > 0 && first.reps < latest.reps ? first.reps : null
}

const round = (pounds: number) => Math.round(pounds * 100) / 100

const COUNTS = {
  seconds: (count: number) => `${count}s`,
  meters: (count: number) => `${count} m`,
  yards: (count: number) => plural(count, 'yard'),
  steps: (count: number) => plural(count, 'step'),
}

/** `3 reps`, `20 m`, or null when the set saved no count. */
export function pointCount({ reps, unit }: LiftPoint): string | null {
  if (reps <= 0) return null
  return unit ? COUNTS[unit](reps) : plural(reps, 'rep')
}

/** What a screen reader hears for a point: `190 pounds, 3 reps, Mon, Dec 21`. */
export function pointLabel(point: LiftPoint, thisWeek: number): string {
  const spoken =
    point.unit && point.reps > 0 ? plural(point.reps, point.unit.slice(0, -1)) : pointCount(point)
  const day = `${dayLabel(point.day)}${pastYear(point.day, weekStart(thisWeek))}`
  return [`${point.weight} pounds`, spoken, day].filter(Boolean).join(', ')
}

/**
 * `3 reps. Up 35 lb since Oct 19.`: the line under the large weight. The day is
 * on the workout's own row. Empty for a set with no count and nothing to add.
 */
export function pointLine(
  point: LiftPoint,
  view: LiftInView,
  phase: HistoryPhase | null,
  picked: boolean,
  thisWeek: number
): string {
  const count = pointCount(point)
  if (!picked && view.repsFrom !== null) return `${view.repsFrom} → ${count}`
  if (picked || view.up === null) return count ?? ''
  const { day } = view.points[0]
  const since = phase
    ? `in ${phase.word}`
    : `since ${shortDate(day)}${pastYear(day, weekStart(thisWeek))}`
  return sentences(count, `Up ${view.up} lb ${since}`)
}

/** `8 reps. The line starts with your next one.`: that line for a lift logged once. */
export const firstPointLine = (point: LiftPoint) =>
  sentences(pointCount(point), 'The line starts with your next one')

const sentences = (...parts: (string | null)[]) =>
  parts.flatMap((part) => (part ? [`${part}.`] : [])).join(' ')
