/** Pauses sent as the athlete left a workout, by session id, until the server answers. */
const pending = new Map<string, Promise<unknown>>()

/**
 * Pause a session the athlete has just left, without making them wait. The workout can be open
 * again before this lands, so `backgroundPauseOf` lets that visit tell it from another device's
 * Exit and end it.
 */
export function pauseInBackground(sessionId: string, pause: () => Promise<unknown>): void {
  const request = pause()
  pending.set(sessionId, request)
  const settled = () => {
    if (pending.get(sessionId) === request) pending.delete(sessionId)
  }
  request.then(settled, (error) => {
    settled()
    console.warn('Failed to pause workout:', error)
  })
}

/** The pause still on its way for this session, if this device sent one. */
export function backgroundPauseOf(sessionId: string): Promise<unknown> | undefined {
  return pending.get(sessionId)
}
