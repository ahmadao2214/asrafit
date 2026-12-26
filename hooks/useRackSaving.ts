import { useCallback, useEffect, useReducer, useRef } from 'react'
import { useMutation } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import { NO_WEIGHTS, changeSince, type HomeWeights } from '../lib/homeRack'
import { RACK_SAVED, rackStep, type RackEvent } from '../lib/rackSaving'
import { TRY_FROM_PROFILE, notSavedTitle } from '../lib/saveMessages'
import { tellAthlete } from '../lib/tellAthlete'

export interface RackView {
  value: HomeWeights
  step: 'saved' | 'changing' | 'saving' | 'failed'
  onChange: (next: HomeWeights) => void
  /** Saves what changed. Called when the rack closes, and to try again. */
  send: () => void
  /** Changes them and saves at once. `keep`: the exercises they had gone back to, for Undo. */
  save: (next: HomeWeights, keep?: string[]) => void
}

/**
 * The weights they own, changed from the workout. They are the same ones as in
 * Profile, so the workout's rows follow once the server has them.
 * `saved` is undefined where the server doesn't say: there is nothing to change then.
 * `userId`: whose weights they are. The server refuses a save that lands after another signed in.
 * `isOpen`: the sheet they are changed in. What changed is saved when it goes, however it goes.
 */
export function useRackSaving(
  userId: Id<'users'> | undefined,
  saved: HomeWeights | null | undefined,
  isOpen: boolean
): RackView | undefined {
  const save = useMutation(api.userPrograms.setHomeWeights)
  const [state, dispatch] = useReducer(rackStep, RACK_SAVED)
  const now = useRef({ state, userId, saved, isOpen })
  // The workout can be gone by the time its weights are sent
  now.current = {
    state,
    userId: userId ?? now.current.userId,
    saved: saved === undefined ? now.current.saved : saved,
    isOpen,
  }
  // `send` can follow a change before the next render
  const step = useCallback((event: RackEvent) => {
    now.current.state = rackStep(now.current.state, event)
    dispatch(event)
  }, [])
  const send = useCallback(() => {
    const { state: at } = now.current
    if (at.is !== 'changing' && at.is !== 'failed') return
    const { draft, keep } = at
    const change = changeSince(at.since, draft)
    if (!change) return step({ type: 'SAME', draft })
    step({ type: 'SEND', draft })
    // What they had gone back to goes with all of their weights, so the server can tell
    const { dumbbell = NO_WEIGHTS, kettlebell = NO_WEIGHTS } = draft
    const all = { dumbbell, kettlebell }
    const sent = keep ? { homeWeights: all, from: { ...all, ...change.from }, keep } : change
    save({ ...sent, expectedUserId: now.current.userId }).then(
      () => step({ type: 'STORED', draft }),
      () => {
        step({ type: 'FAILED', draft })
        if (!now.current.isOpen) tellAthlete(notSavedTitle('Your weights'), TRY_FROM_PROFILE)
      }
    )
  }, [save, step])
  // Closing the sheet can still add a weight that was being typed, after the first send
  const left = state.is === 'changing' && !isOpen ? state.draft : null
  useEffect(() => {
    if (left) send()
  }, [left, send])
  useEffect(
    () => () => {
      now.current.isOpen = false
      if (now.current.state.is === 'changing') send()
    },
    [send]
  )
  const onChange = useCallback(
    (draft: HomeWeights, keep?: string[]) =>
      step({ type: 'CHANGE', draft, saved: now.current.saved ?? {}, keep }),
    [step]
  )
  const saveNow = useCallback(
    (draft: HomeWeights, keep?: string[]) => {
      onChange(draft, keep)
      send()
    },
    [onChange, send]
  )
  if (saved === undefined) return undefined
  return {
    value: state.is === 'saved' ? (saved ?? {}) : state.draft,
    step: state.is,
    onChange,
    send,
    save: saveNow,
  }
}
