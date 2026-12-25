/**
 * The workout screen before Start, as one function: the state and what just
 * happened go in, the next state comes out. It reads no clock, starts no timer
 * and calls no server. A timer only sends an event.
 *
 * Only `draft` is ever saved. The rows and the minutes come from it
 * (`rowsOf`, `minutesShown`) and are never kept here.
 */
import {
  atTime,
  edit,
  isPlan,
  isSameWork,
  minutesShown,
  placeKey,
  planAgain,
  TIME_RANGE,
  whyNotAt,
  type Draft,
  type Edit,
  type Refusal,
  type TimeNote,
  type Workout,
} from './workoutDraft'
import type { EquipmentSetup } from './trainingEquipment'

/** From here the clock says overtime. */
export const OVERTIME_MINUTES = 90

/** What the wheel is doing. The draft waits until it rests. */
export type Turn =
  | { is: 'rest' }
  | { is: 'finger'; at: number }
  | { is: 'gliding'; to: number; typed: boolean }
  /** `to`: the number in the field, null while it is empty. */
  | { is: 'typing'; to: number | null }

/** Taps that belong to one Undo step. */
type Run = 'none' | 'time' | 'place' | `SETS:${string}` | `REST:${string}`

/** What is open over the screen. Never two at once. */
export type WorkoutSheet =
  | { is: 'none' }
  | { is: 'add' | 'place' | 'warmup' }
  | { is: 'swap' | 'howTo' | 'max'; id: string }

export interface WorkoutScreenState {
  draft: Draft
  /** Earlier drafts, for Undo. Never saved. */
  past: readonly Draft[]
  /**
   * What the latest change started from, for what it cost and what to say about
   * it. Null when nothing was changed yet, or the last thing was a way back.
   */
  before: Draft | null
  run: Run
  turn: Turn
  sheet: WorkoutSheet
  /** The clock is a strip under the list, or open in full. */
  clock: 'strip' | 'full'
  /** Why the last edit did nothing. */
  refused: Refusal | null
  /** The time last asked for, when the clock had to rest somewhere else. */
  missed: { asked: number; why: TimeNote } | null
}

export type WorkoutEvent =
  | Edit
  // The wheel
  | { type: 'TOUCH' }
  | { type: 'PASS'; at: number }
  | { type: 'LIFT'; to?: number }
  | { type: 'TAP_TIME'; to: number }
  | { type: 'ARRIVE' }
  | { type: 'TYPE' }
  /** The number in the field, at every key. */
  | { type: 'TYPING'; minutes: number | null }
  /** Null when typing was left without a number. */
  | { type: 'TYPED'; minutes: number | null }
  /** 1.5 seconds with nothing new. */
  | { type: 'QUIET' }
  // What is open
  | { type: 'CLOCK'; size: 'strip' | 'full' }
  | { type: 'OPEN'; sheet: WorkoutSheet }
  | { type: 'CLOSE' }
  // Ways back
  | { type: 'UNDO' }
  | { type: 'RESET' }
  /** Start was pressed, or the app is leaving the screen. */
  | { type: 'SETTLE' }

const RESTING: Turn = { is: 'rest' }

export const openWorkout = (draft: Draft): WorkoutScreenState => ({
  draft,
  past: [],
  before: null,
  run: 'none',
  turn: RESTING,
  sheet: { is: 'none' },
  clock: 'strip',
  refused: null,
  missed: null,
})

/** A new draft as one Undo step. A run shares a step, and one that ends where it began leaves none. */
function put(state: WorkoutScreenState, draft: Draft, run: Run): WorkoutScreenState {
  if (isSameWork(draft, state.draft)) return { ...state, draft, refused: null, missed: null }
  const began = run !== 'none' && state.run === run ? state.past.at(-1) : undefined
  if (began && isSameWork(began, draft)) {
    const past = state.past.slice(0, -1)
    return { ...state, draft, past, before: null, run: 'none', refused: null, missed: null }
  }
  return {
    ...state,
    draft,
    past: began ? state.past : [...state.past, state.draft],
    before: began ?? state.draft,
    run,
    refused: null,
    missed: null,
  }
}

const inRange = (minutes: number) =>
  Math.min(TIME_RANGE.most, Math.max(TIME_RANGE.least, Math.round(minutes)))

/** The time a turn asks for, if it asks for one. */
function askedBy(turn: Turn): { minutes: number; typed: boolean } | null {
  switch (turn.is) {
    case 'rest':
      return null
    case 'finger':
      return { minutes: turn.at, typed: false }
    case 'gliding':
      return { minutes: turn.to, typed: turn.typed }
    case 'typing':
      return turn.to === null ? null : { minutes: turn.to, typed: true }
  }
}

/** The draft the clock is on its way to. */
function goalOf(workout: Workout, state: WorkoutScreenState): Draft {
  const { turn, draft } = state
  const goal = askedBy(turn)
  if (!goal) return draft
  const { minutes: asked, typed } = goal
  if (asked === minutesShown(workout, draft)) return draft
  // Back at the time this run began with is the draft it began with
  const began = state.run === 'time' ? state.past.at(-1) : undefined
  if (began && asked === minutesShown(workout, began)) return began
  return atTime(workout, draft, asked, typed)
}

