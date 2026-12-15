/**
 * Workout session clock. Exit pauses a session; the time it sits paused
 * isn't workout time, so it's kept out of the timer and the duration.
 */
import { todayHeading } from './today'

/** Why a workout won't start while another is paused. Shared by the server and the detail screen. */
export const PAUSED_SESSION_MESSAGE =
  'You have a paused workout. Resume it or discard it from Today before starting another.'

export type SessionClock = {
  startedAt: number
  /** Set while the session is paused */
  pausedAt?: number
  /** Seconds spent paused in earlier pauses */
  pausedSeconds?: number
}

/** Seconds of workout time: from the start, minus pauses, stopped at a current pause. */
export function activeSeconds(clock: SessionClock, now: number): number {
  const end = clock.pausedAt ?? now
  return Math.max(0, Math.round((end - clock.startedAt) / 1000) - (clock.pausedSeconds ?? 0))
}

/** The paused total once the current pause ends at `now`. */
export function pausedSecondsAfterResume(clock: SessionClock, now: number): number {
  const total = clock.pausedSeconds ?? 0
  if (clock.pausedAt === undefined) return total
  return total + Math.max(0, Math.round((now - clock.pausedAt) / 1000))
}

/**
 * How often an open workout screen tells the server the session is live
 * (`touchSession`), while it is focused and the app is in the foreground.
 */
export const HEARTBEAT_MS = 30_000

/**
 * How long a running session must go without a save or heartbeat before it
 * counts as left (Today, Execute's open-time check and Start on the same
 * workout pause it then). Not a few heartbeats: the workout screen has no
 * keep-awake, so phones lock during rests and the beats stop. A short limit
 * would take a resting athlete for gone and cut the locked rest out of the
 * workout whenever the app is killed while locked, a mobile browser drops the
 * tab, or a second device's Today looks. The pause point is always the last
 * save or beat, so this limit doesn't change where a session left for real
 * is cut; it only decides how much silence counts as leaving.
 */
export const ABANDONED_AFTER_MS = 15 * 60_000

/**
 * A session left without Exit (app closed, reloaded or crashed mid-workout)
 * keeps its clock running. When Today shows it, it's paused as of its last
 * save. `pausedAt`: pause it there. `waitMs`: it saved too recently to call
 * it left; ask again after that. `null`: it's already paused.
 */
export function abandonedPause(
  clock: SessionClock & { lastActiveAt?: number },
  now: number
): { pausedAt: number } | { waitMs: number } | null {
  if (clock.pausedAt !== undefined) return null
  const last = clock.lastActiveAt
  if (last !== undefined && now - last < ABANDONED_AFTER_MS) {
    return { waitMs: ABANDONED_AFTER_MS - Math.max(0, now - last) }
  }
  // A session from before lastActiveAt was saved: pausing now at least stops the clock
  const at = last ?? now
  return { pausedAt: Math.min(now, Math.max(clock.startedAt, at)) }
}

/** "Paused yesterday": when a paused workout was left, for the Today card. */
export function pausedLabel(pausedAt: number, now: Date): string {
  const paused = new Date(pausedAt)
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOfDay(now) - startOfDay(paused)) / 86_400_000)
  if (days <= 0) return 'Paused earlier today'
  if (days === 1) return 'Paused yesterday'
  return `Paused ${todayHeading(paused)}`
}
