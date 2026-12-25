/** What the workout screen says before Start: rows, the clock, refusals and notes. */
import { rangedReps, type RepsRange } from '../convex/gearFit'
import { HEAVY_AND_EXPLOSIVE_MIN_REST_SECONDS } from '../convex/intensityScaling'
import {
  isSame,
  leastRestOf,
  mainRows,
  minutesShown,
  mostSetsOf,
  placeKey,
  REST_SECONDS,
  rowsOf,
  setByHand,
  type Draft,
  type DraftRow,
  type Refusal,
  type Workout,
} from './workoutDraft'
import { formatClock } from './workoutExecution'
import {
  isEasy,
  isFirstYear,
  isTeen,
  isTraining,
  mostSetsInDay,
  trainingSets,
  type Side,
} from './workoutFit'
import { workoutMinutes } from './workoutMinutes'
import type { RowWeight } from './rowWeight'
import { countInWords, isTimedReps } from './workoutScreens'
import type { rowProgress } from './sessionEdit'
import type { WorkoutScreenState } from './workoutScreenState'

const LEAST_COST_SECONDS = 5

// ── Rows ───────────────────────────────────────────────────────────────────

/** "8/side", "30s/side", "20 m": short enough to stand beside a long name. */
const shortReps = (reps: string) => reps.replace(/ each (?=\w)/, '/')

/** "4 × 8/side", "4 × 8–20", or "30s/side" when a hold is done once. */
export function rowDose(row: Pick<DraftRow, 'sets' | 'reps'>, range: RepsRange = {}): string {
  const reps = shortReps(rangedReps(row.reps, range))
  return row.sets === 1 && isTimedReps(row.reps) ? reps : `${row.sets} × ${reps}`
}

/** Under a finished row: "Last 2 skipped", "1 skipped", or nothing when every set was done. */
export function skippedText({
  skipped,
  isLastSkipped,
  isAllSkipped,
}: Pick<ReturnType<typeof rowProgress>, 'skipped' | 'isLastSkipped' | 'isAllSkipped'>): string {
  if (skipped === 0) return ''
  if (isAllSkipped) return 'Skipped'
  if (!isLastSkipped) return `${skipped} skipped`
  return skipped === 1 ? 'Last set skipped' : `Last ${skipped} skipped`
}

export const restText = (seconds: number) => `${formatClock(seconds)} rest`

export interface RowExtra {
  weight?: RowWeight | null
  needs?: readonly string[]
  range?: RepsRange
}

/** "8–20 reps", "30 seconds each side". */
const openReps = (row: DraftRow, range: RepsRange | undefined) =>
  countInWords(rangedReps(row.reps, range ?? {})).replace(/^(\d+) to (\d+)/, '$1–$2')

/**
 * The line under a row's name. Open, the rest has its own control, so the reps
 * stand there. `drawn` is a weight that stands after the line with its drawing;
 * one with nothing to draw is part of the words.
 */
export function rowLine(
  row: DraftRow,
  {
    weight,
    needs = [],
    range,
    isOpen,
    hasShelf,
  }: RowExtra & { isOpen: boolean; hasShelf?: boolean }
): { line: string; drawn?: RowWeight } {
  if (row.sets === 0) return { line: isOpen ? openReps(row, range) : '' }
  if (needs.length > 0 && !isOpen) return { line: `Needs ${needs.join(' and ')}` }
  if (isOpen) {
    // The shelf shows the weight. An effort says how a set should end, not what to open the row for
    const load = !hasShelf && weight?.lb && weight.text
    return { line: [openReps(row, range), load].filter(Boolean).join(' · ') }
  }
  const rest = row.sets > 1 ? restText(row.restSeconds) : ''
  if (weight?.kind) return { line: rest, drawn: weight }
  return { line: [rest, weight?.text].filter(Boolean).join(' · ') }
}

/** Which of a row's numbers the athlete set, for its outline and its words. */
export function whatIsMine(draft: Draft, row: DraftRow): { sets: boolean; rest: boolean } {
  const { sets, rest } = setByHand(draft, row)
  return { sets: sets || row.from === 'hand', rest }
}

