/**
 * Changing a started workout, as one value. The changes stay here until Done
 * sends them, once. `useRowsEditing` calls the server and sends the answer in.
 */
import { withoutChanges } from './sessionEdit'
import { isSame, type Draft, type Workout } from './workoutDraft'
import type { PlaceDetails } from './workoutEditing'
import {
  openWorkout,
  workoutStep,
  type WorkoutEvent,
  type WorkoutScreenState,
} from './workoutScreenState'
import type { HomeWeights } from './homeRack'
import { NEWER_DRAFT_NOTE } from './workoutScreenText'

/** The started workout as `sessionEdits.forSession` sends it. */
export interface RowsPage {
  rowsVersion: number
  workout: Workout
  draft: Draft
  details: PlaceDetails
  /** What they own. Undefined from an older backend. */
  homeWeights?: HomeWeights | null
}

interface Shown {
  page: RowsPage
  screen: WorkoutScreenState
  /** Why the workout isn't as the athlete left it. Goes with their next change. */
  notice: string
}

export type RowsEditing =
  | { is: 'closed' }
  | { is: 'loading' }
  /** `failed`: the last try didn't get through. The changes are still here. */
  | (Shown & { is: 'editing' | 'saving' | 'failed' })

export type RowsEvent =
  | { type: 'OPEN' }
  /** The workout from the server, now or again. Null when it can't be changed any more. */
  | { type: 'PAGE'; page: RowsPage | null }
  /** `workout`: the page's, with what is logged by now. */
  | { type: 'DO'; event: WorkoutEvent; workout: Workout }
  /** The open sets of a row are skipped: its own changes go, so nothing opens again. */
  | { type: 'SKIPPED_REST'; id: string }
  | { type: 'SAVE' }
  | { type: 'FAILED' }
  /** Changed on another phone: `page` is how it is now. */
  | { type: 'STALE'; page: RowsPage }
  /** Saved, given up, or nothing was changed. */
  | { type: 'CLOSE' }

export const CLOSED: RowsEditing = { is: 'closed' }

const showing = (page: RowsPage, notice = ''): RowsEditing => ({
  is: 'editing',
  page,
  screen: openWorkout(page.draft),
  notice,
})

export function rowsStep(state: RowsEditing, event: RowsEvent): RowsEditing {
  switch (event.type) {
    case 'OPEN':
      return state.is === 'closed' ? { is: 'loading' } : state
    case 'CLOSE':
      return CLOSED
    case 'PAGE': {
      const { page } = event
      if (state.is === 'closed') return state
      if (!page) return CLOSED
      if (state.is === 'loading') return showing(page)
      if (page.rowsVersion === state.page.rowsVersion) return { ...state, page }
      // The answer to a save says whose change this was
      return state.is === 'saving' ? state : showing(page, NEWER_DRAFT_NOTE)
    }
    case 'STALE':
      return state.is === 'saving' ? showing(event.page, NEWER_DRAFT_NOTE) : state
    case 'DO': {
      if (state.is !== 'editing' && state.is !== 'failed') return state
      const screen = workoutStep(event.workout, state.screen, event.event)
      if (isSame(screen.draft, state.screen.draft)) return { ...state, screen }
      return { ...state, is: 'editing', screen, notice: '' }
    }
    case 'SKIPPED_REST': {
      if (state.is !== 'editing' && state.is !== 'failed') return state
      const draft = withoutChanges(state.page.draft, state.screen.draft, event.id)
      return { ...state, screen: { ...openWorkout(draft) }, notice: '' }
    }
    case 'SAVE':
      return state.is === 'editing' || state.is === 'failed' ? { ...state, is: 'saving' } : state
    case 'FAILED':
      return state.is === 'saving' ? { ...state, is: 'failed' } : state
  }
}

/** Whether Done has anything to send. */
export const hasChanges = ({ page, screen }: Shown) => !isSame(page.draft.hand, screen.draft.hand)
