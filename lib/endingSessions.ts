import { useSyncExternalStore } from 'react'

/** How a workout is ending, while the request that ends it is still on its way. */
export type SessionEnding = 'discarding' | 'finishing'

const pending = new Map<string, { ending: SessionEnding; request: Promise<unknown> }>()
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

/**
 * Remember that this session is being discarded or finished until the server
 * answers. The request may wait a long time for a connection, and until it
 * lands every query still reads the session as open. Resuming it meanwhile
 * would lose sets: Convex sends saves in order, so the end lands first and the
 * server refuses the sets logged after it. Kept outside the screens, so it
 * holds when the one that sent the request is gone.
 */
export function trackSessionEnding(
  sessionId: string,
  ending: SessionEnding,
  request: Promise<unknown>
): void {
  pending.set(sessionId, { ending, request })
  notify()
  const settled = () => {
    // A newer request for this session may have taken over
    if (pending.get(sessionId)?.request !== request) return
    pending.delete(sessionId)
    notify()
  }
  request.then(settled, settled)
}

/** Whether this phone's own Finish or Discard of it is still on its way. */
export const isSessionEnding = (sessionId: string) => pending.has(sessionId)

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useSessionEnding(sessionId: string | undefined): SessionEnding | undefined {
  const read = () => (sessionId === undefined ? undefined : pending.get(sessionId)?.ending)
  return useSyncExternalStore(subscribe, read, read)
}
