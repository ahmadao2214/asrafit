import { useState } from 'react'
import { Platform } from 'react-native'
import { useMutation } from 'convex/react'
import { api } from '../convex/_generated/api'
import { analytics, type TelemetryPlatform } from '../lib/analytics'
import { canShowSessionReplayOptIn, type AthleteAgeGroup } from '../lib/sessionReplayGate'

function currentPlatform(): TelemetryPlatform {
  if (Platform.OS === 'ios' || Platform.OS === 'android') return Platform.OS
  return 'web'
}

export interface TelemetryPreferencesInput {
  analyticsOptOut: boolean
  sessionReplayOptIn: boolean
  hasCompletedIntake: boolean
  ageGroup: AthleteAgeGroup | undefined
  /** Override for tests; defaults to EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED === '1'. */
  replayEnvEnabled?: boolean
  /** Override for tests; defaults to the current Platform.OS. */
  platformOverride?: TelemetryPlatform
}

/**
 * The athlete's privacy and telemetry preferences (ADR 0005), for App settings.
 *
 * - Product analytics opt-out is available to every signed-in athlete.
 * - The adult web session replay opt-in is strictly hidden for 14-17
 *   athletes, native platforms (Phase 1), incomplete Intake, or when the env
 *   flag is off. It is disabled while analytics is off.
 */
export function useTelemetryPreferences({
  analyticsOptOut,
  sessionReplayOptIn,
  hasCompletedIntake,
  ageGroup,
  replayEnvEnabled,
  platformOverride,
}: TelemetryPreferencesInput) {
  const updateTelemetryPreferences = useMutation(api.users.updateTelemetryPreferences)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const showReplay = canShowSessionReplayOptIn({
    platform: platformOverride ?? currentPlatform(),
    envEnabled: replayEnvEnabled ?? process.env.EXPO_PUBLIC_POSTHOG_REPLAY_ENABLED === '1',
    isAuthenticated: true,
    hasCompletedIntake,
    ageGroup,
  })

  const setAnalytics = async (on: boolean) => {
    if (saving) return
    setSaving(true)
    setError(null)
    const nextOptOut = !on
    try {
      await updateTelemetryPreferences({ analyticsOptOut: nextOptOut })
      analytics.setOptOut(nextOptOut)
    } catch (err) {
      console.error('Failed to update analytics preference:', err)
      setError("Couldn't save your preference. Try again.")
    } finally {
      setSaving(false)
    }
  }

  const setReplay = async (on: boolean) => {
    if (saving || analyticsOptOut) return
    setSaving(true)
    setError(null)
    try {
      await updateTelemetryPreferences({ sessionReplayOptIn: on })
    } catch (err) {
      console.error('Failed to update session replay preference:', err)
      setError("Couldn't save your preference. Try again.")
    } finally {
      setSaving(false)
    }
  }

  return {
    analyticsOn: !analyticsOptOut,
    setAnalytics,
    replay: showReplay
      ? {
          on: !analyticsOptOut && sessionReplayOptIn,
          disabled: analyticsOptOut,
          onToggle: setReplay,
        }
      : null,
    saving,
    error,
  }
}
