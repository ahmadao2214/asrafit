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

  // Check consent again when the SDK flushes (including app background and 413 retries).
  override async sendBatch(...args: Parameters<PostHog['sendBatch']>): Promise<void> {
    if (this.optedOut) return
    // The SDK can hold a snapshot across an await between batches. A reset
    // invalidates those UUIDs even if a new athlete has opted in since.
    const queue = this.getPersistedProperty<{ message?: { uuid?: string } }[]>(
      PostHogPersistedProperty.Queue
    )
    const pending = new Set(queue?.map((item) => item.message?.uuid))
    const messages = args[0].filter(
      (message) => typeof message?.uuid === 'string' && pending.has(message.uuid)
    )
    if (!messages.length) return
    try {
      await super.sendBatch(messages, args[1], args[2])
    } catch (error) {
      // A 413 makes the SDK split and retry its local snapshot, even after
      // queue deletion. Drop oversized batches before that retry can start.
      if (typeof error === 'object' && error !== null && 'status' in error && error.status === 413)
        return
      throw error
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
      client.setPersistedProperty(PostHogPersistedProperty.Queue, null)
      client.reset([PostHogPersistedProperty.OptedOut])
    },
    discardPending() {
      client.setPersistedProperty(PostHogPersistedProperty.Queue, null)
    },
    optOut() {
      // Use the SDK's synchronous, memory-only consent flag for enqueue and flush.
      client.setPersistedProperty(PostHogPersistedProperty.OptedOut, true)
      // PostHog preserves queued events across both opt-out and reset.
      client.setPersistedProperty(PostHogPersistedProperty.Queue, null)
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
