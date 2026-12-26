import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
import { useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import {
  ROWS_CANT_CHANGE,
  ROWS_CANT_CHANGE_TITLE,
  ROWS_NOT_SAVED,
  ROWS_NOT_SAVED_TITLE,
} from '../lib/saveMessages'
import { CLOSED, hasChanges, rowsStep, type RowsPage } from '../lib/rowsEditing'
import { keptSets, type SetMark } from '../lib/sessionEdit'
import { tellAthlete } from '../lib/tellAthlete'
import type { Hand } from '../lib/workoutDraft'
import type { WorkoutEvent } from '../lib/workoutScreenState'
import { useOfflineLine } from './useOffline'
import { useSlow } from './useSlow'

/**
 * Changing the exercises of a workout that has started: loads it, holds the
 * changes, and sends them once. A save that is slow goes on without the screen.
 */
export function useRowsEditing({
  sessionId,
  isShown,
  marks,
  changeRows,
  skipRest,
  onClose,
}: {
  sessionId: string | undefined
  /** The edit screen is in front. */
  isShown: boolean
  marks: Readonly<Record<string, readonly SetMark[]>>
  changeRows: (hand: Hand, version: number) => Promise<boolean>
  skipRest: (id: string) => void
  /** Back to the exercise list. */
  onClose: () => void
}) {
  const [state, dispatch] = useReducer(rowsStep, CLOSED)
  const page = useQuery(
    api.sessionEdits.forSession,
    sessionId && state.is !== 'closed'
      ? { sessionId: sessionId as Id<'gpp_workout_sessions'> }
      : 'skip'
  ) as RowsPage | null | undefined
  useEffect(() => {
    if (page === undefined) return
    if (page === null && state.is === 'loading') {
      tellAthlete(ROWS_CANT_CHANGE_TITLE, ROWS_CANT_CHANGE)
    }
    dispatch({ type: 'PAGE', page })
  }, [page, state.is])
  useEffect(() => {
    if (isShown && state.is === 'closed') onClose()
  }, [isShown, state.is, onClose])

  const now = useRef({ page, isShown })
  now.current = { page, isShown }
  // Read by presses, so a second one in the same frame sends nothing
  const isSending = useRef(false)

  const shown = state.is === 'closed' || state.is === 'loading' ? null : state
  const base = shown?.page.workout
  const workout = useMemo(
    () => base && { ...base, logged: keptSets(base.logged, marks) },
    [base, marks]
  )
  const act = useCallback(
    (event: WorkoutEvent) => {
      if (workout) dispatch({ type: 'DO', event, workout })
    },
    [workout]
  )

  const save = () => {
    if (!shown || isSending.current) return
    if (!hasChanges(shown)) return dispatch({ type: 'CLOSE' })
    isSending.current = true
    dispatch({ type: 'SAVE' })
    const tellIfAway = () => {
      if (!now.current.isShown) tellAthlete(ROWS_NOT_SAVED_TITLE, ROWS_NOT_SAVED)
    }
    changeRows(shown.screen.draft.hand, shown.page.rowsVersion)
      .then(
        (isSaved) => {
          const latest = now.current.page
          if (isSaved || !latest) return dispatch({ type: 'CLOSE' })
          dispatch({ type: 'STALE', page: latest })
          tellIfAway()
        },
        () => {
          dispatch({ type: 'FAILED' })
          tellIfAway()
        }
      )
      .finally(() => {
        isSending.current = false
      })
  }

  const isSlow = useSlow(state.is === 'saving')
  const isOffline = !!useOfflineLine()
  return {
    state,
    isOffline,
    workout,
    marks,
    isSlow,
    open: () => dispatch({ type: 'OPEN' }),
    act,
    onSkipRest: (id: string) => {
      skipRest(id)
      dispatch({ type: 'SKIPPED_REST', id })
    },
    /** The one button: Done, Try again, or back to the workout while it waits. */
    onButton: () => {
      if (state.is === 'loading') dispatch({ type: 'CLOSE' })
      else if (state.is === 'saving') {
        if (isSlow) onClose()
      } else save()
    },
    onDiscard: () => dispatch({ type: 'CLOSE' }),
    /** Android Back and Escape. A change that didn't get through stays for the next visit. */
    onBack: () => {
      if (state.is === 'failed') onClose()
      else if (state.is === 'loading') dispatch({ type: 'CLOSE' })
      else if (state.is === 'saving') {
        if (isSlow) onClose()
      } else save()
    },
  }
}
export type RowsEditingView = ReturnType<typeof useRowsEditing>
