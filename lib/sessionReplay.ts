import type { ReplayProvider } from './sessionReplayGate'

/**
 * One provider's session recorder. `stop` ends recording and throws away
 * anything buffered but not yet sent, so a withdrawn consent, a sign-out, an
 * account change or an excluded screen leaves nothing behind.
 */
export interface ReplayRecorder {
  start(): void
  stop(): void
}

const NOOP_RECORDER: ReplayRecorder = { start: () => {}, stop: () => {} }

/**
 * Both recorders do nothing until their provider's integration registers one:
 * Sentry's for iOS and Android (#288), PostHog's for web (#289).
 */
const recorders: Record<ReplayProvider, ReplayRecorder> = {
  sentry: NOOP_RECORDER,
  posthog: NOOP_RECORDER,
}

interface ActiveRecording {
  provider: ReplayProvider
  /** Local comparison only: a new account always starts a new recording. */
  accountId: string
}

let active: ActiveRecording | null = null

/**
 * Withdrawals waiting for the server. While a provider is held nothing starts
 * it, even if the gate's inputs still show the old consent (a slow or queued
 * save, then a tap away from the excluded Settings screen).
 */
const holds: Record<ReplayProvider, number> = { sentry: 0, posthog: 0 }

function stopActive() {
  if (!active) return
  const { provider } = active
  active = null
  recorders[provider].stop()
}

/**
 * Starts, keeps or stops recording to match the gate (TelemetryLifecycle calls
 * this on every change). Pass the provider `activeReplayProvider` returned, or
 * null. A different account stops the old recording before any new one starts.
 */
export function syncSessionReplay(provider: ReplayProvider | null, accountId: string | null): void {
  const next = provider && accountId && holds[provider] === 0 ? { provider, accountId } : null
  if (active && next && active.provider === next.provider && active.accountId === next.accountId) {
    return
  }
  stopActive()
  if (!next) return
  active = next
  recorders[next.provider].start()
}

/**
 * Turning replay or analytics off: stops these providers now and keeps them
 * stopped until the returned release runs, once the save settles. Recording
 * resumes only when the gate's inputs next change, so a failed save never
 * restarts it by itself.
 */
export function holdSessionReplay(
  providers: readonly ReplayProvider[] = ['sentry', 'posthog']
): () => void {
  for (const provider of providers) holds[provider] += 1
  if (active && holds[active.provider] > 0) stopActive()
  let released = false
  return () => {
    if (released) return
    released = true
    for (const provider of providers) holds[provider] -= 1
  }
}

/** The provider recording right now, if any. */
export function activeSessionReplay(): ReplayProvider | null {
  return active?.provider ?? null
}

/**
 * Installs a provider's recorder and returns a function that removes it. If
 * that provider is recording, the old recorder stops first and the new one
 * starts, so the switch never leaves two recorders running.
 */
export function registerReplayRecorder(
  provider: ReplayProvider,
  recorder: ReplayRecorder
): () => void {
  const wasActive = active?.provider === provider
  if (wasActive) recorders[provider].stop()
  recorders[provider] = recorder
  if (wasActive) recorder.start()
  return () => {
    if (recorders[provider] !== recorder) return
    if (active?.provider === provider) stopActive()
    recorders[provider] = NOOP_RECORDER
  }
}

/** Test-only reset. */
export function __resetSessionReplayForTests(): void {
  active = null
  holds.sentry = 0
  holds.posthog = 0
  recorders.sentry = NOOP_RECORDER
  recorders.posthog = NOOP_RECORDER
}
