/**
 * What an athlete changed in one workout, and the rows that gives. Pure: no
 * clock, no storage. The rows and the minutes are worked out every time and
 * never stored, so they can't drift from the draft.
 *
 * `Workout` is what the athlete can't change here. `Draft` is all that a save
 * or a start sends.
 */
import {
  addedId,
  beforeCooldown,
  fitWorkout,
  isTraining,
  mostSets,
  roomInDay,
  type AddedRow,
  type FitAthlete,
  type FittedRow,
  type HeldValues,
  type Movement,
  type PlanRow,
} from './workoutFit'
import { HEAVY_AND_EXPLOSIVE_MIN_REST_SECONDS } from '../convex/intensityScaling'
import { shownMinutes, workoutMinutes } from './workoutMinutes'
import type { EquipmentSetup } from './trainingEquipment'

/** An exercise the athlete's level allows. */
export interface Choice extends Movement {
  /** Equipment this place lacks for it. It can be added or swapped in only when that is nothing. */
  needs: readonly string[]
  /** The dial may add it: not above a first plan's level. */
  recommended: boolean
}

/** A row of the plan in one place. */
export interface PlacedRow extends PlanRow {
  /** The plan's own exercise. Always allowed in this row, also without its equipment. */
  own: Movement
  /**
   * What the app changed for the athlete's own weights, where that wasn't `own`. A barbell
   * squat done at home was a goblet squat before their light dumbbells made it a split squat.
   */
  was?: Movement
}

/** The plan in one place, and what else can be done there. */
export interface PlacePlan {
  rows: readonly PlacedRow[]
  /** Most used first. */
  choices: readonly Choice[]
}

export interface Workout {
  athlete: FitAthlete
  /** By `placeKey`. A place that hasn't loaded isn't here. */
  places: Readonly<Record<string, PlacePlan>>
  /** Once started: by row, the sets that have to stay because they are logged or skipped. */
  logged?: Readonly<Record<string, number>>
}

/** A number set by hand. Not `held` when it is the dial's own number put back. */
interface HandValue {
  n: number
  held: boolean
}

/** What was done to one row of the plan. */
export interface HandRow {
  removed?: true
  /** The exercise in its place. */
  swap?: string
  sets?: HandValue
  rest?: HandValue
}

/** An exercise the athlete added. What it is and its reps come from the place's choices. */
export interface HandAdded {
  id: string
  slug: string
  sets: number
  restSeconds: number
}

export interface Hand {
  /** By plan row. */
  rows: Readonly<Record<string, HandRow>>
  added: readonly HandAdded[]
  /** Exercises taken out or swapped away: never offered again by the dial. */
  never: readonly string[]
}

export type DraftTime =
  | { is: 'plan' }
  | {
      is: 'fit'
      asked: number
      typed: boolean
      /** The hand edits this time was fitted around. Later ones lie on top. */
      around: Hand
    }

export interface Draft {
  place: EquipmentSetup
  time: DraftTime
  hand: Hand
  /** Row ids without the warm-up, or null while nothing was moved. */
  order: readonly string[] | null
  /** What was last ticked at Home, for when they pick Home again. It changes no row. */
  homeGear?: readonly string[]
}

export type DraftRow = FittedRow & { removed: boolean }

const NOTHING: Hand = { rows: {}, added: [], never: [] }
const PLAN_TIME: DraftTime = { is: 'plan' }

/** The shortest and longest time an athlete can ask for. */
export const TIME_RANGE = { least: 10, most: 120 } as const
export const REST_SECONDS = { step: 15, least: 30, most: 300 } as const
const MOST_ADDED_SETS = 3

export const placeKey = (place: EquipmentSetup) =>
  place.mode === 'gym' ? 'gym' : `home:${[...place.gear].sort().join(',')}`

export const planDraft = (place: EquipmentSetup): Draft => ({
  place,
  time: PLAN_TIME,
  hand: NOTHING,
  order: null,
})

/** Equal content gives equal text, whatever order the keys were written in. */
function textOf(value: unknown): string {
  return JSON.stringify(value, (_, part) =>
    part && typeof part === 'object' && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1)))
      : part
  )
}
export const isSame = (a: unknown, b: unknown) => a === b || textOf(a) === textOf(b)
/** Equal but for the Home gear they remember: the same workout, with nothing to undo between them. */
export const isSameWork = (a: Draft, b: Draft) => {
  const { homeGear: _a, ...one } = a
  const { homeGear: _b, ...other } = b
  return isSame(one, other)
}
export const isPlan = (draft: Draft) => isSameWork(draft, planDraft(draft.place))
/** The plan again, in the same place. The Home gear isn't a change to it, so it stays. */
export const planAgain = ({ place, homeGear }: Draft): Draft => ({
  ...planDraft(place),
  ...(homeGear && { homeGear }),
})

