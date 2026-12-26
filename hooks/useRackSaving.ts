import { useCallback, useEffect, useReducer, useRef } from 'react'
import { useMutation } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import { changeSince, type HomeWeights } from '../lib/homeRack'
import { RACK_SAVED, rackStep, type RackEvent } from '../lib/rackSaving'
import { TRY_FROM_PROFILE, notSavedTitle } from '../lib/saveMessages'
import { tellAthlete } from '../lib/tellAthlete'

export interface RackView {
  value: HomeWeights
  step: 'saved' | 'changing' | 'saving' | 'failed'
  onChange: (next: HomeWeights) => void
  /** Saves what changed. Called when the rack closes, and to try again. */
  send: () => void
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
    const { draft } = at
    const change = changeSince(at.since, draft)
    if (!change) return step({ type: 'SAME' })
    step({ type: 'SEND' })
    save({ ...change, expectedUserId: now.current.userId }).then(
      () => step({ type: 'STORED', draft }),
      () => {
        step({ type: 'FAILED', draft })
        if (!now.current.isOpen) tellAthlete(notSavedTitle('Your weights'), TRY_FROM_PROFILE)
      }
    )
  }, [save, step])
  const isLeft = state.is === 'changing' && !isOpen
  useEffect(() => {
    if (isLeft) send()
  }, [isLeft, send])
  useEffect(
    () => () => {
      now.current.isOpen = false
      if (now.current.state.is === 'changing') send()
    },
    [send]
  )
  const onChange = useCallback(
    (draft: HomeWeights) => step({ type: 'CHANGE', draft, saved: now.current.saved ?? {} }),
    [step]
  )
  if (saved === undefined) return undefined
  return {
    value: state.is === 'saved' ? (saved ?? {}) : state.draft,
    step: state.is,
    onChange,
    send,
  }
}
