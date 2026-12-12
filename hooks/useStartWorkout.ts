import { useCallback, useRef, useState } from 'react'
import { useMutation } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import { PAUSED_SESSION_MESSAGE } from '../lib/sessionTiming'
import { startErrorMessage } from '../lib/startWorkout'
import { athleteDayOf } from '../lib/trainingScreens'

export interface StartWorkoutRequest {
  templateId: Id<'program_templates'>
  /** Main exercises' template indices, from `startOrderArg`; undefined keeps the template's order. */
  exerciseOrder?: number[]
  /** Make this workout Today's focus first (one picked from somewhere other than Today). */
  makeTodayFocus?: boolean
  /** Another workout is paused: say so and don't start. */
  pausedElsewhere?: boolean
}

/**
 * Start (or resume) a workout and hand the new session to `toExecute`. Shared
 * by Workout detail and Today's Start Workout, so both start the same way.
 * A failure warns and leaves the athlete where they are.
 */
export function useStartWorkout(toExecute: (sessionId: string) => void) {
  const [starting, setStarting] = useState(false)
  // A second press before the first settles is ignored
  const inFlight = useRef(false)
  const startSession = useMutation(api.gppWorkoutSessions.startSession)
  const setTodayFocus = useMutation(api.scheduleOverrides.setTodayFocus)

  const start = useCallback(
    async ({ templateId, exerciseOrder, makeTodayFocus, pausedElsewhere }: StartWorkoutRequest) => {
      if (inFlight.current) return
      if (pausedElsewhere) {
        alert(PAUSED_SESSION_MESSAGE)
        return
      }
      inFlight.current = true
      setStarting(true)
      try {
        // Keep Today in step with the workout the athlete is actually doing
        if (makeTodayFocus) await setTodayFocus({ templateId })
        // The athlete's day at the press: a future workout cascades into
        // their today, not the server's (UTC) one
        const result = await startSession({
          ...athleteDayOf(new Date()),
          templateId,
          exerciseOrder,
        })
        toExecute(result.sessionId)
      } catch (error) {
        console.error('Failed to start workout:', error)
        alert(startErrorMessage(error))
      } finally {
        inFlight.current = false
        setStarting(false)
      }
    },
    [setTodayFocus, startSession, toExecute]
  )

  return { starting, start }
}
