import * as Sentry from '@sentry/react-native'
import { NATIVE } from '@sentry/react-native/dist/js/wrapper'
import { AppState, UIManager } from 'react-native'
import type { ResolvedSentryConfig } from './sentryPii'
import {
  nativeReplayOptions,
  SENTRY_REPLAY_PRIVACY,
  sentryReplayRates,
} from './sentryReplayOptions'
import { createSentryReplayRecorder, type SentryReplayRecorder } from './sentryReplayRecorder'
import { registerReplayRecorder } from './sessionReplay'
import { replayBuildEnabled } from './sessionReplayGate'

let recorder: SentryReplayRecorder | null = null

/**
 * Links an error to the replay that led to it, only while one is recording.
 * A build without the replay switch gets nothing, so its `Sentry.init` options
 * stay exactly as they were.
 */
export function sentryReplayIntegrations() {
  if (!replayBuildEnabled('sentry')) return []
  return [
    Sentry.mobileReplayIntegration({
      ...SENTRY_REPLAY_PRIVACY,
      beforeErrorSampling: () => recorder?.isRecording() === true,
    }),
  ]
}

/** Without this view the excluded screens could not be hidden, so nothing records. */
function canMask(): boolean {
  return UIManager.hasViewManagerConfig('RNSentryReplayMask') === true
}

/**
 * Installs the recorder in a build with the replay switch. It starts nothing:
 * TelemetryLifecycle starts it once the gate says yes.
 */
export function registerSentryReplay(config: ResolvedSentryConfig): void {
  const { dsn, environment } = config
  if (recorder || !replayBuildEnabled('sentry') || !config.enabled || !dsn) return

  const rates = sentryReplayRates(true, environment)
  const created = createSentryReplayRecorder(
    {
      init: async () => {
        if (!canMask()) return false
        return NATIVE.initNativeSdk({
          ...nativeReplayOptions({ dsn, environment, rates }),
          // Development helpers the wrapper's type asks for
          devServerUrl: undefined,
          defaultSidecarUrl: undefined,
        })
      },
      start: () => (rates.session > 0 ? NATIVE.startReplay() : NATIVE.startReplayBuffering()),
      stop: () => NATIVE.stopReplay(),
      close: async () => NATIVE.closeNativeSdk(),
    },
    (error) => {
      if (__DEV__) console.warn('Session replay failed:', error)
    }
  )
  recorder = created
  created.setForeground(AppState.currentState !== 'background')
  AppState.addEventListener('change', (state) => created.setForeground(state !== 'background'))
  registerReplayRecorder('sentry', created)
}
