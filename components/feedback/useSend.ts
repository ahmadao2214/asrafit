import { useLayoutEffect, useRef, useState } from 'react'
import { analytics, type FeedbackSubmittedProps } from '../../lib/analytics'
import { feedbackErrorMessage } from '../../lib/feedbackErrors'
import { useFeedbackToast, type FeedbackToastTheme } from './useFeedbackToast'

interface Sending {
  submit: () => Promise<unknown>
  /** Never the athlete's words, the screen or the workout. */
  track: FeedbackSubmittedProps
  thanks: [title: string, message: string]
  failed: string
}

/**
 * Sends one form: the toast on success, words on failure, and `onSent` only
 * while the sheet that sent it is still there. Convex can hold a mutation
 * through a lost connection, so it may settle after the athlete closed the
 * sheet and opened another.
 */
export function useSend(onSent: () => void, theme: FeedbackToastTheme) {
  const toast = useFeedbackToast(theme)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const here = useRef(false)
  // Two presses can land before `sending` renders, and the server keeps both
  const inFlight = useRef(false)
  useLayoutEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])

  const send = async ({ submit, track, thanks, failed }: Sending) => {
    if (inFlight.current) return
    inFlight.current = true
    const period = analytics.capturePeriod
    setSending(true)
    setError(null)
    try {
      await submit()
      if (period !== null && period === analytics.capturePeriod) {
        analytics.trackFeedbackSubmitted(track)
      }
      toast.show(...thanks)
      if (here.current) onSent()
    } catch (err) {
      if (here.current) setError(feedbackErrorMessage(err, failed))
    } finally {
      inFlight.current = false
      if (here.current) setSending(false)
    }
  }

  return { send, sending, error, clearError: () => setError(null) }
}

export type FeedbackSender = ReturnType<typeof useSend>