function planAt(workout: Workout, place: EquipmentSetup): PlacePlan {
  const plan = workout.places[placeKey(place)]
  if (!plan) throw new Error('This place has not loaded')
  return plan
}

const choiceAt = (plan: PlacePlan, slug: string) =>
  plan.choices.find((choice) => choice.slug === slug)

/** The plan's row with another exercise in it. It keeps its place and sets. */
function swapped(plan: PlacePlan, row: PlacedRow, slug: string | undefined): PlanRow {
  if (slug === undefined) return row
  const movement = [row.own, row.was].find((one) => one?.slug === slug) ?? choiceAt(plan, slug)
  return movement ? { ...row, ...movement, sets: row.sets } : row
}

function addedRows(plan: PlacePlan, hand: Hand): AddedRow[] {
  return hand.added.flatMap(({ id, slug, sets, restSeconds }) => {
    const movement = choiceAt(plan, slug)
    return movement ? [{ ...movement, id, sets, restSeconds }] : []
  })
}

// ── Rows ───────────────────────────────────────────────────────────────────

function heldValues(plan: PlacePlan, hand: Hand): HeldValues {
  const rows: Record<string, { sets?: number; restSeconds?: number; removed?: true }> = {}
  for (const [id, row] of Object.entries(hand.rows)) {
    rows[id] = {
      ...(row.removed && { removed: true }),
      ...(row.sets?.held && { sets: row.sets.n }),
      ...(row.rest?.held && { restSeconds: row.rest.n }),
    }
  }
  return { rows, added: addedRows(plan, hand) }
}

/** The rows as the dial left them, before any later edit. */
function dialRows(workout: Workout, draft: Draft): FittedRow[] {
  const plan = planAt(workout, draft.place)
  const { time } = draft
  if (time.is === 'plan') {
    return plan.rows.map((row) => ({
      ...row,
      from: 'plan',
      plannedSets: row.sets,
      plannedRestSeconds: row.restSeconds,
    }))
  }
  const { around } = time
  return fitWorkout(
    plan.rows.map((row) => swapped(plan, row, around.rows[row.id]?.swap)),
    time.asked,
    workout.athlete,
    heldValues(plan, around),
    plan.choices.filter(
      (choice) =>
        choice.recommended && choice.needs.length === 0 && !around.never.includes(choice.slug)
    )
  )
}

/** One plan row: the athlete's number, else the dial's, else the plan's. */
function planRow(plan: PlacePlan, draft: Draft, dial: FittedRow, planned: PlacedRow): DraftRow {
  const mine: HandRow = draft.hand.rows[planned.id] ?? {}
  const then: HandRow = draft.time.is === 'fit' ? (draft.time.around.rows[planned.id] ?? {}) : {}
  const row = swapped(plan, planned, mine.swap)
  const dialSets = then.removed || then.sets?.held ? planned.sets : dial.sets
  const dialRest = mine.swap === then.swap && !then.rest?.held ? dial.restSeconds : row.restSeconds
  return {
    ...row,
    from: 'plan',
    plannedSets: planned.sets,
    plannedRestSeconds: row.restSeconds,
    removed: !!mine.removed,
    sets: mine.removed ? 0 : (mine.sets?.n ?? dialSets),
    restSeconds: mine.rest?.n ?? dialRest,
  }
}

/** Every row of the workout in the order shown, taken-out ones included (`removed`, 0 sets). */
export function rowsOf(workout: Workout, draft: Draft): DraftRow[] {
  const plan = planAt(workout, draft.place)
  const planned = new Map(plan.rows.map((row) => [row.id, row]))
  const { hand } = draft
  const fitted = dialRows(workout, draft)

  const fromPlan = fitted.flatMap((row) => {
    const own = row.from === 'plan' && planned.get(row.id)
    return own ? [planRow(plan, draft, row, own)] : []
  })
  const fromHand = addedRows(plan, hand).map((row): DraftRow => {
    const own = choiceAt(plan, row.slug)!
    return {
      ...row,
      from: 'hand',
      plannedSets: addedSets(workout, own),
      plannedRestSeconds: own.restSeconds,
      removed: false,
    }
  })
  // The athlete may have put one of the dial's exercises somewhere else since
  const taken = new Set([...mainRows(fromPlan), ...fromHand].map((row) => row.slug))
  const isTakenOver = (id: string) => hand.added.some((added) => added.id === id)
  const fromDial = fitted.flatMap((row): DraftRow[] =>
    row.from === 'dial' &&
    !isTakenOver(row.id) &&
    !taken.has(row.slug) &&
    !hand.never.includes(row.slug)
      ? [{ ...row, removed: false }]
      : []
  )
  const at = beforeCooldown(fromPlan)
  const rows = [...fromPlan.slice(0, at), ...fromHand, ...fromDial, ...fromPlan.slice(at)]
  return draft.order ? inOrder(rows, draft.order) : rows
}

