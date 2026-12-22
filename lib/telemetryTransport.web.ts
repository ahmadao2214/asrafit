import posthog, { type CaptureResult, type PostHog, type PostHogConfig } from 'posthog-js'
import {
  NOOP_TELEMETRY_TRANSPORT,
  type SanitizedProperties,
  type TelemetryTransport,
  type TelemetryTransportConfig,
} from './telemetryTypes'
import {
  normalizeWebUrlToRoutePattern,
  scrubWebPostHogPayload,
  WEB_POSTHOG_PROPERTY_DENYLIST,
  type WebPayloadFilterState,
} from './telemetryWebPayload'
import { WEB_REPLAY_PRIVACY } from './webReplayPrivacy'

export function buildWebPostHogConfig(
  host: string,
  state: WebPayloadFilterState,
  dispatch: (event: CaptureResult) => void
): Partial<PostHogConfig> {
  return {
    api_host: host,
    persistence: 'memory',
    person_profiles: 'identified_only',
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    capture_exceptions: false,
    capture_performance: false,
    disable_session_recording: true,
    session_recording: WEB_REPLAY_PRIVACY,
    enable_recording_console_log: false,
    save_referrer: false,
    save_campaign_params: false,
    disable_capture_url_hashes: true,
    // Avoid a delayed batch flush after the user withdraws consent.
    request_batching: false,
    // No remote config, recorder scripts or feature-flag requests.
    advanced_disable_flags: true,
    disable_external_dependency_loading: true,
    advanced_disable_feature_flags: true,
    advanced_disable_feature_flags_on_first_load: true,
    disable_surveys: true,
    disable_surveys_automatic_display: true,
    disable_product_tours: true,
    disable_conversations: true,
    get_current_url: (defaultUrl) => normalizeWebUrlToRoutePattern(defaultUrl),
    property_denylist: WEB_POSTHOG_PROPERTY_DENYLIST,
    before_send(event) {
      const clean = scrubWebPostHogPayload(event, state)
      if (clean) dispatch(clean)
      // Even unbatched SDK events enter a retry queue that bypasses this
      // hook on reconnect. Never give that queue a payload to retain.
      return null
    },
  }
}

/** Keep PostHog's in-memory identity and session handling. Send each event once. */
export function createWebPostHogTransport(
  instance: PostHog,
  config: TelemetryTransportConfig
): TelemetryTransport {
  const state: WebPayloadFilterState = {
    optedOut: Boolean(config.defaultOptOut),
    projectToken: config.apiKey,
  }
  let requests = new AbortController()

  // Match posthog-js's uncompressed capture-body envelope. A single signal
  // covers each consent period, so later opt-in cannot revive old requests.
  function dispatch(event: CaptureResult) {
    const url = instance.requestRouter.endpointFor('api', instance.analyticsDefaultEndpoint)
    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: requests.signal,
      body: JSON.stringify({
        api_key: config.apiKey,
        batch: [event],
        sent_at: new Date().toISOString(),
      }),
    }).catch(() => {
      // Aborted and offline events are intentionally discarded.
    })
  }

  instance.init(config.apiKey, buildWebPostHogConfig(config.host, state, dispatch))

  return {
    isActive: true,
    supportsSessionReplay: false,
    capture(event: string, properties?: SanitizedProperties) {
      if (state.optedOut) return
      instance.capture(event, properties)
    },
    identify(distinctId: string) {
      if (state.optedOut) return
      // Zero person properties — opaque Convex users._id only.
      instance.identify(distinctId)
    },
    reset() {
      instance.reset({ resetDeviceID: true })
    },
    discardPending() {
      // Unbatched requests already in flight are the only pending payloads.
      requests.abort()
      requests = new AbortController()
    },
    optOut() {
      state.optedOut = true
      requests.abort()
    },
    optIn() {
      if (requests.signal.aborted) requests = new AbortController()
      state.optedOut = false
    },
    getSessionId() {
      if (state.optedOut) return undefined
      const id = instance.get_session_id()
      return id && id.length > 0 ? id : undefined
    },
    startSessionRecording: NOOP_TELEMETRY_TRANSPORT.startSessionRecording,
    stopSessionRecording: NOOP_TELEMETRY_TRANSPORT.stopSessionRecording,
  }
}

export function createTelemetryTransport(config: TelemetryTransportConfig): TelemetryTransport {
  if (!config.apiKey || typeof window === 'undefined' || process.env.JEST_WORKER_ID !== undefined) {
    return NOOP_TELEMETRY_TRANSPORT
  }

  try {
    return createWebPostHogTransport(posthog, config)
  } catch (error) {
    if (__DEV__) {
      console.warn('[Analytics] Failed to initialize web PostHog client:', error)
    }
    return NOOP_TELEMETRY_TRANSPORT
  }
}
