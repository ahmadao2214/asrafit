import type { ReplayRecorder } from './sessionReplay'

/** The parts of Sentry's native side the recorder drives. */
export interface NativeReplay {
  /** Starts the native SDK. Resolves false when it isn't in this build. */
  init(): Promise<boolean>
  /** Records from now, or keeps only the last minute, depending on the build. */
  start(): Promise<unknown>
  /** Ends recording and drops frames that were never sent. */
  stop(): Promise<unknown>
  /** Shuts the native SDK down, for when `stop` fails. */
  close(): Promise<unknown>
}

export interface SentryReplayRecorder extends ReplayRecorder {
  /** True only while frames may be captured. */
  isRecording(): boolean
  /** False while the app is in the background. */
  setForeground(foreground: boolean): void
}

/**
 * Sentry's session recorder for iOS and Android (#288).
 *
 * Sentry's native side can start a recording by itself as soon as it starts, for
 * anyone. So it isn't started with the app: the first `start()` starts it, and
 * lib/sessionReplay.ts calls that only for an adult who said yes. An athlete who
 * never does never runs it.
 *
 * A failure here ends the recording. It never reaches the caller, and errors
 * keep reporting through the JavaScript SDK.
 */
export function createSentryReplayRecorder(
  native: NativeReplay,
  onFailure: (error: unknown) => void = () => {}
): SentryReplayRecorder {
  let wanted = false
  let foreground = true
  /** Asked to record. Stays true if `start` fails, so a stop still follows it. */
  let running = false
  /** `broken`: a stop failed, so nothing may start again until the app restarts. */
  let sdk: 'off' | 'starting' | 'ready' | 'broken' = 'off'

  /** Runs one native call, which may throw at once or reject later. */
  async function attempt(call: () => Promise<unknown>): Promise<boolean> {
    try {
      await call()
      return true
    } catch (error) {
      onFailure(error)
      return false
    }
  }

  async function halt() {
    if (await attempt(native.stop)) return
    // It may still be recording. With its native side shut down, nothing can.
    sdk = 'broken'
    running = false
    await attempt(native.close)
  }

  async function launch() {
    sdk = 'starting'
    let ok = false
    await attempt(async () => {
      ok = await native.init()
    })
    sdk = ok ? 'ready' : 'off'
    if (!ok) return
    // Android starts recording inside init. Drop that, then start only if it is
    // still wanted: consent, account or route may have changed meanwhile.
    void halt()
    sync()
  }

  // Native calls go out in order without waiting for each other, so a stop is
  // never held up behind a start that hasn't answered.
  function sync() {
    if (!wanted || !foreground) {
      if (!running) return
      running = false
      void halt()
      return
    }
    if (running) return
    if (sdk === 'off') void launch()
    if (sdk !== 'ready') return
    running = true
    void attempt(native.start)
  }

  return {
    start() {
      wanted = true
      sync()
    },
    stop() {
      wanted = false
      sync()
    },
    isRecording: () => running,
    setForeground(next) {
      foreground = next
      sync()
    },
  }
}