/** Rows the order doesn't know go before the cooldown. The warm-up always leads. */
function inOrder(rows: readonly DraftRow[], order: readonly string[]): DraftRow[] {
  const main = rows.filter((row) => row.kind !== 'warmup')
  const known = main
    .filter((row) => order.includes(row.id))
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  const fresh = main.filter((row) => !order.includes(row.id))
  const at = beforeCooldown(known)
  return [
    ...rows.filter((row) => row.kind === 'warmup'),
    ...known.slice(0, at),
    ...fresh,
    ...known.slice(at),
  ]
}

/** The rows after the warm-up that are still in the workout. */
export const mainRows = (rows: readonly DraftRow[]) =>
  rows.filter((row) => row.kind !== 'warmup' && !row.removed)

/** What Start says when its rows aren't the ones the athlete saw. The screen shows the new ones. */
export const WORKOUT_CHANGED_MESSAGE = 'This workout changed. Check it and start again.'

/** What Start sends, for the server to compare: every row still in the workout, the warm-up too. */
export const shownRows = (rows: readonly DraftRow[]) =>
  rows
    .filter((row) => row.sets > 0)
    .map(({ slug, sets, restSeconds }) => ({ slug, sets, restSeconds }))

/**
 * The number on the clock. A typed 57 reads 57 while the rows are within a
 * minute of it and nothing changed since; anything else is the nearest 5.
 */
export function minutesShown(workout: Workout, draft: Draft): number {
  const minutes = workoutMinutes(rowsOf(workout, draft))
  const { time } = draft
  const isAsTyped =
    time.is === 'fit' &&
    time.typed &&
    isSame(time.around, draft.hand) &&
    Math.abs(minutes - time.asked) <= 1
  return isAsTyped ? time.asked : shownMinutes(minutes)
}

/** The sets an added exercise starts with: the athlete's own dose, and never many. */
const addedSets = (workout: Workout, choice: Choice) =>
  Math.min(choice.sets, MOST_ADDED_SETS, mostSets(workout.athlete))

// ── Limits ─────────────────────────────────────────────────────────────────

/** Most sets of this row: the athlete's cap, or the plan's own number if that is higher. */
export const mostSetsOf = (workout: Workout, row: DraftRow) =>
  Math.max(mostSets(workout.athlete), row.plannedSets)

/** Least rest of this row. Ages 14–17 never go under the plan's. */
export function leastRestOf(workout: Workout, row: DraftRow): number {
  const floor = row.longRest ? HEAVY_AND_EXPLOSIVE_MIN_REST_SECONDS : REST_SECONDS.least
  return workout.athlete.ageGroup === '14-17' ? Math.max(floor, row.plannedRestSeconds) : floor
}

/** Sets the day still takes. Sets logged past a row's own number count too. */
export const roomLeft = (
  workout: Workout,
  draft: Draft,
  rows: readonly DraftRow[] = rowsOf(workout, draft)
) =>
  roomInDay(
    planAt(workout, draft.place).rows,
    rows.map((row) => ({ ...row, sets: Math.max(row.sets, workout.logged?.[row.id] ?? 0) })),
    workout.athlete
  )

// ── One change ─────────────────────────────────────────────────────────────

export type Edit =
  | { type: 'SETS'; id: string; by: 1 | -1 }
  | { type: 'REST'; id: string; by: 1 | -1 }
  | { type: 'REMOVE'; id: string }
  | { type: 'ADD'; slug: string }
  | { type: 'SWAP'; id: string; slug: string }
  /** `by`: places down the list, or up when negative. One drag is one move. */
  | { type: 'MOVE'; id: string; by: number }
  /** `homeGear`: what Home brings back from now on. */
  | { type: 'PLACE'; to: EquipmentSetup; homeGear?: readonly string[] }

