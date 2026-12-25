/** The weights an athlete owns while they change them, as one value. `useRackSaving` sends them. */
import type { HomeWeights } from './homeRack'

/**
 * `since`: what was saved when they began, then every draft sent that the server hasn't answered
 * for. Only what differs from those is theirs to change: another phone may save weights meanwhile.
 */
interface Changing {
  draft: HomeWeights
  since: readonly HomeWeights[]
  /** The exercises they had gone back to with these weights, where Undo brings the weights back. */
  keep?: string[]
}
export type RackSaving =
  | { is: 'saved' }
  /** The rack is open, or was just closed. */
  | ({ is: 'changing' } & Changing)
  | ({ is: 'saving' } & Changing)
  | ({ is: 'failed' } & Changing)

export type RackEvent =
  /** `saved`: what the server had as they made this change. */
  | { type: 'CHANGE'; draft: HomeWeights; saved: HomeWeights; keep?: string[] }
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
      return {
        is: 'changing',
        draft: event.draft,
        since: state.is === 'saved' ? [event.saved] : state.since,
        ...(event.keep && { keep: event.keep }),
      }
    case 'SEND':
      return state.is === 'changing' || state.is === 'failed'
        ? { ...state, is: 'saving', since: [...state.since, state.draft] }
        : state
    case 'SAME':
      return state.is === 'saving' ? state : RACK_SAVED
    case 'STORED': {
      if (state.is === 'saved') return state
      if (state.is === 'saving' && state.draft === event.draft) return RACK_SAVED
      // It arrived, so what they change now is changed from this one
      const at = state.since.lastIndexOf(event.draft)
      return at > 0 ? { ...state, since: state.since.slice(at) } : state
    }
    case 'FAILED':
      return state.is === 'saving' && state.draft === event.draft
        ? { ...state, is: 'failed' }
        : state
  }
}
