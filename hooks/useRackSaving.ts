import { useCallback, useEffect, useReducer, useRef } from 'react'
import { useMutation } from 'convex/react'
import { api } from '../convex/_generated/api'
import { NO_WEIGHTS, WEIGHT_KINDS, changedWeights, type HomeWeights } from '../lib/homeRack'
import { RACK_SAVED, rackStep } from '../lib/rackSaving'
import { TRY_FROM_PROFILE, notSavedTitle } from '../lib/saveMessages'
import { tellAthlete } from '../lib/tellAthlete'

const everyKind = (draft: HomeWeights): HomeWeights =>
  Object.fromEntries(WEIGHT_KINDS.map((kind) => [kind, draft[kind] ?? NO_WEIGHTS]))

export interface RackView {
  value: HomeWeights
  step: 'saved' | 'changing' | 'saving' | 'failed'
  onChange: (next: HomeWeights) => void
  /** Saves what changed. Called when the rack closes, and to try again. */
  send: () => void
  /** Changes them and saves at once. */
  save: (next: HomeWeights) => void
}

/**
 * The weights they own, changed from the workout. They are the same ones as in
 * Profile, so the workout's rows follow once the server has them.
 * `saved` is undefined where the server doesn't say: there is nothing to change then.
 * `isOpen`: the sheet they are changed in. What changed is saved when it goes, however it goes.
 */
export function useRackSaving(
  saved: HomeWeights | null | undefined,
  isOpen: boolean
): RackView | undefined {
  const save = useMutation(api.userPrograms.setHomeWeights)
  const [state, dispatch] = useReducer(rackStep, RACK_SAVED)
  const now = useRef({ state, saved, isOpen })
  // The workout can be gone by the time its weights are sent
  now.current = { state, saved: saved === undefined ? now.current.saved : saved, isOpen }
  const onTheirWay = useRef(0)
  const store = useCallback(
    (draft: HomeWeights) => {
      // With others on their way, what is saved says nothing yet: this sends every kind
      const homeWeights =
        onTheirWay.current > 0
          ? everyKind(draft)
          : changedWeights(now.current.saved ?? {}, draft, WEIGHT_KINDS)
      if (!homeWeights) return dispatch({ type: 'SAME' })
      dispatch({ type: 'SEND' })
      onTheirWay.current += 1
      save({ homeWeights })
        .finally(() => (onTheirWay.current -= 1))
        .then(
          () => dispatch({ type: 'STORED', draft }),
          () => {
            dispatch({ type: 'FAILED', draft })
            if (!now.current.isOpen) tellAthlete(notSavedTitle('Your weights'), TRY_FROM_PROFILE)
          }
        )
    },
    [save]
  )
  const send = useCallback(() => {
    const { state: at } = now.current
    if (at.is === 'changing' || at.is === 'failed') store(at.draft)
  }, [store])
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
  const onChange = useCallback((draft: HomeWeights) => dispatch({ type: 'CHANGE', draft }), [])
  const saveNow = useCallback(
    (draft: HomeWeights) => {
      onChange(draft)
      store(draft)
    },
    [onChange, store]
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
