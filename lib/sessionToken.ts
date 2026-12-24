/** How long to wait before asking for the session token again, doubling each time. */
export const TOKEN_RETRY_FIRST_MS = 1000
export const TOKEN_RETRY_MAX_MS = 15_000

/** Clerk said no: the session is over or the request is wrong. Asking again can't help. */
function isRefusal(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status
  return (
    typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 429
  )
}

/**
 * The session token, waited for while the network is away.
 *
 * "No token yet" and "signed out" are different states, but Convex reads both
 * as null and never asks again after the first one. On a phone Clerk also
 * returns null, not an error, for a request that got no answer. So one refresh missed in
 * a gym with no signal left the app on its loading screen until it was
 * restarted. Here null means signed out only: while `signedIn` holds, a failed
 * fetch is tried again until it gives a token or Clerk refuses it.
 */
export async function waitForSessionToken({
  fetchToken,
  signedIn,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: {
  fetchToken: () => Promise<string | null>
  /** The session this token is for is still the one signed in here. */
  signedIn: () => boolean
  wait?: (ms: number) => Promise<unknown>
}): Promise<string | null> {
  for (let delay = TOKEN_RETRY_FIRST_MS; ; delay = Math.min(delay * 2, TOKEN_RETRY_MAX_MS)) {
    if (!signedIn()) return null
    try {
      const token = await fetchToken()
      if (token) return token
    } catch (error) {
      if (isRefusal(error)) return null
    }
    await wait(delay)
  }
}