/** Why an edit did nothing. */
export type Refusal =
  | 'not here'
  | 'last set'
  | 'most sets'
  | 'day is full'
  | 'no rest'
  | 'least rest'
  | 'most rest'
  | 'last exercise'
  | 'already here'
  | 'not allowed'
  | 'end of list'
  | 'not loaded'
  | 'set is done'
  | 'already begun'

export type Edited = { draft: Draft } | { refused: Refusal }

const refuse = (refused: Refusal): Edited => ({ refused })

const withHandRow = (hand: Hand, id: string, row: HandRow): Hand => ({
  ...hand,
  rows: { ...hand.rows, [id]: row },
})
const withAdded = (hand: Hand, id: string, change: Partial<HandAdded>): Hand => ({
  ...hand,
  added: hand.added.map((row) => (row.id === id ? { ...row, ...change } : row)),
})
const without = (hand: Hand, id: string, key: 'sets' | 'rest'): Hand => {
  const { [key]: _gone, ...rest } = hand.rows[id] ?? {}
  return withHandRow(hand, id, rest)
}
const neverAgain = (hand: Hand, slug: string): Hand => ({
  ...hand,
  never: [...new Set([...hand.never, slug])].sort(),
})
const allowAgain = (hand: Hand, slug: string): Hand => ({
  ...hand,
  never: hand.never.filter((gone) => gone !== slug),
})

/** The number a row would have if the athlete had never set it. */
function dialNumber(workout: Workout, draft: Draft, id: string, key: 'sets' | 'rest') {
  const clean: Draft = {
    ...draft,
    hand: without(draft.hand, id, key),
    time:
      draft.time.is === 'fit'
        ? { ...draft.time, around: without(draft.time.around, id, key) }
        : draft.time,
  }
  const row = rowsOf(workout, clean).find((candidate) => candidate.id === id)
  return key === 'sets' ? row?.sets : row?.restSeconds
}

/** Drops entries that say nothing, so equal drafts are equal text. */
function tidy(workout: Workout, draft: Draft): Draft {
  let next = draft
  for (const [id, row] of Object.entries(draft.hand.rows)) {
    for (const key of ['sets', 'rest'] as const) {
      const value = row[key]
      if (!value || value.held) continue
      const candidate = { ...next, hand: without(next.hand, id, key) }
      const now = rowsOf(workout, candidate).find((r) => r.id === id)
      if ((key === 'sets' ? now?.sets : now?.restSeconds) === value.n) next = candidate
    }
  }
  const rows = Object.entries(next.hand.rows).filter(([, row]) => Object.keys(row).length > 0)
  return { ...next, hand: { ...next.hand, rows: Object.fromEntries(rows) } }
}

/** An exercise the dial added becomes the athlete's when they change it, in the same place. */
function takeOver(workout: Workout, draft: Draft, row: DraftRow): Draft {
  if (row.from !== 'dial') return draft
  return {
    ...draft,
    order: mainRows(rowsOf(workout, draft)).map((other) => other.id),
    hand: {
      ...draft.hand,
      added: [
        ...draft.hand.added,
        { id: row.id, slug: row.slug, sets: row.sets, restSeconds: row.restSeconds },
      ],
    },
  }
}

/** An id of its own, also when an earlier added row now holds another exercise. */
function freshId(hand: Hand, slug: string): string {
  const taken = new Set(hand.added.map((row) => row.id))
  let id = addedId(slug)
  for (let n = 2; taken.has(id); n++) id = `${addedId(slug)}:${n}`
  return id
}

/** An exercise that can be put in here. */
const openChoice = (plan: PlacePlan, slug: string) => {
  const choice = choiceAt(plan, slug)
  return choice?.needs.length === 0 ? choice : undefined
}

