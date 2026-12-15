import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'
import { AppState } from 'react-native'
import { useMutation } from 'convex/react'
import { useFocusEffect } from 'expo-router'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import { HEARTBEAT_MS } from '../lib/sessionTiming'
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
 * Keeps the server's `lastActiveAt` fresh while the athlete has this workout
 * open: a `touchSession` beat every `HEARTBEAT_MS` while the screen is
 * focused, the app is in the foreground and the session runs. Today (on any
 * device) then leaves a live workout alone, through a warm-up or a long rest,
 * and pauses only one no device has open.
 *
 * Before the first beat of a visit, a session that opens running is checked
 * once with `pauseAbandonedSession`: a web reload on the workout's URL after
 * a night away lands here without passing Today, and the beat would otherwise
 * hide that the session was left. If it pauses, the usual resume
 * (`usePauseResume`) ends the pause and the gap stays out of the clock. Only
 * on mount: back from a locked phone mid-rest, the beats just start again.
 *
 * Everything runs on refs and timers, so it never re-renders the screen.
 */
export function useSessionHeartbeat({
  session,
  endedRef,
  onPaused,
}: {
  /** The loaded session, or undefined while it loads. */
  session: SessionLike
  /** Set once the athlete exits or finishes: no beats after that. */
  endedRef: MutableRefObject<boolean>
  /**
   * Called on a beat while the session reads paused and the athlete is here,
   * the exit not taken: retries a resume that failed or was put off
   * (`resumeIfPaused`). It must not end a pause the athlete hasn't claimed:
   * a beat is not the athlete coming back.
   */
  onPaused?: () => void
}): {
  /** Whether the athlete is on this screen now: focused and in the foreground. */
  isLive: () => boolean
} {
  const touchSession = useMutation(api.gppWorkoutSessions.touchSession)
  const pauseAbandoned = useMutation(api.gppWorkoutSessions.pauseAbandonedSession)
  const touchRef = useRef(touchSession)
  touchRef.current = touchSession
  const pauseAbandonedRef = useRef(pauseAbandoned)
  pauseAbandonedRef.current = pauseAbandoned
  const sessionRef = useRef(session)
  sessionRef.current = session
  const onPausedRef = useRef(onPaused)
  onPausedRef.current = onPaused

  // 'waiting' until the session loads, 'checking' while the left-open check
  // is in flight, then 'ready': beats only once it's 'ready'
  const checkRef = useRef<'waiting' | 'checking' | 'ready'>('waiting')
  const focusedRef = useRef(false)
  const intervalRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined)

  const isLive = useCallback(() => focusedRef.current && isAppInForeground(), [])

  const beat = useCallback(() => {
    if (!isLive() || endedRef.current) return
    const current = sessionRef.current
    if (!current || current.status !== 'in_progress') return
    if (current.pausedAt !== undefined) {
      onPausedRef.current?.()
      return
    }
    if (checkRef.current !== 'ready') return
    Promise.resolve()
      .then(() => touchRef.current({ sessionId: current._id }))
      .catch((error: unknown) => {
        console.warn('Workout heartbeat failed:', error)
      })
  }, [endedRef, isLive])

  const stop = useCallback(() => {
    if (intervalRef.current !== undefined) clearInterval(intervalRef.current)
    intervalRef.current = undefined
  }, [])

  const start = useCallback(() => {
    // One interval at most, however often the app flips back to active
    stop()
    // A return to the foreground or to this screen beats at once, which also
    // retries a resume already claimed. It claims nothing itself: on iOS an
    // alert, a call screen or Face ID flips the app back to active with no
    // athlete there, and on the web a display waking shows the tab.
    beat()
    intervalRef.current = setInterval(beat, HEARTBEAT_MS)
  }, [beat, stop])

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true
      if (isAppInForeground()) start()
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') start()
        else stop()
      })
      return () => {
        focusedRef.current = false
        subscription.remove()
        stop()
      }
    }, [start, stop])
  )

  // Once per visit, when the session first loads
  const loaded = session !== undefined
  useEffect(() => {
    if (!loaded || checkRef.current !== 'waiting') return
    const current = sessionRef.current
    if (!isRunning(current) || endedRef.current) {
      checkRef.current = 'ready'
      return
    }
    checkRef.current = 'checking'
    Promise.resolve()
      .then(() => pauseAbandonedRef.current({ sessionId: current._id }))
      .catch((error: unknown) => {
        console.error('Failed to check a workout left open:', error)
      })
      .then(() => {
        checkRef.current = 'ready'
        beat()
      })
  }, [loaded, endedRef, beat])

  useEffect(() => stop, [stop])

  return { isLive }
}