/** The whole row read aloud. */
export function spokenRow(
  draft: Draft,
  row: DraftRow,
  extra: RowExtra = {},
  mine = whatIsMine(draft, row)
): string {
  if (row.sets === 0) return `${row.name}. Skipped`
  const isMine = mine.sets || (mine.rest && row.sets > 1)
  return [
    `${row.name}. ${row.sets} ${row.sets === 1 ? 'set' : 'sets'} of ${countInWords(rangedReps(row.reps, extra.range ?? {}))}`,
    row.sets > 1 && `${spokenTime(row.restSeconds)} rest`,
    extra.weight?.spoken,
    extra.needs?.length && `Needs ${extra.needs.join(' and ')}`,
    isMine ? 'Set by you' : row.from === 'dial' && 'Added to fill your time',
  ]
    .filter(Boolean)
    .join('. ')
}

/** "2 minutes", "1 minute 30 seconds". */
export function spokenTime(seconds: number): string {
  const parts = [
    [Math.floor(seconds / 60), 'minute'],
    [seconds % 60, 'second'],
  ] as const
  const said = parts.flatMap(([n, unit]) => (n ? [`${n} ${unit}${n === 1 ? '' : 's'}`] : []))
  return said.join(' ') || '0 seconds'
}

// ── The clock ──────────────────────────────────────────────────────────────

const exactMinutes = (workout: Workout, draft: Draft) => workoutMinutes(rowsOf(workout, draft))

/** "+2", "−2", or "+45s" under a minute. Empty when nothing worth saying moved. */
export function costText(minutes: number): string {
  const seconds = Math.round(Math.abs(minutes) * 60)
  if (seconds < LEAST_COST_SECONDS) return ''
  const sign = minutes > 0 ? '+' : '−'
  return seconds < 60 ? `${sign}${seconds}s` : `${sign}${Math.round(seconds / 60)}`
}

/** What an exercise in the picker does to the workout: "+4 min", "+45s", "Same time". */
export function pickCostText(minutes: number): string {
  const cost = costText(minutes)
  return !cost ? 'Same time' : cost.endsWith('s') ? cost : `${cost} min`
}

/** Minutes a change adds, before rounding. */
export const minutesBetween = (workout: Workout, from: Draft, to: Draft) =>
  exactMinutes(workout, to) - exactMinutes(workout, from)

/**
 * What the latest change did to the time, for beside the number. Nothing while
 * the wheel turns or after it: the number itself says that. "+2" also shows when
 * the rounded time stays where it was.
 */
export function changeCost(workout: Workout, state: WorkoutScreenState): string {
  const { before, draft, turn } = state
  if (!before || turn.is !== 'rest' || !isSame(before.time, draft.time)) return ''
  return costText(minutesBetween(workout, before, draft))
}

export const spokenClock = (minutes: number, isOvertime: boolean) =>
  `${minutes} minutes${isOvertime ? '. Overtime' : ''}`

// ── The line above the clock ───────────────────────────────────────────────

/** Why the last tap did nothing. Empty for what the screen never offers. */
export function refusalText(workout: Workout, refused: Refusal, row?: DraftRow): string {
  switch (refused) {
    case 'last set':
      return 'To skip this one, tap Remove.'
    case 'set is done':
      return 'Sets you logged stay.'
    case 'most sets': {
      const most = row && mostSetsOf(workout, row)
      if (!most) return ''
      return isFirstYear(workout.athlete)
        ? `${most} sets is the most in your first year.`
        : `${most} sets is the most for one exercise.`
    }
    case 'day is full':
      return 'Today is full. Remove a set first.'
    case 'least rest': {
      const isPlanned =
        row && isTeen(workout.athlete) && leastRestOf(workout, row) === row.plannedRestSeconds
      if (row?.longRest && leastRestOf(workout, row) <= HEAVY_AND_EXPLOSIVE_MIN_REST_SECONDS) {
        return `Heavy lifts need at least ${formatClock(HEAVY_AND_EXPLOSIVE_MIN_REST_SECONDS)} rest.`
      }
      return isPlanned
        ? 'Under 18, rest can’t be less than planned.'
        : `${formatClock(REST_SECONDS.least)} is the shortest rest.`
    }
    case 'most rest':
      return `${formatClock(REST_SECONDS.most)} is the longest rest.`
    case 'last exercise':
      return 'A workout needs at least one exercise.'
    default:
      return ''
  }
}

