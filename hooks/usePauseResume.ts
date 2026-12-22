import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'
import { backgroundPauseOf } from '../lib/backgroundPause'

/**
 * How long Exit waits for the pause before it gives up and keeps the athlete
 * on the workout. A pause that lands later is undone (see `pause`).
 */
export const PAUSE_TIMEOUT_MS = 8000

const TIMED_OUT = Symbol('pause timed out')

/** The pausedAt a `pauseSession` result says it wrote, if it says. */
function pausedAtOf(result: unknown): number | undefined {
  const pausedAt = (result as { pausedAt?: unknown } | null | undefined)?.pausedAt
  return typeof pausedAt === 'number' ? pausedAt : undefined
}

/** Without a `canResume`, the screen counts as always in front of the athlete. */
const alwaysLive = () => true

/** Why a session is paused (see the schema). None on a paused session means an Exit. */
export type PauseReason = 'exit' | 'left_open'

/**
 * Pause and resume. Exit pauses the session: the logged sets are saved and
 * Today offers Resume. Opening a paused session ends the pause, so its clock
 * runs again.
 *
 * A pause that arrives while this screen is already open is resumed only when
 * it is the athlete's to end here:
 * - `left_open` (the server paused a session it took for left): resumed as
 *   soon as the athlete is on this screen, so the clock doesn't freeze.
 * - an Exit (or a pause with no reason): it stands, even on a focused,
 *   visible screen, until the athlete acts on the workout here (`claim`) or
 *   opens the session afresh. Regaining focus or the foreground doesn't
 *   count: an iOS alert, a call screen or Face ID, or a display waking on
 *   the web, does that with nobody there. Otherwise a workout screen left
 *   open on a second device would undo every Exit.
 */
