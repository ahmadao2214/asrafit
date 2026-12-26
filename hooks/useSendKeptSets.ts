import { useEffect } from 'react'
import { useMutation } from 'convex/react'
import { usePathname } from 'expo-router'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import { isSessionEnding } from '../lib/endingSessions'
import { isSendingKept, trackSending } from '../lib/keptSets'
import { keptSets } from '../lib/keptSetsStorage'
import { tellNotKept } from '../lib/tellNotKept'
import type { ExerciseCompletion } from '../lib/workoutExecution'

type Log = ExerciseCompletion<Id<'exercises'>>[]

/** The wait before another try, doubled after each, up to the longest. */
export const SEND_KEPT_RETRY_MS = 5000
const RETRY_MAX_MS = 5 * 60_000

/**
 * Sends the sets this phone kept when it was closed, or left the workout,
 * before they were saved. Not while a workout is open: that screen has them
 * and saves them itself.
 */
export function useSendKeptSets(userId: string | undefined): void {
  const isTraining = usePathname().startsWith('/workout/execute')
  const updateProgress = useMutation(api.gppWorkoutSessions.updateProgress)
  useEffect(() => {
    if (!userId || isTraining) return
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let wait = SEND_KEPT_RETRY_MS
    const send = async () => {
      let failed = false
      for (const kept of keptSets.has(userId) ? await keptSets.read(userId) : []) {
        if (!live) return
        const sessionId = kept.sessionId as Id<'gpp_workout_sessions'>
        // Its finish carries the same sets, and so does a save of its own that is still on its way
        if (isSessionEnding(sessionId) || isSendingKept(sessionId)) {
          failed = true
          continue
        }
        try {
          const { notKept } = await trackSending(
            kept,
            updateProgress({
              sessionId,
              exercises: kept.exercises as Log,
              baseExercises: kept.base as Log | undefined,
              ...(kept.sent && { sentExercises: kept.sent as Log[] }),
              late: true,
            }),
            true
          )
          tellNotKept(sessionId, notKept)
          await keptSets.forget(userId, kept).catch(() => undefined)
        } catch {
          failed = true
        }
      }
      if (!failed || !live) return
      timer = setTimeout(() => void send(), wait)
      wait = Math.min(wait * 2, RETRY_MAX_MS)
    }
    void send()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [userId, isTraining, updateProgress])
}
