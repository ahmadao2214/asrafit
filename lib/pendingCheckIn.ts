import { useSyncExternalStore } from 'react'

// By athlete, so a second one signing in on the phone is not held by the first one's
const pending = new Map<string | undefined, Promise<unknown>>()
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

/**
 * Remember that the check-in was sent until the server answers. It may wait a
 * long time for a connection, and until it lands every query still says one is
 * due. The server takes it once, so a second one would fail and read as if the
 * first had. Kept outside the screens: the athlete can leave the check-in while
 * it saves.
 */
export function trackCheckIn(athlete: string | undefined, request: Promise<unknown>): void {
  pending.set(athlete, request)
  notify()
  const settled = () => {
    if (pending.get(athlete) !== request) return
    pending.delete(athlete)
    notify()
  }
  request.then(settled, settled)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Whether this athlete's check-in is on its way to the server. */
export function useCheckInSaving(athlete: string | undefined) {
  const read = () => pending.has(athlete)
  return useSyncExternalStore(subscribe, read, read)
}
