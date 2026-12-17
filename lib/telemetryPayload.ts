import { isCanonicalAnalyticsEvent, sanitizeEventProperties } from './analyticsSanitizer'
import type { SanitizedProperties } from './telemetryTypes'

// Both SDKs enrich events after the facade sanitizes them. Keep only fields
// needed for ingestion, anonymous-to-identified attribution and sessions.
// In particular, never forward SDK-generated session entry or campaign fields.
const POSTHOG_FIELDS = [
  'distinct_id',
  '$user_id',
  '$anon_distinct_id',
  '$device_id',
  '$session_id',
  '$window_id',
  '$is_identified',
  '$process_person_profile',
  '$lib',
  '$lib_version',
] as const

export function sanitizePostHogProperties(
  event: string,
  properties: Record<string, unknown>
): SanitizedProperties | null {
  let clean: SanitizedProperties
  if (isCanonicalAnalyticsEvent(event)) {
    clean = sanitizeEventProperties(event, properties)
  } else if (event === '$identify') {
    clean = {}
  } else {
    return null
  }

  for (const key of POSTHOG_FIELDS) {
    const value = properties[key]
    if (typeof value === 'string' || typeof value === 'boolean') clean[key] = value
  }
  // posthog-js ignores its deprecated ip setting. Request no GeoIP enrichment
  // on each event. IP retention still depends on the PostHog project setting.
  clean.$geoip_disable = true
  return clean
}