/** The draft after one edit of a row or the place, or why nothing happened. */
export function edit(workout: Workout, draft: Draft, change: Edit): Edited {
  const plan = planAt(workout, draft.place)
  const rows = rowsOf(workout, draft)
  const main = mainRows(rows)
  const room = roomLeft(workout, draft, rows)
  const row = 'id' in change ? main.find((candidate) => candidate.id === change.id) : undefined
  const done = (next: Draft): Edited => ({ draft: tidy(workout, next) })
  const logged = (row && workout.logged?.[row.id]) ?? 0

  switch (change.type) {
    case 'SETS': {
      if (!row) return refuse('not here')
      const n = row.sets + change.by
      if (change.by < 0 && n < logged) return refuse('set is done')
      if (n < 1) return refuse('last set')
      if (change.by > 0 && n > mostSetsOf(workout, row)) return refuse('most sets')
      if (change.by > 0 && isTraining(row) && room < 1) return refuse('day is full')
      const mine = takeOver(workout, draft, row)
      if (row.from !== 'plan')
        return done({ ...mine, hand: withAdded(mine.hand, row.id, { sets: n }) })
      const value = { n, held: n !== dialNumber(workout, draft, row.id, 'sets') }
      return done(setValue(mine, row.id, { sets: value }))
    }

    case 'REST': {
      if (!row || row.sets < 2) return refuse(row ? 'no rest' : 'not here')
      const { step, most } = REST_SECONDS
      const n =
        change.by > 0
          ? (Math.floor(row.restSeconds / step) + 1) * step
          : (Math.ceil(row.restSeconds / step) - 1) * step
      if (change.by < 0 && n < leastRestOf(workout, row)) return refuse('least rest')
      if (change.by > 0 && n > most) return refuse('most rest')
      const mine = takeOver(workout, draft, row)
      if (row.from !== 'plan')
        return done({ ...mine, hand: withAdded(mine.hand, row.id, { restSeconds: n }) })
      const value = { n, held: n !== dialNumber(workout, draft, row.id, 'rest') }
      return done(setValue(mine, row.id, { rest: value }))
    }

    case 'REMOVE': {
      if (!row) return refuse('not here')
      if (logged > 0) return refuse('already begun')
      const others = main.some((other) => isTraining(other) && other.sets > 0 && other !== row)
      if (isTraining(row) && !others) return refuse('last exercise')
      if (row.from !== 'plan') {
        const added = draft.hand.added.filter((other) => other.id !== row.id)
        return done({ ...draft, hand: neverAgain({ ...draft.hand, added }, row.slug) })
      }
      const swap = draft.hand.rows[row.id]?.swap
      const hand = withHandRow(draft.hand, row.id, { removed: true, ...(swap && { swap }) })
      return done({ ...draft, hand: swap ? neverAgain(hand, swap) : hand })
    }

    case 'ADD': {
      if (main.some((other) => other.slug === change.slug)) return refuse('already here')
      const back = rows.find((other) => other.removed && other.slug === change.slug)
      const choice = openChoice(plan, change.slug)
      if (!back && !choice) return refuse('not allowed')
      if (room < 1 && isTraining(back ?? choice!)) return refuse('day is full')
      const hand = allowAgain(draft.hand, change.slug)
      if (back) {
        const { removed: _back, ...kept } = hand.rows[back.id]
        const sets = isTraining(back) ? Math.min(back.plannedSets, room) : back.plannedSets
        const value = { n: sets, held: false }
        return done({ ...draft, hand: withHandRow(hand, back.id, { ...kept, sets: value }) })
      }
      const id = freshId(hand, change.slug)
      const sets = Math.min(addedSets(workout, choice!), room)
      return done({
        ...draft,
        // It joins the end, also when it was somewhere else before
        order: draft.order && draft.order.filter((other) => other !== id),
        hand: {
          ...hand,
          added: [...hand.added, { id, slug: change.slug, sets, restSeconds: choice!.restSeconds }],
        },
      })
    }

    case 'SWAP': {
      if (!row || !isTraining(row)) return refuse('not here')
      if (logged > 0) return refuse('already begun')
      if (main.some((other) => other.slug === change.slug)) return refuse('already here')
      const planned = plan.rows.find((own) => own.id === row.id)
      const isPlans = planned?.slug === change.slug
      const choice = openChoice(plan, change.slug)
      if (!choice && !(planned && canSwapIn(plan, planned, change.slug)))
        return refuse('not allowed')
      // A row the dial had emptied comes back with the plan's sets, if the day has room
      if (!row.sets && room < 1) return refuse('day is full')
      const cap = mostSetsOf(workout, row)
      const sets = row.sets ? Math.min(row.sets, cap) : Math.min(row.plannedSets, cap, room)
      const mine = takeOver(workout, draft, row)
      const hand = neverAgain(allowAgain(mine.hand, change.slug), row.slug)
      if (row.from !== 'plan') {
        const { slug, restSeconds } = choice!
        return done({ ...mine, hand: withAdded(hand, row.id, { slug, restSeconds, sets }) })
      }
      const { swap: _swap, rest: _rest, ...kept } = hand.rows[row.id] ?? {}
      return done({
        ...mine,
        hand: withHandRow(hand, row.id, {
          ...kept,
          ...(!isPlans && { swap: change.slug }),
          ...(!kept.sets && sets !== row.sets && { sets: { n: sets, held: false } }),
        }),
      })
    }

    case 'MOVE': {
      const ids = main.map((other) => other.id)
      const from = ids.indexOf(change.id)
      const to = from + change.by
      if (from < 0) return refuse('not here')
      if (to < 0 || to >= ids.length) return refuse('end of list')
      ids.splice(to, 0, ...ids.splice(from, 1))
      // Back where everything was: nothing was moved
      const unmoved = mainRows(rowsOf(workout, { ...draft, order: null })).map((one) => one.id)
      return { draft: { ...draft, order: isSame(ids, unmoved) ? null : ids } }
    }

    case 'PLACE': {
      const next = workout.places[placeKey(change.to)]
      if (!next) return refuse('not loaded')
      const { to, homeGear = draft.homeGear } = change
      const moved: Draft = {
        ...draft,
        place: to,
        hand: handAt(draft.hand, plan, next),
        ...(homeGear && { homeGear }),
      }
      const asked = done(keepAdded(workout, draft.hand.added, askAgain(workout, moved)))
      // Nothing left for the dial to take out: the plan here, with what still fits
      return 'draft' in asked && brokenRule(workout, asked.draft)
        ? done(onNewPlan(workout, moved))
        : asked
    }
  }
}

