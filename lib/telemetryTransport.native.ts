import PostHog, { PostHogPersistedProperty } from 'posthog-react-native'
import { sanitizePostHogProperties } from './telemetryPayload'
import {
  NOOP_TELEMETRY_TRANSPORT,
  type SanitizedProperties,
  type TelemetryTransport,
  type TelemetryTransportConfig,
} from './telemetryTypes'

class AnalyticsPostHog extends PostHog {
  // RN 4.87 always calls this from its constructor. disableRemoteConfig is a no-op.
  override reloadRemoteConfigAsync(): Promise<undefined> {
    return Promise.resolve(undefined)
  }

  private consentPeriod = Symbol()

  discardPending() {
    this.consentPeriod = Symbol()
    this.setPersistedProperty(PostHogPersistedProperty.Queue, null)
  }

  // Check consent again when the SDK flushes (including app background and 413 retries).
  override async sendBatch(...args: Parameters<PostHog['sendBatch']>): Promise<void> {
    if (this.optedOut) return
    const period = this.consentPeriod
    try {
      await super.sendBatch(...args)
    } catch (error) {
      // The SDK can split and retry a rejected batch from its local snapshot,
      // even after we've cleared the queue and a new user has opted in.
      if (period === this.consentPeriod) throw error
    }
  }
}

/**
 * Native (iOS / Android) pure-JS PostHog transport (ADR 0005 — Phase 1).
 *
 * - Zero native modules: uses `persistence: 'memory'` so no `expo-file-system`
 *   or `async-storage` native dependency is needed, and `enableSessionReplay: false`.
 * - Disables unused feature flag preloading and remote config polling (S3).
 * - Uses an in-memory capture gate driven by Convex `users.analyticsOptOut` so
 *   synthetic `$opt_in` events are never emitted and opt-out survives `reset()`.
 * - Sentry owns error/crash tracking, so PostHog error tracking stays off.
 * - No-ops when API key is missing or inside Jest.
 */
export function createTelemetryTransport(config: TelemetryTransportConfig): TelemetryTransport {
  if (!config.apiKey || process.env.JEST_WORKER_ID !== undefined) {
    return NOOP_TELEMETRY_TRANSPORT
  }

  let client: AnalyticsPostHog
  try {
    client = new AnalyticsPostHog(config.apiKey, {
      host: config.host,
      persistence: 'memory',
      personProfiles: 'identified_only',
      captureAppLifecycleEvents: false,
      enableSessionReplay: false,
      defaultOptIn: !config.defaultOptOut,
      preloadFeatureFlags: false,
      disableRemoteFeatureFlags: true,
      disableSurveys: true,
      setDefaultPersonProperties: false,
      disableGeoip: true,
      // Keep dispatch synchronous after the consent check. A scheduled retry or
      // asynchronous compression could otherwise outlive consent.
      disableCompression: true,
      fetchRetryCount: 0,
      before_send({ event, properties, uuid, timestamp }) {
        if (event === '$snapshot') return null
        const clean = sanitizePostHogProperties(event, properties ?? {})
        return clean && { event, properties: clean, uuid, timestamp }
      },
      sendFeatureFlagEvent: false,
      errorTracking: {
        autocapture: false,
        exceptionSteps: { enabled: false },
      },
      rageClickConfig: { enabled: false },
      capturePushNotificationSubscriptions: false,
    })
  } catch (error) {
    if (__DEV__) {
      console.warn('[Analytics] Failed to initialize native PostHog client:', error)
    }
    return NOOP_TELEMETRY_TRANSPORT
  }

  return {
    isActive: true,
    supportsSessionReplay: false,
    capture(event: string, properties?: SanitizedProperties) {
      if (client.optedOut) return
      client.capture(event, properties)
    },
    identify(distinctId: string) {
      if (client.optedOut) return
      // Zero person properties — opaque Convex users._id only.
      client.identify(distinctId)
    },
    reset() {
      // Supplying an explicit list drops the normally retained device ID.
      client.discardPending()
      client.reset([PostHogPersistedProperty.OptedOut])
    },
    optOut() {
      // Use the SDK's synchronous, memory-only consent flag for enqueue and flush.
      client.setPersistedProperty(PostHogPersistedProperty.OptedOut, true)
      // PostHog preserves queued events across both opt-out and reset.
      client.discardPending()
    },
    optIn() {
      client.setPersistedProperty(PostHogPersistedProperty.OptedOut, false)
    },
    getSessionId() {
      if (client.optedOut) return undefined
      const id = client.getSessionId()
      return id && id.length > 0 ? id : undefined
    },
    startSessionRecording() {
      // Native session replay is deferred to Phase 2 (ADR 0005 / Q4-4A).
    },
    stopSessionRecording() {
      // Native session replay is deferred to Phase 2 (ADR 0005 / Q4-4A).
    },
  }
}
