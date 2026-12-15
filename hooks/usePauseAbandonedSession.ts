import { useCallback, useEffect, useRef } from 'react'
import { AppState } from 'react-native'
import { useMutation } from 'convex/react'
import { useIsFocused } from 'expo-router'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import { isAppInForeground } from './appForeground'

type SessionLike =
  | {
      _id: Id<'gpp_workout_sessions'>
      status: string
      pausedAt?: number
    }
  | null
  | undefined

const isRunning = (session: SessionLike): session is NonNullable<SessionLike> =>
  !!session && session.status === 'in_progress' && session.pausedAt === undefined

/**
 * A workout left without Exit (app closed, reloaded or crashed mid-workout)
 * is never paused, so its clock keeps running. Today pauses it as of its last
 * save or heartbeat (`pauseAbandonedSession`); the server does nothing until
 * the session has been silent for `ABANDONED_AFTER_MS` (a locked-phone rest
 * is not leaving).
 *
 * Today asks only on its own triggers, never because the session changed:
 * - the first loaded session after Today gains focus (focus, not mount: the
 *   athlete tabs keep Today mounted under the workout, and resting inside the
 *   workout with the phone locked must not pause it);
 * - the app coming back to the foreground while Today is focused.
 * No timer: a session too recent to pause is asked about again on the next
 * of those. A session that runs again while Today stays focused (resumed on
 * another device) is left alone. Nothing is asked while the app is in the
 * background or inactive, or on the web from a hidden tab. Errors are
 * logged, never shown.
 */
export function usePauseAbandonedSession(session: SessionLike): void {
  const isFocused = useIsFocused()
  const pauseAbandoned = useMutation(api.gppWorkoutSessions.pauseAbandonedSession)
  const pauseRef = useRef(pauseAbandoned)
  pauseRef.current = pauseAbandoned
  const sessionRef = useRef(session)
  sessionRef.current = session
  const focusedRef = useRef(isFocused)
  focusedRef.current = isFocused
  const inFlightRef = useRef(false)

  const check = useCallback(() => {
    const current = sessionRef.current
    if (!focusedRef.current || !isAppInForeground() || !isRunning(current)) return
    // iOS flips inactive → active often: one call at a time
    if (inFlightRef.current) return
    inFlightRef.current = true
    Promise.resolve()
      .then(() => pauseRef.current({ sessionId: current._id }))
      .then(
        () => {
          inFlightRef.current = false
        },
        (error: unknown) => {
          inFlightRef.current = false
          console.error('Failed to pause a workout left open:', error)
        }
      )
  }, [])

  // Focus gained: ask about the first loaded session. Loading flips once;
  // paused ↔ running doesn't re-run this.
  const pendingFocusCheckRef = useRef(false)
  const loaded = session !== undefined
  useEffect(() => {
    pendingFocusCheckRef.current = isFocused
  }, [isFocused])
  useEffect(() => {
    if (!isFocused || !loaded || !pendingFocusCheckRef.current) return
    pendingFocusCheckRef.current = false
    check()
  }, [isFocused, loaded, check])

  // Back in the foreground on Today: ask again
  useEffect(() => {
    if (!isFocused) return
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check()
    })
    return () => subscription.remove()
  }, [isFocused, check])
}
