import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react'
import { Platform } from 'react-native'
import { useConvexConnectionState } from 'convex/react'
import { useAppInForeground } from './appForeground'

/** How long the connection must be gone, with the app in front, before the app says so. */
export const OFFLINE_AFTER_MS = 4000
/** The same before the first connection: a cold start on a slow network takes longer. */
export const NEVER_CONNECTED_AFTER_MS = 8000

function subscribeToBrowser(onChange: () => void) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return () => {}
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

/** The browser knows at once. Convex can take a minute to notice a silent drop. */
const browserOffline = () =>
  Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.onLine === false

/**
 * Whether to tell the athlete the app is offline. Only after the connection
 * has been gone for a while with the app in front, counted again from each
 * return to it: the phone drops the socket in the background, and reconnecting
 * takes a moment. False again as soon as the connection is back.
 *
 * Re-renders on every request the client makes, so only a leaf may use it.
 */
export function useOffline(): boolean {
  const { isWebSocketConnected, hasEverConnected } = useConvexConnectionState()
  const noNetwork = useSyncExternalStore(subscribeToBrowser, browserOffline, () => false)
  const foreground = useAppInForeground()
  const counting = foreground && (noNetwork || !isWebSocketConnected)
  const wait = hasEverConnected ? OFFLINE_AFTER_MS : NEVER_CONNECTED_AFTER_MS
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    if (!counting) return
    const timer = setTimeout(() => setOffline(true), wait)
    return () => {
      clearTimeout(timer)
      setOffline(false)
    }
  }, [counting, wait])
  return counting && offline
}

/** Whether the app's offline line is showing (components/OfflineFrame.tsx). */
export const OfflineLineContext = createContext(false)

/** For a screen about to say it is waiting on the connection, which the line has already said. */
export const useOfflineLine = () => useContext(OfflineLineContext)
