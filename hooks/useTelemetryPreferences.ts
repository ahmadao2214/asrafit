import { useState } from 'react'
import { useMutation } from 'convex/react'
import { api } from '../convex/_generated/api'
import { analytics } from '../lib/analytics'

/** Pilot clients cannot record sessions, even with an older replay flag set. */
export function useTelemetryPreferences({ analyticsOptOut }: { analyticsOptOut: boolean }) {
  const updateTelemetryPreferences = useMutation(api.users.updateTelemetryPreferences)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const setAnalytics = async (on: boolean) => {
    if (saving) return
    setSaving(true)
    setError(null)
    const nextOptOut = !on
    const restoreOnFailure = nextOptOut ? analytics.pauseForOptOut() : undefined
    try {
      // TelemetryLifecycle applies the current account’s subscribed preference.
      await updateTelemetryPreferences({ analyticsOptOut: nextOptOut })
    } catch (err) {
      restoreOnFailure?.()
      console.error('Failed to update analytics preference:', err)
      setError("Couldn't save your preference. Try again.")
    } finally {
      setSaving(false)
    }
  }

  return { analyticsOn: !analyticsOptOut, setAnalytics, saving, error }
}
