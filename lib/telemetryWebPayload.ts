import type { CaptureResult } from 'posthog-js'
import { sanitizePostHogProperties } from './telemetryPayload'
import { normalizeWebPathSegments } from './analyticsRoutes'

/**
 * PostHog web auto-attached properties that can contain raw route IDs, query
 * strings, referrers, or person traits and must NEVER leave the browser.
 */
export const WEB_POSTHOG_PROPERTY_DENYLIST: string[] = [
  '$current_url',
  '$pathname',
  '$host',
  '$referrer',
  '$referring_domain',
  '$initial_current_url',
  '$initial_pathname',
  '$initial_referrer',
  '$initial_referring_domain',
  '$raw_user_agent',
  '$search_engine',
  '$utm_source',
  '$utm_medium',
  '$utm_campaign',
  '$utm_content',
  '$utm_term',
  '$gclid',
  '$fbclid',
  '$set',
  '$set_once',
]

export interface WebPayloadFilterState {
  optedOut: boolean
  projectToken?: string
}

/**
 * Normalizes the URL for PostHog’s `get_current_url` hook
 * to `origin + allowlisted route pattern`: unknown segments become `[id]`, and
 * query strings and URL hashes are dropped.
 */
export function normalizeWebUrlToRoutePattern(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) return '/'

  try {
    const parsed = new URL(trimmed, 'https://wanderfit.invalid')
    const segments = parsed.pathname.split('/').filter((s) => s.length > 0)
    const normalizedPath = normalizeWebPathSegments(segments)
    if (parsed.origin === 'https://wanderfit.invalid') {
      return normalizedPath
    }
    return `${parsed.origin}${normalizedPath}`
  } catch {
    const pathOnly = trimmed.split(/[?#]/, 1)[0]
    const segments = pathOnly.split('/').filter((s) => s.length > 0)
    return normalizeWebPathSegments(segments)
  }
}

/** Accept only canonical product events and $identify. Never forward replay data. */
export function scrubWebPostHogPayload(
  event: CaptureResult | null,
  state: WebPayloadFilterState
): CaptureResult | null {
  if (!event?.properties || state.optedOut) return null

  const properties: CaptureResult['properties'] | null = sanitizePostHogProperties(
    event.event,
    event.properties
  )
  if (!properties) return null
  // The web ingestion API requires the public project token. Never forward
  // a token supplied via an event or URL.
  if (state.projectToken) properties.token = state.projectToken
  // Rebuild the envelope too. PostHog can attach person traits outside properties.
  return { uuid: event.uuid, event: event.event, timestamp: event.timestamp, properties }
}
