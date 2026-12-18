import { redirectOAuthReturn } from '../lib/oauthReturn'

/** Links the system hands the app. See `lib/oauthReturn.ts`. */
export function redirectSystemPath(event: { path: string | null; initial: boolean }) {
  try {
    return redirectOAuthReturn(event)
  } catch {
    // Expo Router: an error thrown here can crash the app. Keep the link as it came.
    return event.path
  }
}
