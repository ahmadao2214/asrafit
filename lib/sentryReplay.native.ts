import * as Sentry from '@sentry/react-native'
import { NATIVE } from '@sentry/react-native/dist/js/wrapper'
import { AppState, Platform, TurboModuleRegistry, UIManager, type TurboModule } from 'react-native'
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

/** iOS only for now: see `replaySupportedOn` in lib/sessionReplayGate.ts. */
function inThisBuild(): boolean {
  return Platform.OS === 'ios' && replayBuildEnabled('sentry')
}

/**
 * Links an error to the replay that led to it, only while one is recording.
 * A build without the replay switch gets nothing, so its `Sentry.init` options
 * stay exactly as they were.
 */
export function sentryReplayIntegrations() {
  if (!inThisBuild()) return []
  return [
    Sentry.mobileReplayIntegration({
      ...SENTRY_REPLAY_PRIVACY,
      beforeErrorSampling: () => recorder?.isRecording() === true,
    }),
  ]
}

/**
 * The build must be able to hide the excluded screens and to stop. The SDK's
 * wrapper reports success for a control the build doesn't have, so check first.
 */
function canRecordSafely(): boolean {
  const module = TurboModuleRegistry.get<TurboModule & Record<string, unknown>>('RNSentry')
  const controls = ['initNativeSdk', 'startReplay', 'startReplayBuffering', 'stopReplay']
  return (
    UIManager.hasViewManagerConfig('RNSentryReplayMask') === true &&
    module != null &&
    controls.every((name) => typeof module[name] === 'function')
  )
}

/**
 * Sentry's integration remembers the last replay ID and adds it to the header of
 * every later error, even after a sign-out. Read the ID fresh while recording,
 * and send none otherwise. Runs after the integration's own listener.
 */
function keepReplayIdCurrent(created: SentryReplayRecorder) {
  Sentry.getClient()?.on('createDsc', (context) => {
    const id = created.isRecording() ? NATIVE.getCurrentReplayId() : null
    if (id) context.replay_id = id
    else delete context.replay_id
  })
}

/**
 * Installs the recorder in a build with the replay switch. It starts nothing:
 * TelemetryLifecycle starts it once the gate says yes.
 */
export function registerSentryReplay(config: ResolvedSentryConfig): void {
  const { dsn, environment } = config
  if (recorder || !inThisBuild() || !config.enabled || !dsn) return

  const rates = sentryReplayRates(true, environment)
  const created = createSentryReplayRecorder(
    {
      init: async () => {
        if (!canRecordSafely()) return false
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
  keepReplayIdCurrent(created)
  created.setForeground(AppState.currentState !== 'background')
  AppState.addEventListener('change', (state) => created.setForeground(state !== 'background'))
  registerReplayRecorder('sentry', created)
}
