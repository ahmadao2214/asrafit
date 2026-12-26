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
  /** Logs sent since the base without an answer: a set of these may be on the server by now. */
  sent?: ExerciseCompletion[][]
}

export interface KeptSets {
  /** Whether there is something to read, said at once: a workout without any opens without a wait. */
  has(userId: string): boolean
  read(userId: string): Promise<KeptLog[]>
  /** In place of what was kept for the same workout. `only`: just while that is still this. */
  keep(userId: string, log: KeptLog, only?: KeptLog): Promise<void>
  /** Only while this is still what is kept: a newer log of the workout stays. */
  forget(userId: string, log: KeptLog): Promise<void>
  /** All of them: the account is gone. */
  clear(userId: string): Promise<void>
}

const PREFIX = 'workoutSets'

const isSame = (one: KeptLog, other: KeptLog) => JSON.stringify(one) === JSON.stringify(other)

export function createKeptSets(
  storage: TextStorage,
  readNow: (key: string) => string | null
): KeptSets {
  const { read, change, forget, isUnwritten } = createKeptValues<KeptLog[]>(storage, PREFIX)
  return {
    read: async (userId) => (await read(userId)) ?? [],
    keep: (userId, log, only) =>
      change(userId, (kept) =>
        only && !kept?.some((other) => isSame(other, only))
          ? kept
          : [...(kept ?? []).filter(({ sessionId }) => sessionId !== log.sessionId), log]
      ),
    clear: (userId) => forget(userId),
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

/** Logs on their way to the server, by workout: a kept one from Today, or one from its own screen. */
const sending = new Map<string, { request: Promise<unknown>; isFromToday: boolean }>()
/** The logs the server took since the app opened, by workout. */
const landed = new Map<string, KeptLog[]>()

/** The last write in line, by workout. */
const lines = new Map<string, Promise<void>>()

/**
 * One write of a workout at a time, in the order they were made, also over two
 * visits: a save the first one left in line must not land after the second one's.
 */
export function inTurn<R>(sessionId: string, send: () => Promise<R>): Promise<R> {
  const before = lines.get(sessionId)
  const pending = before ? before.then(send) : send()
  const settled = pending.then(
    () => {},
    () => {}
  )
  lines.set(sessionId, settled)
  void settled.then(() => {
    if (lines.get(sessionId) === settled) lines.delete(sessionId)
  })
  return pending
}

export const isSendingKept = (sessionId: string) => sending.has(sessionId) || lines.has(sessionId)
/** Another screen of the same workout has to know them, or it takes its own set for another phone's. */
export const landedOf = (sessionId: string): readonly KeptLog[] => landed.get(sessionId) ?? []

export function trackSending<R>(
  log: KeptLog,
  request: Promise<R>,
  isFromToday = false
): Promise<R> {
  const { sessionId } = log
  const settled = () => {
    if (sending.get(sessionId)?.request === tracked) sending.delete(sessionId)
  }
  const tracked = request.then(
    (answer) => {
      landed.set(sessionId, [...landedOf(sessionId), log])
      settled()
      return answer
    },
    (error) => {
      settled()
      throw error
    }
  )
  sending.set(sessionId, { request: tracked, isFromToday })
  return tracked
}

/** Resolves once nothing of this workout is on its way: it landed, or it failed. Null if nothing is. */
export function whenSent(sessionId: string): Promise<void> | null {
  const request = sending.get(sessionId)?.request
  const next = () => whenSent(sessionId) ?? undefined
  return request ? request.then(next, next) : null
}

/**
 * Resolves once what Today sent of this workout has landed or failed, or after
 * `limitMs`: there may be no signal. A save of the workout's own screen is not
 * waited for: going back in must not take seconds without a connection.
 */
export async function whenSentFromToday(sessionId: string, limitMs: number): Promise<void> {
  const { request, isFromToday } = sending.get(sessionId) ?? {}
  if (!request || !isFromToday) return
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<void>((resolve) => (timer = setTimeout(resolve, limitMs)))
  await Promise.race([request.catch(() => undefined), limit])
  clearTimeout(timer)
}

/** What is on its way is known while the app is open: a test that starts over calls this. */
export function __resetSendsForTests(): void {
  for (const known of [sending, landed, lines]) known.clear()
}
