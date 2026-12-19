import { useEffect, useLayoutEffect, useRef } from "react";
import { Platform } from "react-native";
import Constants from "expo-constants";
import { useSegments } from "expo-router";
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { useAuth } from "../hooks/useAuth";
import { useAnalytics, type TelemetryPlatform } from "../lib/analytics";
import { normalizeRouteSegments } from "../lib/analyticsRoutes";
import {
  OBSERVE_ENABLED,
  observeConsent,
  type ObserveConsentValue,
} from "../lib/observe";
import { setObserveConsent } from "../lib/observeRuntime";
import {
  activeReplayProvider,
  replayBuildEnabled,
  replayProviderFor,
  type AthleteAgeGroup,
} from "../lib/sessionReplayGate";
import { syncSessionReplay } from "../lib/sessionReplay";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function currentPlatform(): TelemetryPlatform {
  if (Platform.OS === "ios" || Platform.OS === "android") return Platform.OS;
  return "web";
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
 * 5. Gives Expo Observe the same consent (lib/observe.ts).
 * 6. Starts and stops this platform's session recorder (lib/sessionReplay.ts)
 *    from the gate in lib/sessionReplayGate.ts, before paint on web, so an
 *    excluded route or a withdrawn consent stops it at once.
 */
export function TelemetryLifecycle() {
  const analytics = useAnalytics();
  const segments = useSegments();
  const {
    user,
    clerkUser,
    isAuthenticated,
    isLoading,
    needsSetup,
    hasCompletedIntake,
  } = useAuth();
  const platform = currentPlatform();
  const replayBuild = replayBuildEnabled(replayProviderFor(platform));
  // Only a replay build needs the age group, so every other build asks nothing new
  const program = useQuery(
    api.userPrograms.getCurrentProgramState,
    user && replayBuild ? {} : "skip",
  );

  // Require a local account boundary even while a new athlete has no Convex row.
  const accountId = isAuthenticated ? (clerkUser?.id ?? null) : null;
  const authResolved =
    !isLoading &&
    (!isAuthenticated || Boolean(accountId && (user?._id || needsSetup)));
  const routeSegments = segments as readonly string[];
  const normalizedRoute = normalizeRouteSegments(routeSegments);
  const analyticsOptOut = user?.analyticsOptOut === true;

  useIsomorphicLayoutEffect(() => {
    analytics.setRuntimeContext({
      platform: currentPlatform(),
      app_version: Constants.expoConfig?.version ?? "unknown",
    });

    return () => analytics.setCaptureReady(false);
  }, [analytics]);

  useIsomorphicLayoutEffect(() => {
    if (!authResolved) {
      analytics.setCaptureReady(false);
      return;
    }

    // Preserve opt-out while signed out. The Clerk ID stays in memory and
    // distinguishes setup accounts before a Convex ID exists.
    analytics.syncIdentity(
      user?._id ?? null,
      isAuthenticated ? analyticsOptOut : analytics.isOptedOut(),
      accountId,
    );
  }, [
    analytics,
    authResolved,
    isAuthenticated,
    accountId,
    user?._id,
    analyticsOptOut,
  ]);

  const replayProvider = authResolved
    ? activeReplayProvider({
        platform,
        envEnabled: replayBuild,
        isAuthenticated: Boolean(isAuthenticated && user?._id),
        hasCompletedIntake: hasCompletedIntake === true,
        ageGroup: (program?.ageGroup ?? undefined) as
          AthleteAgeGroup | undefined,
        analyticsOptOut,
        consents: {
          sentry: user?.sentryReplayOptIn === true,
          posthog: user?.sessionReplayOptIn === true,
        },
        normalizedRoute,
      })
    : null;
  const replayAccount = user?._id ?? null;

  useIsomorphicLayoutEffect(() => {
    syncSessionReplay(replayProvider, replayAccount);
  }, [replayProvider, replayAccount]);
  useIsomorphicLayoutEffect(() => () => syncSessionReplay(null, null), []);

  const optedOut = isAuthenticated ? analyticsOptOut : analytics.isOptedOut();
  const consent = observeConsent({
    enabled: OBSERVE_ENABLED,
    platform: Platform.OS,
    resolved: authResolved,
    optedOut,
  });
  const appliedConsent = useRef<ObserveConsentValue | null>(null);
  useEffect(() => {
    if (!consent || consent === appliedConsent.current) return;
    appliedConsent.current = consent;
    setObserveConsent(consent).catch((error: unknown) => {
      appliedConsent.current = null;
      console.warn("Observe consent failed:", error);
    });
  }, [consent]);

  // Track route-pattern screen views only after auth & opt-out have resolved
  useEffect(() => {
    if (!authResolved || routeSegments.length === 0) return;
    analytics.trackScreen(routeSegments);
  }, [
    analytics,
    authResolved,
    accountId,
    user?._id,
    normalizedRoute,
    routeSegments,
  ]);

  return null;
}
