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
  /** True once this recording has really started, until it is asked to stop. */
  isRecording(): boolean
  /** False while the app is in the background. */
  setForeground(foreground: boolean): void
}

/**
 * Sentry's session recorder for iOS (#288).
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
  /** `start` answered, so the current replay ID belongs to this recording. */
  let confirmed = false
  let stopping = false
  let turn = 0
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

  /**
   * Stops now. The next recording waits for the answer. iOS answers before the
   * stop has run, but runs it before any later start: both use the main queue.
   */
  async function halt() {
    running = false
    confirmed = false
    stopping = true
    const stopped = await attempt(native.stop)
    stopping = false
    if (stopped) {
      sync()
      return
    }
    // It may still be recording. With its native side shut down, nothing can. iOS
    // doesn't report a stop that fails after it answered, so this is a backstop.
    sdk = 'broken'
    await attempt(native.close)
  }

  async function launch() {
    sdk = 'starting'
    let ok = false
    await attempt(async () => {
      ok = await native.init()
    })
    sdk = ok ? 'ready' : 'off'
    // Drops anything the SDK started by itself, then records if still wanted:
    // consent, account or route may have changed meanwhile.
    if (ok) void halt()
  }

  // A stop never waits for a start that hasn't answered.
  function sync() {
    if (!wanted || !foreground) {
      if (running) void halt()
      return
    }
    if (running || stopping) return
    if (sdk === 'off') void launch()
    if (sdk !== 'ready') return
    running = true
    const mine = ++turn
    void attempt(native.start).then((ok) => {
      if (ok && running && mine === turn) confirmed = true
    })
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
    isRecording: () => confirmed,
    setForeground(next) {
      foreground = next
      sync()
    },
  }
}