/**
 * The draft to draw. While the wheel moves, the rows show where it would stop. A number
 * being typed isn't one yet: 9 on the way to 90 changes nothing.
 */
export const shownDraft = (workout: Workout, state: WorkoutScreenState): Draft =>
  state.turn.is === 'typing' ? state.draft : goalOf(workout, state)

/** Ends the wheel's turn now, at the time it was going to. */
function settle(workout: Workout, state: WorkoutScreenState): WorkoutScreenState {
  if (state.turn.is === 'rest') return state
  const still = { ...state, turn: RESTING }
  const goal = askedBy(state.turn)
  if (!goal) return still
  const { minutes: asked, typed } = goal
  const why = whyNotAt(workout, state.draft, asked, typed)
  return {
    ...put(still, goalOf(workout, state), 'time'),
    missed: why && { asked, why },
  }
}

function runOf(change: Edit): Run {
  switch (change.type) {
    case 'SETS':
    case 'REST':
      return `${change.type}:${change.id}`
    case 'PLACE':
      return 'place'
    default:
      return 'none'
  }
}

export function workoutStep(
  workout: Workout,
  state: WorkoutScreenState,
  event: WorkoutEvent
): WorkoutScreenState {
  switch (event.type) {
    case 'TOUCH': {
      const still = settle(workout, state)
      return { ...still, turn: { is: 'finger', at: minutesShown(workout, still.draft) } }
    }
    case 'PASS':
      return state.turn.is === 'finger' ? { ...state, turn: { is: 'finger', at: event.at } } : state
    case 'LIFT':
      return state.turn.is === 'finger'
        ? { ...state, turn: { is: 'gliding', to: event.to ?? state.turn.at, typed: false } }
        : state
    case 'TAP_TIME':
      return {
        ...settle(workout, state),
        turn: { is: 'gliding', to: event.to, typed: false },
      }
    case 'ARRIVE':
      return state.turn.is === 'gliding' ? settle(workout, state) : state
    case 'TYPE':
      return { ...settle(workout, state), turn: { is: 'typing', to: null } }
    case 'TYPING':
      return state.turn.is === 'typing'
        ? {
            ...state,
            turn: { is: 'typing', to: event.minutes === null ? null : inRange(event.minutes) },
          }
        : state
    case 'TYPED': {
      if (state.turn.is !== 'typing') return state
      if (event.minutes === null) return { ...state, turn: RESTING }
      return { ...state, turn: { is: 'gliding', to: inRange(event.minutes), typed: true } }
    }
    case 'QUIET':
      return state.run === 'none' ? state : { ...state, run: 'none' }

    // A turn goes on, whatever size the clock is drawn at. The field is only in the full one
    case 'CLOCK':
      return {
        ...(state.turn.is === 'typing' ? settle(workout, state) : state),
        clock: event.size,
      }
    case 'OPEN':
      return { ...settle(workout, state), sheet: event.sheet }
    case 'CLOSE':
      return {
        ...state,
        sheet: { is: 'none' },
        // One visit to the place sheet is one Undo step
        run: state.sheet.is === 'place' ? 'none' : state.run,
      }

    case 'UNDO': {
      const still = settle(workout, state)
      const draft = still.past.at(-1)
      return draft
        ? {
            ...still,
            // The gear they have at home isn't part of what is undone
            draft: keepingGear(draft, still.draft),
            past: still.past.slice(0, -1),
            before: null,
            run: 'none',
            refused: null,
            missed: null,
          }
        : still
    }
    case 'RESET': {
      const still = settle(workout, state)
      return { ...put(still, planAgain(still.draft), 'none'), before: null, run: 'none' }
    }
    case 'SETTLE':
      return settle(workout, state)

    default: {
      const still = settle(workout, state)
      const run = runOf(event)
      const began = still.run === 'place' ? still.past.at(-1) : undefined
      if (event.type === 'PLACE' && began && isSamePlace(began.place, event.to)) {
        return put(
          still,
          keepingGear(began, { homeGear: event.homeGear ?? still.draft.homeGear }),
          run
        )
      }
      const result = edit(workout, still.draft, event)
      return 'refused' in result
        ? { ...still, refused: result.refused }
        : put(still, result.draft, run)
    }
  }
}

const keepingGear = (draft: Draft, { homeGear }: Pick<Draft, 'homeGear'>): Draft => ({
  ...draft,
  ...(homeGear && { homeGear }),
})

const isSamePlace = (a: EquipmentSetup, b: EquipmentSetup) => placeKey(a) === placeKey(b)

export const canUndo = (state: WorkoutScreenState) => state.past.length > 0

/** Reset shows when there is something to clear, unless one Undo clears it too. */
export function canReset(state: WorkoutScreenState): boolean {
  if (isPlan(state.draft)) return false
  const before = state.past.at(-1)
  return !(before && isPlan(before) && isSamePlace(before.place, state.draft.place))
}

/** The overtime signal, once each time a change takes the clock to it. */
export const entersOvertime = (before: number, after: number) =>
  before < OVERTIME_MINUTES && after >= OVERTIME_MINUTES
