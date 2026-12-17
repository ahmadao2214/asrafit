import { useEffect, useLayoutEffect } from 'react'
import { Platform } from 'react-native'
import Constants from 'expo-constants'
import { useSegments } from 'expo-router'
import { useAuth } from '../hooks/useAuth'
import { useAnalytics, type TelemetryPlatform } from '../lib/analytics'
import { normalizeRouteSegments } from '../lib/analyticsRoutes'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

function currentPlatform(): TelemetryPlatform {
  if (Platform.OS === 'ios' || Platform.OS === 'android') return Platform.OS
  return 'web'
}

/**
 * Headless root lifecycle bridge for PostHog telemetry (ADR 0005).
 *
 * Responsibilities:
 * 1. Defers SDK initialization and holds capture off until auth + persisted
 *    consent (`users.analyticsOptOut`) resolve on cold launch (S3).
 * 2. Applies persisted Convex `analyticsOptOut` BEFORE `identify(user._id)`.
 * 3. Resets PostHog on sign-out while preserving opt-out state.
 * 4. Tracks normalized route-pattern screen views via `useSegments()` (never raw IDs).
 */
export function TelemetryLifecycle() {
  const analytics = useAnalytics()
  const segments = useSegments()
  const { user, clerkUser, isAuthenticated, isLoading, needsSetup } = useAuth()

  // Require a local account boundary even while a new athlete has no Convex row.
  const accountId = isAuthenticated ? (clerkUser?.id ?? null) : null
  const authResolved =
    !isLoading && (!isAuthenticated || Boolean(accountId && (user?._id || needsSetup)))
  const routeSegments = segments as readonly string[]
  const normalizedRoute = normalizeRouteSegments(routeSegments)
  const analyticsOptOut = user?.analyticsOptOut === true

  useIsomorphicLayoutEffect(() => {
    analytics.setRuntimeContext({
      platform: currentPlatform(),
      app_version: Constants.expoConfig?.version ?? 'unknown',
    })

    return () => analytics.setCaptureReady(false)
  }, [analytics])

  useIsomorphicLayoutEffect(() => {
    if (!authResolved) {
      analytics.setCaptureReady(false)
      return
    }

    // Preserve opt-out while signed out. The Clerk ID stays in memory and
    // distinguishes setup accounts before a Convex ID exists.
    analytics.syncIdentity(
      user?._id ?? null,
      isAuthenticated ? analyticsOptOut : analytics.isOptedOut(),
      accountId
    )
  }, [analytics, authResolved, isAuthenticated, accountId, user?._id, analyticsOptOut])

  // Track route-pattern screen views only after auth & opt-out have resolved
  useEffect(() => {
    if (!authResolved || routeSegments.length === 0) return
    analytics.trackScreen(routeSegments)
  }, [analytics, authResolved, accountId, user?._id, normalizedRoute, routeSegments])

  return null
}