const setValue = (draft: Draft, id: string, value: Pick<HandRow, 'sets' | 'rest'>): Draft => ({
  ...draft,
  hand: withHandRow(draft.hand, id, { ...draft.hand.rows[id], ...value }),
})

/** Whether this exercise can take the row's place here. */
const canSwapIn = (plan: PlacePlan, row: PlacedRow, slug: string) =>
  isTraining(row) &&
  ([row.own, row.was, row].some((one) => one?.slug === slug) || !!openChoice(plan, slug))

/** The rows the athlete changed, by the exercises another plan has. Its own rows come first. */
function rowsAt(rows: Hand['rows'], to: PlacePlan): Hand['rows'] {
  const next = new Map(
    to.rows.flatMap((own): [string, HandRow][] => {
      const row = own.kind === 'warmup' ? undefined : rows[own.id]
      if (!row) return []
      const { swap, ...kept } = row
      return [[own.id, swap && canSwapIn(to, own, swap) ? row : kept]]
    })
  )
  // The new plan may already hold the exercise swapped in. The plan's row stays, once.
  // Letting go of one swap brings a row back, which can be another swap's exercise
  for (let isDone = false; !isDone;) {
    const inPlan = to.rows.filter((row) => {
      const mine = next.get(row.id)
      return row.kind !== 'warmup' && !mine?.removed && !mine?.swap
    })
    isDone = true
    for (const [id, { swap, ...kept }] of next) {
      if (!swap || !inPlan.some((row) => row.slug === swap)) continue
      next.set(id, kept)
      isDone = false
      break
    }
  }
  return Object.fromEntries(next)
}

/** The athlete's exercises that aren't in the plan here and can be done here. */
function addedAt(hand: Pick<Hand, 'rows' | 'added'>, to: PlacePlan): readonly HandAdded[] {
  const inPlan = new Set(
    to.rows
      .filter((row) => row.kind !== 'warmup' && !hand.rows[row.id]?.removed)
      .map((row) => hand.rows[row.id]?.swap ?? row.slug)
  )
  return hand.added.filter((row) => !inPlan.has(row.slug) && !!openChoice(to, row.slug))
}

/**
 * The plan of a new place can already have an exercise the athlete added, and a short time can take
 * all its sets out. Then their sets stay on the plan's row.
 */
function keepAdded(workout: Workout, added: readonly HandAdded[], draft: Draft): Draft {
  const emptied = rowsOf(workout, draft).flatMap((row): [string, HandRow][] => {
    const mine = !row.removed && row.sets === 0 && added.find((one) => one.slug === row.slug)
    const sets = mine && { n: mine.sets, held: true }
    return sets ? [[row.id, { ...draft.hand.rows[row.id], sets }]] : []
  })
  if (emptied.length === 0) return draft
  const rows = { ...draft.hand.rows, ...Object.fromEntries(emptied) }
  const next = askAgain(workout, { ...draft, hand: { ...draft.hand, rows } })
  // Room for one can come from another
  return brokenRule(workout, next) ? draft : keepAdded(workout, added, next)
}

