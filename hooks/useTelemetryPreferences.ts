import { useState } from 'react'
import { Platform } from 'react-native'
import { useConvex, useMutation } from 'convex/react'
import { api } from '../convex/_generated/api'
import { analytics } from '../lib/analytics'
import { holdSessionReplay } from '../lib/sessionReplay'
import {
  canShowSessionReplayOptIn,
  replayBuildEnabled,
  replayProviderFor,
  type AthleteAgeGroup,
  type ReplayConsents,
  type ReplayProvider,
  type TelemetryPlatform,
} from '../lib/sessionReplayGate'

function currentPlatform(): TelemetryPlatform {
  if (Platform.OS === 'ios' || Platform.OS === 'android') return Platform.OS
  return 'web'
}

const CONSENT_FIELD = {
  sentry: 'sentryReplayOptIn',
  posthog: 'sessionReplayOptIn',
} as const satisfies Record<ReplayProvider, string>

export interface TelemetryPreferencesInput {
  analyticsOptOut: boolean
  /** The saved replay consents. Only this platform's provider is offered. */
  replayConsents?: ReplayConsents
  hasCompletedIntake?: boolean
  ageGroup?: AthleteAgeGroup
}

/**
 * The athlete's privacy preferences for App settings (ADR 0005): usage
 * analytics for everyone signed in, and the session replay switch for this
 * platform's provider (Sentry on iOS and Android, PostHog on web), offered
 * only to adults who finished intake, in a build with replay switched on,
 * while analytics is on.
 */
export function useTelemetryPreferences({
  analyticsOptOut,
  replayConsents = { sentry: false, posthog: false },
  hasCompletedIntake = false,
  ageGroup,
}: TelemetryPreferencesInput) {
  const convex = useConvex()
  const updateTelemetryPreferences = useMutation(api.users.updateTelemetryPreferences)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const platform = currentPlatform()
  const provider = replayProviderFor(platform)
  const showReplay = canShowSessionReplayOptIn({
    platform,
    envEnabled: replayBuildEnabled(provider),
    isAuthenticated: true,
    hasCompletedIntake,
    ageGroup,
    analyticsOptOut,
  })

  const setAnalytics = async (on: boolean) => {
    if (saving) return
    setSaving(true)
    setError(null)
    const nextOptOut = !on
    // Stops recording now and keeps it stopped until the save settles, even if
    // the athlete leaves Settings first
    const release = nextOptOut ? holdSessionReplay() : undefined
    let settle: ReturnType<typeof analytics.pauseForOptOut> | undefined
    try {
      // Inside the try, so a throw here still releases the hold
      settle = nextOptOut ? analytics.pauseForOptOut() : undefined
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
      release?.()
      setSaving(false)
    }
  }

  const setReplay = async (on: boolean) => {
    if (saving) return
    setSaving(true)
    setError(null)
    // Turning off stops recording now and holds it until the save settles
    const release = on ? undefined : holdSessionReplay([provider])
    try {
      await updateTelemetryPreferences({ [CONSENT_FIELD[provider]]: on })
    } catch (err) {
      console.error('Failed to update session replay preference:', err)
      setError("Couldn't save your preference. Try again.")
    } finally {
      release?.()
      setSaving(false)
    }
  }

  return {
    analyticsOn: !analyticsOptOut,
    setAnalytics,
    replay: showReplay ? { provider, on: replayConsents[provider], onToggle: setReplay } : null,
    saving,
    error,
  }
}
