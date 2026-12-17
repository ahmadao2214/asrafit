import { useState } from 'react'
import { useConvex, useMutation } from 'convex/react'
import { api } from '../convex/_generated/api'
import { analytics } from '../lib/analytics'

/** Pilot clients cannot record sessions, even with an older replay flag set. */
export function useTelemetryPreferences({ analyticsOptOut }: { analyticsOptOut: boolean }) {
  const convex = useConvex()
  const updateTelemetryPreferences = useMutation(api.users.updateTelemetryPreferences)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const setAnalytics = async (on: boolean) => {
    if (saving) return
    setSaving(true)
    setError(null)
    const nextOptOut = !on
    const settle = nextOptOut ? analytics.pauseForOptOut() : undefined
    try {
      const saved = await updateTelemetryPreferences({ analyticsOptOut: nextOptOut })
      if (settle) {
        // Convex refreshes subscriptions before resolving the mutation. On reconnect
        // another device may already have opted back in, skipping the off render.
        let superseded = false
        try {
          if (saved) {
            const current = convex
              .watchQuery(api.users.getCurrentUser, { clerkId: saved.clerkId })
              .localQueryResult()
            superseded = current?._id === saved._id && current?.analyticsOptOut === false
          }
        } catch {
          // Without a readable subscription keep the saved opt-out until the next sync.
        }
        settle(superseded ? 'superseded' : 'saved')
      }
    } catch (err) {
      settle?.('failed')
      console.error('Failed to update analytics preference:', err)
      setError("Couldn't save your preference. Try again.")
    } finally {
      setSaving(false)
    }
  }

  return { analyticsOn: !analyticsOptOut, setAnalytics, saving, error }
}
