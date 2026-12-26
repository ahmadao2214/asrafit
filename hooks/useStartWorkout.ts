import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation } from 'convex/react'
import type { FunctionArgs } from 'convex/server'
import { api } from '../convex/_generated/api'
import type { EquipmentSetup } from '../lib/trainingEquipment'
import type { Doc, Id } from '../convex/_generated/dataModel'
import { analytics } from '../lib/analytics'
import { pauseInBackground } from '../lib/backgroundPause'
import { STARTED_ELSEWHERE, STARTED_ELSEWHERE_TITLE } from '../lib/saveMessages'
import { PAUSED_SESSION_MESSAGE } from '../lib/sessionTiming'
import { startErrorMessage } from '../lib/startWorkout'
import { tellAthlete } from '../lib/tellAthlete'
import { athleteDayOf } from '../lib/trainingScreens'
import { isPlan } from '../lib/workoutDraft'
import type { startOf } from '../lib/workoutEditing'
import type { WorkoutSlot } from '../lib/workoutSlot'
import { useOfflineLine } from './useOffline'
import { useScreenFocused } from './useScreenFocused'
import { useSlow } from './useSlow'

type StartEdited = FunctionArgs<typeof api.gppWorkoutSessions.startSession>['edited']

export interface StartWorkoutRequest {
  template: Pick<Doc<'program_templates'>, '_id' | 'phase' | 'week' | 'day'>
  /**
   * The copy to start, for a workout the phase repeats. Only for a backend
   * that takes it: one whose own answer carries a `slot` (see useScaledWorkout).
   */
  slot?: WorkoutSlot
  equipment?: {
    equipmentSetup: EquipmentSetup
    restoreIndices: number[]
    skipEquipmentIndices: number[]
    previewExerciseIds: Id<'exercises'>[]
  }
  isRedo?: boolean
  /** The workout as the athlete changed it. It says its own place and order. */
  edited?: ReturnType<typeof startOf> & { device: string }
  /** Main exercises' template indices, from `startOrderArg`; undefined keeps the template's order. */
  exerciseOrder?: number[]
  /** Make this workout Today's focus first (one picked from somewhere other than Today). */
  makeTodayFocus?: boolean
  /** Another workout is paused: say so and don't start. */
  pausedElsewhere?: boolean
  /** The server has the workout as it was sent. */
  onStarted?: () => void
}

const tellInAlert = (message: string) => alert(message)

/**
 * Start (or resume) a workout and hand the new session to `toExecute`, with
 * the slot it now sits in when a slot was named (starting a later workout
 * moves it to today's). Shared
 * by the workout screen and Today's Start Workout, so both start the same way.
 * A failure warns and leaves the athlete where they are. An athlete who leaves the screen before
 * the session starts, and isn't back by then, isn't pulled into it: it is paused, for them to resume.
 */
export function useStartWorkout(
  toExecute: (sessionId: string, slot?: WorkoutSlot) => void,
  /** Says why a start failed. By default in an alert. */
  onFailed: (message: string) => void = tellInAlert
) {
  const [starting, setStarting] = useState(false)
  // A second press before the first settles is ignored
  const inFlight = useRef(false)
  const focused = useScreenFocused()
  const left = useRef(false)
  useEffect(() => {
    // Back on the screen before the session starts: it opens, as the note there says
    left.current = !focused
    // Closing the screen is leaving it too (Back in a browser)
    return () => {
      left.current = true
    }
  }, [focused])
  const pauseSession = useMutation(api.gppWorkoutSessions.pauseSession)
  const startSession = useMutation(api.gppWorkoutSessions.startSession)
  const setTodayFocus = useMutation(api.scheduleOverrides.setTodayFocus)

  const start = useCallback(
    async ({
      template,
      slot,
      isRedo = false,
      equipment,
      edited,
      exerciseOrder,
      makeTodayFocus,
      pausedElsewhere,
      onStarted,
    }: StartWorkoutRequest) => {
      if (inFlight.current) return
      if (pausedElsewhere) {
        onFailed(PAUSED_SESSION_MESSAGE)
        return
      }
      inFlight.current = true
      setStarting(true)
      try {
        const period = analytics.capturePeriod
        const templateId = template._id
        // Keep Today in step with the workout the athlete is actually doing
        if (makeTodayFocus) await setTodayFocus({ templateId, ...(slot && { slot }) })
        // The athlete's day at the press: a future workout cascades into
        // their today, not the server's (UTC) one
        const result = await startSession({
          ...athleteDayOf(new Date()),
          templateId,
          ...(slot && { slot }),
          exerciseOrder,
          ...(edited && { edited: edited as StartEdited }),
          ...equipment,
        })
        onStarted?.()
        // Another phone was first. The workout runs on, so what was changed here is said, not lost
        if (edited && result.isAsSent === false && !isPlan(edited.draft)) {
          tellAthlete(STARTED_ELSEWHERE_TITLE, STARTED_ELSEWHERE)
        }
        if (result.isExisting === false && period !== null && period === analytics.capturePeriod) {
          analytics.trackWorkoutOpened({
            phase: template.phase,
            week: template.week,
            day: template.day,
            // Start doesn't request an intensity override, so Execute uses the default.
            intensity: 'Moderate',
            is_redo: isRedo,
            has_custom_order: !!(edited?.draft.order ?? exerciseOrder)?.length,
          })
        }
        if (left.current) {
          const { sessionId } = result
          pauseInBackground(sessionId, () => pauseSession({ sessionId }))
        } else if (slot) {
          toExecute(result.sessionId, result.slot ?? slot)
        } else {
          toExecute(result.sessionId)
        }
      } catch (error) {
        console.error('Failed to start workout')
        // The screen's own line is out of sight once they left it
        ;(left.current ? tellInAlert : onFailed)(startErrorMessage(error))
      } finally {
        inFlight.current = false
        setStarting(false)
      }
    },
    [setTodayFocus, startSession, pauseSession, toExecute, onFailed]
  )

  // `slow`: nothing is sent again. When the start lands it opens, or is paused if they left.
  // Offline, the app's own line already says why it waits
  const offline = useOfflineLine()
  const slow = useSlow(starting) && !offline
  return { starting, slow, start }
}
