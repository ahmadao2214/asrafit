import type { MobileReplayOptions } from '@sentry/react-native/dist/js/replay/mobilereplay'

/**
 * The only environment name that records every session. No eas.json profile uses
 * it: `preview`, `testflight` and `production` all reach real people.
 */
export const REPLAY_TEST_ENVIRONMENT = 'replay-test'

export interface SentryReplayRates {
  /** Share of sessions recorded from the start. */
  session: number
  /** Share of errors that send the last minute before them. */
  onError: number
}

/**
 * Replay is off unless the build sets `EXPO_PUBLIC_SENTRY_MOBILE_REPLAY=1`.
 * A build that does records on error only. These rates apply after the gate
 * (lib/sessionReplayGate.ts) has said yes, never instead of it.
 */
export function sentryReplayRates(buildEnabled: boolean, environment: string): SentryReplayRates {
  if (!buildEnabled) return { session: 0, onError: 0 }
  return { session: environment === REPLAY_TEST_ENVIRONMENT ? 1 : 0, onError: 1 }
}

/** Hide all text, images and vectors, and never read a request or response. */
export const SENTRY_REPLAY_PRIVACY: MobileReplayOptions = {
  maskAllText: true,
  maskAllImages: true,
  maskAllVectors: true,
  captureSurfaceViews: false,
  networkDetailAllowUrls: [],
  networkCaptureBodies: false,
}

/**
 * Options for Sentry's native side, which runs for replay and nothing else. The
 * SDK can't pass `beforeSend` to native code, so our scrubber never sees what
 * native code collects. Every collector is off instead, and errors stay in the
 * JavaScript SDK (lib/sentry.ts).
 */
export function nativeReplayOptions(input: {
  dsn: string
  environment: string
  rates: SentryReplayRates
}) {
  return {
    dsn: input.dsn,
    environment: input.environment,
    enableNative: true,
    autoInitializeNativeSdk: true,
    enableNativeNagger: false,
    replaysSessionSampleRate: input.rates.session,
    replaysOnErrorSampleRate: input.rates.onError,
    mobileReplayOptions: SENTRY_REPLAY_PRIVACY,
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    // Errors and crashes: JavaScript only
    enableNativeCrashHandling: false,
    enableNdk: false,
    enableWatchdogTerminationTracking: false,
    enableAppHangTracking: false,
    enableCaptureFailedRequests: false,
    enableMetricKit: false,
    // Off so iOS never starts a replay by itself: sessions are its trigger
    enableAutoSessionTracking: false,
    // Breadcrumbs, touches, requests and logs. Zero breadcrumbs also covers the
    // Android ones that have no switch in the React Native SDK.
    enableAutoBreadcrumbTracking: false,
    enableNetworkBreadcrumbs: false,
    enableActivityLifecycleBreadcrumbs: false,
    enableAppLifecycleBreadcrumbs: false,
    enableAppComponentBreadcrumbs: false,
    enableSystemEventBreadcrumbs: false,
    enableNetworkEventBreadcrumbs: false,
    // iOS reads touches by swizzling
    enableSwizzling: false,
    enableLogs: false,
    maxBreadcrumbs: 0,
    // Performance
    tracesSampleRate: 0,
    enableAutoPerformanceTracing: false,
    enableUIViewControllerTracing: false,
    enableUserInteractionTracing: false,
    enableNetworkTracking: false,
    enableFileIOTracing: false,
    enableCoreDataTracing: false,
    enableAppStartTracking: false,
    enableNativeFramesTracking: false,
    enableStallTracking: false,
    enableMetrics: false,
    sendClientReports: false,
  }
}
