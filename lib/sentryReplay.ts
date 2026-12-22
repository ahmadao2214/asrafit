import type { ResolvedSentryConfig } from './sentryPii'

/**
 * Web and Node: Sentry never records here. PostHog is the web recorder (#289).
 * iOS and Android use sentryReplay.native.ts.
 */
export function sentryReplayIntegrations(): never[] {
  return []
}

export function registerSentryReplay(_config: ResolvedSentryConfig): void {}