const LEFT_OUT: readonly (readonly [Side, string])[] = [
  ['pull', 'No pulling exercises left today.'],
  ['push', 'No pushing exercises left today.'],
  ['knee', 'No squats or lunges left today.'],
  ['hip', 'No hip exercises left today.'],
]

/** What a coach would mention about an edit, once, as it happens. It never stops one. */
function adviceText(workout: Workout, before: Draft, after: Draft): string {
  const [was, is] = [before, after].map((draft) =>
    mainRows(rowsOf(workout, draft)).filter((row) => row.sets > 0)
  )
  const plan = workout.places[placeKey(after.place)]?.rows ?? []
  const lead = plan.find((row) => row.kind === 'lift')?.id
  const has = (rows: readonly DraftRow[], id: string) => rows.some((row) => row.id === id)
  if (lead && has(was, lead) && !has(is, lead)) return 'You removed today’s main lift.'

  const trains = (rows: readonly DraftRow[], side: Side) => rows.some((row) => row.side === side)
  const gone = LEFT_OUT.find(([side]) => trains(was, side) && !trains(is, side))
  if (gone) return gone[1]

  // 14–17 can't go past it at all
  const most = mostSetsInDay(plan, workout.athlete)
  const isALot = trainingSets(was) <= most && trainingSets(is) > most
  if (!isALot || isTeen(workout.athlete)) return ''
  return isEasy(workout.athlete)
    ? 'This is meant to be an easy week.'
    : 'That’s a lot more than your plan.'
}

/** Why the clock rests somewhere else than asked. */
function missedText(
  workout: Workout,
  draft: Draft,
  { asked, why }: NonNullable<WorkoutScreenState['missed']>
): string {
  const minutes = minutesShown(workout, draft)
  const { athlete } = workout
  switch (why) {
    case 'needs at least':
      return `Your changes need at least ${minutes} min.`
    case 'cannot go under':
      return `This workout can’t go under ${minutes} min.`
    case 'closest to':
      return `${minutes} min is the closest to ${asked}.`
    case 'tops out at': {
      const tops = `his workout tops out at ${minutes} min.`
      if (isEasy(athlete)) return `Easy week. T${tops}`
      return isTeen(athlete) ? `Under 18, t${tops}` : `T${tops}`
    }
  }
}

/** The exercises a longer time brought. */
function joinedText(workout: Workout, before: Draft, after: Draft): string {
  const minutes = minutesShown(workout, after)
  const joined = (draft: Draft) =>
    rowsOf(workout, draft).filter((row) => row.from === 'dial' && isTraining(row) && row.sets > 0)
      .length
  const more = joined(after)
  if (more <= joined(before)) return ''
  return `${more} ${more === 1 ? 'exercise' : 'exercises'} added to reach ${minutes} min.`
}

/** The one line above the clock. `row` is the open one, which a refusal is about. */
export function noteText(workout: Workout, state: WorkoutScreenState, row?: DraftRow): string {
  const { refused, missed, before, draft, turn } = state
  if (turn.is !== 'rest') return ''
  if (refused) return refusalText(workout, refused, row)
  if (missed) return missedText(workout, draft, missed)
  if (!before) return ''
  // Another place is another plan: what is "left out" there is the place's doing
  if (placeKey(before.place) !== placeKey(draft.place)) return ''
  return isSame(before.time, draft.time)
    ? adviceText(workout, before, draft)
    : joinedText(workout, before, draft)
}

export const PLAN_CHANGED_NOTE = 'Your plan changed. Your exercises stayed, the sets are new.'
export const NEWER_DRAFT_NOTE = 'Changed on your other phone.'
export const NOT_SAVED_NOTE = 'Couldn’t save your change.'