/** The athlete's edits, taken to another place. What can't be done there goes. */
function handAt(hand: Hand, from: PlacePlan, to: PlacePlan): Hand {
  const doneBefore = new Map(
    from.rows.map((row) => [row.id, hand.rows[row.id]?.swap ?? row.slug] as const)
  )
  const rows = rowsAt(hand.rows, to)
  // A rest set by hand was for the exercise that was there
  const fitting = to.rows.flatMap((own): [string, HandRow][] => {
    const row = rows[own.id]
    if (!row) return []
    const { rest, ...kept } = row
    const isSameExercise = doneBefore.get(own.id) === (row.swap ?? own.slug)
    return [[own.id, { ...kept, ...(rest && isSameExercise && { rest }) }]]
  })
  const next = { ...hand, rows: Object.fromEntries(fitting) }
  return { ...next, added: addedAt(next, to) }
}

/**
 * The draft after the plan under it changed. What the athlete swapped, took
 * out and added stays that way, and so does the time they asked for. Sets,
 * reps and rest come from the new plan. An edit that no longer fits goes.
 */
export function onNewPlan(workout: Workout, draft: Draft): Draft {
  const plan = planAt(workout, draft.place)
  const kept = Object.entries(draft.hand.rows).map(([id, { sets: _s, rest: _r, ...row }]) => [
    id,
    row,
  ])
  const rows = rowsAt(Object.fromEntries(kept), plan)
  const added = addedAt({ rows, added: draft.hand.added }, plan).map((row) => {
    const choice = choiceAt(plan, row.slug)!
    return { ...row, sets: addedSets(workout, choice), restSeconds: choice.restSeconds }
  })
  const hands: Hand[] = [
    { ...draft.hand, rows, added },
    { ...draft.hand, rows, added: [] },
    NOTHING,
  ]
  for (const hand of hands) {
    const next = tidy(workout, askAgain(workout, { ...draft, hand }))
    if (!brokenRule(workout, next)) return next
  }
  return planAgain(draft)
}

// ── The time ───────────────────────────────────────────────────────────────

/** Before the dial moves, numbers that aren't held go back to it. */
function letGo(hand: Hand): Hand {
  const rows = Object.entries(hand.rows).flatMap(([id, { sets, rest, ...row }]) => {
    const kept: HandRow = { ...row, ...(sets?.held && { sets }), ...(rest?.held && { rest }) }
    return Object.keys(kept).length > 0 ? [[id, kept] as const] : []
  })
  return { ...hand, rows: Object.fromEntries(rows) }
}

/**
 * The plan's own sets, when that is the time asked for. Not when they no longer fit in the day
 * beside what the athlete added: the dial makes room for it, as at every other time.
 */
function atPlanTime(workout: Workout, draft: Draft, hand: Hand, asked: number): Draft | null {
  const plan: Draft = { ...draft, time: PLAN_TIME, hand }
  return asked === minutesShown(workout, plan) &&
    roomLeft(workout, plan, rowsOf(workout, plan)) >= 0
    ? plan
    : null
}

/**
 * The draft at the time asked for. The number already shown changes nothing,
 * and the plan's own number gives the plan, not a fit to it: 52.7 minutes
 * shows 55, and fitting it to 55 would add a set nobody asked for.
 */
export function atTime(workout: Workout, draft: Draft, asked: number, typed: boolean): Draft {
  if (asked === minutesShown(workout, draft)) return draft
  const hand = letGo(draft.hand)
  const plan = atPlanTime(workout, draft, hand, asked)
  if (plan) return plan
  const next: Draft = { ...draft, time: { is: 'fit', asked, typed, around: hand }, hand }
  const isNoChange =
    isSame(rowsOf(workout, next), rowsOf(workout, draft)) &&
    minutesShown(workout, next) === minutesShown(workout, draft)
  return isNoChange ? draft : next
}

/** The same time, worked out again in another place. */
function askAgain(workout: Workout, draft: Draft): Draft {
  if (draft.time.is === 'plan') {
    // Another plan can have a smaller day: the dial makes room there too
    if (roomLeft(workout, draft, rowsOf(workout, draft)) >= 0) return draft
    const { least, most } = TIME_RANGE
    const asked = Math.min(most, Math.max(least, minutesShown(workout, draft)))
    const hand = letGo(draft.hand)
    return { ...draft, time: { is: 'fit', asked, typed: false, around: hand }, hand }
  }
  const hand = letGo(draft.hand)
  return (
    atPlanTime(workout, draft, hand, draft.time.asked) ?? {
      ...draft,
      time: { ...draft.time, around: hand },
      hand,
    }
  )
}

// ── Checking a draft from somewhere else ───────────────────────────────────

/** More of anything than this isn't a workout someone edited. */
const MOST_ENTRIES = 200

