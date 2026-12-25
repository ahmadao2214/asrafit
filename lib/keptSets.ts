/**
 * The sets of a workout that the server may not have, kept on the phone so that
 * closing the app doesn't lose them. By athlete, and one log for each workout:
 * sets for a finished one can still wait while the next is under way.
 */
import { createKeptValues, keptKey, type TextStorage } from './keptValues'
import type { ExerciseCompletion } from './workoutExecution'

export interface KeptLog {
  sessionId: string
  exercises: ExerciseCompletion[]
  /** What the log was changed from: only the sets that differ are this phone's. */
  base?: ExerciseCompletion[]
}

export interface KeptSets {
  /** Whether there is something to read, said at once: a workout without any opens without a wait. */
  has(userId: string): boolean
  read(userId: string): Promise<KeptLog[]>
  /** In place of what was kept for the same workout. */
  keep(userId: string, log: KeptLog): Promise<void>
  /** Only while this is still what is kept: a newer log of the workout stays. */
  forget(userId: string, log: KeptLog): Promise<void>
}

const PREFIX = 'workoutSets'

const isSame = (one: KeptLog, other: KeptLog) => JSON.stringify(one) === JSON.stringify(other)

export function createKeptSets(
  storage: TextStorage,
  readNow: (key: string) => string | null
): KeptSets {
  const { read, change, isUnwritten } = createKeptValues<KeptLog[]>(storage, PREFIX)
  return {
    read: async (userId) => (await read(userId)) ?? [],
    keep: (userId, log) =>
      change(userId, (kept) => [
        ...(kept ?? []).filter(({ sessionId }) => sessionId !== log.sessionId),
        log,
      ]),
    forget: (userId, log) =>
      change(userId, (kept) => {
        const left = kept?.filter((other) => !isSame(other, log)) ?? []
        return left.length === kept?.length ? kept : left.length > 0 ? left : null
      }),
    has: (userId) => {
      if (isUnwritten(userId)) return true
      try {
        return typeof readNow(keptKey(PREFIX, userId)) === 'string'
      } catch {
        return false
      }
    },
  }
}

/** Kept logs on their way to the server, by workout. */
const sending = new Map<string, Promise<unknown>>()
/** How many kept logs went out, by workout. */
const sends = new Map<string, number>()

/**
 * How many kept logs of this workout went out since the app opened. A screen
 * that sends the same sets once more has to say so, or an added one counts twice.
 */
export const sendsOf = (sessionId: string) => sends.get(sessionId) ?? 0
export const isSendingKept = (sessionId: string) => sending.has(sessionId)

export function trackSending<R>(sessionId: string, request: Promise<R>): Promise<R> {
  sending.set(sessionId, request)
  sends.set(sessionId, sendsOf(sessionId) + 1)
  const settled = () => {
    if (sending.get(sessionId) === request) sending.delete(sessionId)
  }
  request.then(settled, settled)
  return request
}

/** Resolves once this workout's kept log has landed, or after `limitMs`: there may be no signal. */
export async function whenSent(sessionId: string, limitMs: number): Promise<void> {
  const request = sending.get(sessionId)
  if (!request) return
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<void>((resolve) => (timer = setTimeout(resolve, limitMs)))
  await Promise.race([request.catch(() => undefined), limit])
  clearTimeout(timer)
}
