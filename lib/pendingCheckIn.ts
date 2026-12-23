import { useSyncExternalStore } from 'react'

let pending: Promise<unknown> | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

/**
 * Remember that the check-in was sent until the server answers. It may wait a
 * long time for a connection, and until it lands every query still says one is
 * due. The server takes it once, so a second one would fail and read as if the
 * first had. Kept outside the screens: the athlete can leave the check-in while
 * it saves.
 */
export function trackCheckIn(request: Promise<unknown>): void {
  pending = request
  notify()
  const settled = () => {
    if (pending !== request) return
    pending = null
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

const read = () => pending !== null
/** Whether a check-in is on its way to the server. */
export const useCheckInSaving = () => useSyncExternalStore(subscribe, read, read)