/** The first rule these edits break by themselves, whatever the numbers come to. */
function brokenHand(plan: PlacePlan, hand: Hand): Refusal | null {
  const isCount = (n: number, least: number) => Number.isInteger(n) && n >= least
  const ids = new Set(plan.rows.map((row) => row.id))
  if (hand.never.length > MOST_ENTRIES) return 'not allowed'
  for (const [id, { swap, sets, rest }] of Object.entries(hand.rows)) {
    const row = plan.rows.find((own) => own.id === id)
    if (!row || row.kind === 'warmup') return 'not here'
    if (swap !== undefined && !canSwapIn(plan, row, swap)) return 'not allowed'
    if (sets && !isCount(sets.n, 1)) return 'last set'
    if (rest && !isCount(rest.n, 0)) return 'least rest'
  }
  for (const { id, slug, sets, restSeconds } of hand.added) {
    if (ids.has(id)) return 'already here'
    ids.add(id)
    if (!openChoice(plan, slug)) return 'not allowed'
    if (!isCount(sets, 1)) return 'last set'
    if (!isCount(restSeconds, 0)) return 'least rest'
  }
  return null
}

/**
 * The first rule a draft breaks, or null. The server asks this about every
 * draft it is sent; `edit` and `atTime` never make one that breaks a rule.
 */
export function brokenRule(workout: Workout, draft: Draft): Refusal | null {
  const plan = workout.places[placeKey(draft.place)]
  if (!plan) return 'not loaded'
  const { time, hand, order } = draft
  if (order && (order.length > MOST_ENTRIES || new Set(order).size < order.length)) {
    return 'not allowed'
  }
  if (draft.homeGear && draft.homeGear.length > MOST_ENTRIES) return 'not allowed'
  const { least, most } = TIME_RANGE
  if (time.is === 'fit') {
    if (!Number.isInteger(time.asked) || time.asked < least || time.asked > most) {
      return 'not allowed'
    }
    const broken = brokenHand(plan, time.around)
    if (broken) return broken
  }
  const broken = brokenHand(plan, hand)
  if (broken) return broken

  const rows = rowsOf(workout, draft)
  const main = mainRows(rows)
  if (new Set(main.map((row) => row.slug)).size < main.length) return 'already here'
  if (!main.some((row) => isTraining(row) && row.sets > 0)) return 'last exercise'
  if (main.some((row) => row.sets > mostSetsOf(workout, row))) return 'most sets'
  if (roomLeft(workout, draft, rows) < 0) return 'day is full'
  for (const row of main) {
    const mine = row.from === 'hand' || hand.rows[row.id]?.rest
    if (!mine || row.restSeconds === row.plannedRestSeconds) continue
    if (row.restSeconds < leastRestOf(workout, row)) return 'least rest'
    if (row.restSeconds > REST_SECONDS.most) return 'most rest'
  }
  return null
}

/** Whether a row carries the athlete's own numbers, for its outline. */
export function setByHand(draft: Draft, row: DraftRow): { sets: boolean; rest: boolean } {
  const mine = draft.hand.rows[row.id]
  return { sets: !!mine?.sets?.held, rest: !!mine?.rest?.held }
}

export type TimeNote = 'needs at least' | 'cannot go under' | 'tops out at' | 'closest to'

/**
 * Why the clock can't rest at the time asked for, or null when it can. Also when
 * asking changed nothing, as when 120 is asked of an easy week already at its most.
 */
export function whyNotAt(
  workout: Workout,
  draft: Draft,
  asked: number,
  typed: boolean
): TimeNote | null {
  if (asked === minutesShown(workout, draft)) return null
  const hand = letGo(draft.hand)
  return timeNote(workout, { ...draft, time: { is: 'fit', asked, typed, around: hand }, hand })
}

/** Why the dial rests on another number than the one asked for. */
export function timeNote(workout: Workout, draft: Draft): TimeNote | null {
  const { time } = draft
  if (time.is === 'plan' || !isSame(time.around, draft.hand)) return null
  const shown = minutesShown(workout, draft)
  const asked = time.typed ? time.asked : shownMinutes(time.asked)
  if (shown === asked) return null
  if (shown > asked) {
    const isHeld = mainRows(rowsOf(workout, draft)).some((row) => {
      const mine = setByHand(draft, row)
      return row.sets > 0 && (row.from === 'hand' || mine.sets || mine.rest)
    })
    return isHeld ? 'needs at least' : 'cannot go under'
  }
  const most = { ...draft, time: { ...time, asked: 120, typed: false } }
  return minutesShown(workout, most) <= shown ? 'tops out at' : 'closest to'
}
