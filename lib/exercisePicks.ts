/** What the exercise picker offers: six picks for this day, every group, and the search. */
import {
  edit,
  mainRows,
  placeKey,
  rowsOf,
  type Choice,
  type Draft,
  type DraftRow,
  type Edit,
  type Refusal,
  type Workout,
} from './workoutDraft'
import type { Movement, Side } from './workoutFit'
import type { WorkoutEvent } from './workoutScreenState'
import { minutesBetween } from './workoutScreenText'

export const PICK_GROUPS: readonly { name: string; sides: readonly Side[] }[] = [
  { name: 'Squats and lunges', sides: ['knee'] },
  { name: 'Hips and hamstrings', sides: ['hip'] },
  { name: 'Push', sides: ['push'] },
  { name: 'Pull', sides: ['pull'] },
  { name: 'Core', sides: ['core', 'rotation'] },
  { name: 'Jumps and throws', sides: ['jump', 'throw'] },
  { name: 'Carries and conditioning', sides: ['carry', 'sprint', 'conditioning'] },
]
const MOST_PICKS = 6
const MOST_FOUND = 30

const groupOf = (movement: Pick<Movement, 'side'>) =>
  PICK_GROUPS.findIndex((group) => group.sides.includes(movement.side))

const planAt = (workout: Workout, draft: Draft) => workout.places[placeKey(draft.place)]

/** Exercises that can go in: the gear is here and today doesn't have them. Most used first. */
export function openChoices(workout: Workout, draft: Draft): Choice[] {
  const today = new Set(mainRows(rowsOf(workout, draft)).map((row) => row.slug))
  const can = (planAt(workout, draft)?.choices ?? []).filter(
    (choice) => choice.needs.length === 0 && !today.has(choice.slug)
  )
  // On a first plan the beginner exercises lead
  return [...can.filter((choice) => choice.recommended), ...can.filter((c) => !c.recommended)]
}

/**
 * What tapping Add does: the list, or on a day that is already full the refusal that says so,
 * so nobody looks through a list for nothing.
 */
export function openAdd(workout: Workout, draft: Draft): WorkoutEvent {
  const [first] = openChoices(workout, draft)
  const change: Edit | undefined = first && { type: 'ADD', slug: first.slug }
  return change && 'refused' in edit(workout, draft, change)
    ? change
    : { type: 'OPEN', sheet: { is: 'add' } }
}

const isLong = (choice: Movement) => choice.longRest || choice.kind === 'conditioning'

/** For Add: what this day trains, the side with the fewest sets first, then core and a carry. */
function picksToAdd(workout: Workout, draft: Draft, can: readonly Choice[]): Choice[] {
  const rows = mainRows(rowsOf(workout, draft))
  const setsOf = (side: Side) =>
    rows.reduce((sum, row) => sum + (row.side === side ? row.sets : 0), 0)
  const lifts = (planAt(workout, draft)?.rows ?? []).filter((row) => row.kind === 'lift')
  const sides = [...new Set(lifts.map((row) => row.side))].sort((a, b) => setsOf(a) - setsOf(b))
  const easy = can.filter((choice) => choice.recommended && !isLong(choice))
  const take = (side: Side | undefined, n: number) =>
    easy.filter((choice) => choice.side === side).slice(0, n)
  const picks = [
    ...take(sides[0], 2),
    ...take(sides[1], 2),
    ...take('core', 1),
    ...take('carry', 1),
  ]
  return [...new Set(picks)]
}

/**
 * For Swap: what the row had before the app or the athlete changed it, then the same movement.
 * A row changed twice, for the gear and then for the weights, had one they have the gear for.
 */
function picksToSwap(
  workout: Workout,
  draft: Draft,
  can: readonly Choice[],
  row: DraftRow
): Movement[] {
  const planned = planAt(workout, draft)?.rows.find((one) => one.id === row.id)
  const today = new Set(mainRows(rowsOf(workout, draft)).map((other) => other.slug))
  const before = planned?.was ?? planned?.own
  const like = can.filter(
    (choice) => groupOf(choice) === groupOf(row) && choice.slug !== before?.slug
  )
  return [
    ...(before && !today.has(before.slug) ? [before] : []),
    ...like.filter((choice) => choice.side === row.side),
    ...like.filter((choice) => choice.side !== row.side),
  ].slice(0, MOST_PICKS)
}

/** The first page of the picker. With a row it is a swap, without one an add. */
export function bestPicks(workout: Workout, draft: Draft, row?: DraftRow): Movement[] {
  const can = openChoices(workout, draft)
  return row ? picksToSwap(workout, draft, can, row) : picksToAdd(workout, draft, can)
}

/** One group, most used first. */
export const picksInGroup = (can: readonly Choice[], group: number): Choice[] =>
  can.filter((choice) => groupOf(choice) === group)

/** Every word typed is somewhere in the name. */
export function findPicks(can: readonly Choice[], typed: string): Choice[] {
  const words = typed.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const has = (choice: Choice) => {
    const name = choice.name.toLowerCase()
    return words.every((word) => name.includes(word))
  }
  return can.filter(has).slice(0, MOST_FOUND)
}

export const pickEdit = (slug: string, row?: DraftRow): Edit =>
  row ? { type: 'SWAP', id: row.id, slug } : { type: 'ADD', slug }

/** What a pick does to the workout's minutes, or why it can't go in. */
export function pickCost(
  workout: Workout,
  draft: Draft,
  slug: string,
  row?: DraftRow
): { minutes: number } | { refused: Refusal } {
  const result = edit(workout, draft, pickEdit(slug, row))
  return 'refused' in result ? result : { minutes: minutesBetween(workout, draft, result.draft) }
}
