import { useCallback, useRef } from 'react'
import { useAuth } from '@clerk/clerk-expo'
import { waitForSessionToken } from '../lib/sessionToken'

/** Clerk's `useAuth` for Convex, with a token that waits for the network (lib/sessionToken.ts). */
export function useSessionAuth() {
  const auth = useAuth()
  const latest = useRef(auth)
  latest.current = auth
  const { sessionId } = auth
  const getToken = useCallback<typeof auth.getToken>(
    (options) =>
      waitForSessionToken({
        fetchToken: () => latest.current.getToken(options),
        signedIn: () => !!sessionId && latest.current.sessionId === sessionId,
      }),
    [sessionId]
  )
  return { ...auth, getToken }
}
