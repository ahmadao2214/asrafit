/** The weights an athlete owns while they change them, as one value. `useRackSaving` sends them. */
import type { HomeWeights } from './homeRack'

export type RackSaving =
  | { is: 'saved' }
  /** The rack is open, or was just closed. */
  | { is: 'changing'; draft: HomeWeights }
  | { is: 'saving'; draft: HomeWeights }
  | { is: 'failed'; draft: HomeWeights }

export type RackEvent =
  | { type: 'CHANGE'; draft: HomeWeights }
  | { type: 'SEND' }
  /** Nothing was different after all. */
  | { type: 'SAME' }
  /** The answers name what was sent: one that comes after a newer change says nothing about it. */
  | { type: 'STORED'; draft: HomeWeights }
  | { type: 'FAILED'; draft: HomeWeights }

export const RACK_SAVED: RackSaving = { is: 'saved' }

export function rackStep(state: RackSaving, event: RackEvent): RackSaving {
  switch (event.type) {
    case 'CHANGE':
      return { is: 'changing', draft: event.draft }
    case 'SEND':
      return state.is === 'changing' || state.is === 'failed'
        ? { is: 'saving', draft: state.draft }
        : state
    case 'SAME':
      return state.is === 'saving' ? state : RACK_SAVED
    case 'STORED':
      return state.is === 'saving' && state.draft === event.draft ? RACK_SAVED : state
    case 'FAILED':
      return state.is === 'saving' && state.draft === event.draft
        ? { is: 'failed', draft: state.draft }
        : state
  }
}