export function usePauseResume<TSessionId, TProgress>({
  session,
  endedRef,
  cancelPendingSave,
  scheduleSave,
  pauseSession,
  resumeSession,
  canResume = alwaysLive,
  timeoutMs = PAUSE_TIMEOUT_MS,
}: {
  /** The loaded session, or undefined while it loads. */
  session: { _id: TSessionId; pausedAt?: number; pauseReason?: PauseReason } | null | undefined
  /** Set here when the athlete exits, so no autosave and no resume follow. */
  endedRef: MutableRefObject<boolean>
  cancelPendingSave: () => void
  /**
   * Arms the debounced autosave again. A failed pause cancelled the pending
   * one, and without this the sets of its window would live only in memory
   * until the athlete logs another.
   */
  scheduleSave: () => void
  pauseSession: (progress: TProgress) => Promise<unknown>
  resumeSession: (args: { sessionId: TSessionId }) => Promise<unknown>
  /**
   * Whether the athlete is on this screen right now: focused, and the app in
   * the foreground (not a hidden web tab). A pause is resumed only then;
   * otherwise `resumeIfPaused` is called again on the next focus or return.
   */
  canResume?: () => boolean
  /** How long a pause may take before it counts as failed. */
  timeoutMs?: number
}) {
  // Pauses are told apart by their pausedAt, not by a flag: the session can
  // jump from one pause straight to another (a phone locked between them gets
  // only the latest state on unlock), and each is judged on its own.
  // `claimedPausedAtRef` is the pause the athlete may end here; it is resumed
  // once the athlete is on this screen (`canResume`: focused, in the
  // foreground, not a hidden tab). A resume that fails is forgotten, so the
  // next call (a heartbeat, a return to the screen) tries again. Never after
  // this screen's own Exit (`endedRef`): that pause stands until Resume.
  const claimedPausedAtRef = useRef<number | undefined>(undefined)
  const resumedPausedAtRef = useRef<number | undefined>(undefined)
  const openedRef = useRef(false)
  const sessionId = session?._id
  const pausedAt = session?.pausedAt
  const pauseReason = session?.pauseReason
  const sessionRef = useRef(session)
  sessionRef.current = session
  const canResumeRef = useRef(canResume)
  canResumeRef.current = canResume

  /** Resume the session if it reads paused, the athlete may end that pause, and is here. */
  const resumeIfPaused = useCallback(() => {
    const current = sessionRef.current
    const paused = current?.pausedAt
    if (!current || paused === undefined) return
    if (endedRef.current || claimedPausedAtRef.current !== paused) return
    if (resumedPausedAtRef.current === paused) return
    if (!canResumeRef.current()) return
    resumedPausedAtRef.current = paused
    resumeSession({ sessionId: current._id }).catch((error) => {
      if (resumedPausedAtRef.current === paused) resumedPausedAtRef.current = undefined
      console.error('Failed to resume workout:', error)
    })
  }, [endedRef, resumeSession])

  /**
   * The athlete acted on the workout here (logged, edited, skipped or
   * un-logged a set, added one, moved or reordered lifts, finished the
   * warm-up). Any pause, an Exit on another device included, is theirs to
   * end now. Call it before the action's save, so the work isn't logged into
   * a paused clock.
   */
  const claim = useCallback(() => {
    const paused = sessionRef.current?.pausedAt
    if (paused === undefined || endedRef.current) return
    claimedPausedAtRef.current = paused
    resumeIfPaused()
  }, [endedRef, resumeIfPaused])

  const loaded = session !== undefined
  useEffect(() => {
    if (!loaded) return
    if (!openedRef.current) {
      // Opening a paused session (Resume on Today, Start on the same workout,
      // a reload on its URL) is the athlete coming back: whatever the reason
      openedRef.current = true
      if (pausedAt !== undefined) claimedPausedAtRef.current = pausedAt
    } else if (pausedAt !== undefined && pauseReason === 'left_open') {
      // Taken for left while this screen is open: it isn't, so end it
      claimedPausedAtRef.current = pausedAt
    }
    resumeIfPaused()
  }, [loaded, sessionId, pausedAt, pauseReason, resumeIfPaused])

  // The latest save scheduler and session id, for a pause that lands late.
  const scheduleSaveRef = useRef(scheduleSave)
  scheduleSaveRef.current = scheduleSave
  const sessionIdRef = useRef(sessionId)
  sessionIdRef.current = sessionId
  // A late pause landed while a later Exit's pause was still in flight. If
  // that one pauses, it owns the session; if it fails, the athlete stays and
  // the late pause must be undone (see `pause`).
  const latePauseLandedRef = useRef(false)
  // The pausedAt that late pause wrote, when the server says (see pausedAtOf)
  const latePausedAtRef = useRef<number | undefined>(undefined)

  const resumeAfterLatePause = useCallback(
    (latePausedAt: number | undefined) => {
      const id = sessionIdRef.current
      if (!id) return
      // The athlete stayed: the pause is theirs to end. Claimed by the
      // pausedAt the server wrote, not by what the session reads here: inside
      // the pause's callback this screen hasn't re-rendered, so it still
      // reads running. A resume that fails is then retried like any other
      // once the pause reads here (the next render or beat).
      if (latePausedAt !== undefined) {
        claimedPausedAtRef.current = latePausedAt
        resumedPausedAtRef.current = latePausedAt
      } else {
        claim()
      }
      resumeSession({ sessionId: id }).catch((error) => {
        if (latePausedAt !== undefined && resumedPausedAtRef.current === latePausedAt) {
          resumedPausedAtRef.current = undefined
        }
        console.error('Failed to resume after a late pause:', error)
      })
    },
    [resumeSession, claim]
  )

  const onLatePause = useCallback(
    (result: unknown) => {
      const latePausedAt = pausedAtOf(result)
      // A later Exit is pausing: it decides (see the failure path in `pause`)
      if (endedRef.current) {
        latePauseLandedRef.current = true
        latePausedAtRef.current = latePausedAt
        return
      }
      resumeAfterLatePause(latePausedAt)
      scheduleSaveRef.current()
    },
    [endedRef, resumeAfterLatePause]
  )

  // The athlete left this workout and came back before that visit's pause landed: the pause is
  // theirs to end, as if it had landed before they opened it
  useEffect(() => {
    if (sessionId !== undefined) backgroundPauseOf(String(sessionId))?.then(onLatePause, () => {})
    // Once per visit: a pause sent later is this visit's own
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId])

  /**
   * Pause with the given progress. Resolves true when the pause is saved.
   * On failure it resolves false and the autosave is armed again, so the
   * caller keeps the athlete on the workout with nothing left unsaved.
   *
   * A pause that hasn't settled within `timeoutMs` counts as failed the
   * same way. If it lands after that, the server holds a pause the athlete
   * never got (they stayed on the workout): it is resumed straight away, so
   * the paused stretch is left out of the clock as on any resume, and the
   * save is armed again so the late pause's older sets don't stand.
   * `updateProgress` accepts a paused session, and `completeSession` clears
   * a pause, so even a resume that fails leaves nothing stuck: Finish still
   * completes it, and a later Exit pauses it again (the first pausedAt is
   * kept). A late pause that lands while a later Exit is in flight waits
   * for that Exit: kept if it pauses, resumed if it fails too.
   */
  const pause = useCallback(
    async (progress: TProgress): Promise<boolean> => {
      endedRef.current = true
      cancelPendingSave()
      let timer: ReturnType<typeof setTimeout> | undefined
      const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
        timer = setTimeout(() => resolve(TIMED_OUT), timeoutMs)
      })
      const request = pauseSession(progress)
      try {
        const outcome = await Promise.race([request, timeout])
        if (outcome !== TIMED_OUT) {
          // This pause owns the session, whatever an earlier one did
          latePauseLandedRef.current = false
          return true
        }
        console.warn(`Pause didn't settle within ${timeoutMs} ms`)
        request.then(onLatePause, () => {})
      } catch (error) {
        console.warn('Failed to pause workout:', error)
      } finally {
        if (timer) clearTimeout(timer)
      }
      endedRef.current = false
      // An earlier late pause landed while this one was in flight: the
      // athlete is still here, so the session mustn't stay paused
      if (latePauseLandedRef.current) {
        latePauseLandedRef.current = false
        resumeAfterLatePause(latePausedAtRef.current)
        latePausedAtRef.current = undefined
      }
      scheduleSaveRef.current()
      return false
    },
    [endedRef, cancelPendingSave, pauseSession, timeoutMs, resumeAfterLatePause, onLatePause]
  )

  return { pause, resumeIfPaused, claim }
}
